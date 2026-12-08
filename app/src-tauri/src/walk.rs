//! Reads a folder tree for the library scans, with an index of every folder kept between scans and between starts.
//! A folder whose modification time has not changed since the last scan is taken from the index instead of being
//! read again; on Windows that time changes when a file or folder in it is added, removed or renamed. On large folders,
//! on a network drive or OneDrive, this saves most of the work of a scan.
use serde::{Deserialize,Serialize};
use sha2::{Digest,Sha256};
use std::{collections::HashMap,fs,path::{Path,PathBuf},sync::Mutex,time::UNIX_EPOCH};

/// A file in a folder: name and size in bytes.
#[derive(Serialize,Deserialize,Clone)]
pub struct FileRow{pub name:String,pub len:u64}
#[derive(Serialize,Deserialize,Clone)]
struct Folder{mtime:u128,files:Vec<FileRow>,dirs:Vec<String>}
type Index=HashMap<String,Folder>;

static INDEXES:Mutex<Option<HashMap<PathBuf,Index>>>=Mutex::new(None);

fn index_file(root:&Path)->Option<PathBuf>{
 let base=std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_else(std::env::temp_dir);
 let key=format!("{:x}",Sha256::digest(root.to_string_lossy().to_lowercase().as_bytes()));
 Some(base.join("com.parametricdesign.objectarchive").join("index").join(format!("{}.json",&key[..20])))
}
fn mtime(dir:&Path)->Option<u128>{fs::metadata(dir).ok()?.modified().ok()?.duration_since(UNIX_EPOCH).ok().map(|d|d.as_nanos())}
fn read(dir:&Path,stamp:u128)->Result<Folder,String>{
 let mut files=vec![];let mut dirs=vec![];
 for item in fs::read_dir(dir).map_err(|e|e.to_string())?{
  let item=item.map_err(|e|e.to_string())?;let ty=item.file_type().map_err(|e|e.to_string())?;
  if ty.is_symlink(){continue}
  let name=item.file_name().to_string_lossy().into_owned();
  if ty.is_dir(){dirs.push(name)}else if ty.is_file(){files.push(FileRow{name,len:item.metadata().map_err(|e|e.to_string())?.len()})}
 }
 Ok(Folder{mtime:stamp,files,dirs})
}

/// Every folder under `root` with its files, skipping symbolic links, direct subfolders named in `exclude`
/// (assigned to another library) and, with `skip_hidden`, hidden and system folders.
pub fn walk(root:&Path,exclude:&[String],skip_hidden:bool)->Result<Vec<(PathBuf,Vec<FileRow>)>,String>{
 let old=INDEXES.lock().map_err(|e|e.to_string())?.get_or_insert_with(HashMap::new).get(root).cloned()
  .or_else(||index_file(root).and_then(|f|fs::read(f).ok()).and_then(|b|serde_json::from_slice::<Index>(&b).ok()))
  .unwrap_or_default();
 let mut next:Index=HashMap::new();let mut out=vec![];let mut changed=false;
 let mut stack=vec![root.to_path_buf()];
 while let Some(dir)=stack.pop(){
  let relative=dir.strip_prefix(root).map(|r|r.to_string_lossy().replace('\\',"/")).unwrap_or_default();
  let stamp=mtime(&dir);
  let folder=match(stamp,old.get(&relative)){
   (Some(s),Some(cached)) if cached.mtime==s=>cached.clone(),
   (s,_)=>{changed=true;match read(&dir,s.unwrap_or(0)){
    Ok(folder)=>folder,
    // A subfolder that was removed or moved since the index was written is skipped instead of failing the whole scan.
    Err(_) if dir!=root&&!dir.is_dir()=>continue,
    Err(e)=>return Err(e),
   }}
  };
  for name in &folder.dirs{
   let lower=name.to_lowercase();
   if dir==root&&exclude.iter().any(|e|e.to_lowercase()==lower){continue}
   if skip_hidden&&crate::files::hidden(name){continue}
   stack.push(dir.join(name));
  }
  out.push((dir,folder.files.clone()));
  // A folder without a modification time is read again every time.
  if stamp.is_some(){next.insert(relative,folder);}
 }
 if changed||next.len()!=old.len(){
  if let Some(file)=index_file(root){if let Some(parent)=file.parent(){let _=fs::create_dir_all(parent);}if let Ok(bytes)=serde_json::to_vec(&next){let _=fs::write(file,bytes);}}
 }
 if let Ok(mut all)=INDEXES.lock(){all.get_or_insert_with(HashMap::new).insert(root.to_path_buf(),next);}
 Ok(out)
}

#[cfg(test)]
mod tests{
 use super::*;
 #[test]
 fn finds_new_files_after_a_change(){
  let root=std::env::temp_dir().join(format!("walk-{}",std::process::id()));let _=fs::remove_dir_all(&root);
  fs::create_dir_all(root.join("a/b")).unwrap();fs::create_dir_all(root.join("x")).unwrap();fs::write(root.join("a/b/1.jpg"),"1").unwrap();
  let names=|exclude:&[&str]|{let base=root.clone();let mut n:Vec<String>=walk(&root,&exclude.iter().map(|s|s.to_string()).collect::<Vec<_>>(),true).unwrap().into_iter().flat_map(|(d,f)|{let base=base.clone();f.into_iter().map(move|r|d.join(r.name).strip_prefix(&base).unwrap().to_string_lossy().replace('\\',"/"))}).collect();n.sort();n};
  assert_eq!(names(&[]),vec!["a/b/1.jpg"]);
  std::thread::sleep(std::time::Duration::from_millis(20));
  fs::write(root.join("a/b/2.jpg"),"2").unwrap();fs::write(root.join("x/3.jpg"),"3").unwrap();
  assert_eq!(names(&[]),vec!["a/b/1.jpg","a/b/2.jpg","x/3.jpg"]);
  assert_eq!(names(&["X"]),vec!["a/b/1.jpg","a/b/2.jpg"]);
  assert_eq!(names(&[]),vec!["a/b/1.jpg","a/b/2.jpg","x/3.jpg"]);
  fs::remove_dir_all(&root).unwrap();
  if let Some(f)=index_file(&root){let _=fs::remove_file(f);}
 }
}
