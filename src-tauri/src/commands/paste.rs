use tauri::{AppHandle, Manager};
use std::sync::atomic::Ordering;

/// Atomically: hide float → restore focus → wait → Cmd+V.
/// Everything on the Rust side, no JS round-trips.
///
/// Note: the SELF_TARGET (paste into Swor's own field) case is handled in JS by
/// inserting text directly into the focused element, so it does not call this.
/// This command is reached only for external paste targets.
#[tauri::command]
pub async fn hide_and_paste(app: AppHandle) {
    // 1. Hide the float window
    if let Some(win) = app.get_webview_window("volume-float") {
        let _ = win.hide();
    }

    // 2. Restore focus to the paste target
    #[cfg(target_os = "macos")]
    {
        if super::window::SELF_TARGET.swap(false, Ordering::Relaxed) {
            // Paste into Swor's own focused field — refocus the main window so its
            // last firstResponder (e.g. the note textarea) receives Cmd+V.
            if let Some(main) = app.get_webview_window("main") {
                let _ = main.set_focus();
            }
        } else {
            let pid = super::window::PREV_APP_PID.load(Ordering::Relaxed);
            if pid > 0 {
                super::window::activate_app_pid(pid);
                super::window::PREV_APP_PID.store(0, Ordering::Relaxed);
            }
        }
    }

    // 3. Wait + simulate paste on a dedicated thread
    tauri::async_runtime::spawn_blocking(|| {
        // Wait for macOS to fully activate the target app
        std::thread::sleep(std::time::Duration::from_millis(500));

        // Use osascript on macOS — more reliable than enigo for key simulation
        #[cfg(target_os = "macos")]
        {
            let _ = std::process::Command::new("osascript")
                .arg("-e")
                .arg("tell application \"System Events\" to keystroke \"v\" using command down")
                .output();
        }

        #[cfg(not(target_os = "macos"))]
        {
            use enigo::{Direction, Enigo, Key, Keyboard, Settings};
            if let Ok(mut enigo) = Enigo::new(&Settings::default()) {
                let _ = enigo.key(Key::Control, Direction::Press);
                let _ = enigo.key(Key::Unicode('v'), Direction::Click);
                let _ = enigo.key(Key::Control, Direction::Release);
            }
        }
    })
    .await
    .ok();
}
