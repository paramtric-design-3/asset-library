use std::path::Path;

/// Encodes RGBA pixels as PNG.
fn encode_png(width:u32,height:u32,rgba:&[u8])->Result<Vec<u8>,String>{
 let mut out=Vec::new();
 {
  let mut encoder=png::Encoder::new(&mut out,width,height);
  encoder.set_color(png::ColorType::Rgba);encoder.set_depth(png::BitDepth::Eight);
  let mut writer=encoder.write_header().map_err(|e|e.to_string())?;
  writer.write_image_data(rgba).map_err(|e|e.to_string())?;
 }
 Ok(out)
}

/// The thumbnail Windows shows in Explorer, drawn by the program that owns the file type (Office, AutoCAD, DWG TrueView).
#[cfg(windows)]
pub fn shell_thumbnail(path:&Path,size:i32)->Result<Vec<u8>,String>{
 use windows::core::HSTRING;
 use windows::Win32::Foundation::SIZE;
 use windows::Win32::Graphics::Gdi::{DeleteObject,GetDC,GetDIBits,GetObjectW,ReleaseDC,BITMAP,BITMAPINFO,BITMAPINFOHEADER,BI_RGB,DIB_RGB_COLORS,HGDIOBJ};
 use windows::Win32::System::Com::{CoInitializeEx,COINIT_MULTITHREADED};
 use windows::Win32::UI::Shell::{IShellItemImageFactory,SHCreateItemFromParsingName,SIIGBF_BIGGERSIZEOK,SIIGBF_THUMBNAILONLY};
 unsafe{
  let _=CoInitializeEx(None,COINIT_MULTITHREADED);
  let factory:IShellItemImageFactory=SHCreateItemFromParsingName(&HSTRING::from(path.as_os_str()),None).map_err(|e|e.to_string())?;
  let bitmap=factory.GetImage(SIZE{cx:size,cy:size},SIIGBF_THUMBNAILONLY|SIIGBF_BIGGERSIZEOK).map_err(|e|e.to_string())?;
  let object=HGDIOBJ(bitmap.0);
  let mut info=BITMAP::default();
  if GetObjectW(object,std::mem::size_of::<BITMAP>() as i32,Some(&mut info as *mut BITMAP as *mut _))==0{let _=DeleteObject(object);return Err("Thumbnail unreadable".into())}
  let (width,height)=(info.bmWidth,info.bmHeight.abs());
  let mut header=BITMAPINFO{bmiHeader:BITMAPINFOHEADER{biSize:std::mem::size_of::<BITMAPINFOHEADER>() as u32,biWidth:width,biHeight:-height,biPlanes:1,biBitCount:32,biCompression:BI_RGB.0,..Default::default()},..Default::default()};
  let mut pixels=vec![0u8;(width*height*4) as usize];
  let dc=GetDC(None);
  let lines=GetDIBits(dc,bitmap,0,height as u32,Some(pixels.as_mut_ptr() as *mut _),&mut header,DIB_RGB_COLORS);
  ReleaseDC(None,dc);
  let _=DeleteObject(object);
  if lines==0{return Err("Thumbnail unreadable".into())}
  // BGRA to RGBA; a bitmap without any alpha is opaque.
  let opaque=pixels.chunks(4).all(|p|p[3]==0);
  for p in pixels.chunks_mut(4){p.swap(0,2);if opaque{p[3]=255}}
  encode_png(width as u32,height as u32,&pixels)
 }
}

#[cfg(not(windows))]
pub fn shell_thumbnail(_path:&Path,_size:i32)->Result<Vec<u8>,String>{Err("Thumbnails need Windows".into())}

/// The preview image AutoCAD stores in the header of a DWG file, as PNG or BMP bytes.
pub fn dwg_preview(bytes:&[u8])->Option<Vec<u8>>{
 let read32=|at:usize|bytes.get(at..at+4).map(|b|u32::from_le_bytes([b[0],b[1],b[2],b[3]]) as usize);
 if !bytes.starts_with(b"AC10"){return None}
 let start=read32(0x0D)?;
 // A 16-byte sentinel, the overall size, then a count of entries of 9 bytes each: code, start, size.
 let count=*bytes.get(start+20)? as usize;
 let mut bmp=None;
 for i in 0..count{
  let at=start+21+i*9;
  let (code,from,size)=(*bytes.get(at)?,read32(at+1)?,read32(at+5)?);
  let data=bytes.get(from..from.checked_add(size)?)?;
  match code{
   6 if data.starts_with(b"\x89PNG")=>return Some(data.to_vec()),
   2 if data.len()>40=>bmp=Some(data),
   _=>{}
  }
 }
 // A BMP entry is a DIB without its file header; add one so the browser can read it.
 let dib=bmp?;
 let header_size=u32::from_le_bytes(dib[0..4].try_into().ok()?) as usize;
 let bits=u16::from_le_bytes(dib[14..16].try_into().ok()?) as usize;
 let colours=u32::from_le_bytes(dib[32..36].try_into().ok()?) as usize;
 let palette=if bits<=8{(if colours==0{1<<bits}else{colours})*4}else{0};
 let offset=14+header_size+palette;
 let mut out=Vec::with_capacity(14+dib.len());
 out.extend_from_slice(b"BM");out.extend_from_slice(&((14+dib.len()) as u32).to_le_bytes());out.extend_from_slice(&[0;4]);out.extend_from_slice(&(offset as u32).to_le_bytes());out.extend_from_slice(dib);
 Some(out)
}

#[cfg(test)]
mod tests{
 use super::dwg_preview;
 /// Builds the start of a DWG with one preview entry, as AutoCAD writes it.
 fn drawing(code:u8,image:&[u8])->Vec<u8>{
  let mut d=b"AC1032".to_vec();d.resize(0x0D,0);
  let start=0x20u32;d.extend_from_slice(&start.to_le_bytes());d.resize(start as usize,0);
  d.extend_from_slice(&[0x1F,0x25,0x6D,0x07,0xD4,0x36,0x28,0x28,0x9D,0x57,0xCA,0x3F,0x9D,0x44,0x10,0x2B]);
  d.extend_from_slice(&0u32.to_le_bytes());d.push(1);
  let from=d.len() as u32+9;d.push(code);d.extend_from_slice(&from.to_le_bytes());d.extend_from_slice(&(image.len() as u32).to_le_bytes());
  d.extend_from_slice(image);d
 }
 #[test]
 fn reads_png_preview(){
  let png=b"\x89PNG\r\n\x1a\nrest";
  assert_eq!(dwg_preview(&drawing(6,png)).unwrap(),png.to_vec());
 }
 #[test]
 fn adds_file_header_to_bmp_preview(){
  let mut dib=vec![0u8;40+16];dib[0]=40;dib[14]=24;
  let out=dwg_preview(&drawing(2,&dib)).unwrap();
  assert!(out.starts_with(b"BM"));assert_eq!(u32::from_le_bytes(out[10..14].try_into().unwrap()),54);
 }
 #[test]
 fn ignores_other_files(){assert!(dwg_preview(b"%PDF-1.4").is_none())}
}
