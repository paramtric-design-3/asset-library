use serde::Serialize;
use std::{fs,path::{Path,PathBuf},process::Command};
#[derive(Serialize)]
pub struct Source {name:String,path:String,relative:String,bytes:u64}
#[tauri::command]
pub async fn scan_sources(folder:String, models_only:Option<bool>)->Result<Vec<Source>,String>{
 tauri::async_runtime::spawn_blocking(move || scan_folder(folder,models_only.unwrap_or(false))).await.map_err(|e|e.to_string())?
}
fn scan_folder(folder:String,models_only:bool)->Result<Vec<Source>,String>{
 let chosen=PathBuf::from(folder);if !chosen.is_absolute(){return Err("Select an absolute source folder".into())}let root=chosen.canonicalize().map_err(|e|e.to_string())?;if !root.is_dir(){return Err("Source folder is unavailable".into())}
 let mut stack=vec![root.clone()];let mut rows=vec![];
 while let Some(dir)=stack.pop(){for item in fs::read_dir(dir).map_err(|e|e.to_string())?{let item=item.map_err(|e|e.to_string())?;let ty=item.file_type().map_err(|e|e.to_string())?;let p=item.path();if ty.is_symlink(){continue}if ty.is_dir(){stack.push(p)}else if ty.is_file()&&(matches!(p.extension().and_then(|e|e.to_str()).map(str::to_ascii_lowercase).as_deref(),Some("obj"|"3dm"))||!models_only&&matches!(p.extension().and_then(|e|e.to_str()).map(str::to_ascii_lowercase).as_deref(),Some("isz"|"iso"|"zip"|"rar"|"7z"|"fbx"|"3ds"|"max"|"c4d"|"skp"|"blend"|"mtl"|"pdf"|"jpg"|"jpeg"|"png"|"webp"|"tif"|"tiff"|"exr"|"hdr"))){rows.push(Source{name:item.file_name().to_string_lossy().into_owned(),path:p.to_string_lossy().into_owned(),relative:p.strip_prefix(&root).map_err(|e|e.to_string())?.to_string_lossy().into_owned(),bytes:item.metadata().map_err(|e|e.to_string())?.len()})}}}
 rows.sort_by(|a,b|a.path.cmp(&b.path));Ok(rows)
}
/// Returns the paths that are not reachable folders, so the interface can mark them instead of failing a scan.
#[tauri::command]
pub fn missing_folders(paths:Vec<String>)->Vec<String>{paths.into_iter().filter(|p|!Path::new(p).is_dir()).collect()}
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
