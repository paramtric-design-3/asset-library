use serde::Serialize;
use std::{fs,path::{Path,PathBuf}};
#[derive(Serialize)]
pub struct Texture {name:String,relative:String,category:String,bytes:u64}
fn supported(p:&Path)->bool{matches!(p.extension().and_then(|e|e.to_str()).map(|e|e.to_ascii_lowercase()).as_deref(),Some("jpg"|"jpeg"|"png"|"webp"|"bmp"|"svg"))}
fn root(folder:&str)->Result<PathBuf,String>{let p=PathBuf::from(folder);if !p.is_absolute(){return Err("Select an absolute texture folder".into())}let p=p.canonicalize().map_err(|e|e.to_string())?;if !p.is_dir(){return Err("Texture folder unavailable".into())}Ok(p)}
/// The category of a picture: the first folder under the library folder, as in Materialen\Hout\…; a picture in the library folder itself is Overig.
fn category_of(rel:&Path)->String{let mut parts=rel.components();let first=parts.next();if parts.next().is_none(){return "Overig".into()}first.map(|c|c.as_os_str().to_string_lossy().into_owned()).unwrap_or_else(||"Overig".into())}
#[tauri::command]
pub fn scan_textures(folder:String,exclude:Option<Vec<String>>)->Result<Vec<Texture>,String>{
 let exclude=exclude.unwrap_or_default();
 let base=root(&folder)?;let mut stack=vec![base.clone()];let mut rows=vec![];
 while let Some(dir)=stack.pop(){for item in fs::read_dir(dir).map_err(|e|e.to_string())?{let item=item.map_err(|e|e.to_string())?;let ty=item.file_type().map_err(|e|e.to_string())?;let p=item.path();if ty.is_symlink(){continue}if ty.is_dir(){if !crate::sources::excluded(&base,&p,&exclude){stack.push(p)}continue}if !ty.is_file()||!supported(&p){continue}let rel=p.strip_prefix(&base).map_err(|e|e.to_string())?;let category=category_of(rel);rows.push(Texture{name:p.file_stem().unwrap_or_default().to_string_lossy().into_owned(),relative:rel.to_string_lossy().into_owned(),category,bytes:item.metadata().map_err(|e|e.to_string())?.len()});}}
 rows.sort_by(|a,b|a.relative.to_lowercase().cmp(&b.relative.to_lowercase()));Ok(rows)
}
fn texture_path(folder:&str,relative:&str)->Result<PathBuf,String>{let base=root(folder)?;let p=base.join(relative).canonicalize().map_err(|e|e.to_string())?;if !p.starts_with(&base)||!p.is_file()||!supported(&p){return Err("Invalid texture path".into())}if fs::metadata(&p).map_err(|e|e.to_string())?.len()>40*1024*1024{return Err("Texture exceeds 40 MB preview limit".into())}Ok(p)}
/// The whole picture, for the detail view. Read off the main thread and sent as raw bytes, not as a JSON list of numbers.
#[tauri::command]
pub async fn read_texture(folder:String,relative:String)->Result<tauri::ipc::Response,String>{
 tauri::async_runtime::spawn_blocking(move||{let p=texture_path(&folder,&relative)?;fs::read(p).map(tauri::ipc::Response::new).map_err(|e|e.to_string())}).await.map_err(|e|e.to_string())?
}
/// A small picture for a tile: the Windows thumbnail (512 px, cached by Windows) for large files, otherwise the file itself.
/// Large textures were sent whole to every tile, which kept the app busy and made Windows mark it as not responding.
#[tauri::command]
pub async fn texture_thumbnail(folder:String,relative:String)->Result<tauri::ipc::Response,String>{
 tauri::async_runtime::spawn_blocking(move||{
  let p=texture_path(&folder,&relative)?;
  let small=fs::metadata(&p).map(|m|m.len()<=512*1024).unwrap_or(false);
  let svg=p.extension().and_then(|e|e.to_str()).is_some_and(|e|e.eq_ignore_ascii_case("svg"));
  if !small&&!svg{if let Ok(png)=crate::thumbnails::shell_thumbnail(&p,512){return Ok(tauri::ipc::Response::new(png))}}
  fs::read(p).map(tauri::ipc::Response::new).map_err(|e|e.to_string())
 }).await.map_err(|e|e.to_string())?
}
/// Opslaan als: copies the picture to a place the person chose in the save dialog. No size limit, unlike the preview.
#[tauri::command]
pub async fn save_texture_as(folder:String,relative:String,target:String)->Result<(),String>{
 tauri::async_runtime::spawn_blocking(move||{
  let base=root(&folder)?;let p=base.join(&relative).canonicalize().map_err(|e|e.to_string())?;
  if !p.starts_with(&base)||!p.is_file()||!supported(&p){return Err("Invalid texture path".into())}
  let target=PathBuf::from(target);if !target.is_absolute(){return Err("Kies een volledige doelmap".into())}
  if target.canonicalize().ok().as_deref()==Some(p.as_path()){return Ok(())}
  fs::copy(&p,&target).map(|_|()).map_err(|e|e.to_string())
 }).await.map_err(|e|e.to_string())?
}

#[cfg(test)]
mod tests{
 use super::*;
 #[test]
 fn category_is_first_folder(){
  assert_eq!(category_of(Path::new("eiken.jpg")),"Overig");
  assert_eq!(category_of(Path::new("Hout/eiken.jpg")),"Hout");
  assert_eq!(category_of(Path::new("Hout/Eiken gerookt/Eiken gerookt_Color.jpg")),"Hout");
 }
}
