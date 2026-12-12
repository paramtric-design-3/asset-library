//! The Tools library: Grasshopper definitions and Rhino scripts, with optional metadata and a preview,
//! and a way to start them in Rhino through the Asset Library Rhino plugin.
use serde::{Deserialize, Serialize};
use std::{fs, io::Read, path::{Path, PathBuf}};

/// File types that count as a tool.
const TOOL_TYPES: [&str; 4] = ["gh", "ghx", "py", "rvb"];
const IMAGE_TYPES: [&str; 5] = ["png", "jpg", "jpeg", "webp", "svg"];
const LIMIT: usize = 5000;

/// Metadata from a JSON file next to the tool with the same name, such as `Schaduwstudie.json`.
/// Dutch and English keys are both read.
#[derive(Deserialize, Default)]
struct Sidecar {
    #[serde(alias = "naam")] name: Option<String>,
    #[serde(alias = "beschrijving")] description: Option<String>,
    #[serde(alias = "categorie")] category: Option<String>,
    #[serde(alias = "auteur")] author: Option<String>,
    #[serde(alias = "versie")] version: Option<String>,
    #[serde(alias = "invoer")] inputs: Option<Vec<String>>,
    plugins: Option<Vec<String>>,
    rhino: Option<String>,
    /// A picture used as the tool's logo, relative to the tool's folder, such as `logo's/schaduw.svg`.
    logo: Option<String>,
}

fn sidecar(p: &Path) -> Sidecar {
    fs::read_to_string(p.with_extension("json")).ok().and_then(|text| serde_json::from_str(&text).ok()).unwrap_or_default()
}

/// The tool's logo: the picture named in its JSON file, otherwise a picture next to it with the same name.
/// A named picture must lie inside the library folder.
fn logo(base: &Path, p: &Path, named: Option<&str>) -> Option<PathBuf> {
    let named = named.map(str::trim).filter(|n| !n.is_empty()).and_then(|n| p.parent()?.join(n.replace('\\', "/")).canonicalize().ok())
        .filter(|found| found.starts_with(base) && found.is_file() && IMAGE_TYPES.contains(&extension(found).as_str()));
    named.or_else(|| sibling_image(p))
}

/// One tool as the app shows it.
#[derive(Serialize)]
pub struct Tool {
    name: String,
    relative: String,
    folder: String,
    extension: String,
    bytes: u64,
    description: String,
    category: String,
    author: String,
    version: String,
    inputs: Vec<String>,
    plugins: Vec<String>,
    rhino: String,
    /// A picture next to the tool with the same name, relative to the library folder.
    preview: Option<String>,
}

fn extension(p: &Path) -> String {
    p.extension().map(|e| e.to_string_lossy().to_ascii_lowercase()).unwrap_or_default()
}

fn sibling_image(p: &Path) -> Option<PathBuf> {
    IMAGE_TYPES.iter().map(|ext| p.with_extension(ext)).find(|candidate| candidate.is_file())
}

/// Lists the tools in a folder and its subfolders, skipping direct subfolders assigned to another library.
#[tauri::command]
pub async fn scan_tools(folder: String, exclude: Option<Vec<String>>) -> Result<Vec<Tool>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let base = crate::files::root(&folder)?;
        let exclude = exclude.unwrap_or_default();
        let mut rows = vec![];
        'walk: for (dir, files) in crate::walk::walk(&base, &exclude, true)? {
            for file in files {
                let p = dir.join(&file.name);
                if crate::files::hidden(&file.name) || !TOOL_TYPES.contains(&extension(&p).as_str()) { continue }
                let relative = p.strip_prefix(&base).map_err(|e| e.to_string())?;
                let meta = sidecar(&p);
                let logo = logo(&base, &p, meta.logo.as_deref());
                let folder = relative.parent().map(|f| f.to_string_lossy().into_owned()).unwrap_or_default();
                rows.push(Tool {
                    name: meta.name.unwrap_or_else(|| p.file_stem().unwrap_or_default().to_string_lossy().into_owned()),
                    relative: relative.to_string_lossy().into_owned(),
                    category: meta.category.unwrap_or_else(|| folder.split(['\\', '/']).next().unwrap_or("").to_string()),
                    folder,
                    extension: extension(&p).to_ascii_uppercase(),
                    bytes: file.len,
                    description: meta.description.unwrap_or_default(),
                    author: meta.author.unwrap_or_default(),
                    version: meta.version.unwrap_or_default(),
                    inputs: meta.inputs.unwrap_or_default(),
                    plugins: meta.plugins.unwrap_or_default(),
                    rhino: meta.rhino.unwrap_or_default(),
                    preview: logo.and_then(|image| image.strip_prefix(&base).ok().map(|r| r.to_string_lossy().into_owned())),
                });
                if rows.len() >= LIMIT { break 'walk }
            }
            if rows.len() >= LIMIT { break }
        }
        rows.sort_by(|a, b| a.relative.to_lowercase().cmp(&b.relative.to_lowercase()));
        Ok(rows)
    }).await.map_err(|e| e.to_string())?
}

/// The preview of a tool: a picture next to it with the same name, otherwise the thumbnail
/// Grasshopper stores in a .gh or .ghx file when it is saved.
#[tauri::command]
pub async fn tool_thumbnail(folder: String, relative: String) -> Result<tauri::ipc::Response, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let p = crate::files::inside(&folder, &relative)?;
        let base = crate::files::root(&folder)?;
        if let Some(image) = logo(&base, &p, sidecar(&p).logo.as_deref()) { return fs::read(image).map(tauri::ipc::Response::new).map_err(|e| e.to_string()) }
        let bytes = fs::read(&p).map_err(|e| e.to_string())?;
        let found = match extension(&p).as_str() {
            "ghx" => ghx_thumbnail(&String::from_utf8_lossy(&bytes)),
            "gh" => gh_thumbnail(&bytes),
            _ => None,
        };
        found.map(tauri::ipc::Response::new).ok_or_else(|| "Geen voorbeeld".to_string())
    }).await.map_err(|e| e.to_string())?
}

/// A .ghx file is XML; the thumbnail is a base64 bitmap in the item named Thumbnail.
fn ghx_thumbnail(xml: &str) -> Option<Vec<u8>> {
    let start = xml.find("name=\"Thumbnail\"")?;
    let rest = &xml[start..];
    let open = rest.find("<bitmap")?;
    let body = &rest[open..];
    let from = body.find('>')? + 1;
    let to = body.find("</bitmap>")?;
    let image = base64_decode(&body[from..to])?;
    is_image(&image).then_some(image)
}

/// A .gh file is the same archive in binary form, compressed with deflate. The thumbnail is kept as
/// PNG or JPEG bytes inside it; the largest picture found is taken.
fn gh_thumbnail(bytes: &[u8]) -> Option<Vec<u8>> {
    let mut candidates = vec![bytes.to_vec()];
    let mut raw = vec![];
    if flate2::read::DeflateDecoder::new(bytes).take(256 * 1024 * 1024).read_to_end(&mut raw).is_ok() && !raw.is_empty() { candidates.push(raw) }
    let mut zlib = vec![];
    if flate2::read::ZlibDecoder::new(bytes).take(256 * 1024 * 1024).read_to_end(&mut zlib).is_ok() && !zlib.is_empty() { candidates.push(zlib) }
    candidates.iter().flat_map(|data| embedded_images(data)).max_by_key(|image| image.len())
}

fn is_image(bytes: &[u8]) -> bool {
    bytes.starts_with(b"\x89PNG\r\n\x1a\n") || bytes.starts_with(&[0xff, 0xd8, 0xff])
}

/// PNG and JPEG pictures stored whole inside a larger block of bytes.
fn embedded_images(data: &[u8]) -> Vec<Vec<u8>> {
    let mut found = vec![];
    let find = |from: usize, needle: &[u8]| data.get(from..).and_then(|rest| rest.windows(needle.len()).position(|w| w == needle)).map(|i| i + from);
    let mut at = 0;
    while let Some(start) = find(at, b"\x89PNG\r\n\x1a\n") {
        match find(start, b"IEND") { Some(end) if end + 8 <= data.len() => { found.push(data[start..end + 8].to_vec()); at = end + 8 } _ => break }
    }
    at = 0;
    while let Some(start) = find(at, &[0xff, 0xd8, 0xff]) {
        match find(start + 3, &[0xff, 0xd9]) { Some(end) => { found.push(data[start..end + 2].to_vec()); at = end + 2 } None => break }
    }
    found.retain(|image| image.len() > 256);
    found
}

fn base64_decode(text: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(text.len() * 3 / 4);
    let (mut buffer, mut bits) = (0u32, 0u32);
    for c in text.bytes() {
        let value = match c {
            b'A'..=b'Z' => c - b'A', b'a'..=b'z' => c - b'a' + 26, b'0'..=b'9' => c - b'0' + 52,
            b'+' => 62, b'/' => 63, b'=' => break, b' ' | b'\n' | b'\r' | b'\t' => continue, _ => return None,
        };
        buffer = (buffer << 6) | value as u32;
        bits += 6;
        if bits >= 8 { bits -= 8; out.push((buffer >> bits) as u8); buffer &= (1 << bits) - 1 }
    }
    Some(out)
}

pub(crate) fn local_data() -> Result<PathBuf, String> {
    std::env::var_os("LOCALAPPDATA").map(PathBuf::from).or_else(|| std::env::var_os("HOME").map(PathBuf::from)).ok_or_else(|| "Geen gebruikersmap gevonden".into())
}

/// The folder the app and the Rhino plugin share: requests go in, the plugin writes `listener.json` while Rhino runs.
fn queue_folder() -> Result<PathBuf, String> {
    let folder = local_data()?.join("AssetLibrary").join("rhino-tools");
    fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    Ok(folder)
}

/// The request folder of Rhino plugins built before the rename to Asset Library. A new plugin removes it
/// when it loads, so it only exists while the old plugin is still installed.
fn legacy_queue_folder() -> Option<PathBuf> {
    local_data().ok().map(|l| l.join("ObjectArchive").join("rhino-tools")).filter(|f| f.is_dir())
}

fn write_request(queue: &Path, stamp: u128, request: &str) -> Result<PathBuf, String> {
    // Written under another name first, so the plugin never reads half a request.
    let temporary = queue.join(format!("{stamp}.tmp"));
    let target = queue.join(format!("{stamp}.request"));
    fs::write(&temporary, request).map_err(|e| e.to_string())?;
    fs::rename(&temporary, &target).map_err(|e| e.to_string())?;
    Ok(target)
}

/// True when a Rhino with the Asset Library plugin is running and listening for tools.
fn listener_running(folder: &Path) -> bool {
    #[derive(Deserialize)]
    struct Listener { pid: u32 }
    let Some(listener) = fs::read_to_string(folder.join("listener.json")).ok().and_then(|t| serde_json::from_str::<Listener>(&t).ok()) else { return false };
    process_running(listener.pid)
}

#[cfg(windows)]
fn process_running(pid: u32) -> bool {
    use std::os::windows::process::CommandExt;
    std::process::Command::new("tasklist").args(["/FI", &format!("PID eq {pid}"), "/FO", "CSV", "/NH"])
        .creation_flags(0x0800_0000).output()
        .map(|out| String::from_utf8_lossy(&out.stdout).contains(&format!("\"{pid}\""))).unwrap_or(false)
}
#[cfg(not(windows))]
fn process_running(pid: u32) -> bool { Path::new(&format!("/proc/{pid}")).exists() }

/// Rhino.exe in its default place, newest version first.
fn rhino_exe() -> Option<PathBuf> {
    let program_files = std::env::var_os("ProgramFiles").map(PathBuf::from).unwrap_or_else(|| PathBuf::from(r"C:\Program Files"));
    ["Rhino 9", "Rhino 8", "Rhino 7"].iter().map(|v| program_files.join(v).join("System").join("Rhino.exe")).find(|p| p.is_file())
}

/// Starts a tool in Rhino. The request is written to the shared folder; a running Rhino with the plugin
/// picks it up straight away. Without one, Rhino is started and the plugin picks it up when it loads.
/// Returns a short Dutch status line.
#[tauri::command]
pub fn run_tool(folder: String, relative: String) -> Result<String, String> {
    let p = crate::files::inside(&folder, &relative)?;
    if !TOOL_TYPES.contains(&extension(&p).as_str()) { return Err("Dit bestand is geen tool".into()) }
    let queue = queue_folder()?;
    let legacy = legacy_queue_folder();
    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
    let request = serde_json::json!({"path": p.to_string_lossy(), "requested": stamp}).to_string();
    if listener_running(&queue) {
        write_request(&queue, stamp, &request)?;
        return Ok("Verstuurd naar Rhino.".into());
    }
    if let Some(legacy) = legacy.as_deref().filter(|f| listener_running(f)) {
        write_request(legacy, stamp, &request)?;
        return Ok("Verstuurd naar Rhino.".into());
    }
    // Rhino is not running yet: the request goes to both folders, so either plugin version picks it up.
    let mut written = vec![write_request(&queue, stamp, &request)?];
    if let Some(legacy) = legacy.as_deref() { if let Ok(path) = write_request(legacy, stamp, &request) { written.push(path) } }
    if let Some(rhino) = rhino_exe() {
        std::process::Command::new(rhino).arg("/nosplash").spawn().map_err(|e| e.to_string())?;
        return Ok("Rhino wordt gestart; de tool opent zodra de Asset Library-plugin geladen is.".into());
    }
    // No Rhino found in its default place: a Grasshopper file still opens through the file association.
    for path in written { let _ = fs::remove_file(path); }
    if matches!(extension(&p).as_str(), "gh" | "ghx") {
        crate::files::open_file(folder, relative)?;
        return Ok("Geopend met het standaardprogramma.".into());
    }
    Err("Rhino is niet gevonden. Start Rhino met de Asset Library-plugin en probeer het opnieuw.".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reads_tools_with_metadata_and_preview() {
        let root = std::env::temp_dir().join(format!("asset-library-tools-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("Analyse")).unwrap();
        fs::write(root.join("Analyse/Schaduw.gh"), "x").unwrap();
        fs::write(root.join("Analyse/Schaduw.json"), r#"{"naam":"Schaduwstudie","beschrijving":"Zon per uur","invoer":["Datum"]}"#).unwrap();
        fs::write(root.join("Analyse/Schaduw.png"), "x").unwrap();
        fs::write(root.join("los.py"), "x").unwrap();
        fs::write(root.join("notities.txt"), "x").unwrap();
        let rows = tauri::async_runtime::block_on(scan_tools(root.to_string_lossy().into_owned(), None)).unwrap();
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0].name, "Schaduwstudie");
        assert_eq!(rows[0].category, "Analyse");
        assert_eq!(rows[0].inputs, vec!["Datum"]);
        assert!(rows[0].preview.as_deref().unwrap().ends_with("Schaduw.png"));
        assert_eq!(rows[1].extension, "PY");
        fs::remove_dir_all(&root).unwrap();
    }
    #[test]
    fn reads_a_logo_named_in_the_json_file() {
        let root = std::env::temp_dir().join(format!("asset-library-logos-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("Bodem/logo's")).unwrap();
        fs::write(root.join("Bodem/BRO.py"), "x").unwrap();
        fs::write(root.join("Bodem/BRO.json"), r#"{"logo":"logo's/bro.svg"}"#).unwrap();
        fs::write(root.join("Bodem/logo's/bro.svg"), "<svg/>").unwrap();
        fs::write(root.join("Bodem/Buiten.py"), "x").unwrap();
        fs::write(root.join("Bodem/Buiten.json"), r#"{"logo":"../../buiten.png"}"#).unwrap();
        fs::write(root.join("Bodem/Los.py"), "x").unwrap();
        fs::write(root.join("Bodem/Los.svg"), "<svg/>").unwrap();
        let rows = tauri::async_runtime::block_on(scan_tools(root.to_string_lossy().into_owned(), None)).unwrap();
        assert!(rows[0].preview.as_deref().unwrap().ends_with("bro.svg"));
        assert!(rows[1].preview.is_none());
        assert!(rows[2].preview.as_deref().unwrap().ends_with("Los.svg"));
        fs::remove_dir_all(&root).unwrap();
    }
    #[test]
    fn finds_thumbnails_in_ghx_and_gh() {
        let png = [b"\x89PNG\r\n\x1a\n".as_slice(), &[7u8; 300], b"IEND\xae\x42\x60\x82"].concat();
        let encoded = {
            const T: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
            png.chunks(3).map(|c| { let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
                (0..4).map(|i| if i <= c.len() { T[(n >> (18 - 6 * i) & 63) as usize] as char } else { '=' }).collect::<String>() }).collect::<String>()
        };
        let xml = format!("<item name=\"Thumbnail\" type_name=\"gh_drawing_bitmap\"><bitmap length=\"1\">{encoded}</bitmap></item>");
        assert_eq!(ghx_thumbnail(&xml).unwrap(), png);
        let mut compressed = flate2::write::DeflateEncoder::new(vec![], flate2::Compression::default());
        std::io::Write::write_all(&mut compressed, &[b"header".as_slice(), &png, b"rest"].concat()).unwrap();
        assert_eq!(gh_thumbnail(&compressed.finish().unwrap()).unwrap(), png);
    }
}

/// Saves a drawing made by a built-in tool (Foto naar lijnen, Omgeving, Bodemonderzoek, Schaduwstudie)
/// to the place chosen in the save dialog. Only SVG, DXF, OBJ and CSV, at most 200 MB.
#[tauri::command]
pub async fn save_drawing(target: String, contents: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let target = PathBuf::from(target);
        if !target.is_absolute() { return Err("Kies een volledige doelmap".into()) }
        if !matches!(extension(&target).as_str(), "svg" | "dxf" | "obj" | "csv" | "jgw") { return Err("Alleen SVG, DXF, OBJ, CSV en JGW kunnen worden opgeslagen".into()) }
        if contents.len() > 200 * 1024 * 1024 { return Err("De tekening is te groot om op te slaan".into()) }
        std::fs::write(&target, contents).map_err(|e| e.to_string())
    }).await.map_err(|e| e.to_string())?
}

/// Saves a binary file made by a built-in tool (Bestanden omzetten, FJBC-sjabloon). The bytes come as the raw
/// request body; the header x-target holds the full path (URI-encoded). With x-unique "1" an existing file is not
/// overwritten: " (2)", " (3)" … is added to the name. Returns the path that was written.
#[tauri::command]
pub async fn save_file(request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("Geen bestand ontvangen".into()) };
    let header = |name: &str| request.headers().get(name).and_then(|v| v.to_str().ok()).map(|v| url::form_urlencoded::parse(format!("v={v}").as_bytes()).next().map(|(_, v)| v.into_owned()).unwrap_or_default());
    let target = PathBuf::from(header("x-target").ok_or("Geen doel opgegeven")?);
    let unique = header("x-unique").as_deref() == Some("1");
    let bytes = bytes.clone();
    tauri::async_runtime::spawn_blocking(move || write_binary(target, &bytes, unique)).await.map_err(|e| e.to_string())?
}

fn write_binary(target: PathBuf, bytes: &[u8], unique: bool) -> Result<String, String> {
    if !target.is_absolute() { return Err("Kies een volledige doelmap".into()) }
    if !matches!(extension(&target).as_str(), "png" | "jpg" | "jpeg" | "tif" | "tiff" | "pdf" | "3dm") { return Err("Dit bestandstype kan niet worden opgeslagen".into()) }
    if bytes.len() > 500 * 1024 * 1024 { return Err("Het bestand is te groot om op te slaan".into()) }
    let mut path = target.clone();
    if unique {
        let stem = target.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
        let ext = extension(&target);
        let mut n = 2;
        while path.exists() { path = target.with_file_name(format!("{stem} ({n}).{ext}")); n += 1; }
    }
    if let Some(parent) = path.parent() { if !parent.is_dir() { return Err("De doelmap bestaat niet".into()) } }
    fs::write(&path, bytes).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

/// Hosts the built-in tools may ask for data: OpenStreetMap (Overpass), PDOK (addresses, BAG, Kadaster), the 3D BAG and the
/// Basisregistratie Ondergrond, PDOK luchtfoto (service.pdok.nl) and Open-Meteo (wind history for the site analysis). The request runs here and not in the web view, so the services need no CORS.
const WEB_HOSTS: [&str; 7] = ["overpass-api.de", "overpass.kumi.systems", "api.pdok.nl", "publiek.broservices.nl", "api.3dbag.nl", "service.pdok.nl", "archive-api.open-meteo.com"];

fn web_client() -> Result<reqwest::Client, String> {
    // reqwest comes without a crypto provider (as in the updater); ring is installed once.
    if rustls::crypto::CryptoProvider::get_default().is_none() { let _ = rustls::crypto::ring::default_provider().install_default(); }
    reqwest::Client::builder()
        .user_agent(concat!("AssetLibrary/", env!("CARGO_PKG_VERSION")))
        .timeout(std::time::Duration::from_secs(120))
        .build().map_err(|e| e.to_string())
}

fn allowed_url(url: &str) -> Result<url::Url, String> {
    let parsed = url::Url::parse(url).map_err(|_| "Ongeldig webadres".to_string())?;
    if parsed.scheme() != "https" || !parsed.host_str().is_some_and(|h| WEB_HOSTS.contains(&h)) {
        return Err("Deze dienst is niet toegestaan".into());
    }
    Ok(parsed)
}

/// GET to one of WEB_HOSTS for an image (the PDOK luchtfoto). Returns the raw bytes, at most 50 MB.
#[tauri::command]
pub async fn web_bytes(url: String) -> Result<tauri::ipc::Response, String> {
    let parsed = allowed_url(&url)?;
    let response = web_client()?.get(parsed).send().await.map_err(|e| if e.is_timeout() { "De dienst antwoordt niet binnen twee minuten".to_string() } else { format!("Geen verbinding met de dienst: {e}") })?;
    let status = response.status();
    let kind = response.headers().get("content-type").and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
    let bytes = response.bytes().await.map_err(|e| e.to_string())?;
    if bytes.len() > 50 * 1024 * 1024 { return Err("Het antwoord van de dienst is te groot".into()) }
    if !status.is_success() || !kind.starts_with("image/") {
        return Err(format!("De dienst gaf geen afbeelding (code {}): {}", status.as_u16(), String::from_utf8_lossy(&bytes).chars().take(300).collect::<String>()));
    }
    Ok(tauri::ipc::Response::new(bytes.to_vec()))
}

/// GET, or POST when a body is given, to one of WEB_HOSTS. Returns the answer as text, at most 50 MB.
#[tauri::command]
pub async fn web_request(url: String, body: Option<String>, content_type: Option<String>, accept: Option<String>) -> Result<String, String> {
    let parsed = allowed_url(&url)?;
    let client = web_client()?;
    let mut request = match body {
        Some(body) => client.post(parsed).body(body),
        None => client.get(parsed),
    };
    if let Some(kind) = content_type { request = request.header("Content-Type", kind) }
    if let Some(kind) = accept { request = request.header("Accept", kind) }
    let response = request.send().await.map_err(|e| if e.is_timeout() { "De dienst antwoordt niet binnen twee minuten".to_string() } else { format!("Geen verbinding met de dienst: {e}") })?;
    let status = response.status();
    let bytes = response.bytes().await.map_err(|e| e.to_string())?;
    if bytes.len() > 50 * 1024 * 1024 { return Err("Het antwoord van de dienst is te groot".into()) }
    let text = String::from_utf8_lossy(&bytes).into_owned();
    if !status.is_success() { return Err(format!("De dienst gaf foutcode {}: {}", status.as_u16(), text.chars().take(300).collect::<String>())) }
    Ok(text)
}
#[cfg(test)]
mod web_tests {
    #[test]
    fn refuses_other_hosts() {
        tauri::async_runtime::block_on(async {
            assert!(super::web_request("https://example.com/".into(), None, None, None).await.is_err());
            assert!(super::web_request("http://api.pdok.nl/".into(), None, None, None).await.is_err());
        });
    }
    #[test]
    fn client_builds() { super::web_client().unwrap(); }
    #[test]
    fn writes_binary_without_overwriting() {
        let dir = std::env::temp_dir().join(format!("save-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir); std::fs::create_dir_all(&dir).unwrap();
        let a = super::write_binary(dir.join("blad.png"), b"1", true).unwrap();
        let b = super::write_binary(dir.join("blad.png"), b"2", true).unwrap();
        assert!(a.ends_with("blad.png") && b.ends_with("blad (2).png"));
        assert!(super::write_binary(dir.join("x.exe"), b"1", true).is_err());
        assert!(super::write_binary("rel.png".into(), b"1", true).is_err());
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
