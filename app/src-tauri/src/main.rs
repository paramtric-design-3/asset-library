#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use tauri::Manager;
mod library;
mod textures;
mod sources;
mod files;
mod tools;
mod thumbnails;
mod textpreview;
mod epub;
mod updater;
mod volumes;
mod unpack;
mod transfer;
mod walk;
mod drag_out;
#[cfg(windows)]
mod tray;
#[tauri::command]
fn library_path(app: tauri::AppHandle) -> Result<String,String> {
 let p=app.path().app_local_data_dir().map_err(|e|e.to_string())?.join("library");
 std::fs::create_dir_all(&p).map_err(|e|e.to_string())?;
 // The fixed layout of the standard library: one folder per library, linked by name.
 for folder in transfer::FIXED_FOLDERS{std::fs::create_dir_all(p.join(folder)).map_err(|e|e.to_string())?;}
 // Bronnen is split in the menu into Regelgeving, Vuistregels and Details, each a folder of that name.
 for folder in ["Regelgeving","Vuistregels","Details"]{std::fs::create_dir_all(p.join("Bronnen").join(folder)).map_err(|e|e.to_string())?;}
 if let Ok(resources)=app.path().resource_dir(){seed_collections(&resources.join("startcollecties"),&p)}
 Ok(p.to_string_lossy().into_owned())
}
/// The start collections that come with the installer (tools and FJBC drawing sheets) are brought into Tools and
/// Templates of the standard library at every start. A file that is missing is added; a file that is still the copy
/// the app put there is updated when the installer brings a newer version. A file the person changed is never
/// overwritten, and a file they deleted does not come back. The copies are kept in .asset-library\startcollecties.json.
/// A file that left the collection (such as a Rhino script that became a tool inside the app) is removed from the
/// library when it is still the untouched copy; a changed copy stays.
fn seed_collections(collections:&std::path::Path,library:&std::path::Path){
 use sha2::Digest;
 if !collections.is_dir(){return}
 let record=library.join(".asset-library").join("startcollecties.json");
 let mut copied:std::collections::BTreeMap<String,String>=std::fs::read(&record).ok().and_then(|b|serde_json::from_slice(&b).ok()).unwrap_or_default();
 let hash=|p:&std::path::Path|std::fs::read(p).ok().map(|b|format!("{:x}",sha2::Sha256::digest(&b)));
 let mut changed=false;
 for name in ["Tools","Templates"]{
  let mut files=vec![];list_files(&collections.join(name),std::path::Path::new(name),&mut files);
  for (src,relative) in files{
   let key=relative.to_string_lossy().replace('\\',"/");
   let dst=library.join(&relative);
   let Some(new)=hash(&src) else {continue};
   let copy=match(dst.exists(),copied.get(&key)){
    (false,None)=>true,                                  // new in the collection
    (false,Some(_))=>false,                              // deleted by the person
    (true,Some(old))=>hash(&dst).as_deref()==Some(old.as_str())&&*old!=new, // untouched copy, newer version
    (true,None)=>false,                                  // the person's own file with the same name
   };
   if copy{if let Some(parent)=dst.parent(){let _=std::fs::create_dir_all(parent);}if std::fs::copy(&src,&dst).is_ok(){copied.insert(key,new);changed=true}}
   else if dst.exists()&&!copied.contains_key(&key)&&hash(&dst).as_deref()==Some(new.as_str()){copied.insert(key,new);changed=true}
  }
 }
 let mut current=std::collections::BTreeSet::new();
 for name in ["Tools","Templates"]{let mut files=vec![];list_files(&collections.join(name),std::path::Path::new(name),&mut files);current.extend(files.into_iter().map(|(_,r)|r.to_string_lossy().replace('\\',"/")))}
 // Only within a collection the installer actually brought: a missing Tools folder must not empty Tools.
 let present=|k:&String|k.split('/').next().is_some_and(|top|collections.join(top).is_dir());
 let retired:Vec<String>=copied.keys().filter(|k|!current.contains(*k)&&present(k)).cloned().collect();
 for key in retired{
  let dst=library.join(&key);
  if dst.exists()&&hash(&dst).as_deref()!=copied.get(&key).map(String::as_str){copied.remove(&key);changed=true;continue} // changed by the person: keep it
  if !dst.exists()||std::fs::remove_file(&dst).is_ok(){
   copied.remove(&key);changed=true;
   // An empty category folder that only held start files goes too; std::fs::remove_dir refuses a folder with files.
   if let Some(parent)=dst.parent(){if parent!=library.join("Tools")&&parent!=library.join("Templates"){let _=std::fs::remove_dir(parent);}}
  }
 }
 if changed{if let Some(parent)=record.parent(){let _=std::fs::create_dir_all(parent);}if let Ok(bytes)=serde_json::to_vec_pretty(&copied){let _=std::fs::write(&record,bytes);}}
}
/// Every file under `dir` except README.md, with its path relative to the library (`prefix\…`).
fn list_files(dir:&std::path::Path,prefix:&std::path::Path,out:&mut Vec<(std::path::PathBuf,std::path::PathBuf)>){
 let Ok(items)=std::fs::read_dir(dir) else {return};
 for item in items.flatten(){
  let (src,name)=(item.path(),item.file_name());
  if name.to_string_lossy().eq_ignore_ascii_case("README.md"){continue}
  if src.is_dir(){list_files(&src,&prefix.join(&name),out)}else if src.is_file(){out.push((src,prefix.join(&name)))}
 }
}
/// Writes the library folder to the folder the app shares with the Rhino plugin, so Rhino shows the same library.
#[tauri::command]
fn share_library(folder:String)->Result<(),String>{
 let path=std::path::PathBuf::from(&folder);if !path.is_absolute(){return Err("Kies een volledige map".into())}
 let local=std::env::var_os("LOCALAPPDATA").map(std::path::PathBuf::from).ok_or("Geen gebruikersmap gevonden")?;
 let shared=local.join("AssetLibrary");std::fs::create_dir_all(&shared).map_err(|e|e.to_string())?;
 std::fs::write(shared.join("library.txt"),folder).map_err(|e|e.to_string())
}
fn main() {
    // One copy of the app at a time: a second start shows the open window instead. A second copy (for example
    // one started as administrator) keeps the exe in use, and the installer of an update can then not close it.
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init());
    #[cfg(windows)]
    let builder = builder.setup(tray::setup);

    builder
        .invoke_handler(tauri::generate_handler![
            sources::scan_sources,
            sources::extract_source,
            sources::missing_folders,
            sources::create_folder,
            sources::list_subfolders,
            sources::folder_tree,
            files::scan_files,
            files::open_file,
            files::reveal_file,
            drag_out::drag_file,
            files::read_document,
            files::file_thumbnail,files::file_text,files::epub_book,
            tools::scan_tools,tools::tool_thumbnail,tools::run_tool,tools::save_drawing,tools::save_file,tools::web_request,tools::web_bytes,
            unpack::find_volumes,
            unpack::volume_status,
            unpack::volume_jobs,
            unpack::inspect_volume,
            unpack::queue_volume,
            unpack::stop_volume,
            textures::scan_textures,
            textures::read_texture,
            textures::texture_thumbnail,
            textures::save_texture_as,
            library_path,share_library,
            library::set_up_axis,
            library::scan_library,
            library::model_fingerprints,
            library::import_model,
            library::read_model,
            library::save_model_as,
            library::edit_metadata,
            library::save_preview,
            library::edit_details,
            library::metadata_history,
            library::bulk_import,
            transfer::transfer_scan,transfer::transfer_copy,transfer::transfer_logs,transfer::transfer_undo,transfer::tidy_library,transfer::transfer_pick,library::save_model_preview,library::read_sidecars,
            updater::check_channel_update,
            updater::install_channel_update
        ])
        .run(tauri::generate_context!())
        .expect("desktop runtime failed");
}
#[cfg(test)]
mod tests{
 #[test]
 fn seeds_start_collections_without_overwriting(){
  let tmp=std::env::temp_dir().join(format!("start-{}",std::process::id()));let _=std::fs::remove_dir_all(&tmp);
  let (col,lib)=(tmp.join("startcollecties"),tmp.join("library"));
  for d in ["Tools/Analyse","Templates/Tekenbladen"]{std::fs::create_dir_all(col.join(d)).unwrap()}
  std::fs::write(col.join("Tools/README.md"),"r").unwrap();std::fs::write(col.join("Tools/Analyse/a.py"),"v1").unwrap();std::fs::write(col.join("Tools/Analyse/b.py"),"v1").unwrap();std::fs::write(col.join("Templates/Tekenbladen/A1.pdf"),"d").unwrap();
  std::fs::create_dir_all(lib.join("Templates")).unwrap();std::fs::write(lib.join("Templates/eigen.pdf"),"e").unwrap();
  super::seed_collections(&col,&lib);
  assert!(lib.join("Tools/Analyse/a.py").is_file());assert!(!lib.join("Tools/README.md").exists());assert!(lib.join("Templates/Tekenbladen/A1.pdf").is_file());assert!(lib.join("Templates/eigen.pdf").is_file());
  // The person edits a.py and deletes b.py; an update brings new versions and a new tool.
  std::fs::write(lib.join("Tools/Analyse/a.py"),"eigen").unwrap();std::fs::remove_file(lib.join("Tools/Analyse/b.py")).unwrap();
  std::fs::write(col.join("Tools/Analyse/a.py"),"v2").unwrap();std::fs::write(col.join("Tools/Analyse/b.py"),"v2").unwrap();std::fs::write(col.join("Tools/Analyse/c.py"),"v1").unwrap();std::fs::write(col.join("Templates/Tekenbladen/A1.pdf"),"d2").unwrap();
  super::seed_collections(&col,&lib);
  let read=|p:&str|std::fs::read_to_string(lib.join(p)).unwrap();
  assert_eq!(read("Tools/Analyse/a.py"),"eigen");assert!(!lib.join("Tools/Analyse/b.py").exists());assert_eq!(read("Tools/Analyse/c.py"),"v1");assert_eq!(read("Templates/Tekenbladen/A1.pdf"),"d2");
  // A tool leaves the collection: the untouched copy goes, with its now empty folder; the edited a.py stays.
  std::fs::create_dir_all(col.join("Tools/Bodem")).unwrap();std::fs::write(col.join("Tools/Bodem/d.py"),"v1").unwrap();
  super::seed_collections(&col,&lib);assert!(lib.join("Tools/Bodem/d.py").is_file());
  std::fs::remove_dir_all(col.join("Tools/Bodem")).unwrap();for f in ["a.py","b.py","c.py"]{std::fs::remove_file(col.join("Tools/Analyse").join(f)).unwrap()}
  super::seed_collections(&col,&lib);
  assert!(!lib.join("Tools/Bodem").exists());assert!(!lib.join("Tools/Analyse/c.py").exists());assert_eq!(read("Tools/Analyse/a.py"),"eigen");
  // Removed files are not brought back when they return to the record's view later.
  let record=read(".asset-library/startcollecties.json");assert!(!record.contains("Bodem/d.py"));
  std::fs::remove_dir_all(&tmp).unwrap();
 }
}
