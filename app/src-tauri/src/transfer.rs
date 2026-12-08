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

/// The chosen files of a folder and the files they refer to (an OBJ's MTL and its textures), for Modellen importeren.
#[tauri::command]
pub async fn transfer_pick(folder:String,files:Vec<String>)->Result<Vec<TransferFile>,String>{
 tauri::async_runtime::spawn_blocking(move||{
  let root=base(&folder)?;let mut queue:Vec<String>=files;let mut seen=HashSet::new();let mut rows=vec![];
  while let Some(relative)=queue.pop(){
   let key=relative.replace('\\',"/").to_lowercase();if !seen.insert(key){continue}
   let p=root.join(inside(&relative)?);if !p.is_file(){continue}
   let found=links(&root,&p);queue.extend(found.iter().cloned());
   rows.push(TransferFile{links:found,relative,bytes:fs::metadata(&p).map_err(err)?.len()});
   if rows.len()>=LIMIT{break}
  }
  Ok(rows)
 }).await.map_err(err)?
}

#[derive(Serialize,Deserialize,Clone)]
pub struct LoggedFile{from:String,to:String,sha256:String,bytes:u64}
#[derive(Serialize,Deserialize)]
pub struct Logbook{id:String,source:String,created:u64,#[serde(default)]undone:bool,files:Vec<LoggedFile>,#[serde(default,skip_serializing_if="Vec::is_empty")]moved:Vec<Moved>}
/// A file or folder that Bibliotheek opschonen moved, or a file it wrote (`from` empty), relative to the folder that holds the library.
#[derive(Serialize,Deserialize,Clone)]
pub struct Moved{from:String,to:String,#[serde(default,skip_serializing_if="Option::is_none")]text:Option<String>}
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
   Logbook{id:log.clone(),source:source.clone(),created,undone:false,files:vec![],moved:vec![]}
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
 Ok(logs(&lib).into_iter().map(|l|LogSummary{count:l.files.len()+l.moved.iter().filter(|m|!m.from.is_empty()).count(),bytes:l.files.iter().map(|f|f.bytes).sum(),id:l.id,source:l.source,created:l.created,undone:l.undone}).collect())
}

#[derive(Serialize)]
pub struct UndoResult{removed:usize,kept:Vec<String>}

/// Removes the copies of a transfer. A copy that was changed since, or is gone, stays as it is and is reported.
#[tauri::command]
pub async fn transfer_undo(library:String,log:String)->Result<UndoResult,String>{
 tauri::async_runtime::spawn_blocking(move||{
  let lib=base(&library)?;let path=log_path(&lib,&log)?;let mut book=read_log(&path)?;
  if book.undone{return Err("Deze overzetting is al ongedaan gemaakt".into())}
  if !book.moved.is_empty(){let result=undo_moves(&lib,&book.moved)?;book.undone=true;write_log(&path,&book)?;return Ok(result)}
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
  for dir in dirs{let mut d=dir;while d.starts_with(&lib)&&d!=lib&&!fixed_folder(&lib,&d){if fs::remove_dir(&d).is_err(){break}match d.parent(){Some(p)=>d=p.to_path_buf(),None=>break}}}
  book.undone=true;write_log(&path,&book)?;
  Ok(UndoResult{removed,kept})
 }).await.map_err(err)?
}

/// The folder that holds the library, and a path under it that stays in the library or in Te sorteren next to it.
fn tidy_root(lib:&Path)->Result<PathBuf,String>{lib.parent().map(Path::to_path_buf).ok_or_else(||"Bibliotheek zonder bovenliggende map".into())}
fn tidy_path(root:&Path,lib:&Path,relative:&str)->Result<PathBuf,String>{
 let p=root.join(inside(relative)?);
 if !(p.starts_with(lib)||p.starts_with(root.join(TIDY_SORT))){return Err(format!("Buiten de bibliotheek: {relative}"))}
 if p.starts_with(lib.join(LOG_DIR)){return Err("Ongeldig doel".into())}
 Ok(p)
}
/// The folder next to the standard library where unpacked volumes wait to be sorted.
const TIDY_SORT:&str="Te sorteren";
/// The fixed folders of the library (3D objecten, Materialen, …). They stay when they become empty, because every
/// library page scans one of them; removing one showed a raw "cannot find the file" error on that page.
pub const FIXED_FOLDERS:[&str;6]=["3D objecten","2D objecten","Materialen","Templates","Bronnen","Tools"];
fn fixed_folder(lib:&Path,dir:&Path)->bool{dir.parent()==Some(lib)&&dir.file_name().is_some_and(|n|FIXED_FOLDERS.iter().any(|f|n.to_string_lossy().eq_ignore_ascii_case(f)))}
/// Removes empty folders from `dir` upwards, stopping at the library, its fixed folders and Te sorteren.
fn prune(root:&Path,lib:&Path,dir:&Path){let mut d=dir.to_path_buf();while d.starts_with(root)&&d!=lib&&!fixed_folder(lib,&d)&&d!=root.join(TIDY_SORT)&&d!=root{if fs::remove_dir(&d).is_err(){break}match d.parent(){Some(p)=>d=p.to_path_buf(),None=>break}}}

/// Bibliotheek opschonen: moves files and folders of the old layout to their place in the fixed layout,
/// writes the metadata files that go with them, and keeps every step in a logbook so it can be undone.
/// Paths are relative to the folder that holds the library: `library/…` or `Te sorteren/…`.
#[tauri::command]
pub async fn tidy_library(library:String,log:String,rows:Vec<Moved>)->Result<Vec<CopyResult>,String>{
 tauri::async_runtime::spawn_blocking(move||{
  let lib=base(&library)?;let root=tidy_root(&lib)?;let path=log_path(&lib,&log)?;
  let created=std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d|d.as_secs()).unwrap_or(0);
  let mut book=Logbook{id:log.clone(),source:"Bibliotheek opschonen".into(),created,undone:false,files:vec![],moved:vec![]};
  let mut out=vec![];
  for row in rows{
   let result=(||->Result<(String,String),String>{
    let to=tidy_path(&root,&lib,&row.to)?;
    if row.from.is_empty(){
     let text=row.text.clone().unwrap_or_default();
     if to.exists(){return Ok(("overgeslagen".into(),"Bestand bestond al".into()))}
     fs::create_dir_all(to.parent().ok_or("Ongeldig doel")?).map_err(err)?;
     fs::write(&to,text).map_err(err)?;
     book.moved.push(Moved{from:String::new(),to:row.to.clone(),text:None});
     return Ok(("geschreven".into(),String::new()))
    }
    let from=tidy_path(&root,&lib,&row.from)?;
    if !from.exists(){return Err("Niet gevonden".into())}
    let target=free(&to);
    fs::create_dir_all(target.parent().ok_or("Ongeldig doel")?).map_err(err)?;
    fs::rename(&from,&target).map_err(err)?;
    let relative=target.strip_prefix(&root).map_err(err)?.to_string_lossy().replace('\\',"/");
    book.moved.push(Moved{from:row.from.clone(),to:relative,text:None});
    if let Some(parent)=from.parent(){prune(&root,&lib,parent)}
    Ok(("verplaatst".into(),if target!=to{"Naam bestond al, volgnummer toegevoegd".into()}else{String::new()}))
   })();
   out.push(match result{Ok((status,message))=>CopyResult{from:row.from,to:row.to,status,message},Err(e)=>CopyResult{from:row.from,to:row.to,status:"fout".into(),message:e}});
   if book.moved.len()%50==1{write_log(&path,&book)?}
  }
  write_log(&path,&book)?;
  Ok(out)
 }).await.map_err(err)?
}

/// Moves everything back, in reverse order, and removes the files the tidy wrote.
fn undo_moves(lib:&Path,moved:&[Moved])->Result<UndoResult,String>{
 let root=tidy_root(lib)?;let mut removed=0;let mut kept=vec![];
 for m in moved.iter().rev(){
  let Ok(to)=tidy_path(&root,lib,&m.to) else {kept.push(m.to.clone());continue};
  if m.from.is_empty(){if to.is_file()&&fs::remove_file(&to).is_ok(){removed+=1;if let Some(p)=to.parent(){prune(&root,lib,p)}}else{kept.push(m.to.clone())}continue}
  let Ok(from)=tidy_path(&root,lib,&m.from) else {kept.push(m.to.clone());continue};
  if !to.exists()||from.exists(){kept.push(m.to.clone());continue}
  if let Some(parent)=from.parent(){let _=fs::create_dir_all(parent);}
  match fs::rename(&to,&from){Ok(())=>{removed+=1;if let Some(p)=to.parent(){prune(&root,lib,p)}},Err(_)=>kept.push(m.to.clone())}
 }
 Ok(UndoResult{removed,kept})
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
  assert!(lib.join("3D objecten").is_dir()&&!lib.join("3D objecten/Stoelen").exists());assert!(lib.join("Materialen/Beton/C.jpg").exists());
  assert!(tauri::async_runtime::block_on(transfer_undo(l,"t1".into())).is_err());
  let _=fs::remove_dir_all(&tmp);
 }
 #[test]
 fn tidy_moves_and_undoes(){
  let tmp=std::env::temp_dir().join(format!("opschonen-{}",std::process::id()));let _=fs::remove_dir_all(&tmp);
  let lib=tmp.join("library");fs::create_dir_all(lib.join("Stoel - abc/history")).unwrap();fs::create_dir_all(lib.join("Archmodels/AM01/m1")).unwrap();
  fs::write(lib.join("Stoel - abc/model.obj"),"v 0 0 0").unwrap();fs::write(lib.join("Stoel - abc/metadata.json"),"{}").unwrap();
  let m=|from:&str,to:&str,text:Option<&str>|Moved{from:from.into(),to:to.into(),text:text.map(|t|t.into())};
  let rows=vec![m("library/Stoel - abc/model.obj","library/3D objecten/Stoelen/Stoel/Stoel.obj",None),m("","library/3D objecten/Stoelen/Stoel/Stoel.json",Some("{\"materiaal\":\"Eiken\"}")),
   m("library/Stoel - abc","library/.asset-library/oude indeling/Stoel - abc",None),m("library/Archmodels/AM01","Te sorteren/AM01",None),m("../buiten","library/x",None)];
  let out=tauri::async_runtime::block_on(tidy_library(lib.to_string_lossy().into_owned(),"opschonen-1".into(),rows)).unwrap();
  assert_eq!(out.iter().map(|r|r.status.as_str()).collect::<Vec<_>>(),vec!["verplaatst","geschreven","verplaatst","verplaatst","fout"]);
  assert!(lib.join("3D objecten/Stoelen/Stoel/Stoel.obj").is_file());assert!(lib.join(".asset-library/oude indeling/Stoel - abc/metadata.json").is_file());
  assert!(tmp.join("Te sorteren/AM01/m1").is_dir());assert!(!lib.join("Archmodels").exists());
  let undo=tauri::async_runtime::block_on(transfer_undo(lib.to_string_lossy().into_owned(),"opschonen-1".into())).unwrap();
  assert_eq!(undo.removed,4);assert!(lib.join("Stoel - abc/model.obj").is_file());assert!(lib.join("Archmodels/AM01/m1").is_dir());
  assert!(lib.join("3D objecten").is_dir()&&!lib.join("3D objecten/Stoelen").exists());assert!(!lib.join(".asset-library").exists());
  fs::remove_dir_all(&tmp).unwrap();
 }
 #[test]
 fn pick_follows_links(){
  let tmp=std::env::temp_dir().join(format!("pick-{}",std::process::id()));let _=fs::remove_dir_all(&tmp);fs::create_dir_all(tmp.join("tex")).unwrap();
  fs::write(tmp.join("stoel.obj"),"mtllib stoel.mtl\n").unwrap();fs::write(tmp.join("stoel.mtl"),"newmtl a\nmap_Kd tex/hout.jpg\n").unwrap();fs::write(tmp.join("tex/hout.jpg"),"j").unwrap();fs::write(tmp.join("ander.obj"),"v").unwrap();
  let mut names:Vec<String>=tauri::async_runtime::block_on(transfer_pick(tmp.to_string_lossy().into_owned(),vec!["stoel.obj".into()])).unwrap().into_iter().map(|f|f.relative.replace('\\',"/")).collect();names.sort();
  assert_eq!(names,vec!["stoel.mtl","stoel.obj","tex/hout.jpg"]);
  fs::remove_dir_all(&tmp).unwrap();
 }
}
