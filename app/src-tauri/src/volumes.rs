//! Reads .isz and .iso volumes (such as Evermotion Archmodels discs) without converting them to a
//! temporary ISO first, and unpacks them one model at a time: per OBJ only the model, its MTL,
//! the textures the MTL uses and a preview image. Progress is kept in a state file, so an
//! interrupted volume continues with the next unfinished model.
use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    fs::{self, File},
    io::{self, BufRead, BufReader, Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
};

pub const STATE_FILE: &str = ".volume-state.json";
const MARKER: &str = ".unpacking";

// ---------------------------------------------------------------- image access

/// Random access to the uncompressed bytes of a disc image.
pub trait Image {
    fn read_at(&mut self, offset: u64, buf: &mut [u8]) -> io::Result<()>;
}

pub struct IsoImage(File);
impl Image for IsoImage {
    fn read_at(&mut self, offset: u64, buf: &mut [u8]) -> io::Result<()> {
        self.0.seek(SeekFrom::Start(offset))?;
        self.0.read_exact(buf)
    }
}

#[derive(Clone, Copy)]
struct Chunk { kind: u8, stored: u32, segment: usize, offset: u64, left: u32 }

/// An ISZ file: an ISO split in blocks, each stored raw, as zeros, zlib or bzip2.
pub struct IszImage {
    parts: Vec<PathBuf>,
    open: Option<(usize, File)>,
    block: u64,
    total: u64,
    chunks: Vec<Chunk>,
    cache: Option<(usize, Vec<u8>)>,
}

fn invalid(message: impl Into<String>) -> io::Error { io::Error::new(io::ErrorKind::InvalidData, message.into()) }
fn le(bytes: &[u8]) -> u64 { bytes.iter().rev().fold(0, |value, byte| value << 8 | *byte as u64) }
fn unmask(bytes: &mut [u8]) { const CODE: [u8; 4] = [0xb6, 0x8c, 0xa5, 0xde]; for (i, b) in bytes.iter_mut().enumerate() { *b ^= CODE[i % 4] } }

impl IszImage {
    pub fn open(path: &Path) -> io::Result<Self> {
        let mut file = File::open(path)?;
        let mut h = [0u8; 64];
        file.read_exact(&mut h)?;
        if &h[0..4] != b"IsZ!" { return Err(invalid("Not an ISZ file")) }
        if h[5] != 1 { return Err(invalid("Unsupported ISZ version")) }
        if h[16] != 0 { return Err(invalid("This volume is password protected or encrypted")) }
        if h[34] != 0 { return Err(invalid("Select the first part of this multi-part volume")) }
        let sector = le(&h[10..12]);
        let total = sector * le(&h[12..16]);
        let nblock = le(&h[25..29]) as usize;
        let block = le(&h[29..33]);
        let ptr_len = h[33] as usize;
        let (ptr_offset, seg_offset, data_offset, size1) = (le(&h[35..39]), le(&h[39..43]), le(&h[43..47]), le(&h[52..56]));
        if block == 0 || total == 0 { return Err(invalid("Empty ISZ volume")) }

        // Segments: one per file of a multi-part volume.
        let mut segments: Vec<(u64, u64, u64, u64)> = vec![]; // first chunk, chunk count, data offset, left-over bytes
        if seg_offset == 0 {
            segments.push((0, nblock as u64, data_offset, 0));
        } else {
            file.seek(SeekFrom::Start(seg_offset))?;
            loop {
                let mut s = [0u8; 24];
                file.read_exact(&mut s)?;
                unmask(&mut s);
                if le(&s[0..8]) == 0 { break }
                segments.push((le(&s[12..16]), le(&s[8..12]), le(&s[16..20]), le(&s[20..24])));
                if segments.len() > 999 { return Err(invalid("Invalid segment table")) }
            }
        }

        // Chunk pointers: kind in the top two bits, stored size in the rest.
        let mut pointers = vec![];
        if ptr_offset == 0 {
            pointers.push((1u8, size1 as u32));
        } else {
            if !(2..=4).contains(&ptr_len) { return Err(invalid("Unsupported ISZ pointer size")) }
            let mut table = vec![0u8; ptr_len * nblock];
            file.seek(SeekFrom::Start(ptr_offset))?;
            file.read_exact(&mut table)?;
            unmask(&mut table);
            let bits = ptr_len as u32 * 8;
            for raw in table.chunks(ptr_len) {
                let value = le(raw);
                pointers.push(((value >> (bits - 2)) as u8, (value & ((1u64 << (bits - 2)) - 1)) as u32));
            }
        }
        let mut chunks = vec![Chunk { kind: 0, stored: 0, segment: 0, offset: 0, left: 0 }; pointers.len()];
        for (index, &(first, count, offset, left)) in segments.iter().enumerate() {
            let mut cursor = offset;
            for id in first..first + count {
                let id = id as usize;
                let &(kind, stored) = pointers.get(id).ok_or_else(|| invalid("Invalid segment table"))?;
                let last = id as u64 == first + count - 1;
                chunks[id] = Chunk { kind, stored, segment: index, offset: cursor, left: if last { left as u32 } else { 0 } };
                if kind != 0 { cursor += stored as u64 }
            }
        }
        let parts = part_names(path, segments.len())?;
        Ok(IszImage { parts, open: None, block, total, chunks, cache: None })
    }

    fn read_part(&mut self, part: usize, offset: u64, buf: &mut [u8]) -> io::Result<()> {
        if self.open.as_ref().map(|(p, _)| *p) != Some(part) {
            let path = self.parts.get(part).ok_or_else(|| invalid("Missing volume part"))?;
            self.open = Some((part, File::open(path)?));
        }
        let file = &mut self.open.as_mut().unwrap().1;
        file.seek(SeekFrom::Start(offset))?;
        file.read_exact(buf)
    }

    fn load(&mut self, id: usize) -> io::Result<()> {
        if self.cache.as_ref().map(|(i, _)| *i) == Some(id) { return Ok(()) }
        let chunk = *self.chunks.get(id).ok_or_else(|| invalid("Read past the end of the volume"))?;
        let expected = (self.total - id as u64 * self.block).min(self.block) as usize;
        let data = if chunk.kind == 0 {
            vec![0u8; expected]
        } else {
            let mut stored = vec![0u8; chunk.stored as usize];
            let first = stored.len() - chunk.left as usize;
            self.read_part(chunk.segment, chunk.offset, &mut stored[..first])?;
            if chunk.left > 0 { self.read_part(chunk.segment + 1, 64, &mut stored[first..])? }
            match chunk.kind {
                1 => stored,
                2 => { let mut out = Vec::with_capacity(expected); flate2::read::ZlibDecoder::new(&stored[..]).read_to_end(&mut out)?; out }
                _ => {
                    if stored.len() < 3 { return Err(invalid("Invalid bzip2 block")) }
                    stored[..3].copy_from_slice(b"BZh");
                    let mut out = Vec::with_capacity(expected);
                    bzip2::read::BzDecoder::new(&stored[..]).read_to_end(&mut out)?;
                    out
                }
            }
        };
        if data.len() < expected { return Err(invalid(format!("Block {id} is damaged"))) }
        self.cache = Some((id, data));
        Ok(())
    }
}

impl Image for IszImage {
    fn read_at(&mut self, mut offset: u64, mut buf: &mut [u8]) -> io::Result<()> {
        while !buf.is_empty() {
            if offset >= self.total { return Err(invalid("Read past the end of the volume")) }
            let id = (offset / self.block) as usize;
            self.load(id)?;
            let data = &self.cache.as_ref().unwrap().1;
            let start = (offset % self.block) as usize;
            let n = buf.len().min(data.len() - start);
            buf[..n].copy_from_slice(&data[start..start + n]);
            buf = &mut buf[n..];
            offset += n as u64;
        }
        Ok(())
    }
}

/// The files of a multi-part ISZ: `name.isz, name.i01…`, `name.part01.isz…` or `name.part001.isz…`.
fn part_names(first: &Path, count: usize) -> io::Result<Vec<PathBuf>> {
    if count <= 1 { return Ok(vec![first.to_path_buf()]) }
    let text = first.to_string_lossy().into_owned();
    let lower = text.to_lowercase();
    let schemes: Vec<Box<dyn Fn(usize) -> String>> = vec![
        Box::new(|i| if i == 0 { text.clone() } else { format!("{}.i{:02}", &text[..text.len() - 4], i) }),
        Box::new(|i| if lower.ends_with(".part01.isz") { format!("{}.part{:02}.isz", &text[..text.len() - 11], i + 1) } else { String::new() }),
        Box::new(|i| if lower.ends_with(".part001.isz") { format!("{}.part{:03}.isz", &text[..text.len() - 12], i + 1) } else { String::new() }),
    ];
    for scheme in schemes {
        let names: Vec<PathBuf> = (0..count).map(|i| PathBuf::from(scheme(i))).collect();
        if names.iter().all(|p| p.is_file()) { return Ok(names) }
    }
    Err(invalid(format!("Not all {count} parts of this volume are present next to the first part")))
}

pub fn open_image(path: &Path) -> io::Result<Box<dyn Image>> {
    match path.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase).as_deref() {
        Some("isz") => Ok(Box::new(IszImage::open(path)?)),
        Some("iso") => Ok(Box::new(IsoImage(File::open(path)?))),
        _ => Err(invalid("Select an .isz or .iso volume")),
    }
}

// ---------------------------------------------------------------- ISO 9660 / Joliet

#[derive(Clone, Debug)]
pub struct DiscFile { pub path: String, pub extents: Vec<(u64, u64)>, pub size: u64 }

const SECTOR: u64 = 2048;

/// Every file on the disc, with Joliet (long) names where the disc has them.
pub fn list_files(image: &mut dyn Image) -> io::Result<Vec<DiscFile>> {
    let mut primary = None;
    let mut joliet = None;
    for sector in 16..64u64 {
        let mut d = [0u8; 2048];
        image.read_at(sector * SECTOR, &mut d)?;
        if &d[1..6] != b"CD001" { break }
        match d[0] {
            1 if primary.is_none() => primary = Some(d[156..190].to_vec()),
            2 if d[88] == b'%' && d[89] == b'/' && matches!(d[90], b'@' | b'C' | b'E') => joliet = Some(d[156..190].to_vec()),
            255 => break,
            _ => {}
        }
    }
    let (root, wide) = match (joliet, primary) {
        (Some(root), _) => (root, true),
        (None, Some(root)) => (root, false),
        _ => return Err(invalid("No ISO 9660 file system found in this volume (UDF-only discs are not supported yet)")),
    };
    let mut files: Vec<DiscFile> = vec![];
    let mut seen = HashSet::new();
    let mut stack = vec![(String::new(), le(&root[2..6]), le(&root[10..14]), 0usize)];
    while let Some((prefix, lba, size, depth)) = stack.pop() {
        if depth > 32 || !seen.insert(lba) || size > 64 * 1024 * 1024 { continue }
        let mut data = vec![0u8; size as usize];
        image.read_at(lba * SECTOR, &mut data)?;
        let mut pos = 0usize;
        let mut last_name = String::new();
        while pos < data.len() {
            let len = data[pos] as usize;
            if len == 0 { pos = (pos / SECTOR as usize + 1) * SECTOR as usize; continue }
            if len < 34 || pos + len > data.len() { break }
            let r = &data[pos..pos + len];
            pos += len;
            let name_len = r[32] as usize;
            if 33 + name_len > r.len() { continue }
            let raw = &r[33..33 + name_len];
            if name_len == 1 && raw[0] <= 1 { continue }
            let mut name = if wide {
                String::from_utf16_lossy(&raw.chunks(2).filter(|c| c.len() == 2).map(|c| u16::from_be_bytes([c[0], c[1]])).collect::<Vec<_>>())
            } else {
                String::from_utf8_lossy(raw).into_owned()
            };
            if let Some(cut) = name.rfind(';') { name.truncate(cut) }
            if !wide && name.ends_with('.') { name.pop(); }
            if name.is_empty() || name.contains('/') || name == "." || name == ".." { continue }
            let path = if prefix.is_empty() { name.clone() } else { format!("{prefix}/{name}") };
            let (extent, length, flags) = (le(&r[2..6]), le(&r[10..14]), r[25]);
            if flags & 2 != 0 {
                stack.push((path, extent, length, depth + 1));
            } else if name == last_name && files.last().is_some_and(|f| f.path == path) {
                // A later extent of a multi-extent file.
                let file = files.last_mut().unwrap();
                file.extents.push((extent, length));
                file.size += length;
            } else {
                files.push(DiscFile { path, extents: vec![(extent, length)], size: length });
            }
            last_name = name;
        }
    }
    files.sort_by(|a, b| a.path.to_lowercase().cmp(&b.path.to_lowercase()));
    Ok(files)
}

/// Streams one file from the disc.
pub struct FileReader<'a> { image: &'a mut dyn Image, extents: Vec<(u64, u64)>, index: usize, done: u64 }
impl<'a> FileReader<'a> {
    pub fn new(image: &'a mut dyn Image, file: &DiscFile) -> Self { FileReader { image, extents: file.extents.clone(), index: 0, done: 0 } }
}
impl Read for FileReader<'_> {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        while let Some(&(lba, length)) = self.extents.get(self.index) {
            if self.done >= length { self.index += 1; self.done = 0; continue }
            let n = (length - self.done).min(buf.len() as u64).min(1 << 20) as usize;
            self.image.read_at(lba * SECTOR + self.done, &mut buf[..n])?;
            self.done += n as u64;
            return Ok(n);
        }
        Ok(0)
    }
}

fn read_all(image: &mut dyn Image, file: &DiscFile, limit: u64) -> io::Result<Vec<u8>> {
    let mut out = vec![];
    FileReader::new(image, file).take(limit).read_to_end(&mut out)?;
    Ok(out)
}

// ---------------------------------------------------------------- planning

fn ext(path: &str) -> String { path.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase()).filter(|e| !e.contains('/')).unwrap_or_default() }
fn base(path: &str) -> &str { path.rsplit('/').next().unwrap_or(path) }
fn stem(path: &str) -> &str { let b = base(path); b.rsplit_once('.').map(|(s, _)| s).unwrap_or(b) }
fn dir(path: &str) -> &str { path.rsplit_once('/').map(|(d, _)| d).unwrap_or("") }
fn is_preview_image(path: &str) -> bool { matches!(ext(path).as_str(), "jpg" | "jpeg" | "png" | "webp") }

/// Joins a reference from an MTL or OBJ to the folder it was found in, resolving `.` and `..`.
fn join(folder: &str, reference: &str) -> String {
    let mut parts: Vec<&str> = if folder.is_empty() { vec![] } else { folder.split('/').collect() };
    for piece in reference.split('/') {
        match piece { "" | "." => {} ".." => { parts.pop(); } other => parts.push(other) }
    }
    parts.join("/")
}

pub struct Index<'a> { files: &'a [DiscFile], by_path: HashMap<String, usize>, by_name: HashMap<String, Vec<usize>> }
impl<'a> Index<'a> {
    pub fn new(files: &'a [DiscFile]) -> Self {
        let mut by_path = HashMap::new();
        let mut by_name: HashMap<String, Vec<usize>> = HashMap::new();
        for (i, f) in files.iter().enumerate() {
            by_path.insert(f.path.to_lowercase(), i);
            by_name.entry(base(&f.path).to_lowercase()).or_default().push(i);
        }
        Index { files, by_path, by_name }
    }
    /// Finds a referenced file: at the referenced path, else by file name, nearest to `near` first.
    fn resolve(&self, near: &str, reference: &str) -> Option<usize> {
        let reference = reference.trim().trim_matches('"').replace('\\', "/");
        if reference.is_empty() { return None }
        let absolute = reference.starts_with('/') || reference.contains(':');
        if !absolute {
            if let Some(&i) = self.by_path.get(&join(near, &reference).to_lowercase()) { return Some(i) }
        }
        let candidates = self.by_name.get(&base(&reference).to_lowercase())?;
        let near = near.to_lowercase();
        let top = near.split('/').next().unwrap_or("").to_string();
        candidates.iter().copied().max_by_key(|&i| {
            let p = self.files[i].path.to_lowercase();
            let shared = p.split('/').zip(near.split('/')).take_while(|(a, b)| a == b).count();
            (shared, p.starts_with(&top) as usize, usize::MAX - i)
        })
    }
}

/// One model of a volume and the folder it goes to.
#[derive(Clone)]
pub struct Model { pub obj: usize, pub name: String, pub folder: String }

/// Every OBJ on the volume becomes a model; folder names are made unique in a fixed order, so a
/// resumed run maps each model to the same folder.
pub fn models(files: &[DiscFile]) -> Vec<Model> {
    let mut used: HashSet<String> = HashSet::new();
    files.iter().enumerate().filter(|(_, f)| ext(&f.path) == "obj").map(|(obj, f)| {
        let name = stem(&f.path).to_string();
        let clean = safe_name(&name);
        let mut folder = clean.clone();
        let mut n = 2;
        while !used.insert(folder.to_lowercase()) { folder = format!("{clean} ({n})"); n += 1 }
        Model { obj, name, folder }
    }).collect()
}

pub fn safe_name(name: &str) -> String {
    let clean: String = name.chars().map(|c| if c.is_control() || "<>:\"/\\|?*".contains(c) { '_' } else { c }).take(100).collect();
    let clean = clean.trim().trim_end_matches('.').to_string();
    if clean.is_empty() { "Model".into() } else { clean }
}

/// The file name a map statement in an MTL refers to: what remains after the options.
fn map_reference(rest: &str) -> (usize, &str) {
    let mut tokens = vec![];
    let mut start = None;
    for (i, c) in rest.char_indices().chain([(rest.len(), ' ')]) {
        match (c.is_whitespace(), start) { (false, None) => start = Some(i), (true, Some(s)) => { tokens.push((s, &rest[s..i])); start = None } _ => {} }
    }
    let is_option = |t: &str| t.len() > 1 && t.starts_with('-') && t.parse::<f64>().is_err();
    let is_argument = |t: &str| t.parse::<f64>().is_ok() || matches!(t, "on" | "off" | "r" | "g" | "b" | "m" | "l" | "z" | "sphere" | "cube_top" | "cube_bottom" | "cube_front" | "cube_back" | "cube_left" | "cube_right");
    let mut k = 0;
    while k < tokens.len() && is_option(tokens[k].1) {
        k += 1;
        let mut taken = 0;
        while taken < 3 && k + 1 < tokens.len() && is_argument(tokens[k].1) { k += 1; taken += 1 }
    }
    match tokens.get(k) { Some(&(i, _)) => (i, rest[i..].trim_end()), None => (rest.len(), "") }
}

const MAP_KEYS: [&str; 14] = ["map_kd", "map_ka", "map_ks", "map_ns", "map_d", "map_bump", "bump", "disp", "decal", "refl", "norm", "map_pr", "map_pm", "map_ke"];


/// Rewrites an MTL so every map points at a file next to it, and collects those files.
pub fn plan_mtl(index: &Index, mtl_path: &str, text: &str, taken: &mut HashSet<String>) -> (String, Vec<(usize, String)>, Vec<String>) {
    let folder = dir(mtl_path);
    let mut out = String::with_capacity(text.len());
    let mut textures: Vec<(usize, String)> = vec![];
    let mut missing = vec![];
    for line in text.split_inclusive('\n') {
        let body = line.trim_end_matches(['\r', '\n']);
        let ending = &line[body.len()..];
        let trimmed = body.trim_start();
        let key_len = trimmed.find(char::is_whitespace).unwrap_or(trimmed.len());
        let key = trimmed[..key_len].to_ascii_lowercase();
        if MAP_KEYS.contains(&key.as_str()) {
            let rest = trimmed[key_len..].trim_start();
            let (at, reference) = map_reference(rest);
            if !reference.is_empty() {
                let prefix_len = body.len() - rest.len();
                let name = match index.resolve(folder, reference) {
                    Some(i) => match textures.iter().find(|(t, _)| *t == i) {
                        Some((_, name)) => name.clone(),
                        None => {
                            let name = unique(base(&index.files[i].path), taken);
                            textures.push((i, name.clone()));
                            name
                        }
                    },
                    None => { missing.push(reference.to_string()); out.push_str(line); continue }
                };
                out.push_str(&body[..prefix_len + at]);
                out.push_str(&name);
                out.push_str(ending);
                continue;
            }
        }
        out.push_str(line);
    }
    (out, textures, missing)
}

fn unique(name: &str, taken: &mut HashSet<String>) -> String {
    let name = safe_name(name);
    let (s, e) = name.rsplit_once('.').map(|(s, e)| (s.to_string(), format!(".{e}"))).unwrap_or((name.clone(), String::new()));
    let mut candidate = name.clone();
    let mut n = 2;
    while !taken.insert(candidate.to_lowercase()) { candidate = format!("{s} ({n}){e}"); n += 1 }
    candidate
}

/// The preview of a model: an image named like the OBJ or its folder, nearest to the OBJ.
pub fn find_preview(index: &Index, obj: usize, exclude: &HashSet<usize>) -> Option<usize> {
    let path = &index.files[obj].path;
    let folder = dir(path);
    let mut names: Vec<String> = vec![stem(path).to_lowercase()];
    for name in [base(folder), base(dir(folder))] { if !name.is_empty() { names.push(name.to_lowercase()) } }
    let folder_lower = folder.to_lowercase();
    let parent_lower = dir(folder).to_lowercase();
    index.files.iter().enumerate().filter(|(i, f)| !exclude.contains(i) && is_preview_image(&f.path) && names.contains(&stem(&f.path).to_lowercase())).map(|(i, f)| {
        let d = dir(&f.path).to_lowercase();
        let place = if d == folder_lower { 3 } else if d.starts_with(&folder_lower) || d == parent_lower { 2 } else { 1 };
        let name_rank = names.len() - names.iter().position(|n| *n == stem(&f.path).to_lowercase()).unwrap();
        (i, (place, name_rank, f.size))
    }).max_by_key(|(_, rank)| *rank).map(|(i, _)| i)
}

fn mtllib_references(head: &[u8]) -> Vec<String> {
    String::from_utf8_lossy(head).lines().filter_map(|l| {
        let l = l.trim_start();
        l.strip_prefix("mtllib").filter(|r| r.starts_with(char::is_whitespace)).map(|r| r.trim().to_string())
    }).filter(|r| !r.is_empty()).collect()
}

// ---------------------------------------------------------------- state and unpacking

#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(rename_all = "camelCase")]
pub struct VolumeState {
    pub source: String,
    pub total: usize,
    pub done: Vec<String>,
    #[serde(default)]
    pub skipped: Vec<Skipped>,
    #[serde(default)]
    pub warnings: Vec<String>,
    #[serde(default)]
    pub finished: bool,
}
#[derive(Serialize, Deserialize, Clone)]
pub struct Skipped { pub model: String, pub reason: String }

pub fn volume_folder(source: &Path, destination: &Path) -> PathBuf {
    destination.join(safe_name(&source.file_stem().unwrap_or_default().to_string_lossy()))
}

pub fn read_state(folder: &Path) -> Option<VolumeState> {
    serde_json::from_slice(&fs::read(folder.join(STATE_FILE)).ok()?).ok()
}
fn write_state(folder: &Path, state: &VolumeState) -> io::Result<()> {
    let temporary = folder.join(format!("{STATE_FILE}.tmp"));
    fs::write(&temporary, serde_json::to_vec_pretty(state).map_err(io::Error::other)?)?;
    fs::rename(temporary, folder.join(STATE_FILE))
}

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Inspection { pub files: usize, pub bytes: u64, pub models: usize, pub formats: std::collections::BTreeMap<String, usize>, pub sample: Vec<String> }

/// What a volume holds, without unpacking it.
pub fn inspect(source: &Path) -> io::Result<Inspection> {
    let mut image = open_image(source)?;
    let files = list_files(image.as_mut())?;
    let mut out = Inspection { files: files.len(), bytes: files.iter().map(|f| f.size).sum(), models: models(&files).len(), ..Default::default() };
    for f in &files { *out.formats.entry(ext(&f.path)).or_default() += 1 }
    out.sample = files.iter().take(80).map(|f| f.path.clone()).collect();
    Ok(out)
}

pub struct Progress<'a> { pub done: usize, pub total: usize, pub model: &'a str }

/// Unpacks a volume into `destination/<volume name>/<model>/`, one model at a time. Stops between
/// models (and during large files) when `cancel` is set; the next run continues where it stopped.
pub fn unpack(source: &Path, destination: &Path, cancel: &AtomicBool, mut progress: impl FnMut(Progress)) -> io::Result<VolumeState> {
    let mut image = open_image(source)?;
    let files = list_files(image.as_mut())?;
    let list = models(&files);
    if list.is_empty() {
        let max = files.iter().filter(|f| ext(&f.path) == "max").count();
        return Err(invalid(format!("This volume has no OBJ models ({} files, {max} .max)", files.len())));
    }
    let index = Index::new(&files);
    let volume = volume_folder(source, destination);
    fs::create_dir_all(&volume)?;
    let mut state = read_state(&volume).unwrap_or_default();
    state.source = source.to_string_lossy().into_owned();
    state.total = list.len();
    state.finished = false;
    let done: HashSet<String> = state.done.iter().chain(state.skipped.iter().map(|s| &s.model)).map(|s| s.to_lowercase()).collect();
    for (n, model) in list.iter().enumerate() {
        let key = files[model.obj].path.clone();
        if done.contains(&key.to_lowercase()) { continue }
        if cancel.load(Ordering::Relaxed) { write_state(&volume, &state)?; return Ok(state) }
        progress(Progress { done: n, total: list.len(), model: &model.name });
        let folder = volume.join(&model.folder);
        if folder.exists() {
            if folder.join(MARKER).is_file() { fs::remove_dir_all(&folder)? } else {
                state.skipped.push(Skipped { model: key, reason: format!("Folder {} already exists", model.folder) });
                write_state(&volume, &state)?;
                continue;
            }
        }
        fs::create_dir(&folder)?;
        File::create(folder.join(MARKER))?;
        match unpack_model(image.as_mut(), &index, model, &folder, cancel) {
            Ok(warnings) => {
                fs::remove_file(folder.join(MARKER))?;
                state.warnings.extend(warnings.into_iter().map(|w| format!("{}: {w}", model.name)));
                state.done.push(key);
            }
            Err(e) if e.kind() == io::ErrorKind::Interrupted => { let _ = fs::remove_dir_all(&folder); write_state(&volume, &state)?; return Ok(state) }
            Err(e) => {
                let _ = fs::remove_dir_all(&folder);
                // A damaged model is recorded and skipped; a failing disk or source stops the run.
                if e.kind() == io::ErrorKind::InvalidData { state.skipped.push(Skipped { model: key, reason: e.to_string() }) } else { write_state(&volume, &state)?; return Err(e) }
            }
        }
        write_state(&volume, &state)?;
    }
    state.finished = true;
    write_state(&volume, &state)?;
    progress(Progress { done: list.len(), total: list.len(), model: "" });
    Ok(state)
}

fn copy_file(image: &mut dyn Image, file: &DiscFile, target: &Path, cancel: &AtomicBool) -> io::Result<()> {
    let mut reader = FileReader::new(image, file);
    let mut out = io::BufWriter::new(File::create(target)?);
    let mut buf = vec![0u8; 1 << 20];
    loop {
        if cancel.load(Ordering::Relaxed) { return Err(io::Error::new(io::ErrorKind::Interrupted, "Paused")) }
        let n = reader.read(&mut buf)?;
        if n == 0 { break }
        out.write_all(&buf[..n])?;
    }
    out.flush()
}

fn unpack_model(image: &mut dyn Image, index: &Index, model: &Model, folder: &Path, cancel: &AtomicBool) -> io::Result<Vec<String>> {
    let obj = &index.files[model.obj];
    let obj_dir = dir(&obj.path).to_string();
    let mut warnings = vec![];
    let mut taken: HashSet<String> = [MARKER.to_lowercase()].into();
    let obj_name = unique(&format!("{}.obj", model.name), &mut taken);

    // MTL: from the OBJ's mtllib line, else the MTL named like the OBJ.
    let head = read_all(image, obj, 2 << 20)?;
    let references = mtllib_references(&head);
    let mtl = references.iter().find_map(|r| index.resolve(&obj_dir, r)).or_else(|| index.resolve(&obj_dir, &format!("{}.mtl", stem(&obj.path))));
    let mut used: HashSet<usize> = [model.obj].into();
    let mut mtl_name = None;
    if let Some(m) = mtl {
        used.insert(m);
        let text = String::from_utf8_lossy(&read_all(image, &index.files[m], 16 << 20)?).into_owned();
        let (rewritten, textures, missing) = plan_mtl(index, &index.files[m].path, &text, &mut taken);
        let name = unique(&format!("{}.mtl", model.name), &mut taken);
        fs::write(folder.join(&name), rewritten)?;
        for (i, file_name) in textures {
            used.insert(i);
            copy_file(image, &index.files[i], &folder.join(file_name), cancel)?;
        }
        if !missing.is_empty() { warnings.push(format!("{} texture(s) not found: {}", missing.len(), missing.join(", "))) }
        mtl_name = Some(name);
    } else if !references.is_empty() {
        warnings.push(format!("MTL not found: {}", references.join(", ")));
    }

    // OBJ: copied as is, except for the mtllib line, which then names the MTL next to it.
    {
        let target = folder.join(&obj_name);
        let mut out = io::BufWriter::new(File::create(target)?);
        let mut reader = BufReader::with_capacity(1 << 20, FileReader::new(image, obj));
        let mut line = Vec::with_capacity(256);
        let mut written_mtllib = false;
        let mut lines = 0u64;
        loop {
            line.clear();
            if reader.read_until(b'\n', &mut line)? == 0 { break }
            lines += 1;
            if lines % 65536 == 0 && cancel.load(Ordering::Relaxed) { return Err(io::Error::new(io::ErrorKind::Interrupted, "Paused")) }
            let trimmed = line.iter().position(|b| !b.is_ascii_whitespace()).map(|p| &line[p..]).unwrap_or(&[]);
            if trimmed.starts_with(b"mtllib") && trimmed.get(6).is_some_and(|b| b.is_ascii_whitespace()) {
                if let (Some(name), false) = (&mtl_name, written_mtllib) {
                    let ending: &[u8] = if line.ends_with(b"\r\n") { b"\r\n" } else { b"\n" };
                    out.write_all(b"mtllib ")?;
                    out.write_all(name.as_bytes())?;
                    out.write_all(ending)?;
                    written_mtllib = true;
                }
                continue;
            }
            out.write_all(&line)?;
        }
        out.flush()?;
        if let (Some(name), false) = (&mtl_name, written_mtllib) {
            // An OBJ without mtllib line: prepend one so the MTL is picked up.
            let target = folder.join(&obj_name);
            let body = fs::read(&target)?;
            let mut f = File::create(&target)?;
            f.write_all(format!("mtllib {name}\n").as_bytes())?;
            f.write_all(&body)?;
        }
    }

    // Preview: shown as the card image in the library.
    match find_preview(index, model.obj, &used) {
        Some(p) => copy_file(image, &index.files[p], &folder.join(format!("preview.{}", ext(&index.files[p].path))), cancel)?,
        None => warnings.push("no preview image found".into()),
    }
    Ok(warnings)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reads_map_references_after_options() {
        assert_eq!(map_reference("wood.jpg").1, "wood.jpg");
        assert_eq!(map_reference("-bm 0.5 maps\\oak floor.jpg").1, "maps\\oak floor.jpg");
        assert_eq!(map_reference("-s 1 1 1 -o 0 0 0 tex.png").1, "tex.png");
    }
    #[test]
    fn joins_relative_references() {
        assert_eq!(join("a/b", "../maps/x.jpg"), "a/maps/x.jpg");
        assert_eq!(join("", "./x.jpg"), "x.jpg");
    }
}
