//! EPUB books: the cover image for a tile, and the chapters in reading order for the built-in reader.
//! The XML is read with a small tag scanner; books are plain zip files with an OPF package file.

use std::io::Read;
use serde::Serialize;

type Book=zip::ZipArchive<std::io::Cursor<Vec<u8>>>;

pub fn open(bytes:Vec<u8>)->Result<Book,String>{zip::ZipArchive::new(std::io::Cursor::new(bytes)).map_err(|e|e.to_string())}

fn read(book:&mut Book,name:&str)->Option<Vec<u8>>{
 let mut out=Vec::new();
 book.by_name(name).ok()?.take(64*1024*1024).read_to_end(&mut out).ok()?;
 Some(out)
}
fn read_text(book:&mut Book,name:&str)->Option<String>{read(book,name).map(|b|String::from_utf8_lossy(&b).into_owned())}

/// Every start tag with the given local name (prefix ignored), as the text between < and >.
fn tags<'a>(xml:&'a str,name:&str)->Vec<&'a str>{
 let mut out=Vec::new();let mut rest=xml;
 while let Some(i)=rest.find('<'){
  let Some(j)=rest[i..].find('>') else{break};
  let tag=&rest[i+1..i+j];rest=&rest[i+j+1..];
  if tag.starts_with('/')||tag.starts_with('!')||tag.starts_with('?'){continue}
  let local=tag.split(|c:char|c.is_whitespace()||c=='/').next().unwrap_or("");
  let local=local.rsplit(':').next().unwrap_or(local);
  if local.eq_ignore_ascii_case(name){out.push(tag)}
 }
 out
}

/// The value of an attribute in a tag, with either quote style.
fn attr(tag:&str,name:&str)->Option<String>{
 let mut search=tag;
 while let Some(i)=search.find(name){
  let before=search[..i].chars().last();
  let after=&search[i+name.len()..];
  let after=after.trim_start();
  if matches!(before,Some(c) if c.is_whitespace()||c==':')&&after.starts_with('='){
   let value=after[1..].trim_start();
   let quote=value.chars().next()?;
   if quote=='"'||quote=='\''{let end=value[1..].find(quote)?;return Some(unescape(&value[1..1+end]))}
  }
  search=&search[i+name.len()..];
 }
 None
}

fn unescape(s:&str)->String{s.replace("&lt;","<").replace("&gt;",">").replace("&quot;","\"").replace("&apos;","'").replace("&amp;","&")}

fn percent_decode(s:&str)->String{
 let b=s.as_bytes();let mut out=Vec::new();let mut i=0;
 while i<b.len(){
  if b[i]==b'%'&&i+2<b.len(){if let Ok(v)=u8::from_str_radix(&s[i+1..i+3],16){out.push(v);i+=3;continue}}
  out.push(b[i]);i+=1;
 }
 String::from_utf8_lossy(&out).into_owned()
}

/// A path inside the book, relative to the folder of `base`, with ./ and ../ resolved and any #fragment dropped.
fn resolve(base:&str,href:&str)->String{
 let href=percent_decode(href.split('#').next().unwrap_or(""));
 let mut parts:Vec<&str>=base.split('/').collect();parts.pop();
 for part in href.split('/'){match part{""|"."=>{},".."=>{parts.pop();},p=>parts.push(p)}}
 parts.join("/")
}

struct Package{dir_file:String,xml:String}

fn package(book:&mut Book)->Result<Package,String>{
 let container=read_text(book,"META-INF/container.xml").ok_or("Geen EPUB-container")?;
 let path=tags(&container,"rootfile").first().and_then(|t|attr(t,"full-path")).ok_or("Geen OPF-bestand")?;
 let xml=read_text(book,&path).ok_or("OPF-bestand ontbreekt")?;
 Ok(Package{dir_file:path,xml})
}

/// Manifest items as (id, path in the book, media type, properties).
fn manifest(p:&Package)->Vec<(String,String,String,String)>{
 tags(&p.xml,"item").into_iter().filter_map(|t|Some((attr(t,"id")?,resolve(&p.dir_file,&attr(t,"href")?),attr(t,"media-type").unwrap_or_default(),attr(t,"properties").unwrap_or_default()))).collect()
}

/// The cover image: the EPUB 3 cover-image item, else the item named by the cover meta tag, else an image called cover.
pub fn cover(bytes:Vec<u8>)->Result<Vec<u8>,String>{
 let mut book=open(bytes)?;let p=package(&mut book)?;let items=manifest(&p);
 let meta=tags(&p.xml,"meta").into_iter().find(|t|attr(t,"name").as_deref()==Some("cover")).and_then(|t|attr(t,"content"));
 let found=items.iter().find(|i|i.3.split_whitespace().any(|w|w=="cover-image"))
  .or_else(||meta.as_ref().and_then(|id|items.iter().find(|i|&i.0==id&&i.2.starts_with("image/"))))
  .or_else(||items.iter().find(|i|i.2.starts_with("image/")&&(i.0.to_lowercase().contains("cover")||i.1.to_lowercase().contains("cover"))))
  .ok_or("Geen omslag")?;
 read(&mut book,&found.1).ok_or_else(||"Omslag ontbreekt".to_string())
}

#[derive(Serialize)]
pub struct Chapter{pub title:String,pub html:String}
#[derive(Serialize)]
pub struct Contents{pub title:String,pub chapters:Vec<Chapter>}

/// Chapter titles from the EPUB 3 navigation document or the EPUB 2 NCX, by path in the book.
fn titles(book:&mut Book,p:&Package,items:&[(String,String,String,String)])->Vec<(String,String)>{
 let mut out=Vec::new();
 if let Some(nav)=items.iter().find(|i|i.3.split_whitespace().any(|w|w=="nav")){
  if let Some(xml)=read_text(book,&nav.1){
   let mut rest=xml.as_str();
   while let Some(i)=rest.find("<a "){
    let Some(j)=rest[i..].find('>') else{break};
    let tag=&rest[i+1..i+j];let after=&rest[i+j+1..];
    let end=after.find("</a>").unwrap_or(after.len());
    if let Some(href)=attr(tag,"href"){out.push((resolve(&nav.1,&href),strip_tags(&after[..end])))}
    rest=&after[end..];
   }
  }
 }
 if out.is_empty(){
  let spine=tags(&p.xml,"spine").first().and_then(|t|attr(t,"toc"));
  if let Some(ncx)=spine.and_then(|id|items.iter().find(|i|i.0==id)).or_else(||items.iter().find(|i|i.2=="application/x-dtbncx+xml")){
   if let Some(xml)=read_text(book,&ncx.1){
    for point in xml.split("<navPoint").skip(1){
     let label=point.find("<text>").and_then(|a|point[a+6..].find("</text>").map(|b|strip_tags(&point[a+6..a+6+b])));
     let src=tags(point,"content").first().and_then(|t|attr(t,"src"));
     if let (Some(label),Some(src))=(label,src){out.push((resolve(&ncx.1,&src),label))}
    }
   }
  }
 }
 out
}

fn strip_tags(s:&str)->String{
 let mut out=String::new();let mut inside=false;
 for c in s.chars(){match c{'<'=>inside=true,'>'=>inside=false,c if !inside=>out.push(c),_=>{}}}
 unescape(out.split_whitespace().collect::<Vec<_>>().join(" ").as_str())
}

/// Removes whole elements such as script and style, start to end tag, case-insensitively.
fn drop_elements(html:&str,name:&str)->String{
 let lower=html.to_ascii_lowercase();let open=format!("<{name}");let close=format!("</{name}>");
 let mut out=String::new();let mut at=0;
 while let Some(i)=lower[at..].find(&open).map(|i|i+at){
  out.push_str(&html[at..i]);
  at=match lower[i..].find(&close){Some(j)=>i+j+close.len(),None=>html.len()};
 }
 out.push_str(&html[at..]);out
}

fn mime(path:&str)->&'static str{
 match path.rsplit('.').next().unwrap_or("").to_ascii_lowercase().as_str(){"png"=>"image/png","gif"=>"image/gif","svg"=>"image/svg+xml","webp"=>"image/webp",_=>"image/jpeg"}
}

fn base64(bytes:&[u8])->String{
 const T:&[u8;64]=b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
 let mut out=String::with_capacity(bytes.len()*4/3+4);
 for c in bytes.chunks(3){
  let n=(c[0] as u32)<<16|(*c.get(1).unwrap_or(&0) as u32)<<8|*c.get(2).unwrap_or(&0) as u32;
  out.push(T[(n>>18&63) as usize] as char);out.push(T[(n>>12&63) as usize] as char);
  out.push(if c.len()>1{T[(n>>6&63) as usize] as char}else{'='});out.push(if c.len()>2{T[(n&63) as usize] as char}else{'='});
 }
 out
}

/// The body of a chapter without scripts, styles, event handlers or links, and with its images inlined.
fn clean_chapter(book:&mut Book,path:&str,xhtml:&str)->String{
 let lower=xhtml.to_ascii_lowercase();
 let body=match lower.find("<body"){Some(i)=>{let start=i+lower[i..].find('>').map(|j|j+1).unwrap_or(0);let end=lower.rfind("</body>").unwrap_or(xhtml.len());&xhtml[start..end.max(start)]},None=>xhtml};
 let mut html=body.to_string();
 for name in ["script","style","iframe","object","embed","form"]{html=drop_elements(&html,name)}
 // Attributes that run code or leave the book are renamed so they do nothing.
 let mut out=String::new();let mut rest=html.as_str();
 while let Some(i)=rest.find('<'){
  out.push_str(&rest[..i]);
  let Some(j)=rest[i..].find('>') else{out.push_str(&rest[i..]);rest="";break};
  let tag=&rest[i..i+j+1];rest=&rest[i+j+1..];
  let mut tag=tag.to_string();
  for word in [" on"," href="," xlink:href="," src="," srcset="," style="]{
   let mut search=0;
   while let Some(k)=tag.to_ascii_lowercase()[search..].find(word).map(|k|k+search){
    let lowered=tag.to_ascii_lowercase();let name_start=k+1;
    let is_image=lowered.starts_with("<img")||lowered.starts_with("<image");
    if (word==" src="||word==" xlink:href=")&&is_image{
     let attr_name=&word[1..word.len()-1];
     if let Some(src)=attr(&tag,attr_name){
      let target=resolve(path,&src);
      let data=read(book,&target).map(|b|format!("data:{};base64,{}",mime(&target),base64(&b))).unwrap_or_default();
      let quote_at=tag[k+word.len()..].find(|c|c=='"'||c=='\'').map(|q|q+k+word.len());
      if let Some(q)=quote_at{let qc=tag.as_bytes()[q] as char;if let Some(e)=tag[q+1..].find(qc){
       let replaced=format!("{}src=\"{}\"{}",&tag[..name_start],data,&tag[q+1+e+1..]);tag=replaced;
      }}
     }
     search=k+1;continue;
    }
    tag.insert_str(name_start,"data-x-");search=name_start+7+word.len();
   }
  }
  out.push_str(&tag);
 }
 out.push_str(rest);
 out
}

/// The book in reading order: one chapter per spine item, titled from the table of contents.
pub fn contents(bytes:Vec<u8>)->Result<Contents,String>{
 let mut book=open(bytes)?;let p=package(&mut book)?;let items=manifest(&p);
 let title=p.xml.find("<dc:title").and_then(|i|p.xml[i..].find('>').map(|j|i+j+1)).and_then(|s|p.xml[s..].find("</dc:title>").map(|e|strip_tags(&p.xml[s..s+e]))).unwrap_or_default();
 let names=titles(&mut book,&p,&items);
 let mut chapters=Vec::new();
 for itemref in tags(&p.xml,"itemref"){
  let Some(id)=attr(itemref,"idref") else{continue};
  let Some(item)=items.iter().find(|i|i.0==id) else{continue};
  let Some(xhtml)=read_text(&mut book,&item.1) else{continue};
  let html=clean_chapter(&mut book,&item.1,&xhtml);
  let title=names.iter().find(|(path,_)|path==&item.1).map(|(_,t)|t.clone()).unwrap_or_else(||format!("Deel {}",chapters.len()+1));
  chapters.push(Chapter{title,html});
 }
 if chapters.is_empty(){return Err("Geen hoofdstukken gevonden".into())}
 Ok(Contents{title,chapters})
}

#[cfg(test)]
mod tests{
 use super::*;
 use std::io::Write;
 fn book()->Vec<u8>{
  let mut w=zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
  let o=zip::write::SimpleFileOptions::default();
  let mut put=|name:&str,data:&[u8]|{w.start_file(name,o).unwrap();w.write_all(data).unwrap()};
  put("META-INF/container.xml",br#"<container><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>"#);
  put("OEBPS/content.opf",br#"<package><metadata><dc:title>Bouwen met hout</dc:title><meta name="cover" content="img"/></metadata><manifest><item id="img" href="images/omslag.jpg" media-type="image/jpeg"/><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="c1" href="text/een%20.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/></spine></package>"#);
  put("OEBPS/nav.xhtml",br#"<html><body><nav><ol><li><a href="text/een%20.xhtml">Hoofdstuk <b>1</b></a></li></ol></nav></body></html>"#);
  put("OEBPS/text/een .xhtml",br#"<html><head><style>p{color:red}</style></head><body onload="x()"><p style="color:red">Eiken, 40 mm</p><script>alert(1)</script><a href="http://x">link</a><img src="../images/omslag.jpg"/></body></html>"#);
  put("OEBPS/images/omslag.jpg",b"JPG");
  drop(put);
  w.finish().unwrap().into_inner()
 }
 #[test] fn finds_cover(){assert_eq!(cover(book()).unwrap(),b"JPG")}
 #[test] fn reads_chapters_safely(){
  let c=contents(book()).unwrap();
  assert_eq!(c.title,"Bouwen met hout");assert_eq!(c.chapters[0].title,"Hoofdstuk 1");
  let h=&c.chapters[0].html;
  assert!(h.contains("Eiken, 40 mm"));assert!(!h.contains("<script"));assert!(!h.contains(" href="));assert!(!h.contains(" style="));
  assert!(h.contains("src=\"data:image/jpeg;base64,SlBH\""),"{h}");
 }
}
