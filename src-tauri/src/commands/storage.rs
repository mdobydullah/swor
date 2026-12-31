//! Saving the store files (settings, history, notes) so that a crash can't destroy them.
//!
//! The store plugin writes straight over the old file. If the app dies halfway, both the old and
//! the new content are gone. So the frontend turns the plugin's own saving off and calls
//! `save_store` instead.

use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};

use serde_json::{Map, Value};
use tauri::plugin::{Builder, TauriPlugin};
use tauri::{async_runtime::spawn_blocking, command, AppHandle, RunEvent, Wry};
use tauri_plugin_store::{resolve_store_path, StoreExt};

/// Every store the frontend opens.
const STORES: &[&str] = &[
    "settings.json",
    "recording.json",
    "history.json",
    "notes.json",
    "notes-ui.json",
];

/// One save at a time, so the file always ends up with the newest content.
static SAVING: Mutex<()> = Mutex::new(());

/// Replace a file in one step: it has either the old content or the new, never a part.
pub(super) fn write_atomic(path: &Path, bytes: &[u8]) -> io::Result<()> {
    if let Some(folder) = path.parent() {
        fs::create_dir_all(folder)?;
    }
    // In the same folder: a rename between disks would copy
    let mut temp = path.as_os_str().to_owned();
    temp.push(".tmp");
    let temp = PathBuf::from(temp);

    let written = File::create(&temp)
        .and_then(|mut file| {
            file.write_all(bytes)?;
            // On disk before the rename. Otherwise a power cut could leave an empty file
            file.sync_all()
        })
        .and_then(|()| fs::rename(&temp, path));
    if written.is_err() {
        let _ = fs::remove_file(&temp);
    }
    written
}

fn save(app: &AppHandle, name: &str) -> Result<(), String> {
    let _saving = SAVING.lock().unwrap_or_else(PoisonError::into_inner);
    let store = app
        .get_store(name)
        .ok_or_else(|| format!("{name} isn't open."))?;
    let entries: Map<String, Value> = store.entries().into_iter().collect();
    let bytes = serde_json::to_vec_pretty(&entries).map_err(|e| e.to_string())?;
    let path = resolve_store_path(app, name).map_err(|e| e.to_string())?;
    write_atomic(&path, &bytes).map_err(|e| format!("Could not save {name}: {e}"))
}

/// Write an open store to its file.
#[command]
pub async fn save_store(app: AppHandle, name: String) -> Result<(), String> {
    if !STORES.contains(&name.as_str()) {
        return Err(format!("Unknown store \"{name}\"."));
    }
    spawn_blocking(move || save(&app, &name))
        .await
        .map_err(|e| e.to_string())?
}

/// The store plugin also writes every open store when the app quits. Register this plugin before
/// it: plugins get events in that order and a closed store isn't written again.
pub fn save_on_exit() -> TauriPlugin<Wry> {
    Builder::new("save-on-exit")
        .on_event(|app, event| {
            if let RunEvent::Exit = event {
                for name in STORES {
                    if let Some(store) = app.get_store(name) {
                        let _ = save(app, name);
                        store.close_resource();
                    }
                }
            }
        })
        .build()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_dir(name: &str) -> PathBuf {
        std::env::temp_dir().join(format!("swor-store-{name}-{}", std::process::id()))
    }

    fn files_in(dir: &Path) -> io::Result<Vec<String>> {
        fs::read_dir(dir)?
            .map(|entry| Ok(entry?.file_name().to_string_lossy().into_owned()))
            .collect()
    }

    #[test]
    fn replaces_the_whole_file() -> io::Result<()> {
        let dir = test_dir("replace");
        let path = dir.join("history.json");
        write_atomic(&path, b"a long first version")?;
        // Left behind by a crash during an earlier save
        fs::write(dir.join("history.json.tmp"), b"half a ver")?;
        write_atomic(&path, b"second")?;
        assert_eq!(fs::read(&path)?, b"second");
        assert_eq!(files_in(&dir)?, ["history.json"]);
        fs::remove_dir_all(&dir)
    }

    #[test]
    fn keeps_the_old_file_when_writing_fails() -> io::Result<()> {
        let dir = test_dir("fail");
        let path = dir.join("history.json");
        write_atomic(&path, b"old")?;
        // A folder in the way of the temporary file
        fs::create_dir(dir.join("history.json.tmp"))?;
        assert!(write_atomic(&path, b"new").is_err());
        assert_eq!(fs::read(&path)?, b"old");
        fs::remove_dir_all(&dir)
    }
}
