use serde::Serialize;
use std::{fs,path::{Path,PathBuf},process::Command};
#[derive(Serialize)]
pub struct Source {name:String,path:String,relative:String,bytes:u64}
#[tauri::command]
pub async fn scan_sources(folder:String, models_only:Option<bool>, exclude:Option<Vec<String>>)->Result<Vec<Source>,String>{
 tauri::async_runtime::spawn_blocking(move || scan_folder(folder,models_only.unwrap_or(false),&exclude.unwrap_or_default())).await.map_err(|e|e.to_string())?
}
/// True for a direct subfolder of the scanned root that is assigned to another library on the Sources page.
pub fn excluded(root:&Path,dir:&Path,exclude:&[String])->bool{
 dir.parent()==Some(root)&&dir.file_name().map(|n|n.to_string_lossy().to_lowercase()).is_some_and(|n|exclude.iter().any(|e|e.to_lowercase()==n))
}
/// Names of the direct subfolders of a source folder, so each can be assigned to a library.
#[tauri::command]
pub fn list_subfolders(folder:String)->Result<Vec<String>,String>{
 let root=PathBuf::from(&folder);if !root.is_absolute()||!root.is_dir(){return Err("Source folder is unavailable".into())}
 let mut names=vec![];
 for item in fs::read_dir(&root).map_err(|e|e.to_string())?{let item=item.map_err(|e|e.to_string())?;if item.file_type().map_err(|e|e.to_string())?.is_dir(){names.push(item.file_name().to_string_lossy().into_owned())}}
 names.sort_by_key(|n|n.to_lowercase());Ok(names)
}
/// A folder in the tree of the library folder, for the menu: its name and its subfolders.
#[derive(Serialize)]
pub struct TreeFolder{name:String,children:Vec<TreeFolder>}
fn tree(dir:&Path,depth:usize)->Vec<TreeFolder>{
 let Ok(items)=fs::read_dir(dir) else {return vec![]};
 let mut out:Vec<TreeFolder>=items.flatten().filter(|item|item.file_type().is_ok_and(|t|t.is_dir()&&!t.is_symlink()))
  .map(|item|item.file_name().to_string_lossy().into_owned()).filter(|name|!crate::files::hidden(name))
  .map(|name|{let children=if depth>1{tree(&dir.join(&name),depth-1)}else{vec![]};TreeFolder{name,children}}).collect();
 out.sort_by_key(|f|f.name.to_lowercase());out
}
/// The subfolders of the library folder, up to eight levels deep, skipping hidden folders such as .asset-library.
#[tauri::command]
pub async fn folder_tree(folder:String)->Result<Vec<TreeFolder>,String>{
 tauri::async_runtime::spawn_blocking(move||{let root=PathBuf::from(&folder);if !root.is_absolute()||!root.is_dir(){return Err("Library folder is unavailable".to_string())}Ok(tree(&root,8))}).await.map_err(|e|e.to_string())?
}
fn extension(p:&Path)->Option<String>{p.extension().and_then(|e|e.to_str()).map(str::to_ascii_lowercase)}
fn is_model(p:&Path)->bool{matches!(extension(p).as_deref(),Some("obj"|"3dm"))}
fn is_preview(p:&Path,stems:&std::collections::HashSet<String>)->bool{matches!(extension(p).as_deref(),Some("jpg"|"jpeg"|"png"|"webp"))&&p.file_stem().map(|s|s.to_string_lossy().to_lowercase()).is_some_and(|s|s=="preview"||stems.contains(&s))}
/// A JSON file with the name of a model next to it: the model's metadata.
fn is_sidecar(p:&Path,stems:&std::collections::HashSet<String>)->bool{extension(p).as_deref()==Some("json")&&p.file_stem().map(|s|s.to_string_lossy().to_lowercase()).is_some_and(|s|stems.contains(&s))}
fn scan_folder(folder:String,models_only:bool,exclude:&[String])->Result<Vec<Source>,String>{
 let chosen=PathBuf::from(folder);if !chosen.is_absolute(){return Err("Select an absolute source folder".into())}let root=chosen.canonicalize().map_err(|e|e.to_string())?;if !root.is_dir(){return Err("Source folder is unavailable".into())}
 let mut rows=vec![];
 for (dir,files) in crate::walk::walk(&root,exclude,false)?{
  let paths:Vec<(PathBuf,u64)>=files.iter().map(|f|(dir.join(&f.name),f.len)).collect();
  // Stems of the models in this folder: an image with the same name, or preview.*, is their preview.
  let stems:std::collections::HashSet<String>=paths.iter().map(|(p,_)|p).filter(|p|is_model(p)).filter_map(|p|p.file_stem().map(|s|s.to_string_lossy().to_lowercase())).collect();
  for (p,len) in paths{if is_model(&p)||models_only&&!stems.is_empty()&&(is_preview(&p,&stems)||is_sidecar(&p,&stems))||!models_only&&matches!(extension(&p).as_deref(),Some("isz"|"iso"|"zip"|"rar"|"7z"|"fbx"|"3ds"|"max"|"c4d"|"skp"|"blend"|"mtl"|"pdf"|"jpg"|"jpeg"|"png"|"webp"|"tif"|"tiff"|"exr"|"hdr")){rows.push(Source{name:p.file_name().unwrap_or_default().to_string_lossy().into_owned(),path:p.to_string_lossy().into_owned(),relative:p.strip_prefix(&root).map_err(|e|e.to_string())?.to_string_lossy().into_owned(),bytes:len})}}
 }
 rows.sort_by(|a,b|a.path.cmp(&b.path));Ok(rows)
}
/// Returns the paths that are not reachable folders, so the interface can mark them instead of failing a scan.
#[tauri::command]
pub fn missing_folders(paths:Vec<String>)->Vec<String>{paths.into_iter().filter(|p|!Path::new(p).is_dir()).collect()}
/// Makes a folder that is missing again, such as a fixed folder of the library, from the button in an error message.
#[tauri::command]
pub fn create_folder(path:String)->Result<(),String>{let p=Path::new(&path);if !p.is_absolute(){return Err("Kies een volledige map".into())}std::fs::create_dir_all(p).map_err(|e|e.to_string())}
fn run(cmd:&mut Command)->Result<(),String>{let out=cmd.output().map_err(|e|e.to_string())?;if !out.status.success(){return Err(String::from_utf8_lossy(&out.stderr).into_owned())}Ok(())}
#[tauri::command]
pub async fn extract_source(source:String,destination:String,converter:String,seven_zip:String)->Result<String,String>{
 tauri::async_runtime::spawn_blocking(move||{
 let src=PathBuf::from(source).canonicalize().map_err(|e|e.to_string())?;let dest=PathBuf::from(destination).canonicalize().map_err(|e|e.to_string())?;
 let ext=src.extension().and_then(|x|x.to_str()).unwrap_or("").to_ascii_lowercase();
 if !src.is_file()||!matches!(ext.as_str(),"isz"|"iso")||!dest.is_dir(){return Err("Select an ISZ/ISO file and extraction folder".into())}
 let name=src.file_stem().ok_or("Invalid archive name")?;let out=dest.join(name);fs::create_dir(&out).map_err(|e|format!("Choose a new extraction folder: {e}"))?;
 let iso=out.join("_temporary.iso");
 let result=(||{if ext=="isz"{let script=Path::new(&converter);if !script.is_file()||script.file_name().and_then(|x|x.to_str())!=Some("isz-tool.py"){return Err("Select the trusted isz-tool.py script first".into())}run(Command::new("py").arg("-3").arg(script).arg("isz2iso").arg(&src).arg(&iso))?;}
 let image=if ext=="isz"{&iso}else{&src};let exe=Path::new(&seven_zip);if !exe.is_file()||!exe.file_name().and_then(|x|x.to_str()).unwrap_or("").eq_ignore_ascii_case("7z.exe"){return Err("Select the installed 7z.exe first".into())}
 let files=out.join("Files");fs::create_dir(&files).map_err(|e|e.to_string())?;
 run(Command::new(exe).arg("x").arg("-aos").arg("-y").arg(format!("-o{}",files.display())).arg("--").arg(image))?;
 if ext=="isz"{fs::remove_file(&iso).map_err(|e|e.to_string())?;}Ok(files.to_string_lossy().into_owned())})();
 result
 }).await.map_err(|e|e.to_string())?
}
#[cfg(test)]
mod tests {
 use super::*;
 #[test]
 fn skips_subfolders_assigned_elsewhere(){
  let root=std::env::temp_dir().join(format!("asset-library-sources-{}",std::process::id()));
  let _=fs::remove_dir_all(&root);
  for dir in ["Objecten/Stoel","Materialen","2D Objecten"]{fs::create_dir_all(root.join(dir)).unwrap()}
  fs::write(root.join("Objecten/Stoel/stoel.obj"),"o").unwrap();
  fs::write(root.join("Materialen/eiken.obj"),"o").unwrap();
  fs::write(root.join("los.3dm"),"o").unwrap();
  assert_eq!(list_subfolders(root.to_string_lossy().into_owned()).unwrap(),vec!["2D Objecten","Materialen","Objecten"]);
  let names=|exclude:&[&str]|{let mut n:Vec<String>=scan_folder(root.to_string_lossy().into_owned(),true,&exclude.iter().map(|s|s.to_string()).collect::<Vec<_>>()).unwrap().into_iter().map(|s|s.name).collect();n.sort();n};
  assert_eq!(names(&[]),vec!["eiken.obj","los.3dm","stoel.obj"]);
  assert_eq!(names(&["materialen"]),vec!["los.3dm","stoel.obj"]);
  fs::write(root.join("Objecten/Stoel/preview.jpg"),"j").unwrap();
  fs::write(root.join("Objecten/Stoel/stoel.png"),"p").unwrap();
  fs::write(root.join("Objecten/Stoel/hout.jpg"),"t").unwrap();
  fs::write(root.join("Materialen/preview.jpg"),"j").unwrap();
  assert_eq!(names(&["materialen"]),vec!["los.3dm","preview.jpg","stoel.obj","stoel.png"]);
  fs::remove_dir_all(&root).unwrap();
 }
}
