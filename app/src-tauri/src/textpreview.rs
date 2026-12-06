//! The opening text of a document, for a page preview that needs no installed software:
//! plain text files as they are, Word .docx from word/document.xml, and old Word .doc by the longest run of readable text.

use std::io::Read;

/// At most this many characters are returned; a tile shows far less.
const LIMIT:usize=2500;

fn cut(text:String)->String{
 let text=text.replace("\r\n","\n").replace('\r',"\n");
 let text:String=text.chars().filter(|c|*c=='\n'||*c=='\t'||!c.is_control()).take(LIMIT).collect();
 text.trim().to_string()
}

/// Text from bytes: UTF-16 with a byte order mark, otherwise UTF-8, otherwise Windows-1252 read byte by byte.
pub fn plain(bytes:&[u8])->String{
 if bytes.starts_with(&[0xFF,0xFE])||bytes.starts_with(&[0xFE,0xFF]){
  let le=bytes[0]==0xFF;
  let units:Vec<u16>=bytes[2..].chunks_exact(2).map(|c|if le{u16::from_le_bytes([c[0],c[1]])}else{u16::from_be_bytes([c[0],c[1]])}).collect();
  return cut(String::from_utf16_lossy(&units));
 }
 let bytes=bytes.strip_prefix(&[0xEF,0xBB,0xBF]).unwrap_or(bytes);
 match std::str::from_utf8(bytes){
  Ok(text)=>cut(text.to_string()),
  // A cut in the middle of a character at the end still counts as UTF-8.
  Err(e) if e.error_len().is_none()=>cut(String::from_utf8_lossy(&bytes[..e.valid_up_to()]).into_owned()),
  Err(_)=>cut(bytes.iter().map(|b|*b as char).collect()),
 }
}

/// The text of word/document.xml: the content of w:t elements, with a new line after each paragraph.
pub fn docx_text(xml:&str)->String{
 let mut out=String::new();let mut rest=xml;
 while let Some(open)=rest.find('<'){
  let Some(close)=rest[open..].find('>') else{break};
  let tag=&rest[open+1..open+close];
  rest=&rest[open+close+1..];
  let name=tag.trim_start_matches('/').split(|c:char|c.is_whitespace()||c=='/').next().unwrap_or("");
  if tag.starts_with('/')&&name=="w:p"{out.push('\n')}
  else if !tag.starts_with('/')&&(name=="w:tab"){out.push('\t')}
  else if !tag.starts_with('/')&&(name=="w:br"){out.push('\n')}
  else if !tag.starts_with('/')&&!tag.ends_with('/')&&name=="w:t"{
   let end=rest.find('<').unwrap_or(rest.len());
   out.push_str(&unescape(&rest[..end]));
   rest=&rest[end..];
  }
  if out.len()>LIMIT*4{break}
 }
 cut(out)
}

fn unescape(s:&str)->String{s.replace("&lt;","<").replace("&gt;",">").replace("&quot;","\"").replace("&apos;","'").replace("&amp;","&")}

pub fn docx(bytes:&[u8])->Result<String,String>{
 let mut archive=zip::ZipArchive::new(std::io::Cursor::new(bytes)).map_err(|e|e.to_string())?;
 let mut xml=String::new();
 archive.by_name("word/document.xml").map_err(|e|e.to_string())?.take(16*1024*1024).read_to_string(&mut xml).map_err(|e|e.to_string())?;
 Ok(docx_text(&xml))
}

/// Old Word files keep their text as plain 8-bit or UTF-16 runs inside the file. The longest run of readable text is taken as the body.
pub fn doc(bytes:&[u8])->String{
 let readable=|c:u32|c==9||c==10||c==13||(0x20..0x7F).contains(&c)||(0xA0..0x250).contains(&c)||c==0x2018||c==0x2019||c==0x201C||c==0x201D||c==0x2013||c==0x2014||c==0x2022;
 let mut best=String::new();
 // 8-bit runs.
 let mut run=String::new();
 for &b in bytes{if b!=0xFF&&readable(b as u32){run.push(if b==13{'\n'}else{b as char})}else{if run.len()>best.len(){best=run.clone()}run.clear()}}
 if run.len()>best.len(){best=run}
 // UTF-16 runs at both byte offsets.
 for start in 0..2{
  let mut run=String::new();
  for c in bytes[start..].chunks_exact(2){
   let u=u16::from_le_bytes([c[0],c[1]]) as u32;
   if readable(u){run.push(if u==13{'\n'}else{char::from_u32(u).unwrap_or(' ')})}else{if run.len()>best.len(){best=run.clone()}run.clear()}
  }
  if run.len()>best.len(){best=run}
 }
 // A short run is more likely a style or font name than the body text.
 if best.trim().len()<20{String::new()}else{cut(best)}
}

#[cfg(test)]
mod tests{
 use super::*;
 #[test] fn reads_docx_paragraphs(){
  let xml=r#"<w:document><w:body><w:p><w:r><w:t>Bouwbesluit</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">Artikel 1 &amp; 2</w:t></w:r></w:p></w:body></w:document>"#;
  assert_eq!(docx_text(xml),"Bouwbesluit\nArtikel 1 & 2");
 }
 #[test] fn reads_utf8_and_utf16(){
  assert_eq!(plain("één\r\ntwee".as_bytes()),"één\ntwee");
  let mut b=vec![0xFF,0xFE];for u in "tekst".encode_utf16(){b.extend(u.to_le_bytes())}
  assert_eq!(plain(&b),"tekst");
 }
 #[test] fn finds_doc_body(){
  let mut b=vec![0u8;40];b.extend(b"Arial");b.extend([0u8;10]);for u in "Dit is de hoofdtekst van het document.".encode_utf16(){b.extend(u.to_le_bytes())}b.extend([0u8;10]);
  assert_eq!(doc(&b),"Dit is de hoofdtekst van het document.");
 }
}
