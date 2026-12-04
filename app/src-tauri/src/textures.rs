use serde::Serialize;
use std::{fs,path::{Path,PathBuf}};
#[derive(Serialize)]
pub struct Texture {name:String,relative:String,category:String,bytes:u64}
fn supported(p:&Path)->bool{matches!(p.extension().and_then(|e|e.to_str()).map(|e|e.to_ascii_lowercase()).as_deref(),Some("jpg"|"jpeg"|"png"|"webp"|"bmp"|"svg"))}
fn root(folder:&str)->Result<PathBuf,String>{let p=PathBuf::from(folder);if !p.is_absolute(){return Err("Select an absolute texture folder".into())}let p=p.canonicalize().map_err(|e|e.to_string())?;if !p.is_dir(){return Err("Texture folder unavailable".into())}Ok(p)}
#[tauri::command]
pub fn scan_textures(folder:String,exclude:Option<Vec<String>>)->Result<Vec<Texture>,String>{
 let exclude=exclude.unwrap_or_default();
 let base=root(&folder)?;let mut stack=vec![base.clone()];let mut rows=vec![];
 while let Some(dir)=stack.pop(){for item in fs::read_dir(dir).map_err(|e|e.to_string())?{let item=item.map_err(|e|e.to_string())?;let ty=item.file_type().map_err(|e|e.to_string())?;let p=item.path();if ty.is_symlink(){continue}if ty.is_dir(){if !crate::sources::excluded(&base,&p,&exclude){stack.push(p)}continue}if !ty.is_file()||!supported(&p){continue}let rel=p.strip_prefix(&base).map_err(|e|e.to_string())?;let category=rel.parent().and_then(|p|p.file_name()).map(|s|s.to_string_lossy().into_owned()).unwrap_or("Unclassified".into());rows.push(Texture{name:p.file_stem().unwrap_or_default().to_string_lossy().into_owned(),relative:rel.to_string_lossy().into_owned(),category,bytes:item.metadata().map_err(|e|e.to_string())?.len()});}}
 rows.sort_by(|a,b|a.relative.to_lowercase().cmp(&b.relative.to_lowercase()));Ok(rows)
}
#[tauri::command]
pub fn read_texture(folder:String,relative:String)->Result<Vec<u8>,String>{let base=root(&folder)?;let p=base.join(relative).canonicalize().map_err(|e|e.to_string())?;if !p.starts_with(&base)||!p.is_file()||!supported(&p){return Err("Invalid texture path".into())}if fs::metadata(&p).map_err(|e|e.to_string())?.len()>40*1024*1024{return Err("Texture exceeds 40 MB preview limit".into())}fs::read(p).map_err(|e|e.to_string())}
