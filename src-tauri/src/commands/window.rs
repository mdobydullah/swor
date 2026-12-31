use std::sync::atomic::{AtomicBool, AtomicI32, AtomicUsize, Ordering};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

#[derive(Serialize, Deserialize)]
struct FloatPosition {
    x: i32,
    y: i32,
}

fn position_file_path(app: &AppHandle) -> Option<std::path::PathBuf> {
    app.path().app_data_dir().ok().map(|d| d.join("float-position.json"))
}

fn save_position(app: &AppHandle, x: i32, y: i32) {
    if let Some(path) = position_file_path(app) {
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let pos = FloatPosition { x, y };
        if let Ok(json) = serde_json::to_string(&pos) {
            let _ = std::fs::write(&path, json);
        }
    }
}

fn load_position(app: &AppHandle) -> Option<FloatPosition> {
    let path = position_file_path(app)?;
    let data = std::fs::read_to_string(path).ok()?;
    serde_json::from_str(&data).ok()
}

// Only set the default position once — user's dragged position is kept.
static POSITIONED: AtomicBool = AtomicBool::new(false);

// Stores the NSObjectProtocol activity token (as raw pointer) to end it later.
// 0 = no active token.
static BG_ACTIVITY_TOKEN: AtomicUsize = AtomicUsize::new(0);

// True while the app is hidden to the tray (hide_dock_icon). Lets the recording
// keepalive restore the correct state on exit (stay hidden vs become visible).
static TRAY_HIDDEN: AtomicBool = AtomicBool::new(false);

// Activity token held for the duration of a recording session, with
// NSActivityLatencyCritical so macOS won't throttle/coalesce the timers that
// drive volume metering, silence detection, and chunk rotation — even when Swor
// is in the background behind another app. 0 = no active token.
static REC_ACTIVITY_TOKEN: AtomicUsize = AtomicUsize::new(0);

/// Begin a latency-critical activity so background timers keep firing while
/// recording. Idempotent — a second call with one already active is a no-op.
#[tauri::command]
pub fn begin_recording_activity() {
    #[cfg(target_os = "macos")]
    {
        use objc::{class, msg_send, sel, sel_impl};
        use objc::runtime::Object;
        if REC_ACTIVITY_TOKEN.load(Ordering::Acquire) != 0 {
            return;
        }
        unsafe {
            let process_info: *mut Object = msg_send![class!(NSProcessInfo), processInfo];
            let reason = objc_string("Active dictation recording");
            // NSActivityUserInitiated | NSActivityLatencyCritical
            let options: u64 = 0x00FF_FFFF | 0xFF_0000_0000;
            let token: *mut Object =
                msg_send![process_info, beginActivityWithOptions:options reason:reason];
            let _: () = msg_send![token, retain];
            REC_ACTIVITY_TOKEN.store(token as usize, Ordering::Release);
        }
    }
}

/// Keep the main window alive while recording in the background.
///
/// WebKit fully SUSPENDS a page whose window is occluded/backgrounded — timers
/// stop, so dictation freezes (timer stuck at 00:00). To prevent that we make
/// the main window an invisible, click-through, floating-level overlay: it stays
/// geometrically on top (never occluded → page stays "visible" → not suspended),
/// but the user can't see it and clicks pass through to the app underneath, which
/// keeps key focus for paste.
#[tauri::command]
pub fn enter_recording_keepalive(app: AppHandle) {
    #[cfg(target_os = "macos")]
    {
        use objc::{msg_send, sel, sel_impl};
        use objc::runtime::{Object, BOOL, YES};
        if let Some(win) = app.get_webview_window("main") {
            if let Ok(ns_win) = win.ns_window() {
                unsafe {
                    let ns_win = ns_win as *mut Object;
                    let _: () = msg_send![ns_win, setAlphaValue: 0.0f64];
                    let yes: BOOL = YES;
                    let _: () = msg_send![ns_win, setIgnoresMouseEvents: yes];
                    // NSFloatingWindowLevel = 3 → always above normal app windows.
                    let _: () = msg_send![ns_win, setLevel: 3i64];
                }
            }
        }
    }
}

/// Undo `enter_recording_keepalive`: restore the main window to a normal,
/// visible, interactive state.
#[tauri::command]
pub fn exit_recording_keepalive(app: AppHandle) {
    #[cfg(target_os = "macos")]
    {
        use objc::{msg_send, sel, sel_impl};
        use objc::runtime::{Object, BOOL, NO, YES};
        if let Some(win) = app.get_webview_window("main") {
            if let Ok(ns_win) = win.ns_window() {
                unsafe {
                    let ns_win = ns_win as *mut Object;
                    if TRAY_HIDDEN.load(Ordering::Relaxed) {
                        // Still hidden to tray — keep invisible + click-through and
                        // KEEP floating level so the idle window stays non-occluded
                        // (page alive) to receive the next global shortcut.
                        let _: () = msg_send![ns_win, setLevel: 3i64];
                        let _: () = msg_send![ns_win, setAlphaValue: 0.0f64];
                        let yes: BOOL = YES;
                        let _: () = msg_send![ns_win, setIgnoresMouseEvents: yes];
                    } else {
                        // Restore a normal, visible, interactive window.
                        let _: () = msg_send![ns_win, setLevel: 0i64];
                        let _: () = msg_send![ns_win, setAlphaValue: 1.0f64];
                        let no: BOOL = NO;
                        let _: () = msg_send![ns_win, setIgnoresMouseEvents: no];
                    }
                }
            }
        }
    }
}

/// End the recording activity started by `begin_recording_activity`.
#[tauri::command]
pub fn end_recording_activity() {
    #[cfg(target_os = "macos")]
    {
        use objc::{class, msg_send, sel, sel_impl};
        use objc::runtime::Object;
        let token_ptr = REC_ACTIVITY_TOKEN.swap(0, Ordering::AcqRel);
        if token_ptr != 0 {
            unsafe {
                let process_info: *mut Object = msg_send![class!(NSProcessInfo), processInfo];
                let token = token_ptr as *mut Object;
                let _: () = msg_send![process_info, endActivity: token];
                let _: () = msg_send![token, release];
            }
        }
    }
}

// Saved main window position (physical x, y) so we can restore after hiding.
use std::sync::Mutex;
static MAIN_WINDOW_POS: Mutex<Option<(i32, i32)>> = Mutex::new(None);

// PID of the app that was frontmost when recording started.
// 0 = not captured. i32 because macOS PIDs are signed.
// pub(crate) so paste.rs can access it for atomic restore+paste.
pub(crate) static PREV_APP_PID: AtomicI32 = AtomicI32::new(0);

// Continuously-tracked PID of the most recent frontmost app that is NOT Swor.
// A background poller keeps this current, so paste always has a real target
// even when recording is triggered while Swor itself is frontmost.
pub(crate) static LAST_EXTERNAL_PID: AtomicI32 = AtomicI32::new(0);

// True when Swor itself was frontmost at record start → paste into Swor's own
// focused field instead of restoring an external app ("paste at origin").
pub(crate) static SELF_TARGET: AtomicBool = AtomicBool::new(false);

/// Spawn a background thread that records the last non-Swor frontmost app PID.
/// Call once at app setup. macOS only.
#[cfg(target_os = "macos")]
pub fn start_frontmost_tracker() {
    let our_pid = std::process::id() as i32;
    std::thread::spawn(move || loop {
        if let Some(pid) = frontmost_app_pid() {
            if pid > 0 && pid != our_pid {
                LAST_EXTERNAL_PID.store(pid, Ordering::Relaxed);
            }
        }
        std::thread::sleep(std::time::Duration::from_millis(250));
    });
}

/// Returns the PID of the current frontmost application (macOS only).
#[cfg(target_os = "macos")]
fn frontmost_app_pid() -> Option<i32> {
    use objc::{class, msg_send, sel, sel_impl};
    use objc::runtime::Object;
    unsafe {
        let ws: *mut Object = msg_send![class!(NSWorkspace), sharedWorkspace];
        let front: *mut Object = msg_send![ws, frontmostApplication];
        if front.is_null() {
            return None;
        }
        let pid: i32 = msg_send![front, processIdentifier];
        Some(pid)
    }
}

/// Activates the application identified by `pid` (macOS only).
#[cfg(target_os = "macos")]
pub(crate) fn activate_app_pid(pid: i32) {
    use objc::{class, msg_send, sel, sel_impl};
    use objc::runtime::Object;
    unsafe {
        let ws: *mut Object = msg_send![class!(NSWorkspace), sharedWorkspace];
        let apps: *mut Object = msg_send![ws, runningApplications];
        let count: usize = msg_send![apps, count];
        for i in 0..count {
            let app: *mut Object = msg_send![apps, objectAtIndex: i];
            let app_pid: i32 = msg_send![app, processIdentifier];
            if app_pid == pid {
                // NSApplicationActivateIgnoringOtherApps = 2
                let _: () = msg_send![app, activateWithOptions: 2u64];
                break;
            }
        }
    }
}

/// Save the currently frontmost app's PID — call this BEFORE showing the float window.
/// Skips saving if the frontmost app is Swor itself (e.g. float window was clicked).
/// Returns true if Swor itself was frontmost (paste-at-origin into Swor's own
/// field); false if an external app should receive the paste.
#[tauri::command]
pub fn save_focus() -> bool {
    #[cfg(target_os = "macos")]
    {
        let our_pid = std::process::id() as i32;
        match frontmost_app_pid() {
            // Swor is active → paste into Swor's own focused field.
            Some(pid) if pid == our_pid => {
                SELF_TARGET.store(true, Ordering::Relaxed);
                PREV_APP_PID.store(0, Ordering::Relaxed);
                return true;
            }
            // Another app is active → that's the paste target.
            Some(pid) if pid > 0 => {
                SELF_TARGET.store(false, Ordering::Relaxed);
                PREV_APP_PID.store(pid, Ordering::Relaxed);
                return false;
            }
            // Unknown → fall back to last external app the tracker saw.
            _ => {
                SELF_TARGET.store(false, Ordering::Relaxed);
                PREV_APP_PID.store(LAST_EXTERNAL_PID.load(Ordering::Relaxed), Ordering::Relaxed);
                return false;
            }
        }
    }
    #[cfg(not(target_os = "macos"))]
    false
}

/// Re-activate the app that was frontmost when save_focus was last called.
/// Call this BEFORE simulating paste so the target app regains focus.
#[tauri::command]
pub fn restore_focus() {
    #[cfg(target_os = "macos")]
    {
        let pid = PREV_APP_PID.load(Ordering::Relaxed);
        if pid > 0 {
            activate_app_pid(pid);
            PREV_APP_PID.store(0, Ordering::Relaxed);
        }
    }
}

#[tauri::command]
pub fn show_float_window(app: AppHandle) {
    let Some(win) = app.get_webview_window("volume-float") else {
        return;
    };

    // Ensure the window + webview backgrounds are fully transparent
    #[cfg(target_os = "macos")]
    {
        use objc::{class, msg_send, sel, sel_impl};
        use objc::runtime::{Object, BOOL, NO};
        unsafe {
            let ns_win: *mut Object = win.ns_window().unwrap() as *mut Object;
            let _: () = msg_send![ns_win, setOpaque: NO];
            let clear: *mut Object = msg_send![class!(NSColor), clearColor];
            let _: () = msg_send![ns_win, setBackgroundColor: clear];
            // Make the content view's layer background fully transparent
            let content: *mut Object = msg_send![ns_win, contentView];
            if !content.is_null() {
                let _: () = msg_send![content, setWantsLayer: true as BOOL];
                let layer: *mut Object = msg_send![content, layer];
                if !layer.is_null() {
                    extern "C" {
                        fn CGColorCreateGenericRGB(r: f64, g: f64, b: f64, a: f64) -> *mut Object;
                    }
                    let transparent = CGColorCreateGenericRGB(0.0, 0.0, 0.0, 0.0);
                    let _: () = msg_send![layer, setBackgroundColor: transparent];
                }
            }
        }
    }

    // Tell the WKWebView to stop drawing its own opaque background
    let _ = win.with_webview(|wv| {
        #[cfg(target_os = "macos")]
        {
            use objc::{msg_send, sel, sel_impl};
            use objc::runtime::{Object, NO};
            unsafe {
                let wk: *mut Object = wv.inner() as *mut Object;
                let _: () = msg_send![wk, _setDrawsBackground: NO];
            }
        }
    });

    let _ = win.show();
    let _ = win.set_always_on_top(true);

    // Set position only on first show: restore saved position or default to bottom-right
    if !POSITIONED.load(Ordering::Relaxed) {
        if let Some(saved) = load_position(&app) {
            let _ = win.set_position(tauri::LogicalPosition::new(saved.x, saved.y));
        } else if let Ok(Some(monitor)) = win.current_monitor() {
            let scale = monitor.scale_factor();
            let size = monitor.size();
            let logical_w = (size.width as f64 / scale) as i32;
            let logical_h = (size.height as f64 / scale) as i32;
            let x = logical_w - 260;
            let y = logical_h - 90;
            let _ = win.set_position(tauri::LogicalPosition::new(x, y));
        }
        POSITIONED.store(true, Ordering::Relaxed);
    }
}

#[tauri::command]
pub fn hide_float_window(app: AppHandle) {
    if let Some(win) = app.get_webview_window("volume-float") {
        // Persist position so it survives app restarts
        if let Ok(pos) = win.outer_position() {
            if let Ok(Some(monitor)) = win.current_monitor() {
                let scale = monitor.scale_factor();
                let lx = (pos.x as f64 / scale) as i32;
                let ly = (pos.y as f64 / scale) as i32;
                save_position(&app, lx, ly);
            }
        }
        let _ = win.hide();
    }
}

/// Hide the main window and remove from Dock.
/// Uses setAlphaValue:0 (NOT orderOut/off-screen) so the window stays on-screen
/// and macOS occlusion reports it "visible" — this keeps WebKit from throttling
/// setInterval, so the audio volume loop + chunk timers keep running during
/// background dictation. The window is made click-through so the invisible
/// frame can't eat clicks.
#[tauri::command]
pub fn hide_dock_icon(app: AppHandle) {
    #[cfg(target_os = "macos")]
    {
        use objc::{class, msg_send, sel, sel_impl};
        use objc::runtime::{Object, BOOL, YES};
        unsafe {
            // Make the main window invisible without hiding it (keeps webview alive)
            if let Some(win) = app.get_webview_window("main") {
                // Record position so show_dock_icon can restore it unchanged.
                if let Ok(pos) = win.outer_position() {
                    if let Ok(mut saved) = MAIN_WINDOW_POS.lock() {
                        *saved = Some((pos.x, pos.y));
                    }
                }

                if let Ok(ns_win) = win.ns_window() {
                    let ns_win = ns_win as *mut Object;
                    let _: () = msg_send![ns_win, setAlphaValue: 0.0f64];
                    // Pass clicks through the invisible window.
                    let yes: BOOL = YES;
                    let _: () = msg_send![ns_win, setIgnoresMouseEvents: yes];
                    // Float above other apps so the invisible window is NEVER
                    // occluded — otherwise WebKit suspends the page while idle
                    // in the tray and the global-shortcut JS callback dies, so
                    // Alt+D could never start a recording. NSFloatingWindowLevel = 3.
                    let _: () = msg_send![ns_win, setLevel: 3i64];
                }
            }

            // Begin activity to prevent App Nap
            let process_info: *mut Object = msg_send![class!(NSProcessInfo), processInfo];
            let reason = objc_string("Background dictation active");
            let options: u64 = 0x00FF_FFFF; // NSActivityUserInitiated
            let token: *mut Object =
                msg_send![process_info, beginActivityWithOptions:options reason:reason];
            let _: () = msg_send![token, retain];
            BG_ACTIVITY_TOKEN.store(token as usize, Ordering::Release);

            let ns_app: *mut Object = msg_send![class!(NSApplication), sharedApplication];
            // NSApplicationActivationPolicyAccessory = 1
            let _: () = msg_send![ns_app, setActivationPolicy: 1i64];

            TRAY_HIDDEN.store(true, Ordering::Relaxed);
        }
    }
}

/// Show the main window and restore Dock icon.
#[tauri::command]
pub fn show_dock_icon(app: AppHandle) {
    #[cfg(target_os = "macos")]
    {
        use objc::{class, msg_send, sel, sel_impl};
        use objc::runtime::{Object, BOOL, NO};
        unsafe {
            // End the background activity
            let token_ptr = BG_ACTIVITY_TOKEN.swap(0, Ordering::AcqRel);
            if token_ptr != 0 {
                let process_info: *mut Object = msg_send![class!(NSProcessInfo), processInfo];
                let token = token_ptr as *mut Object;
                let _: () = msg_send![process_info, endActivity: token];
                let _: () = msg_send![token, release];
            }

            let ns_app: *mut Object = msg_send![class!(NSApplication), sharedApplication];
            // NSApplicationActivationPolicyRegular = 0
            let _: () = msg_send![ns_app, setActivationPolicy: 0i64];

            // Restore the main window
            if let Some(win) = app.get_webview_window("main") {
                if let Ok(ns_win) = win.ns_window() {
                    let ns_win = ns_win as *mut Object;
                    let _: () = msg_send![ns_win, setAlphaValue: 1.0f64];
                    // Re-enable mouse events (undo the click-through from hide).
                    let no: BOOL = NO;
                    let _: () = msg_send![ns_win, setIgnoresMouseEvents: no];
                    // Drop back to a normal window level.
                    let _: () = msg_send![ns_win, setLevel: 0i64];
                }

                // Restore to saved position, or center as fallback
                let saved = MAIN_WINDOW_POS.lock().ok().and_then(|g| *g);
                if let Some((x, y)) = saved {
                    let _ = win.set_position(tauri::PhysicalPosition::new(x, y));
                } else {
                    let _ = win.center();
                }

                let _ = win.show();
                let _ = win.set_focus();
            }

            TRAY_HIDDEN.store(false, Ordering::Relaxed);
        }
    }
}

/// Create an NSString from a &str.
#[cfg(target_os = "macos")]
unsafe fn objc_string(s: &str) -> *mut objc::runtime::Object {
    use objc::{class, msg_send, sel, sel_impl};
    use objc::runtime::Object;
    let ns_string: *mut Object =
        msg_send![class!(NSString), alloc];
    let ns_string: *mut Object =
        msg_send![ns_string, initWithBytes:s.as_ptr() length:s.len() encoding:4u64]; // NSUTF8StringEncoding = 4
    ns_string
}
