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
#[cfg(windows)]
mod tray;
#[tauri::command]
fn library_path(app: tauri::AppHandle) -> Result<String,String> {
 let p=app.path().app_local_data_dir().map_err(|e|e.to_string())?.join("library");
 std::fs::create_dir_all(&p).map_err(|e|e.to_string())?;
 // The fixed layout of the standard library: one folder per library, linked by name.
 for folder in ["3D objecten","2D objecten","Materialen","Templates","Bronnen","Tools"]{std::fs::create_dir_all(p.join(folder)).map_err(|e|e.to_string())?;}
 Ok(p.to_string_lossy().into_owned())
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
            library_path,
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
