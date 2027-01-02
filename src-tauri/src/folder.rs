//! Native Windows grants keep a folder path out of the web app and synced budget.
use crate::cloud::{seal, unseal};
use serde_json::{Value, json};
use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    os::windows::ffi::OsStrExt,
    path::{Path, PathBuf},
};

unsafe extern "C" {
    fn mirva_pick(owner: isize, initial: *const u16, output: *mut u16, capacity: usize) -> i32;
    fn mirva_share(owner: isize, path: *const u16) -> i32;
}

const PREFIX: &str = "mirva-folder-v1:";
const RESELECT: &str = "Choose your household folder again.";
const IO_ERROR: &str = "Folder unavailable. Check the drive and your access.";
const LIMIT: u64 = 16_000_000;

fn folder(grant: &str) -> Result<PathBuf, String> {
    let value = unseal(grant).map_err(|_| RESELECT)?;
    let path = PathBuf::from(value.strip_prefix(PREFIX).ok_or(RESELECT)?);
    if !path.is_absolute() || path.file_name().is_none() {
        return Err(RESELECT.into());
    }
    Ok(path)
}

fn id(s: &str) -> bool {
    s.len() == 24 && s.bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
}

fn revision(name: &str) -> bool {
    let Some(ids) = name.strip_prefix("MirvaSync-").and_then(|s| s.strip_suffix(".json")) else {
        return false;
    };
    ids.split('-').count() <= 3 && ids.split('-').all(id)
}

#[tauri::command]
pub fn select_folder(window: tauri::Window, initial: Option<String>) -> Result<Option<Value>, String> {
    let owner = window.hwnd().map_err(|_| RESELECT)?.0 as isize;
    let mut buf = vec![0u16; 32768];
    // The dialog is owned by the Mirva window. Only the chosen path may be sealed.
    let hint = initial.unwrap_or_default();
    let path = Path::new(&hint);
    if !hint.is_empty() && (hint.contains('\0') || !path.is_absolute() ||
        !matches!(path.components().next(), Some(std::path::Component::Prefix(p)) if matches!(p.kind(), std::path::Prefix::Disk(_)))) {
        return Err("Paste a drive path or use Choose folder for a network location.".into());
    }
    let start: Vec<_> = hint.encode_utf16().chain([0]).collect();
    let n = unsafe { mirva_pick(owner, start.as_ptr(), buf.as_mut_ptr(), buf.len()) };
    if n == -2 {
        return Err("Cannot open this path. Check that the folder exists and is available on this PC.".into());
    }
    if n == 0 {
        return Ok(None);
    }
    if n < 0 {
        return Err(RESELECT.into());
    }
    let path = String::from_utf16(&buf[..n as usize]).map_err(|_| RESELECT)?;
    let name = Path::new(&path).file_name().ok_or("Choose a dedicated subfolder.")?;
    let grant = seal(&format!("{PREFIX}{path}")).map_err(|_| RESELECT)?;
    Ok(Some(json!({"name": name.to_string_lossy(), "grant": grant})))
}

#[tauri::command]
pub fn share_folder(window: tauri::Window, grant: String, root: String) -> Result<(), String> {
    let dir = folder(&grant)?;
    if !id(&root) || !dir.join(format!("MirvaSync-{root}.json")).is_file() {
        return Err(RESELECT.into());
    }
    let path: Vec<_> = dir.as_os_str().encode_wide().chain([0]).collect();
    let owner = window.hwnd().map_err(|_| RESELECT)?.0 as isize;
    // Invoke the provider's UI only. Mirva never selects recipients or grants access.
    match unsafe { mirva_share(owner, path.as_ptr()) } {
        1 => Ok(()),
        0 => Err("This folder has no supported sharing command. Use a OneDrive or Google Drive folder, or send a link below.".into()),
        _ => Err("Could not open sharing. Check that your drive app is running.".into()),
    }
}

#[tauri::command]
pub async fn folder_io(
    grant: String,
    action: String,
    name: String,
    body: String,
) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = folder(&grant)?;
        io(&dir, &action, &name, &body)
    }).await.map_err(|_| IO_ERROR)?
}

fn io(dir: &Path, action: &str, name: &str, body: &str) -> Result<Value, String> {
    if action == "location" {
        return Ok(json!(dir.to_string_lossy()));
    }
    if !dir.is_dir() { return Err(RESELECT.into()); }
    let path = dir.join(name);
    match action {
        "list" => {
            let mut files = Vec::new();
            for entry in fs::read_dir(dir).map_err(|_| IO_ERROR)? {
                let file = entry.map_err(|_| IO_ERROR)?.file_name();
                files.push(file.to_string_lossy().into_owned());
            }
            Ok(json!(files))
        }
        "probe" if name.strip_prefix("MirvaAccess-").and_then(|s| s.strip_suffix(".txt")).is_some_and(id) => {
            match OpenOptions::new().write(true).create_new(true).open(&path) {
                Ok(file) => {
                    drop(file);
                    fs::remove_file(&path).map_err(|_| IO_ERROR)?;
                    Ok(json!(true))
                }
                Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied => Ok(json!(false)),
                Err(_) => Err(IO_ERROR.into()),
            }
        }
        "read" if revision(name) => {
            let meta = fs::symlink_metadata(&path).map_err(|_| IO_ERROR)?;
            if !meta.is_file() || meta.len() > LIMIT {
                return Err(IO_ERROR.into());
            }
            let mut text = String::new();
            File::open(&path).map_err(|_| IO_ERROR)?.take(LIMIT + 1)
                .read_to_string(&mut text).map_err(|_| IO_ERROR)?;
            if text.len() as u64 > LIMIT { return Err(IO_ERROR.into()); }
            Ok(Value::String(text))
        }
        "write" if revision(name) && body.len() as u64 <= LIMIT => {
            let mut file = OpenOptions::new().create_new(true).write(true).open(&path).map_err(|_| IO_ERROR)?;
            if file.write_all(body.as_bytes()).and_then(|_| file.sync_all()).is_err() {
                drop(file);
                let _ = fs::remove_file(&path);
                return Err(IO_ERROR.into());
            }
            Ok(Value::Null)
        }
        _ => Err("Invalid household file.".into()),
    }
}
