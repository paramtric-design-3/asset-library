//! Overzetten: copies the files of a linked folder into the standard library under new names,
//! keeps a logbook of every copy, and can undo a transfer as long as the copies are unchanged.
use serde::{Deserialize,Serialize};
use sha2::{Digest,Sha256};
use std::{collections::HashSet,fs,io::Read,path::{Component,Path,PathBuf}};

/// The folder in the library that holds the logbooks. It starts with a dot, so the library hides it.
const LOG_DIR:&str=".overzettingen";
const LIMIT:usize=50000;

fn err(e:impl std::fmt::Display)->String{e.to_string()}
fn base(folder:&str)->Result<PathBuf,String>{
 let p=PathBuf::from(folder);if !p.is_absolute(){return Err("Kies een volledige mappad".into())}
 let p=p.canonicalize().map_err(err)?;if !p.is_dir(){return Err("Map niet beschikbaar".into())}Ok(p)
}
fn hash(p:&Path)->Result<String,String>{let mut f=fs::File::open(p).map_err(err)?;let mut h=Sha256::new();let mut b=vec![0;1<<16];loop{let n=f.read(&mut b).map_err(err)?;if n==0{break}h.update(&b[..n]);}Ok(format!("{:x}",h.finalize()))}
fn extension(p:&Path)->String{p.extension().and_then(|e|e.to_str()).unwrap_or("").to_ascii_lowercase()}
/// A relative path that stays inside its root: no drive, no root and no `..`.
fn inside(relative:&str)->Result<PathBuf,String>{
 let p=PathBuf::from(relative.replace('\\',"/"));
 if relative.trim().is_empty()||p.components().any(|c|!matches!(c,Component::Normal(_))){return Err(format!("Ongeldig pad: {relative}"))}
 Ok(p)
}

/// A file in the linked folder, with the files it refers to (an OBJ's MTL, an MTL's textures).
#[derive(Serialize)]
pub struct TransferFile{relative:String,bytes:u64,links:Vec<String>}

/// The first part of a text file, enough for the header of an OBJ and a whole MTL.
fn head(p:&Path,limit:u64)->String{
 let mut text=vec![];
 if let Ok(f)=fs::File::open(p){let _=f.take(limit).read_to_end(&mut text);}
 String::from_utf8_lossy(&text).into_owned()
}
/// The possible paths at the end of an MTL map line: the whole rest, then without each leading word,
/// so options such as `-bm 1.0` fall away while names with spaces stay whole.
fn candidates(rest:&str)->Vec<String>{
 let words:Vec<&str>=rest.split_whitespace().collect();
 (0..words.len()).map(|i|words[i..].join(" ")).collect()
}
fn links(root:&Path,p:&Path)->Vec<String>{
 let ext=extension(p);
 let (text,keys):(String,&[&str])=match ext.as_str(){
  "obj"=>(head(p,512*1024),&["mtllib"]),
  "mtl"=>(head(p,1024*1024),&["map_kd","map_ka","map_ks","map_ns","map_d","map_bump","bump","disp","decal","norm","map_pr","map_pm","map_ke","refl"]),
  _=>return vec![],
 };
 let dir=p.parent().unwrap_or(root);let mut out=vec![];
 for line in text.lines(){
  let line=line.trim();let mut parts=line.splitn(2,char::is_whitespace);
  let (Some(key),Some(rest))=(parts.next(),parts.next()) else {continue};
  if !keys.contains(&key.to_ascii_lowercase().as_str()){continue}
  for name in candidates(rest){
   let name=name.replace('\\',"/");
   let direct=dir.join(&name);
   let by_name=Path::new(&name).file_name().map(|n|dir.join(n));
   let found=[Some(direct),by_name].into_iter().flatten().find(|c|c.is_file());
   if let Some(found)=found.and_then(|f|f.canonicalize().ok()){
    if let Ok(relative)=found.strip_prefix(root){let r=relative.to_string_lossy().into_owned();if !out.contains(&r){out.push(r)}}
    break;
   }
  }
 }
 out
}

/// Lists every file in a linked folder and its subfolders, for the transfer preview.
#[tauri::command]
pub async fn transfer_scan(folder:String)->Result<Vec<TransferFile>,String>{
 tauri::async_runtime::spawn_blocking(move||{
  let root=base(&folder)?;let mut stack=vec![root.clone()];let mut rows=vec![];
  while let Some(dir)=stack.pop(){
   for item in fs::read_dir(&dir).map_err(err)?{
    let item=item.map_err(err)?;let ty=item.file_type().map_err(err)?;let p=item.path();
    if ty.is_symlink()||crate::files::hidden(&item.file_name().to_string_lossy()){continue}
    if ty.is_dir(){stack.push(p);continue}
    if !ty.is_file(){continue}
    let relative=p.strip_prefix(&root).map_err(err)?.to_string_lossy().into_owned();
    rows.push(TransferFile{links:links(&root,&p),relative,bytes:item.metadata().map_err(err)?.len()});
    if rows.len()>=LIMIT{return Ok(rows)}
   }
  }
  rows.sort_by(|a,b|a.relative.to_lowercase().cmp(&b.relative.to_lowercase()));
  Ok(rows)
 }).await.map_err(err)?
}

#[derive(Serialize,Deserialize,Clone)]
pub struct LoggedFile{from:String,to:String,sha256:String,bytes:u64}
#[derive(Serialize,Deserialize)]
pub struct Logbook{id:String,source:String,created:u64,#[serde(default)]undone:bool,files:Vec<LoggedFile>}
#[derive(Serialize)]
pub struct LogSummary{id:String,source:String,created:u64,undone:bool,count:usize,bytes:u64}

fn log_path(library:&Path,id:&str)->Result<PathBuf,String>{
 if id.is_empty()||!id.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'-'){return Err("Ongeldig logboek".into())}
 Ok(library.join(LOG_DIR).join(format!("{id}.json")))
}
fn read_log(path:&Path)->Result<Logbook,String>{serde_json::from_slice(&fs::read(path).map_err(err)?).map_err(err)}
fn write_log(path:&Path,log:&Logbook)->Result<(),String>{
 fs::create_dir_all(path.parent().ok_or("Ongeldig logboek")?).map_err(err)?;
 let tmp=path.with_extension("tmp");fs::write(&tmp,serde_json::to_vec_pretty(log).map_err(err)?).map_err(err)?;fs::rename(tmp,path).map_err(err)
}
fn logs(library:&Path)->Vec<Logbook>{
 let mut out=vec![];
 if let Ok(dir)=fs::read_dir(library.join(LOG_DIR)){for item in dir.flatten(){if extension(&item.path())=="json"{if let Ok(log)=read_log(&item.path()){out.push(log)}}}}
 out.sort_by(|a,b|b.created.cmp(&a.created));out
}

/// One file to copy: `from` is relative to the linked folder, `to` relative to the library.
/// `unique` files are skipped when the library already got a file with the same content from an earlier transfer.
#[derive(Deserialize)]
pub struct CopyRow{from:String,to:String,#[serde(default)]unique:bool}
#[derive(Serialize)]
pub struct CopyResult{from:String,to:String,status:String,message:String}

/// A free name next to `path`: "Naam 2.jpg", "Naam 3.jpg", and so on.
fn free(path:&Path)->PathBuf{
 if !path.exists(){return path.to_path_buf()}
 let stem=path.file_stem().unwrap_or_default().to_string_lossy().into_owned();
 let ext=path.extension().map(|e|format!(".{}",e.to_string_lossy())).unwrap_or_default();
 (2..).map(|n|path.with_file_name(format!("{stem} {n}{ext}"))).find(|p|!p.exists()).unwrap()
}

/// Copies a batch of files and adds them to the logbook `log` (created on the first batch).
#[tauri::command]
pub async fn transfer_copy(library:String,log:String,source:String,rows:Vec<CopyRow>)->Result<Vec<CopyResult>,String>{
 tauri::async_runtime::spawn_blocking(move||{
  let lib=base(&library)?;let src=base(&source)?;
  if src==lib||src.starts_with(&lib)||lib.starts_with(&src){return Err("Kies een map buiten de standaard bibliotheek".into())}
  let path=log_path(&lib,&log)?;
  let mut book=if path.is_file(){read_log(&path)?}else{
   let created=std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d|d.as_secs()).unwrap_or(0);
   Logbook{id:log.clone(),source:source.clone(),created,undone:false,files:vec![]}
  };
  if book.undone{return Err("Deze overzetting is al ongedaan gemaakt".into())}
  // Content that earlier transfers (not undone) or this one already brought into the library.
  let mut known:HashSet<String>=logs(&lib).into_iter().filter(|l|!l.undone&&l.id!=log).flat_map(|l|l.files.into_iter().map(|f|f.sha256)).collect();
  known.extend(book.files.iter().map(|f|f.sha256.clone()));
  let mut out=vec![];
  for row in rows{
   let result=(||->Result<(String,String,String),String>{
    let from=src.join(inside(&row.from)?).canonicalize().map_err(err)?;
    if !from.starts_with(&src)||!from.is_file(){return Err("Bronbestand niet gevonden".into())}
    let to=lib.join(inside(&row.to)?);
    if to.starts_with(lib.join(LOG_DIR)){return Err("Ongeldig doel".into())}
    let sha=hash(&from)?;
    if row.unique&&known.contains(&sha){return Ok(("identiek".into(),row.to.clone(),"Staat al in de bibliotheek".into()))}
    if to.is_file()&&hash(&to)?==sha{return Ok(("identiek".into(),row.to.clone(),"Staat al in de bibliotheek".into()))}
    let target=free(&to);
    fs::create_dir_all(target.parent().ok_or("Ongeldig doel")?).map_err(err)?;
    let bytes=fs::copy(&from,&target).map_err(err)?;
    let relative=target.strip_prefix(&lib).map_err(err)?.to_string_lossy().into_owned();
    book.files.push(LoggedFile{from:row.from.clone(),to:relative.clone(),sha256:sha.clone(),bytes});
    known.insert(sha);
    let note=if target!=to{"Naam bestond al, volgnummer toegevoegd".into()}else{String::new()};
    Ok(("gekopieerd".into(),relative,note))
   })();
   out.push(match result{
    Ok((status,to,message))=>CopyResult{from:row.from,to,status,message},
    Err(message)=>CopyResult{from:row.from,to:row.to,status:"fout".into(),message},
   });
  }
  write_log(&path,&book)?;
  Ok(out)
 }).await.map_err(err)?
}

/// Every transfer into this library, newest first.
#[tauri::command]
pub fn transfer_logs(library:String)->Result<Vec<LogSummary>,String>{
 let lib=base(&library)?;
 Ok(logs(&lib).into_iter().map(|l|LogSummary{count:l.files.len(),bytes:l.files.iter().map(|f|f.bytes).sum(),id:l.id,source:l.source,created:l.created,undone:l.undone}).collect())
}

#[derive(Serialize)]
pub struct UndoResult{removed:usize,kept:Vec<String>}

/// Removes the copies of a transfer. A copy that was changed since, or is gone, stays as it is and is reported.
#[tauri::command]
pub async fn transfer_undo(library:String,log:String)->Result<UndoResult,String>{
 tauri::async_runtime::spawn_blocking(move||{
  let lib=base(&library)?;let path=log_path(&lib,&log)?;let mut book=read_log(&path)?;
  if book.undone{return Err("Deze overzetting is al ongedaan gemaakt".into())}
  let mut removed=0;let mut kept=vec![];let mut dirs=HashSet::new();
  for file in &book.files{
   let Ok(relative)=inside(&file.to) else {kept.push(file.to.clone());continue};
   let p=lib.join(relative);
   if p.is_file()&&hash(&p).ok().as_deref()==Some(file.sha256.as_str()){
    match fs::remove_file(&p){Ok(())=>{removed+=1;if let Some(d)=p.parent(){dirs.insert(d.to_path_buf());}},Err(_)=>kept.push(file.to.clone())}
   }else if p.exists(){kept.push(file.to.clone())}
  }
  // Folders the transfer made and that are now empty go too, up to the library itself.
  let mut dirs:Vec<PathBuf>=dirs.into_iter().collect();dirs.sort_by_key(|d|std::cmp::Reverse(d.components().count()));
  for dir in dirs{let mut d=dir;while d.starts_with(&lib)&&d!=lib{if fs::remove_dir(&d).is_err(){break}match d.parent(){Some(p)=>d=p.to_path_buf(),None=>break}}}
  book.undone=true;write_log(&path,&book)?;
  Ok(UndoResult{removed,kept})
 }).await.map_err(err)?
}

#[cfg(test)]
mod tests{
 use super::*;
 fn row(from:&str,to:&str,unique:bool)->CopyRow{CopyRow{from:from.into(),to:to.into(),unique}}
 #[test]
 fn copy_log_and_undo(){
  let tmp=std::env::temp_dir().join(format!("overzetten-{}",std::process::id()));let _=fs::remove_dir_all(&tmp);
  let (src,lib)=(tmp.join("bron"),tmp.join("lib"));fs::create_dir_all(src.join("Sub")).unwrap();fs::create_dir_all(&lib).unwrap();
  fs::write(src.join("Sub/stoel.obj"),"mtllib stoel.mtl\nv 0 0 0\n").unwrap();
  fs::write(src.join("Sub/stoel.mtl"),"newmtl a\nmap_Kd -bm 1.0 textures\\hout kleur.jpg\n").unwrap();
  fs::create_dir_all(src.join("Sub/textures")).unwrap();fs::write(src.join("Sub/textures/hout kleur.jpg"),"jpg").unwrap();
  fs::write(src.join("a.jpg"),"same").unwrap();fs::write(src.join("b.jpg"),"same").unwrap();
  let files=tauri::async_runtime::block_on(transfer_scan(src.to_string_lossy().into())).unwrap();
  let obj=files.iter().find(|f|f.relative.ends_with("stoel.obj")).unwrap();assert_eq!(obj.links.len(),1);
  let mtl=files.iter().find(|f|f.relative.ends_with("stoel.mtl")).unwrap();assert_eq!(mtl.links.len(),1,"{:?}",mtl.links);
  let (l,s)=(lib.to_string_lossy().into_owned(),src.to_string_lossy().into_owned());
  let out=tauri::async_runtime::block_on(transfer_copy(l.clone(),"t1".into(),s.clone(),vec![row("a.jpg","Materialen/Beton/A.jpg",true),row("b.jpg","Materialen/Beton/B.jpg",true),row("Sub/stoel.obj","3D objecten/Stoelen/Stoel/Stoel.obj",true)])).unwrap();
  assert_eq!(out[0].status,"gekopieerd");assert_eq!(out[1].status,"identiek");assert_eq!(out[2].status,"gekopieerd");
  fs::write(lib.join("Materialen/Beton/C.jpg"),"x").unwrap();
  let out=tauri::async_runtime::block_on(transfer_copy(l.clone(),"t2".into(),s.clone(),vec![row("../x","a",false),row("b.jpg","Materialen/Beton/C.jpg",false)])).unwrap();
  assert_eq!(out[0].status,"fout");assert_eq!(out[1].to.replace('\\',"/"),"Materialen/Beton/C 2.jpg");
  assert_eq!(transfer_logs(l.clone()).unwrap().len(),2);
  let undo=tauri::async_runtime::block_on(transfer_undo(l.clone(),"t1".into())).unwrap();assert_eq!(undo.removed,2);
  assert!(!lib.join("3D objecten").exists());assert!(lib.join("Materialen/Beton/C.jpg").exists());
  assert!(tauri::async_runtime::block_on(transfer_undo(l,"t1".into())).is_err());
  let _=fs::remove_dir_all(&tmp);
 }
}
