use serde::{Serialize,Deserialize};
use sha2::{Sha256,Digest};
use std::{fs,path::{Path,PathBuf},io::{Read,Write}};
#[derive(Serialize,Deserialize,Clone)]
pub struct Entry {id:String,name:String,category:String,material:String,status:String,version:u32,#[serde(default,skip_serializing_if="Option::is_none")] preview:Option<String>,#[serde(skip_serializing_if="Option::is_none")] obj:Option<String>,#[serde(skip_serializing_if="Option::is_none")] rhino:Option<String>}
fn hash(p:&Path)->Result<String,String>{let mut f=fs::File::open(p).map_err(err)?;let mut h=Sha256::new();let mut b=[0;65536];loop{let n=f.read(&mut b).map_err(err)?;if n==0{break}h.update(&b[..n]);}Ok(format!("{:x}",h.finalize()))}
fn err(e:impl std::fmt::Display)->String{e.to_string()}
fn root(folder:&str)->Result<PathBuf,String>{let p=PathBuf::from(folder);if !p.is_absolute(){return Err("Select an absolute library folder".into())}p.canonicalize().map_err(err)}
fn read_entry(p:&Path)->Result<Entry,String>{let mut e:Entry=serde_json::from_slice(&fs::read(p.join("metadata.json")).map_err(err)?).map_err(err)?;let id=p.file_name().and_then(|n|n.to_str()).ok_or("Invalid folder")?;if e.id!=id||!id.starts_with("local-")||id.len()!=70||!id[6..].bytes().all(|b|b.is_ascii_hexdigit()){return Err("Invalid asset identifier".into())}e.obj=if p.join("model.obj").is_file(){Some(format!("{id}/model.obj"))}else{None};e.rhino=if p.join("model.3dm").is_file(){Some(format!("{id}/model.3dm"))}else{None};e.preview=if p.join("preview.png").is_file(){Some(format!("{id}/preview.png"))}else{None};Ok(e)}
#[tauri::command]
pub fn scan_library(folder:String)->Result<Vec<Entry>,String>{let p=root(&folder)?;let mut out=vec![];for item in fs::read_dir(p).map_err(err)?{let item=item.map_err(err)?;if item.file_type().map_err(err)?.is_dir()&&item.path().join("metadata.json").is_file(){out.push(read_entry(&item.path())?)}}out.sort_by(|a,b|a.name.cmp(&b.name));Ok(out)}
#[tauri::command]
pub fn import_model(folder:String,source:String)->Result<Entry,String>{let root=root(&folder)?;let src=PathBuf::from(source);let ext=src.extension().and_then(|x|x.to_str()).unwrap_or("").to_ascii_lowercase();if ext!="obj"&&ext!="3dm"{return Err("Only OBJ and 3DM are supported".into())}if !src.is_file(){return Err("Select a model file".into())}let id=format!("local-{}",hash(&src)?);let dir=root.join(&id);if dir.exists(){return Err("Identical file already imported".into())}fs::create_dir(&dir).map_err(err)?;let result=(||{fs::copy(&src,dir.join(format!("model.{ext}"))).map_err(err)?;let entry=Entry{id:id.clone(),name:src.file_stem().unwrap_or_default().to_string_lossy().into_owned(),category:"Imported".into(),material:"Unspecified".into(),status:"imported".into(),version:1,preview:None,obj:None,rhino:None};let mut f=fs::File::create(dir.join("metadata.json")).map_err(err)?;f.write_all(&serde_json::to_vec_pretty(&entry).map_err(err)?).map_err(err)?;read_entry(&dir)})();if result.is_err(){let _=fs::remove_dir_all(&dir);}result}
#[tauri::command]
pub fn read_model(folder:String,relative:String)->Result<Vec<u8>,String>{let root=root(&folder)?;let p=root.join(relative).canonicalize().map_err(err)?;if !p.starts_with(&root)||!p.is_file(){return Err("File outside library".into())}if !matches!(p.extension().and_then(|x|x.to_str()),Some("obj"|"3dm"|"png")){return Err("Unsupported file".into())}if fs::metadata(&p).map_err(err)?.len()>50*1024*1024{return Err("Model exceeds 50 MB preview/export limit".into())}fs::read(p).map_err(err)}
#[tauri::command]
pub fn edit_metadata(folder:String,id:String,name:String,category:String,material:String)->Result<Entry,String>{let root=root(&folder)?;if !id.starts_with("local-")||id.len()!=70||!id[6..].bytes().all(|b|b.is_ascii_hexdigit()){return Err("Invalid identifier".into())}let dir=root.join(id).canonicalize().map_err(err)?;if !dir.starts_with(&root){return Err("Invalid asset folder".into())}let mut e=read_entry(&dir)?;if name.trim().is_empty(){return Err("Name required".into())}e.name=name;e.category=category;e.material=material;e.version+=1;fs::write(dir.join("metadata.json"),serde_json::to_vec_pretty(&e).map_err(err)?).map_err(err)?;Ok(e)}

#[tauri::command]
pub fn save_preview(folder:String,id:String,png:Vec<u8>)->Result<(),String>{
 let root=root(&folder)?;if !id.starts_with("local-")||id.len()!=70||!id[6..].bytes().all(|b|b.is_ascii_hexdigit()){return Err("Invalid identifier".into())}
 let dir=root.join(id).canonicalize().map_err(err)?;if !dir.starts_with(&root){return Err("Invalid folder".into())}
 read_entry(&dir)?;if png.len()>20*1024*1024||!png.starts_with(b"\x89PNG\r\n\x1a\n"){return Err("Invalid PNG".into())}
 let path=dir.join("preview.png");if path.exists(){return Err("Preview already exists; remove it manually to regenerate".into())}
 let mut file=fs::OpenOptions::new().write(true).create_new(true).open(path).map_err(err)?;file.write_all(&png).map_err(err)
}
