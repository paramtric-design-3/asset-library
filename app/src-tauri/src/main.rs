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
#[cfg(windows)]
mod tray;
#[tauri::command]
fn library_path(app: tauri::AppHandle) -> Result<String,String> {
 let p=app.path().app_local_data_dir().map_err(|e|e.to_string())?.join("library");
 std::fs::create_dir_all(&p).map_err(|e|e.to_string())?;
 // The fixed layout of the standard library: one folder per library, linked by name.
 for folder in ["3D objecten","2D objecten","Materialen","Templates","Bronnen","Tools"]{std::fs::create_dir_all(p.join(folder)).map_err(|e|e.to_string())?;}
 if let Ok(resources)=app.path().resource_dir(){seed_collections(&resources.join("startcollecties"),&p)}
 Ok(p.to_string_lossy().into_owned())
}
/// The start collections that come with the installer (tools and FJBC drawing sheets) are copied once into
/// Tools and Templates of the standard library, only into an empty folder and never over an existing file.
fn seed_collections(collections:&std::path::Path,library:&std::path::Path){
 let marker=library.join(".asset-library").join("startcollecties");
 if marker.exists()||!collections.is_dir(){return}
 for name in ["Tools","Templates"]{
  let (from,to)=(collections.join(name),library.join(name));
  let empty=std::fs::read_dir(&to).map(|mut d|d.next().is_none()).unwrap_or(true);
  if from.is_dir()&&empty{copy_tree(&from,&to)}
 }
 let _=std::fs::create_dir_all(marker.parent().unwrap_or(library));
 let _=std::fs::write(&marker,"De startcollecties zijn gekopieerd. Verwijder dit bestand om ze opnieuw te kopiëren in een lege map.\n");
}
fn copy_tree(from:&std::path::Path,to:&std::path::Path){
 let Ok(items)=std::fs::read_dir(from) else {return};
 for item in items.flatten(){
  let (src,name)=(item.path(),item.file_name());
  if name.to_string_lossy().eq_ignore_ascii_case("README.md"){continue}
  let dst=to.join(&name);
  if src.is_dir(){let _=std::fs::create_dir_all(&dst);copy_tree(&src,&dst)}else if !dst.exists(){let _=std::fs::create_dir_all(to);let _=std::fs::copy(&src,&dst);}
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
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init());
    #[cfg(windows)]
    let builder = builder.setup(tray::setup);

    builder
        .invoke_handler(tauri::generate_handler![
            sources::scan_sources,
            sources::extract_source,
            sources::missing_folders,
            sources::list_subfolders,
            files::scan_files,
            files::open_file,
            files::reveal_file,
            files::read_document,
            files::file_thumbnail,files::file_text,files::epub_book,
            tools::scan_tools,tools::tool_thumbnail,tools::run_tool,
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
 fn seeds_start_collections_once_into_empty_folders(){
  let tmp=std::env::temp_dir().join(format!("start-{}",std::process::id()));let _=std::fs::remove_dir_all(&tmp);
  let (col,lib)=(tmp.join("startcollecties"),tmp.join("library"));
  for d in ["Tools/Analyse","Templates/Tekenbladen"]{std::fs::create_dir_all(col.join(d)).unwrap()}
  std::fs::write(col.join("Tools/README.md"),"r").unwrap();std::fs::write(col.join("Tools/Analyse/a.py"),"p").unwrap();std::fs::write(col.join("Templates/Tekenbladen/A1.pdf"),"d").unwrap();
  std::fs::create_dir_all(lib.join("Tools")).unwrap();std::fs::create_dir_all(lib.join("Templates")).unwrap();std::fs::write(lib.join("Templates/eigen.pdf"),"e").unwrap();
  super::seed_collections(&col,&lib);
  assert!(lib.join("Tools/Analyse/a.py").is_file());assert!(!lib.join("Tools/README.md").exists());
  assert!(!lib.join("Templates/Tekenbladen").exists(),"a folder with files of its own stays as it is");
  std::fs::remove_file(lib.join("Tools/Analyse/a.py")).unwrap();super::seed_collections(&col,&lib);
  assert!(!lib.join("Tools/Analyse/a.py").exists(),"only once");
  std::fs::remove_dir_all(&tmp).unwrap();
 }
}
