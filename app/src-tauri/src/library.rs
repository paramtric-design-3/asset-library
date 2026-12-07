use serde::{Serialize,Deserialize};
use sha2::{Sha256,Digest};
use std::{fs,path::{Path,PathBuf},io::{Read,Write}};
#[derive(Serialize,Deserialize,Clone)]
pub struct Entry {id:String,name:String,category:String,material:String,status:String,version:u32,#[serde(flatten)] extra:std::collections::BTreeMap<String,serde_json::Value>,#[serde(default,skip_serializing_if="Option::is_none")] preview:Option<String>,#[serde(skip_serializing_if="Option::is_none")] obj:Option<String>,#[serde(skip_serializing_if="Option::is_none")] rhino:Option<String>}
fn hash(p:&Path)->Result<String,String>{let mut f=fs::File::open(p).map_err(err)?;let mut h=Sha256::new();let mut b=[0;65536];loop{let n=f.read(&mut b).map_err(err)?;if n==0{break}h.update(&b[..n]);}Ok(format!("{:x}",h.finalize()))}
fn err(e:impl std::fmt::Display)->String{e.to_string()}
fn root(folder:&str)->Result<PathBuf,String>{let p=PathBuf::from(folder);if !p.is_absolute(){return Err("Select an absolute library folder".into())}p.canonicalize().map_err(err)}
fn valid_id(id:&str)->bool{id.len()==70&&id.starts_with("local-")&&id[6..].bytes().all(|b|b.is_ascii_hexdigit())}
fn readable_name(name:&str,id:&str)->String{let clean:String=name.chars().map(|c|if c.is_ascii_alphanumeric()||c=='-'||c=='_'||c==' ' {c}else{'_'}).take(80).collect();let clean=clean.trim();format!("{} - {}",if clean.is_empty(){"Asset"}else{clean},&id[6..18])}
fn read_entry(p:&Path)->Result<Entry,String>{let mut e:Entry=serde_json::from_slice(&fs::read(p.join("metadata.json")).map_err(err)?).map_err(err)?;let id=p.file_name().and_then(|n|n.to_str()).ok_or("Invalid folder")?;if !valid_id(&e.id)||(e.id!=id&&!id.ends_with(&format!(" - {}",&e.id[6..18]))){return Err("Invalid asset identifier".into())}e.obj=if p.join("model.obj").is_file(){Some(format!("{id}/model.obj"))}else{None};e.rhino=if p.join("model.3dm").is_file(){Some(format!("{id}/model.3dm"))}else{None};e.preview=if e.obj.is_some()&&p.join("preview-v3.png").is_file(){Some(format!("{id}/preview-v3.png"))}else if e.obj.is_none()&&p.join("preview.png").is_file(){Some(format!("{id}/preview.png"))}else{None};if e.obj.is_some()&&!e.extra.contains_key("upAxis"){e.extra.insert("upAxis".into(),serde_json::Value::String(if e.name.to_ascii_uppercase().starts_with("WF_RES_"){"Y"}else{"Z"}.into()));}Ok(e)}
#[tauri::command]
pub fn scan_library(folder:String,exclude:Option<Vec<String>>)->Result<Vec<Entry>,String>{let p=root(&folder)?;let exclude=exclude.unwrap_or_default();let mut out=vec![];for item in fs::read_dir(&p).map_err(err)?{let item=item.map_err(err)?;if item.file_type().map_err(err)?.is_dir()&&!crate::sources::excluded(&p,&item.path(),&exclude)&&item.path().join("metadata.json").is_file(){if let Ok(entry)=read_entry(&item.path()){out.push(entry)}}}out.sort_by(|a,b|a.name.cmp(&b.name));Ok(out)}
#[tauri::command]
pub fn import_model(folder:String,source:String)->Result<Entry,String>{let root=root(&folder)?;let src=PathBuf::from(source);let ext=src.extension().and_then(|x|x.to_str()).unwrap_or("").to_ascii_lowercase();if ext!="obj"&&ext!="3dm"{return Err("Only OBJ and 3DM are supported".into())}if !src.is_file(){return Err("Select a model file".into())}let id=format!("local-{}",hash(&src)?);let name=src.file_stem().unwrap_or_default().to_string_lossy().into_owned();if scan_library(folder.clone(),None)?.iter().any(|e|e.id==id){return Err("Identical file already imported".into())}let dir=root.join(readable_name(&name,&id));if dir.exists(){return Err("Asset folder already exists".into())}fs::create_dir(&dir).map_err(err)?;let result=(||{fs::copy(&src,dir.join(format!("model.{ext}"))).map_err(err)?;let entry=Entry{id:id.clone(),name:src.file_stem().unwrap_or_default().to_string_lossy().into_owned(),category:"Imported".into(),material:"Unspecified".into(),status:"imported".into(),version:1,extra:Default::default(),preview:None,obj:None,rhino:None};let mut f=fs::File::create(dir.join("metadata.json")).map_err(err)?;f.write_all(&serde_json::to_vec_pretty(&entry).map_err(err)?).map_err(err)?;read_entry(&dir)})();if result.is_err(){let _=fs::remove_dir_all(&dir);}result}
#[tauri::command]
pub async fn read_model(folder:String,relative:String)->Result<tauri::ipc::Response,String>{tauri::async_runtime::spawn_blocking(move||read_model_bytes(folder,relative).map(tauri::ipc::Response::new)).await.map_err(|e|e.to_string())?}
/// Read off the main thread and sent as raw bytes, so a large model or preview does not hold up the window.
fn read_model_bytes(folder:String,relative:String)->Result<Vec<u8>,String>{let root=root(&folder)?;let p=root.join(relative).canonicalize().map_err(err)?;if !p.starts_with(&root)||!p.is_file(){return Err("File outside library".into())}if !matches!(p.extension().and_then(|x|x.to_str()).map(str::to_ascii_lowercase).as_deref(),Some("obj"|"3dm"|"png"|"jpg"|"jpeg"|"webp"|"bmp"|"mtl")){return Err("Unsupported file".into())}if fs::metadata(&p).map_err(err)?.len()>50*1024*1024{return Err("Model exceeds 50 MB preview/export limit".into())}fs::read(p).map_err(err)}
#[tauri::command]
pub fn edit_metadata(folder:String,id:String,name:String,category:String,material:String)->Result<Entry,String>{let root=root(&folder)?;if !id.starts_with("local-")||id.len()!=70||!id[6..].bytes().all(|b|b.is_ascii_hexdigit()){return Err("Invalid identifier".into())}let dir=asset_dir(&folder,&id)?;if !dir.starts_with(&root){return Err("Invalid asset folder".into())}let mut e=read_entry(&dir)?;if name.trim().is_empty(){return Err("Name required".into())}archive_metadata(&dir,&e)?;e.name=name;e.category=category;e.material=material;e.version+=1;fs::write(dir.join("metadata.json"),serde_json::to_vec_pretty(&e).map_err(err)?).map_err(err)?;Ok(e)}

#[tauri::command]
pub fn save_preview(folder:String,id:String,png:Vec<u8>)->Result<(),String>{
 let root=root(&folder)?;if !id.starts_with("local-")||id.len()!=70||!id[6..].bytes().all(|b|b.is_ascii_hexdigit()){return Err("Invalid identifier".into())}
 let dir=asset_dir(&folder,&id)?;if !dir.starts_with(&root){return Err("Invalid folder".into())}
 read_entry(&dir)?;if png.len()>20*1024*1024||!png.starts_with(b"\x89PNG\r\n\x1a\n"){return Err("Invalid PNG".into())}
 let path=dir.join("preview-v3.png");if path.exists(){return Err("Preview already exists; remove it manually to regenerate".into())}
 let mut file=fs::OpenOptions::new().write(true).create_new(true).open(path).map_err(err)?;file.write_all(&png).map_err(err)
}

fn asset_dir(folder:&str,id:&str)->Result<PathBuf,String>{let r=root(folder)?;if id.len()!=70||!id.starts_with("local-")||!id[6..].bytes().all(|b|b.is_ascii_hexdigit()){return Err("Invalid asset id".into())}let mut matches=vec![];for item in fs::read_dir(&r).map_err(err)?{let item=item.map_err(err)?;if !item.file_type().map_err(err)?.is_dir(){continue}if let Ok(e)=read_entry(&item.path()){if e.id==id{let p=item.path().canonicalize().map_err(err)?;if p.starts_with(&r){matches.push(p)}}}}if matches.len()!=1{return Err("Asset missing or duplicate identifier".into())}Ok(matches.remove(0))}
fn archive_metadata(dir:&Path,e:&Entry)->Result<(),String>{let h=dir.join("history");fs::create_dir_all(&h).map_err(err)?;let mut f=fs::OpenOptions::new().write(true).create_new(true).open(h.join(format!("{}.json",e.version))).map_err(err)?;f.write_all(&serde_json::to_vec_pretty(e).map_err(err)?).map_err(err)}
#[tauri::command]
pub fn edit_details(folder:String,id:String,details:std::collections::BTreeMap<String,String>)->Result<Entry,String>{let dir=asset_dir(&folder,&id)?;let mut e=read_entry(&dir)?;if let Some(n)=details.get("name"){if n.trim().is_empty(){return Err("Name required".into())}}archive_metadata(&dir,&e)?;for(k,v)in details{match k.as_str(){"name"=>e.name=v,"category"=>e.category=v,"material"=>e.material=v,"group"|"subcategory"|"brand"|"collection"|"license"|"source"|"dimensions"|"notes"=>{e.extra.insert(k,serde_json::Value::String(v));},_=>{}}}e.version+=1;fs::write(dir.join("metadata.json"),serde_json::to_vec_pretty(&e).map_err(err)?).map_err(err)?;Ok(e)}
#[tauri::command]
pub fn metadata_history(folder:String,id:String)->Result<Vec<Entry>,String>{let dir=asset_dir(&folder,&id)?.join("history");let mut rows=vec![];if dir.is_dir(){for f in fs::read_dir(dir).map_err(err)?{let f=f.map_err(err)?;if f.path().extension().and_then(|x|x.to_str())==Some("json"){let e:Entry=serde_json::from_slice(&fs::read(f.path()).map_err(err)?).map_err(err)?;rows.push(e)}}}rows.sort_by_key(|e|e.version);Ok(rows)}
#[tauri::command]
pub fn bulk_import(folder:String,source:String)->Result<Vec<String>,String>{let src=PathBuf::from(source).canonicalize().map_err(err)?;let dst=root(&folder)?;if src==dst||src.starts_with(&dst){return Err("Select a folder outside the library".into())}let mut stack=vec![src];let mut report=vec![];while let Some(dir)=stack.pop(){for f in fs::read_dir(dir).map_err(err)?{let f=f.map_err(err)?;let ty=f.file_type().map_err(err)?;let p=f.path();if p==dst{continue}if ty.is_dir(){stack.push(p)}else if ty.is_file()&&matches!(p.extension().and_then(|x|x.to_str()).map(|x|x.to_ascii_lowercase()).as_deref(),Some("obj"|"3dm")){if report.len()>=1000{return Ok(report)}let name=p.to_string_lossy().into_owned();report.push(match import_model(folder.clone(),name.clone()){Ok(_)=>format!("Imported: {name}"),Err(e)=>format!("Skipped: {name}: {e}")})}}}Ok(report)}

#[tauri::command]
pub fn set_up_axis(folder:String,id:String,axis:String)->Result<Entry,String>{if axis!="Y"&&axis!="Z"{return Err("Invalid up axis".into())}let dir=asset_dir(&folder,&id)?;let mut e=read_entry(&dir)?;archive_metadata(&dir,&e)?;e.extra.insert("upAxis".into(),serde_json::Value::String(axis));e.version+=1;let cache=dir.join("preview-v3.png");if cache.exists(){fs::remove_file(cache).map_err(err)?;}fs::write(dir.join("metadata.json"),serde_json::to_vec_pretty(&e).map_err(err)?).map_err(err)?;read_entry(&dir)}

#[tauri::command]
pub async fn model_fingerprints(folder: String, paths: Vec<String>) -> Result<Vec<Option<String>>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let base = root(&folder)?;
        Ok(paths.iter().map(|relative| {
            let path = base.join(relative).canonicalize().ok()?;
            if !path.starts_with(&base) || !path.is_file() ||
                !matches!(path.extension().and_then(|ext| ext.to_str()).map(str::to_ascii_lowercase).as_deref(), Some("obj" | "3dm")) {
                return None;
            }
            hash(&path).ok()
        }).collect())
    }).await.map_err(err)?
}

/// Opslaan als for 3D objects: copies the model file (OBJ or 3DM) to a place chosen in the save dialog.
#[tauri::command]
pub async fn save_model_as(folder:String,relative:String,target:String)->Result<(),String>{tauri::async_runtime::spawn_blocking(move||{
 let root=root(&folder)?;let p=root.join(&relative).canonicalize().map_err(err)?;
 if !p.starts_with(&root)||!p.is_file()||!matches!(p.extension().and_then(|x|x.to_str()).map(str::to_ascii_lowercase).as_deref(),Some("obj"|"3dm")){return Err("Unsupported file".into())}
 let target=PathBuf::from(target);if !target.is_absolute(){return Err("Kies een volledige doelmap".into())}
 if target.canonicalize().ok().as_deref()==Some(p.as_path()){return Ok(())}
 fs::copy(&p,&target).map(|_|()).map_err(err)
}).await.map_err(|e|e.to_string())?}

/// Saves the rendered preview of a model in the standard library next to it, as `<name>.png`, so the next scan finds it
/// and the model is not rendered again. An existing picture is never replaced.
#[tauri::command]
pub fn save_model_preview(folder:String,model:String,png:Vec<u8>)->Result<(),String>{
 let root=root(&folder)?;let p=root.join(&model).canonicalize().map_err(err)?;
 if !p.starts_with(&root)||!p.is_file()||!matches!(p.extension().and_then(|x|x.to_str()).map(str::to_ascii_lowercase).as_deref(),Some("obj"|"3dm")){return Err("Model outside library".into())}
 if png.len()>20*1024*1024||!png.starts_with(b"\x89PNG\r\n\x1a\n"){return Err("Invalid PNG".into())}
 for ext in ["png","jpg","jpeg","webp"]{if p.with_extension(ext).exists(){return Ok(())}}
 let mut file=fs::OpenOptions::new().write(true).create_new(true).open(p.with_extension("png")).map_err(err)?;file.write_all(&png).map_err(err)
}

/// The metadata files next to items (`<name>.json`), as text; None for a file that is missing, too large or outside the folder.
#[tauri::command]
pub async fn read_sidecars(folder:String,paths:Vec<String>)->Result<Vec<Option<String>>,String>{
 tauri::async_runtime::spawn_blocking(move||{
  let base=root(&folder)?;
  Ok(paths.iter().map(|relative|{
   let p=base.join(relative).canonicalize().ok()?;
   if !p.starts_with(&base)||!p.is_file()||p.extension().and_then(|x|x.to_str()).map(str::to_ascii_lowercase).as_deref()!=Some("json"){return None}
   if fs::metadata(&p).ok()?.len()>64*1024{return None}
   fs::read_to_string(p).ok()
  }).collect())
 }).await.map_err(err)?
}
