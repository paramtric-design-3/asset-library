#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use tauri::Manager;
mod library;
mod updater;
mod textures;
mod sources;
#[tauri::command]
fn library_path(app: tauri::AppHandle) -> Result<String,String> {
 let p=app.path().app_local_data_dir().map_err(|e|e.to_string())?.join("library");
 std::fs::create_dir_all(&p).map_err(|e|e.to_string())?;
 Ok(p.to_string_lossy().into_owned())
}
fn main(){tauri::Builder::default().plugin(tauri_plugin_dialog::init()).invoke_handler(tauri::generate_handler![sources::scan_sources,sources::extract_source,textures::scan_textures,textures::read_texture,updater::check_update,updater::install_update,library_path,library::set_up_axis,library::scan_library,library::import_model,library::read_model,library::edit_metadata,library::save_preview,library::edit_details,library::metadata_history,library::bulk_import]).run(tauri::generate_context!()).expect("desktop runtime failed");}
