use serde::{Deserialize,Serialize};
use std::{fs,path::{Path,PathBuf},process::Command};
use sha2::{Sha256,Digest};
use tauri::Manager;
const REPO:&str="paramtric-design-3/asset-library";
#[derive(Deserialize,Serialize)]
pub struct Release {pub tag_name:String,pub body:Option<String>}
#[derive(Deserialize)]
struct Manifest {version:String,installer_sha256:String,plugin_sha256:String}
fn gh(args:&[&str])->Result<String,String>{
 let out=Command::new("gh").args(args).output().map_err(|_|"Install GitHub CLI and run gh auth login first".to_string())?;
 if !out.status.success(){return Err(String::from_utf8_lossy(&out.stderr).into_owned())}
 Ok(String::from_utf8_lossy(&out.stdout).into_owned())
}
fn version(s:&str)->Option<(u64,u64,u64)>{let mut p=s.trim_start_matches('v').split('.');let v=(p.next()?.parse().ok()?,p.next()?.parse().ok()?,p.next()?.parse().ok()?);if p.next().is_some(){None}else{Some(v)}}
fn digest(p:&Path)->Result<String,String>{Ok(format!("{:x}",Sha256::digest(fs::read(p).map_err(|e|e.to_string())?)))}
#[tauri::command]
pub fn check_update()->Result<Option<Release>,String>{
 let raw=gh(&["release","list","--repo",REPO,"--limit","30","--json","tagName,isDraft,isPrerelease"])?;
 let rows:Vec<serde_json::Value>=serde_json::from_str(&raw).map_err(|e|e.to_string())?;
 let current=version(env!("CARGO_PKG_VERSION")).ok_or("Invalid installed version")?;
 let tag=rows.iter().filter(|r|r["isDraft"]==false).filter_map(|r|{let t=r["tagName"].as_str()?;let v=version(t)?;if v>current{Some((v,t))}else{None}}).max_by_key(|x|x.0).map(|x|x.1);
 match tag{None=>Ok(None),Some(t)=>{let raw=gh(&["release","view",t,"--repo",REPO,"--json","tagName,body"])?;let v:serde_json::Value=serde_json::from_str(&raw).map_err(|e|e.to_string())?;Ok(Some(Release{tag_name:t.into(),body:v["body"].as_str().map(str::to_owned)}))}}
}
fn pending(app:&tauri::AppHandle)->Result<PathBuf,String>{Ok(app.path().app_local_data_dir().map_err(|e|e.to_string())?.join("updates"))}
#[tauri::command]
pub fn install_update(app:tauri::AppHandle,tag:String)->Result<(),String>{
 let available=check_update()?.ok_or("No update available")?;if available.tag_name!=tag{return Err("Update changed; check again".into())}
 let dir=pending(&app)?.join(&tag);fs::create_dir_all(&dir).map_err(|e|e.to_string())?;
 let dest=dir.to_str().ok_or("Invalid update path")?;
 gh(&["release","download",&tag,"--repo",REPO,"--pattern","ObjectArchive-setup.exe","--pattern","ObjectArchive.rhp","--pattern","update.json","--dir",dest,"--clobber"])?;
 let m:Manifest=serde_json::from_slice(&fs::read(dir.join("update.json")).map_err(|e|e.to_string())?).map_err(|e|e.to_string())?;
 if version(&m.version)!=version(&tag)||digest(&dir.join("ObjectArchive-setup.exe"))?!=m.installer_sha256||digest(&dir.join("ObjectArchive.rhp"))?!=m.plugin_sha256{return Err("Update integrity check failed".into())}
 Command::new(dir.join("ObjectArchive-setup.exe")).spawn().map_err(|e|e.to_string())?;
 app.exit(0);Ok(())
}
