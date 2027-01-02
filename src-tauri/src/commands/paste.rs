use tauri::AppHandle;
#[cfg(any(target_os = "macos", windows))]
use std::sync::atomic::Ordering;

#[cfg(target_os = "macos")]
use super::window::PREV_APP_PID as CHOSEN;
#[cfg(windows)]
use super::window::PREV_WINDOW as CHOSEN;

/// Atomically: hide float → restore focus → wait → Cmd+V (Ctrl+V outside macOS).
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
    #[cfg(any(target_os = "macos", windows))]
    let target = activate_target()?;

    // 3. Wait + simulate paste on a dedicated thread
    tauri::async_runtime::spawn_blocking(move || {
        // Wait for the system to fully activate the target app
        std::thread::sleep(std::time::Duration::from_millis(500));
        #[cfg(any(target_os = "macos", windows))]
        if !wait_until_frontmost(target) {
            let system = if cfg!(windows) { "Windows" } else { "macOS" };
            return Err(format!(
                "{system} didn't switch back to the app you were dictating into."
            ));
        }

        send_paste_keystroke()
    })
    .await
    .map_err(|e| format!("Pasting stopped unexpectedly: {e}"))?
}

/// Put text on the clipboard and paste it, but only if the app chosen when the recording started is
/// in front right now. Returns whether it was. If not, the clipboard is left alone.
///
/// For pasting during a recording: the float stays, no app is activated and the target is kept.
///
/// Fails with a user-facing reason when the text could not be pasted.
#[tauri::command]
pub async fn paste_if_frontmost(app: AppHandle, text: String) -> Result<bool, String> {
    #[cfg(any(target_os = "macos", windows))]
    {
        use tauri_plugin_clipboard_manager::ClipboardExt;

        let target = CHOSEN.load(Ordering::Relaxed);
        #[cfg(debug_assertions)]
        eprintln!("[paste] while speaking: target={target} chars={}", text.chars().count());
        if target == 0 {
            return Ok(false);
        }
        tauri::async_runtime::spawn_blocking(move || {
            if !is_frontmost(target) {
                #[cfg(debug_assertions)]
                eprintln!("[paste] while speaking: target isn't in front");
                return Ok(false);
            }
            app.clipboard()
                .write_text(text)
                .map_err(|e| format!("Could not write to the clipboard: {e}"))?;
            send_paste_keystroke()?;
            Ok(true)
        })
        .await
        .map_err(|e| format!("Pasting stopped unexpectedly: {e}"))?
    }
    // The app in front isn't known there
    #[cfg(not(any(target_os = "macos", windows)))]
    {
        let _ = (app, text);
        Ok(false)
    }
}

/// What identifies the paste target: the app's PID on macOS, the window's handle on Windows.
#[cfg(target_os = "macos")]
type Target = i32;
#[cfg(windows)]
type Target = isize;

/// Bring the app chosen when the recording started back to the front.
#[cfg(any(target_os = "macos", windows))]
fn activate_target() -> Result<Target, String> {
    #[cfg(target_os = "macos")]
    use super::window::activate_app_pid as activate;
    #[cfg(windows)]
    use super::window::activate_window as activate;

    let target = CHOSEN.swap(0, Ordering::Relaxed);
    if target == 0 {
        return Err("No other app was in use when you started.".into());
    }
    if !activate(target) {
        return Err("The app you were dictating into was closed.".into());
    }
    Ok(target)
}

#[cfg(target_os = "macos")]
fn is_frontmost(target: Target) -> bool {
    super::window::frontmost_app_pid() == Some(target)
}

#[cfg(windows)]
fn is_frontmost(target: Target) -> bool {
    super::window::foreground_window() == target
}

/// Give a slow app another second. The keystroke goes to whatever app is frontmost, so
/// it must not be sent before the target is.
#[cfg(any(target_os = "macos", windows))]
fn wait_until_frontmost(target: Target) -> bool {
    for _ in 0..20 {
        if is_frontmost(target) {
            return true;
        }
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    false
}

/// Have System Events do something. The first time, macOS asks the user whether Swor may control
/// it. Fails with what osascript printed.
#[cfg(target_os = "macos")]
pub(super) fn tell_system_events(command: &str) -> Result<(), String> {
    let output = std::process::Command::new("osascript")
        .arg("-e")
        .arg(format!("tell application \"System Events\" to {command}"))
        .output()
        .map_err(|e| format!("Could not run osascript: {e}"))?;
    if output.status.success() {
        return Ok(());
    }
    Err(String::from_utf8_lossy(&output.stderr).into_owned())
}

/// osascript is more reliable than enigo for key simulation on macOS.
#[cfg(target_os = "macos")]
fn send_paste_keystroke() -> Result<(), String> {
    tell_system_events("keystroke \"v\" using command down").map_err(|stderr| {
        describe_osascript_error(&stderr, super::permissions::accessibility_pane())
    })
}

/// Error numbers are used because the messages around them are localized.
#[cfg(target_os = "macos")]
fn describe_osascript_error(stderr: &str, pane: &str) -> String {
    // 1002: keystrokes not allowed; -25211: assistive access denied
    if stderr.contains("(1002)") || stderr.contains("(-25211)") {
        // An update changes Swor's signature: macOS still lists it but no longer counts it
        return format!("Swor isn't allowed to paste. Open Settings → Permissions in Swor to allow it. If Swor is already listed under {pane}, remove it and add it again.");
    }
    // -1743: not authorized to send Apple events
    if stderr.contains("(-1743)") {
        return "Swor isn't allowed to control System Events, which presses the keys. Open Settings → Permissions in Swor to allow it.".into();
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
        let message = describe_osascript_error(denied, "Accessibility");
        assert!(message.contains("Settings → Permissions"));
        assert!(message.ends_with(
            "If Swor is already listed under Accessibility, remove it and add it again."
        ));
        let events = "execution error: Not authorized to send Apple events to System Events. (-1743)";
        assert!(describe_osascript_error(events, "Accessibility").contains("System Events"));
        assert!(describe_osascript_error("boom\n", "Accessibility").ends_with(": boom"));
    }
}
