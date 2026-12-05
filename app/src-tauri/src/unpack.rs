//! Commands for the volume queue on the Sources page. Volumes are unpacked one at a time on a
//! background thread; the interface polls `volume_jobs` and reads each volume's state file.
use crate::volumes;
use serde::Serialize;
use std::{
    collections::{HashMap, VecDeque},
    fs,
    path::{Path, PathBuf},
    sync::{atomic::{AtomicBool, Ordering}, LazyLock, Mutex},
};

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Running { source: String, destination: String, done: usize, total: usize, model: String }

#[derive(Default)]
struct Queue { waiting: VecDeque<(String, String)>, running: Option<Running>, errors: HashMap<String, String>, worker: bool }

static QUEUE: LazyLock<Mutex<Queue>> = LazyLock::new(Default::default);
static CANCEL: AtomicBool = AtomicBool::new(false);

fn key(path: &str) -> String { path.replace('/', "\\").trim_end_matches('\\').to_lowercase() }
fn err(e: impl std::fmt::Display) -> String { e.to_string() }

#[derive(Serialize)]
pub struct VolumeFile { name: String, path: String, bytes: u64 }

/// The .isz and .iso files in the given folders and their subfolders.
#[tauri::command]
pub async fn find_volumes(folders: Vec<String>) -> Result<Vec<VolumeFile>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut out = vec![];
        for folder in folders {
            let root = PathBuf::from(&folder);
            if !root.is_absolute() || !root.is_dir() { continue }
            let mut stack = vec![(root, 0)];
            while let Some((dir, depth)) = stack.pop() {
                let Ok(items) = fs::read_dir(&dir) else { continue };
                for item in items.flatten() {
                    let Ok(ty) = item.file_type() else { continue };
                    let path = item.path();
                    if ty.is_dir() && depth < 12 { stack.push((path, depth + 1)) }
                    else if ty.is_file() && matches!(path.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase).as_deref(), Some("isz" | "iso")) {
                        out.push(VolumeFile { name: item.file_name().to_string_lossy().into_owned(), path: path.to_string_lossy().into_owned(), bytes: item.metadata().map(|m| m.len()).unwrap_or(0) });
                    }
                }
            }
        }
        out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()).then(a.path.cmp(&b.path)));
        out.dedup_by(|a, b| key(&a.path) == key(&b.path));
        Ok(out)
    }).await.map_err(err)?
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VolumeStatus { total: usize, done: usize, skipped: usize, warnings: Vec<String>, skipped_models: Vec<volumes::Skipped>, finished: bool, folder: String }

/// What has been unpacked of each volume so far, read from the state files in the destination.
#[tauri::command]
pub fn volume_status(sources: Vec<String>, destination: String) -> HashMap<String, VolumeStatus> {
    let destination = PathBuf::from(destination);
    sources.into_iter().filter_map(|source| {
        let folder = volumes::volume_folder(Path::new(&source), &destination);
        let state = volumes::read_state(&folder)?;
        Some((source, VolumeStatus { total: state.total, done: state.done.len(), skipped: state.skipped.len(), warnings: state.warnings, skipped_models: state.skipped, finished: state.finished, folder: folder.to_string_lossy().into_owned() }))
    }).collect()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Jobs { running: Option<Running>, waiting: Vec<String>, errors: HashMap<String, String> }

#[tauri::command]
pub fn volume_jobs() -> Jobs {
    let q = QUEUE.lock().unwrap();
    Jobs { running: q.running.clone(), waiting: q.waiting.iter().map(|(s, _)| s.clone()).collect(), errors: q.errors.clone() }
}

/// What a volume holds (number of OBJ models, file types), without unpacking it.
#[tauri::command]
pub async fn inspect_volume(source: String) -> Result<volumes::Inspection, String> {
    tauri::async_runtime::spawn_blocking(move || volumes::inspect(Path::new(&source)).map_err(err)).await.map_err(err)?
}

/// Adds a volume to the queue; the worker unpacks queued volumes one after the other.
#[tauri::command]
pub fn queue_volume(source: String, destination: String) -> Result<(), String> {
    let src = PathBuf::from(&source);
    if !src.is_file() { return Err("Volume not found".into()) }
    let dest = PathBuf::from(&destination);
    if !dest.is_absolute() { return Err("Choose an absolute destination folder".into()) }
    fs::create_dir_all(&dest).map_err(err)?;
    let mut q = QUEUE.lock().unwrap();
    q.errors.remove(&source);
    let k = key(&source);
    if q.running.as_ref().is_some_and(|r| key(&r.source) == k) || q.waiting.iter().any(|(s, _)| key(s) == k) { return Ok(()) }
    q.waiting.push_back((source, destination));
    if !q.worker {
        q.worker = true;
        std::thread::spawn(worker);
    }
    Ok(())
}

/// Takes a volume off the queue, or pauses it after the current file when it is running.
#[tauri::command]
pub fn stop_volume(source: String) {
    let mut q = QUEUE.lock().unwrap();
    let k = key(&source);
    q.waiting.retain(|(s, _)| key(s) != k);
    if q.running.as_ref().is_some_and(|r| key(&r.source) == k) { CANCEL.store(true, Ordering::Relaxed) }
}

fn worker() {
    loop {
        let (source, destination) = {
            let mut q = QUEUE.lock().unwrap();
            match q.waiting.pop_front() {
                Some(job) => { q.running = Some(Running { source: job.0.clone(), destination: job.1.clone(), done: 0, total: 0, model: String::new() }); job }
                None => { q.running = None; q.worker = false; return }
            }
        };
        CANCEL.store(false, Ordering::Relaxed);
        let result = volumes::unpack(Path::new(&source), Path::new(&destination), &CANCEL, |p| {
            if let Some(r) = QUEUE.lock().unwrap().running.as_mut() { r.done = p.done; r.total = p.total; r.model = p.model.to_string() }
        });
        let mut q = QUEUE.lock().unwrap();
        if let Err(e) = result { q.errors.insert(source, e.to_string()); }
        q.running = None;
    }
}
