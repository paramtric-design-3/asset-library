//! Dragging a library file out of the app as a real file, so Explorer, Rhino and other programs take it as if it
//! came from Explorer. The webview can only drag pictures and text, so the drag runs through the Windows shell.
use serde_json::json;

/// Starts a file drag for one library file. For the Rhino plug-in it first writes drag.json in the shared folder:
/// a model dragged from the app is placed as a block at the cursor, a model dragged from Explorer keeps Rhino's
/// own question.
#[tauri::command]
pub async fn drag_file(window:tauri::Window,folder:String,relative:String,name:String)->Result<(),String>{
 let path=crate::files::inside(&folder,&relative)?;
 if let Ok(local)=crate::tools::local_data(){
  let shared=local.join("AssetLibrary");
  if std::fs::create_dir_all(&shared).is_ok(){
   let marker=json!({"path":path.to_string_lossy(),"name":name.trim()});
   let _=std::fs::write(shared.join("drag.json"),marker.to_string());
  }
 }
 start(window,path)
}

#[cfg(windows)]
fn start(window:tauri::Window,path:std::path::PathBuf)->Result<(),String>{
 use windows::{core::HSTRING,Win32::{Foundation::HWND,System::{Com::IDataObject,Ole::{OleInitialize,DROPEFFECT_COPY}},UI::Shell::{BHID_DataObject,IShellItem,SHCreateItemFromParsingName,SHDoDragDrop}}};
 let hwnd=window.hwnd().map_err(|e|e.to_string())?.0 as isize;
 // The drag runs on the main thread, which it holds until the drop; the command itself returns right away.
 // The shell builds the file data and the picture under the cursor, the same as a drag from Explorer.
 window.run_on_main_thread(move||unsafe{
  let _=OleInitialize(None);
  let result=(||->windows::core::Result<()>{
   let item:IShellItem=SHCreateItemFromParsingName(&HSTRING::from(path.as_os_str()),None)?;
   let data:IDataObject=item.BindToHandler(None,&BHID_DataObject)?;
   SHDoDragDrop(Some(HWND(hwnd as *mut _)),&data,None,DROPEFFECT_COPY).map(|_|())
  })();
  if let Err(error)=result{eprintln!("Slepen niet gestart: {error}");}
 }).map_err(|e|e.to_string())
}

#[cfg(not(windows))]
fn start(_window:tauri::Window,_path:std::path::PathBuf)->Result<(),String>{
 Err("Slepen naar andere programma's werkt alleen in Windows.".into())
}
