use tauri::AppHandle;
#[cfg(target_os = "macos")]
use std::sync::atomic::Ordering;

/// Atomically: hide float → restore focus → wait → Cmd+V.
/// Everything on the Rust side, no JS round-trips.
///
/// Only for other apps: text for Swor's own field is inserted by JS.
///
/// Fails with a user-facing reason when the text could not be pasted.
#[tauri::command]
pub async fn hide_and_paste(app: AppHandle) -> Result<(), String> {
    // 1. Hide the float window
    super::window::hide_float(&app);

    // 2. Restore focus to the paste target. Usually it still has it.
    #[cfg(target_os = "macos")]
    let target = {
        let pid = super::window::PREV_APP_PID.swap(0, Ordering::Relaxed);
        if pid <= 0 {
            return Err("No other app was in use when you started.".into());
        }
        if !super::window::activate_app_pid(pid) {
            return Err("The app you were dictating into was closed.".into());
        }
        pid
    };

    // 3. Wait + simulate paste on a dedicated thread
    tauri::async_runtime::spawn_blocking(move || {
        // Wait for macOS to fully activate the target app
        std::thread::sleep(std::time::Duration::from_millis(500));
        #[cfg(target_os = "macos")]
        if !wait_until_frontmost(target) {
            return Err("macOS didn't switch back to the app you were dictating into.".into());
        }

        send_paste_keystroke()
    })
    .await
    .map_err(|e| format!("Pasting stopped unexpectedly: {e}"))?
}

/// Give a slow app another second. The keystroke goes to whatever app is frontmost, so
/// it must not be sent before the target is.
#[cfg(target_os = "macos")]
fn wait_until_frontmost(pid: i32) -> bool {
    for _ in 0..20 {
        if super::window::frontmost_app_pid() == Some(pid) {
            return true;
        }
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    false
}

/// osascript is more reliable than enigo for key simulation on macOS.
#[cfg(target_os = "macos")]
fn send_paste_keystroke() -> Result<(), String> {
    let output = std::process::Command::new("osascript")
        .arg("-e")
        .arg("tell application \"System Events\" to keystroke \"v\" using command down")
        .output()
        .map_err(|e| format!("Could not run osascript: {e}"))?;
    if output.status.success() {
        return Ok(());
    }
    Err(describe_osascript_error(
        &String::from_utf8_lossy(&output.stderr),
        super::permissions::accessibility_pane(),
    ))
}

/// Error numbers are used because the messages around them are localized.
#[cfg(target_os = "macos")]
fn describe_osascript_error(stderr: &str, pane: &str) -> String {
    // 1002: keystrokes not allowed; -25211: assistive access denied
    if stderr.contains("(1002)") || stderr.contains("(-25211)") {
        return format!("Swor needs access to paste. Turn it on in System Settings → Privacy & Security → {pane}.");
    }
    // -1743: not authorized to send Apple events
    if stderr.contains("(-1743)") {
        return "Swor isn't allowed to control System Events. Turn it on in System Settings → Privacy & Security → Automation.".into();
    }
    format!("macOS refused the paste keystroke: {}", stderr.trim())
}

#[cfg(not(target_os = "macos"))]
fn send_paste_keystroke() -> Result<(), String> {
    use enigo::{Direction, Enigo, Key, Keyboard, Settings};
    let failed = |e: &dyn std::fmt::Display| format!("Could not send the paste keystroke: {e}");

    let mut enigo = Enigo::new(&Settings::default()).map_err(|e| failed(&e))?;
    enigo
        .key(Key::Control, Direction::Press)
        .map_err(|e| failed(&e))?;
    let pasted = enigo.key(Key::Unicode('v'), Direction::Click);
    // Always released: Ctrl would otherwise stay held down for the user
    let released = enigo.key(Key::Control, Direction::Release);
    pasted.and(released).map_err(|e| failed(&e))
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::*;

    #[test]
    fn explains_missing_permissions() {
        let denied = "36:50: execution error: System Events got an error: osascript is not allowed to send keystrokes. (1002)\n";
        assert!(describe_osascript_error(denied, "Accessibility").contains("→ Accessibility."));
        let events = "execution error: Not authorized to send Apple events to System Events. (-1743)";
        assert!(describe_osascript_error(events, "Accessibility").contains("→ Automation"));
        assert!(describe_osascript_error("boom\n", "Accessibility").ends_with(": boom"));
    }
}
