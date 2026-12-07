use serde::Serialize;
use std::{fs,path::PathBuf,process::Command};

/// A file in a Templates or Resources folder.
#[derive(Serialize)]
pub struct LibraryFile {name:String,relative:String,folder:String,extension:String,bytes:u64}

pub(crate) fn root(folder:&str)->Result<PathBuf,String>{
 let p=PathBuf::from(folder);if !p.is_absolute(){return Err("Select an absolute folder".into())}
 let p=p.canonicalize().map_err(|e|e.to_string())?;if !p.is_dir(){return Err("Folder unavailable".into())}Ok(p)
}
/// Sync and system files that are never useful in the library.
pub(crate) fn hidden(name:&str)->bool{
 let lower=name.to_ascii_lowercase();
 name.starts_with('.')||name.starts_with("~$")||matches!(lower.as_str(),"desktop.ini"|"thumbs.db")||lower.ends_with(".tmp")
}
const LIMIT:usize=20000;

/// Lists every file in a folder and its subfolders, skipping direct subfolders assigned to another library.
#[tauri::command]
pub async fn scan_files(folder:String,exclude:Option<Vec<String>>)->Result<Vec<LibraryFile>,String>{
 tauri::async_runtime::spawn_blocking(move||{
  let base=root(&folder)?;let exclude=exclude.unwrap_or_default();
  let mut stack=vec![base.clone()];let mut rows=vec![];
  while let Some(dir)=stack.pop(){
   for item in fs::read_dir(&dir).map_err(|e|e.to_string())?{
    let item=item.map_err(|e|e.to_string())?;let ty=item.file_type().map_err(|e|e.to_string())?;let p=item.path();
    let name=item.file_name().to_string_lossy().into_owned();
    if ty.is_symlink()||hidden(&name){continue}
    if ty.is_dir(){if !crate::sources::excluded(&base,&p,&exclude){stack.push(p)}continue}
    if !ty.is_file(){continue}
    let relative=p.strip_prefix(&base).map_err(|e|e.to_string())?;
    rows.push(LibraryFile{
     name:p.file_stem().unwrap_or_default().to_string_lossy().into_owned(),
     folder:relative.parent().map(|f|f.to_string_lossy().into_owned()).unwrap_or_default(),
     relative:relative.to_string_lossy().into_owned(),
     extension:p.extension().map(|e|e.to_string_lossy().to_ascii_uppercase()).unwrap_or_default(),
     bytes:item.metadata().map_err(|e|e.to_string())?.len(),
    });
    if rows.len()>=LIMIT{break}
   }
   if rows.len()>=LIMIT{break}
  }
  rows.sort_by(|a,b|a.relative.to_lowercase().cmp(&b.relative.to_lowercase()));Ok(rows)
 }).await.map_err(|e|e.to_string())?
}

pub(crate) fn inside(folder:&str,relative:&str)->Result<PathBuf,String>{
 let base=root(folder)?;let p=base.join(relative).canonicalize().map_err(|e|e.to_string())?;
 if !p.starts_with(&base)||!p.is_file(){return Err("File outside the library".into())}Ok(p)
}
fn launch(cmd:&mut Command)->Result<(),String>{cmd.spawn().map(|_|()).map_err(|e|e.to_string())}

/// Opens a library file with its default program.
#[tauri::command]
pub fn open_file(folder:String,relative:String)->Result<(),String>{
 let p=inside(&folder,&relative)?;
 #[cfg(windows)]return launch(Command::new("explorer").arg(&p));
 #[cfg(target_os="macos")]return launch(Command::new("open").arg(&p));
 #[cfg(all(unix,not(target_os="macos")))]return launch(Command::new("xdg-open").arg(&p));
}
/// Shows a library file selected in its folder.
#[tauri::command]
pub fn reveal_file(folder:String,relative:String)->Result<(),String>{
 let p=inside(&folder,&relative)?;
 #[cfg(windows)]return launch(Command::new("explorer").arg(format!("/select,{}",p.display())));
 #[cfg(target_os="macos")]return launch(Command::new("open").arg("-R").arg(&p));
 #[cfg(all(unix,not(target_os="macos")))]return launch(Command::new("xdg-open").arg(p.parent().unwrap_or(std::path::Path::new("/"))));
}

#[cfg(test)]
mod tests{
 use super::*;
 #[test]
 fn lists_files_and_skips_hidden_and_excluded(){
  let root=std::env::temp_dir().join(format!("asset-library-files-{}",std::process::id()));
  let _=fs::remove_dir_all(&root);
  for d in ["Bestek","Materialen"]{fs::create_dir_all(root.join(d)).unwrap()}
  for f in ["Bestek/kozijn.docx","Materialen/eiken.jpg","plattegrond.dwt","desktop.ini","~$kozijn.docx"]{fs::write(root.join(f),"x").unwrap()}
  let rows=tauri::async_runtime::block_on(scan_files(root.to_string_lossy().into_owned(),Some(vec!["materialen".into()]))).unwrap();
  let names:Vec<_>=rows.iter().map(|r|(r.name.as_str(),r.extension.as_str(),r.folder.as_str())).collect();
  assert_eq!(names,vec![("kozijn","DOCX","Bestek"),("plattegrond","DWT","")]);
  fs::remove_dir_all(&root).unwrap();
 }
}

/// Reads a PDF from a library folder, so the app can draw its first page as a thumbnail.
#[tauri::command]
pub async fn read_document(folder:String,relative:String)->Result<tauri::ipc::Response,String>{
 tauri::async_runtime::spawn_blocking(move||read_document_bytes(folder,relative).map(tauri::ipc::Response::new)).await.map_err(|e|e.to_string())?
}
fn read_document_bytes(folder:String,relative:String)->Result<Vec<u8>,String>{
 let p=inside(&folder,&relative)?;
 if !p.extension().and_then(|e|e.to_str()).is_some_and(|e|e.eq_ignore_ascii_case("pdf")){return Err("Only PDF files have a preview".into())}
 if std::fs::metadata(&p).map_err(|e|e.to_string())?.len()>80*1024*1024{return Err("PDF exceeds 80 MB preview limit".into())}
 std::fs::read(p).map_err(|e|e.to_string())
}

/// A preview image for a file that is not a picture or a PDF: the preview stored in a DWG,
/// otherwise the thumbnail Windows shows in Explorer. Runs off the main thread.
#[tauri::command]
pub async fn file_thumbnail(folder:String,relative:String)->Result<tauri::ipc::Response,String>{
 tauri::async_runtime::spawn_blocking(move||file_thumbnail_bytes(folder,relative).map(tauri::ipc::Response::new)).await.map_err(|e|e.to_string())?
}
fn file_thumbnail_bytes(folder:String,relative:String)->Result<Vec<u8>,String>{
 let p=inside(&folder,&relative)?;
 let extension=p.extension().and_then(|e|e.to_str()).unwrap_or("").to_ascii_lowercase();
 if extension=="epub"{
  let bytes=std::fs::read(&p).map_err(|e|e.to_string())?;
  return crate::epub::cover(bytes);
 }
 if extension=="dwg"{
  use std::io::Read;
  // The preview sits near the start of the file; 8 MB covers it without reading large drawings whole.
  let mut head=Vec::new();
  std::fs::File::open(&p).map_err(|e|e.to_string())?.take(8*1024*1024).read_to_end(&mut head).map_err(|e|e.to_string())?;
  if let Some(image)=crate::thumbnails::dwg_preview(&head){return Ok(image)}
 }
 crate::thumbnails::shell_thumbnail(&p,512)
}

/// The opening text of a .txt, .docx or .doc file, read inside the folder, for a page preview.
#[tauri::command]
pub async fn file_text(folder:String,relative:String)->Result<String,String>{
 use std::io::Read;
 let p=inside(&folder,&relative)?;
 let extension=p.extension().and_then(|e|e.to_str()).unwrap_or("").to_ascii_lowercase();
 let mut bytes=Vec::new();
 let limit=if extension=="txt"{64*1024}else{40*1024*1024};
 std::fs::File::open(&p).map_err(|e|e.to_string())?.take(limit).read_to_end(&mut bytes).map_err(|e|e.to_string())?;
 let text=match extension.as_str(){
  "docx"=>crate::textpreview::docx(&bytes)?,
  "doc"=>crate::textpreview::doc(&bytes),
  _=>crate::textpreview::plain(&bytes),
 };
 if text.is_empty(){Err("Geen tekst gevonden".into())}else{Ok(text)}
}

/// An EPUB book in reading order, for the built-in reader.
#[tauri::command]
pub async fn epub_book(folder:String,relative:String)->Result<crate::epub::Contents,String>{
 let p=inside(&folder,&relative)?;
 let bytes=std::fs::read(&p).map_err(|e|e.to_string())?;
 if bytes.len()>200*1024*1024{return Err("Boek is te groot".into())}
 crate::epub::contents(bytes)
}
