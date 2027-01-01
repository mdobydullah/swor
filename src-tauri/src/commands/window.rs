#[cfg(windows)]
use std::sync::atomic::AtomicIsize;
use std::sync::atomic::{AtomicBool, Ordering};
#[cfg(target_os = "macos")]
use std::sync::atomic::{AtomicI32, AtomicUsize};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};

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
        let pos = FloatPosition { x, y };
        if let Ok(json) = serde_json::to_string(&pos) {
            let _ = super::storage::write_atomic(&path, json.as_bytes());
        }
    }
}

fn load_position(app: &AppHandle) -> Option<FloatPosition> {
    let path = position_file_path(app)?;
    let data = std::fs::read_to_string(path).ok()?;
    serde_json::from_str(&data).ok()
}

// Only set the default position once: the user's dragged position is kept.
static POSITIONED: AtomicBool = AtomicBool::new(false);

// Stores the NSObjectProtocol activity token (as raw pointer) to end it later.
// 0 = no active token.
#[cfg(target_os = "macos")]
static BG_ACTIVITY_TOKEN: AtomicUsize = AtomicUsize::new(0);

// True while the app is hidden to the tray (hide_dock_icon). Lets the recording
// keepalive restore the correct state on exit (stay hidden vs become visible).
static TRAY_HIDDEN: AtomicBool = AtomicBool::new(false);

// Activity token held for the duration of a recording session, with
// NSActivityLatencyCritical so macOS won't throttle/coalesce the timers that
// drive volume metering, silence detection and chunk rotation, even when Swor
// is in the background behind another app. 0 = no active token.
#[cfg(target_os = "macos")]
static REC_ACTIVITY_TOKEN: AtomicUsize = AtomicUsize::new(0);

/// Begin a latency-critical activity so background timers keep firing while
/// recording. Idempotent: a second call with one already active is a no-op.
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
/// WebKit fully SUSPENDS a page whose window is occluded/backgrounded. Timers
/// stop, so dictation freezes (timer stuck at 00:00). To prevent that we make
/// the main window an invisible, click-through, floating-level overlay: it stays
/// geometrically on top (never occluded → page stays "visible" → not suspended),
/// but the user can't see it and clicks pass through to the app underneath, which
/// keeps key focus for paste.
#[tauri::command]
pub fn enter_recording_keepalive(app: AppHandle) {
    #[cfg(not(target_os = "macos"))]
    let _ = app;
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
    #[cfg(not(target_os = "macos"))]
    let _ = app;
    #[cfg(target_os = "macos")]
    {
        use objc::{msg_send, sel, sel_impl};
        use objc::runtime::{Object, BOOL, NO, YES};
        if let Some(win) = app.get_webview_window("main") {
            if let Ok(ns_win) = win.ns_window() {
                unsafe {
                    let ns_win = ns_win as *mut Object;
                    if TRAY_HIDDEN.load(Ordering::Relaxed) {
                        // Still hidden to tray: keep invisible + click-through and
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
#[cfg(target_os = "macos")]
static MAIN_WINDOW_POS: Mutex<Option<(i32, i32)>> = Mutex::new(None);

// PID of the app that receives the paste, chosen when recording started.
// 0 = none. i32 because macOS PIDs are signed.
// pub(crate) so paste.rs can access it for atomic restore+paste.
#[cfg(target_os = "macos")]
pub(crate) static PREV_APP_PID: AtomicI32 = AtomicI32::new(0);

// Continuously-tracked PID of the most recent frontmost app that is NOT Swor.
// A background poller keeps this current, so the float has a real target even when
// Swor itself is frontmost.
#[cfg(target_os = "macos")]
static LAST_EXTERNAL_PID: AtomicI32 = AtomicI32::new(0);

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
pub(crate) fn frontmost_app_pid() -> Option<i32> {
    use objc::{class, msg_send, sel, sel_impl};
    use objc::runtime::Object;
    // Also called from threads that have no autorelease pool of their own
    objc::rc::autoreleasepool(|| unsafe {
        let ws: *mut Object = msg_send![class!(NSWorkspace), sharedWorkspace];
        let front: *mut Object = msg_send![ws, frontmostApplication];
        if front.is_null() {
            return None;
        }
        let pid: i32 = msg_send![front, processIdentifier];
        Some(pid)
    })
}

/// Run `f` with the running application identified by `pid`, if there is one.
#[cfg(target_os = "macos")]
fn with_running_app<T>(pid: i32, f: impl FnOnce(*mut objc::runtime::Object) -> T) -> Option<T> {
    use objc::{class, msg_send, sel, sel_impl};
    use objc::runtime::Object;
    if pid <= 0 {
        return None;
    }
    objc::rc::autoreleasepool(|| {
        let app: *mut Object = unsafe {
            msg_send![class!(NSRunningApplication), runningApplicationWithProcessIdentifier: pid]
        };
        (!app.is_null()).then(|| f(app))
    })
}

/// Make the application identified by `pid` the active one. Leaves it alone if it
/// already is. Returns false if it is no longer running (macOS only).
#[cfg(target_os = "macos")]
pub(crate) fn activate_app_pid(pid: i32) -> bool {
    use objc::{msg_send, sel, sel_impl};
    with_running_app(pid, |app| {
        if frontmost_app_pid() != Some(pid) {
            // NSApplicationActivateIgnoringOtherApps = 2
            let _: () = unsafe { msg_send![app, activateWithOptions: 2u64] };
        }
    })
    .is_some()
}

/// The window that receives the paste, chosen when recording started. 0 = none.
/// Windows brings single windows to the front, not apps, so this takes the place of PREV_APP_PID.
#[cfg(windows)]
pub(crate) static PREV_WINDOW: AtomicIsize = AtomicIsize::new(0);

/// The most recent foreground window that is NOT Swor's, kept current like LAST_EXTERNAL_PID.
#[cfg(windows)]
static LAST_EXTERNAL_WINDOW: AtomicIsize = AtomicIsize::new(0);

/// Spawn a background thread that records the last foreground window of another app.
/// Call once at app setup.
#[cfg(windows)]
pub fn start_frontmost_tracker() {
    let our_pid = std::process::id() as i32;
    std::thread::spawn(move || loop {
        let window = foreground_window();
        if window_pid(window).is_some_and(|pid| pid != our_pid) && !is_taskbar(window) {
            LAST_EXTERNAL_WINDOW.store(window, Ordering::Relaxed);
        }
        std::thread::sleep(std::time::Duration::from_millis(250));
    });
}

/// The window the user is working in. 0 while Windows is switching between two.
#[cfg(windows)]
pub(crate) fn foreground_window() -> isize {
    use windows_sys::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    unsafe { GetForegroundWindow() as isize }
}

/// The PID of the app that owns `window` or None if the window no longer exists.
#[cfg(windows)]
fn window_pid(window: isize) -> Option<i32> {
    use windows_sys::Win32::UI::WindowsAndMessaging::GetWindowThreadProcessId;
    let mut pid = 0u32;
    unsafe { GetWindowThreadProcessId(window as _, &mut pid) };
    (pid != 0).then_some(pid as i32)
}

/// Whether `window` is the taskbar or its list of hidden icons. They come to the foreground when
/// the user clicks an icon there, Swor's own included, but nobody dictates into them.
#[cfg(windows)]
fn is_taskbar(window: isize) -> bool {
    use windows_sys::Win32::UI::WindowsAndMessaging::GetClassNameW;
    let mut name = [0u16; 64];
    let length = unsafe { GetClassNameW(window as _, name.as_mut_ptr(), name.len() as i32) };
    let name = String::from_utf16_lossy(&name[..length.max(0) as usize]);
    matches!(
        name.as_str(),
        "Shell_TrayWnd"
            | "Shell_SecondaryTrayWnd"
            | "NotifyIconOverflowWindow"
            | "TopLevelWindowForOverflowXamlIsland"
    )
}

/// Bring `window` to the foreground. Leaves it alone if it already is there. Returns false if it
/// no longer exists. Windows may refuse the switch, so check `foreground_window` afterwards.
#[cfg(windows)]
pub(crate) fn activate_window(window: isize) -> bool {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        IsIconic, IsWindow, SetForegroundWindow, ShowWindowAsync, SW_RESTORE,
    };
    let hwnd = window as windows_sys::Win32::Foundation::HWND;
    unsafe {
        if IsWindow(hwnd) == 0 {
            return false;
        }
        if foreground_window() != window {
            // A minimized window would become active without opening and lose the keystroke
            if IsIconic(hwnd) != 0 {
                ShowWindowAsync(hwnd, SW_RESTORE);
            }
            SetForegroundWindow(hwnd);
        }
    }
    true
}

/// Where dictated text goes.
#[cfg(any(target_os = "macos", windows, test))]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum PasteTarget {
    /// The field focused in Swor's main window.
    Swor,
    /// Another app, by PID.
    App(i32),
    /// No app is known: the text stays on the clipboard.
    Nowhere,
}

/// Choose the paste target when a recording starts. `last_external` is the last app
/// other than Swor that was frontmost (0 if none). `in_swor_field` tells whether Swor's main
/// window has the keyboard, with the cursor in a text field.
#[cfg(any(target_os = "macos", windows, test))]
fn choose_paste_target(
    frontmost: Option<i32>,
    our_pid: i32,
    last_external: i32,
    from_float: bool,
    in_swor_field: bool,
) -> PasteTarget {
    match frontmost {
        Some(pid) if pid == our_pid => {
            // The float is meant for other apps, so it only targets Swor when the
            // user is really writing there.
            if from_float && !in_swor_field && last_external > 0 {
                PasteTarget::App(last_external)
            } else {
                PasteTarget::Swor
            }
        }
        Some(pid) if pid > 0 => PasteTarget::App(pid),
        _ if last_external > 0 => PasteTarget::App(last_external),
        _ => PasteTarget::Nowhere,
    }
}

/// Choose and remember where the dictated text goes: call this BEFORE showing the
/// float window. `from_float` is true when the float's mic button started the
/// recording, `in_text_field` when the main window's page has a text field focused.
///
/// A start from the float while Swor is frontmost goes to the last other app, unless
/// the user is writing in Swor's main window. That app is brought back to the front,
/// so the user sees where the text will go.
///
/// Returns true to paste into Swor's own field, false for another app.
#[tauri::command]
pub fn save_focus(app: AppHandle, from_float: bool, in_text_field: bool) -> bool {
    #[cfg(target_os = "macos")]
    {
        let frontmost = frontmost_app_pid();
        let our_pid = std::process::id() as i32;
        let last_external = LAST_EXTERNAL_PID.load(Ordering::Relaxed);
        let last_external = with_running_app(last_external, |_| last_external).unwrap_or(0);
        let main_has_keyboard = app
            .get_webview_window("main")
            .is_some_and(|win| win.is_focused().unwrap_or(false));

        let target = choose_paste_target(
            frontmost,
            our_pid,
            last_external,
            from_float,
            in_text_field && main_has_keyboard,
        );
        #[cfg(debug_assertions)]
        eprintln!(
            "[focus] from_float={from_float} in_text_field={in_text_field} \
             main_has_keyboard={main_has_keyboard} frontmost={frontmost:?} swor={our_pid} \
             last_external={last_external} -> {target:?}"
        );

        let pid = if let PasteTarget::App(pid) = target { pid } else { 0 };
        PREV_APP_PID.store(pid, Ordering::Relaxed);
        if pid > 0 && frontmost == Some(our_pid) {
            activate_app_pid(pid);
        }
        target == PasteTarget::Swor
    }
    #[cfg(windows)]
    {
        let foreground = foreground_window();
        let our_pid = std::process::id() as i32;
        // Not is_focused(): it is false while the page inside the window has the keyboard
        let main_has_keyboard = app
            .get_webview_window("main")
            .and_then(|win| win.hwnd().ok())
            .is_some_and(|hwnd| hwnd.0 as isize == foreground);
        // Nobody writes in the taskbar or the float. They count as no app, so the text goes to the
        // app used before.
        let frontmost = window_pid(foreground)
            .filter(|pid| !is_taskbar(foreground) && (*pid != our_pid || main_has_keyboard));
        let last_window = LAST_EXTERNAL_WINDOW.load(Ordering::Relaxed);
        let last_external = window_pid(last_window).unwrap_or(0);

        let target = choose_paste_target(
            frontmost,
            our_pid,
            last_external,
            from_float,
            in_text_field && main_has_keyboard,
        );
        #[cfg(debug_assertions)]
        eprintln!(
            "[focus] from_float={from_float} in_text_field={in_text_field} \
             main_has_keyboard={main_has_keyboard} frontmost={frontmost:?} swor={our_pid} \
             last_external={last_external} -> {target:?}"
        );

        let window = match target {
            PasteTarget::App(pid) if frontmost == Some(pid) => foreground,
            PasteTarget::App(_) => last_window,
            PasteTarget::Swor | PasteTarget::Nowhere => 0,
        };
        PREV_WINDOW.store(window, Ordering::Relaxed);
        if window != 0 {
            activate_window(window);
        }
        target == PasteTarget::Swor
    }
    #[cfg(not(any(target_os = "macos", windows)))]
    {
        let _ = (app, from_float, in_text_field);
        false
    }
}

/// Keep clicks on the float from activating Swor, which would take the keyboard away
/// from the text field the user is dictating into. Call once at app setup.
///
/// This is what the non-activating style of an NSPanel does. Tao can only create an
/// NSWindow. Changing that afterwards doesn't work: the window server keeps the
/// flag it got when the window was created (a click still activates the app) and
/// swapping the class breaks AppKit's observers of the window (it crashes when
/// closed). So the flag is set directly, through AppKit's private setter.
#[cfg(target_os = "macos")]
pub fn keep_float_from_activating(app: &AppHandle) {
    use objc::{msg_send, sel, sel_impl};
    use objc::runtime::{Object, BOOL, YES};
    let Some(win) = app.get_webview_window(FLOAT_LABEL) else {
        return;
    };
    let Ok(ns_win) = win.ns_window() else {
        return;
    };
    let ns_win = ns_win as *mut Object;
    let supported: BOOL =
        unsafe { msg_send![ns_win, respondsToSelector: sel!(_setPreventsActivation:)] };
    if supported == YES {
        let _: () = unsafe { msg_send![ns_win, _setPreventsActivation: YES] };
        // It has no text input, so it never needs the keyboard. Only done together with
        // the above: if a click did activate Swor, the main window would get the
        // keyboard instead and look as if the user had been writing there.
        let _ = win.set_focusable(false);
    }
    #[cfg(debug_assertions)]
    unsafe {
        let can_key: BOOL = msg_send![ns_win, canBecomeKeyWindow];
        let can_main: BOOL = msg_send![ns_win, canBecomeMainWindow];
        let mask: usize = msg_send![ns_win, styleMask];
        let behavior: usize = msg_send![ns_win, collectionBehavior];
        eprintln!(
            "[focus] float: class={} non_activating={} can_become_key={} can_become_main={} \
             style_mask={mask:#x} collection_behavior={behavior:#x}",
            (*ns_win).class().name(),
            supported == YES,
            can_key == YES,
            can_main == YES,
        );
    }
}

/// Keep the float from taking the keyboard, neither with a click nor when it is created. Call it
/// before the windows are created: wry focuses the page of a new window unless `focus` is off.
/// That makes the window the active one, even while it is hidden.
///
/// Not in tauri.conf.json, which macOS reads too.
#[cfg(windows)]
pub fn keep_float_from_activating(config: &mut tauri::Config) {
    for window in &mut config.app.windows {
        if window.label == FLOAT_LABEL {
            window.focus = false;
            window.focusable = false;
        }
    }
}

/// Show the float above all other windows or hide it, without activating it. Tao's `show()`
/// activates a window. Tao doesn't learn about this change, so its `hide()` would do nothing:
/// always use this for both.
#[cfg(windows)]
fn set_float_visible(win: &WebviewWindow, visible: bool) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        SetWindowPos, HWND_TOPMOST, SWP_HIDEWINDOW, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
        SWP_SHOWWINDOW,
    };
    let Ok(hwnd) = win.hwnd() else {
        return;
    };
    let change = if visible { SWP_SHOWWINDOW } else { SWP_HIDEWINDOW };
    let flags = change | SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE;
    unsafe { SetWindowPos(hwnd.0 as _, HWND_TOPMOST, 0, 0, 0, 0, flags) };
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
        #[cfg(not(target_os = "macos"))]
        let _ = wv;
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

    // `show()` is makeKeyAndOrderFront on macOS, which would take the keyboard
    // away from Swor's own window when it is the active app. Only order it in.
    #[cfg(target_os = "macos")]
    {
        use objc::{msg_send, sel, sel_impl};
        use objc::runtime::Object;
        if let Ok(ns_win) = win.ns_window() {
            let _: () = unsafe { msg_send![ns_win as *mut Object, orderFrontRegardless] };
        }
    }
    #[cfg(windows)]
    set_float_visible(&win, true);
    #[cfg(not(any(target_os = "macos", windows)))]
    let _ = win.show();
    #[cfg(not(windows))]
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
    hide_float(&app);
}

/// Hide the float at its normal size, remember where it was and tell its page so
/// that it stops all animation work.
pub(crate) fn hide_float(app: &AppHandle) {
    let Some(win) = app.get_webview_window(FLOAT_LABEL) else {
        return;
    };
    // Before its first show the window is not at the user's position yet, so
    // saving here would overwrite the stored one.
    if !win.is_visible().unwrap_or(false) {
        return;
    }
    if let Some(pos) = collapse_float(&win).or_else(|| win.outer_position().ok()) {
        if let Ok(Some(monitor)) = win.current_monitor() {
            let scale = monitor.scale_factor();
            save_position(app, (pos.x as f64 / scale) as i32, (pos.y as f64 / scale) as i32);
        }
    }
    #[cfg(windows)]
    set_float_visible(&win, false);
    #[cfg(not(windows))]
    let _ = win.hide();
    let _ = app.emit_to(FLOAT_LABEL, "float-hidden", ());
}

const FLOAT_LABEL: &str = "volume-float";

/// Where the float was before it grew for a notice, in physical pixels.
struct ExpandedFloat {
    home: PhysicalPosition<i32>,
    home_size: PhysicalSize<u32>,
    expanded: PhysicalPosition<i32>,
}

static EXPANDED_FLOAT: Mutex<Option<ExpandedFloat>> = Mutex::new(None);

/// Top-left corner for the grown float: centred on the pill, growing away from the
/// nearer (top or bottom) screen edge and kept inside the usable screen area.
fn expanded_origin(
    home: PhysicalPosition<i32>,
    home_size: PhysicalSize<u32>,
    size: PhysicalSize<u32>,
    area_pos: PhysicalPosition<i32>,
    area_size: PhysicalSize<u32>,
) -> PhysicalPosition<i32> {
    let (width, height) = (size.width as i32, size.height as i32);
    let (area_w, area_h) = (area_size.width as i32, area_size.height as i32);
    let home_h = home_size.height as i32;

    let x = home.x + (home_size.width as i32 - width) / 2;
    let in_lower_half = home.y + home_h / 2 > area_pos.y + area_h / 2;
    let y = if in_lower_half { home.y + home_h - height } else { home.y };

    PhysicalPosition::new(
        x.min(area_pos.x + area_w - width).max(area_pos.x),
        y.min(area_pos.y + area_h - height).max(area_pos.y),
    )
}

fn set_float_size(win: &WebviewWindow, size: PhysicalSize<u32>) {
    // GTK ignores resize requests on non-resizable windows
    let toggle_resizable = cfg!(target_os = "linux");
    if toggle_resizable {
        let _ = win.set_resizable(true);
    }
    let _ = win.set_size(size);
    if toggle_resizable {
        let _ = win.set_resizable(false);
    }
}

/// Grow the float to `width` x `height` (logical pixels) to fit a notice.
#[tauri::command]
pub fn expand_float_window(app: AppHandle, width: f64, height: f64) -> Result<(), String> {
    let win = app.get_webview_window(FLOAT_LABEL).ok_or("The floating window is missing.")?;
    let scale = win.scale_factor().map_err(|e| e.to_string())?;
    let size = tauri::LogicalSize::new(width, height).to_physical::<u32>(scale);

    let mut state = EXPANDED_FLOAT.lock().unwrap_or_else(|e| e.into_inner());
    // Already grown: keep the original home. Moves are applied asynchronously, so
    // reading the position back right after a collapse would be unreliable.
    let (home, home_size) = match state.as_ref() {
        Some(s) => (s.home, s.home_size),
        None => (
            win.outer_position().map_err(|e| e.to_string())?,
            win.inner_size().map_err(|e| e.to_string())?,
        ),
    };
    let expanded = match win.current_monitor() {
        Ok(Some(monitor)) => {
            let area = monitor.work_area();
            expanded_origin(home, home_size, size, area.position, area.size)
        }
        _ => home,
    };

    set_float_size(&win, size);
    let _ = win.set_position(expanded);
    *state = Some(ExpandedFloat { home, home_size, expanded });
    Ok(())
}

/// Undo `expand_float_window`. Does nothing when the float has its normal size.
#[tauri::command]
pub fn collapse_float_window(app: AppHandle) {
    if let Some(win) = app.get_webview_window(FLOAT_LABEL) {
        collapse_float(&win);
    }
}

/// Returns the restored position or None if the float was not expanded.
fn collapse_float(win: &WebviewWindow) -> Option<PhysicalPosition<i32>> {
    let state = EXPANDED_FLOAT
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .take()?;
    // Follow the float if it was moved while expanded
    let moved = win
        .outer_position()
        .map(|p| (p.x - state.expanded.x, p.y - state.expanded.y))
        .unwrap_or((0, 0));
    let home = PhysicalPosition::new(state.home.x + moved.0, state.home.y + moved.1);

    set_float_size(win, state.home_size);
    let _ = win.set_position(home);
    Some(home)
}

/// Hide the main window and remove from Dock.
/// Uses setAlphaValue:0 (NOT orderOut/off-screen) so the window stays on-screen
/// and macOS occlusion reports it "visible". This keeps WebKit from throttling
/// setInterval, so the audio volume loop + chunk timers keep running during
/// background dictation. The window is made click-through so the invisible
/// frame can't eat clicks.
///
/// On Windows the window is really hidden, which also takes it off the taskbar. WebView2 is told
/// not to slow down hidden pages by additionalBrowserArgs in tauri.conf.json.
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
                    // occluded. Otherwise WebKit suspends the page while idle
                    // in the tray and the global-shortcut JS callback dies, so
                    // Alt+D could never start a recording. NSFloatingWindowLevel = 3.
                    let _: () = msg_send![ns_win, setLevel: 3i64];
                    // A minimized window counts as hidden: WebKit slows its page down.
                    // Bring it back now that it can't be seen.
                    let minimized: BOOL = msg_send![ns_win, isMiniaturized];
                    if minimized == YES {
                        let nil: *mut Object = std::ptr::null_mut();
                        let _: () = msg_send![ns_win, deminiaturize: nil];
                    }
                }
            }

            // Begin activity to prevent App Nap, once until show_dock_icon ends it
            if BG_ACTIVITY_TOKEN.load(Ordering::Acquire) == 0 {
                let process_info: *mut Object = msg_send![class!(NSProcessInfo), processInfo];
                let reason = objc_string("Background dictation active");
                let options: u64 = 0x00FF_FFFF; // NSActivityUserInitiated
                let token: *mut Object =
                    msg_send![process_info, beginActivityWithOptions:options reason:reason];
                let _: () = msg_send![token, retain];
                BG_ACTIVITY_TOKEN.store(token as usize, Ordering::Release);
            }

            let ns_app: *mut Object = msg_send![class!(NSApplication), sharedApplication];
            // NSApplicationActivationPolicyAccessory = 1
            let _: () = msg_send![ns_app, setActivationPolicy: 1i64];

            TRAY_HIDDEN.store(true, Ordering::Relaxed);
        }
    }
    #[cfg(windows)]
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.hide();
        TRAY_HIDDEN.store(true, Ordering::Relaxed);
    }
}

/// Show the main window and restore Dock icon. A window that wasn't hidden stays where it is.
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

                // Restore to saved position or center as fallback
                if TRAY_HIDDEN.load(Ordering::Relaxed) {
                    let saved = MAIN_WINDOW_POS.lock().ok().and_then(|g| *g);
                    if let Some((x, y)) = saved {
                        let _ = win.set_position(tauri::PhysicalPosition::new(x, y));
                    } else {
                        let _ = win.center();
                    }
                }

                let _ = win.show();
                let _ = win.set_focus();
            }

            TRAY_HIDDEN.store(false, Ordering::Relaxed);
        }
    }
    #[cfg(windows)]
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
        TRAY_HIDDEN.store(false, Ordering::Relaxed);
    }
}

/// Bring the main window in front of whatever app is active, leaving tray-hidden
/// mode if needed. Unlike `show_dock_icon`, the window stays invisible while a recording
/// into another app needs it to, see `enter_recording_keepalive`.
#[tauri::command]
pub fn show_main_window(app: AppHandle) {
    if TRAY_HIDDEN.load(Ordering::Relaxed) {
        show_dock_icon(app.clone());
    }
    let Some(win) = app.get_webview_window("main") else {
        return;
    };
    let _ = win.unminimize();
    let _ = win.show();
    let _ = win.set_focus();
    // macOS may refuse to activate a background app: at least make the window visible
    #[cfg(target_os = "macos")]
    {
        use objc::{msg_send, sel, sel_impl};
        use objc::runtime::Object;
        if let Ok(ns_win) = win.ns_window() {
            let _: () = unsafe { msg_send![ns_win as *mut Object, orderFrontRegardless] };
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

#[cfg(test)]
mod tests {
    use super::*;

    /// Origin of a 640x160 notice grown from a 480x92 pill on a 2000x1200 work area
    /// whose top 50 px belong to the menu bar.
    fn origin(x: i32, y: i32) -> (i32, i32) {
        let pos = expanded_origin(
            PhysicalPosition::new(x, y),
            PhysicalSize::new(480, 92),
            PhysicalSize::new(640, 160),
            PhysicalPosition::new(0, 50),
            PhysicalSize::new(2000, 1200),
        );
        (pos.x, pos.y)
    }

    const SWOR: i32 = 10;
    const NOTES: i32 = 20;
    const SLACK: i32 = 30;

    #[test]
    fn another_frontmost_app_is_always_the_target() {
        for from_float in [false, true] {
            for in_swor_field in [false, true] {
                assert_eq!(
                    choose_paste_target(Some(NOTES), SWOR, SLACK, from_float, in_swor_field),
                    PasteTarget::App(NOTES)
                );
            }
        }
    }

    #[test]
    fn shortcut_in_swor_targets_swor() {
        for in_swor_field in [false, true] {
            assert_eq!(
                choose_paste_target(Some(SWOR), SWOR, NOTES, false, in_swor_field),
                PasteTarget::Swor
            );
        }
    }

    #[test]
    fn float_in_swor_targets_swor_only_while_writing_there() {
        let choose = |last, in_field| choose_paste_target(Some(SWOR), SWOR, last, true, in_field);
        assert_eq!(choose(NOTES, true), PasteTarget::Swor);
        assert_eq!(choose(NOTES, false), PasteTarget::App(NOTES));
        // No other app to go to: Swor reports that no field was selected
        assert_eq!(choose(0, false), PasteTarget::Swor);
    }

    #[test]
    fn unknown_frontmost_app_falls_back_to_the_last_one() {
        for frontmost in [None, Some(-1), Some(0)] {
            for from_float in [false, true] {
                let choose = |last| choose_paste_target(frontmost, SWOR, last, from_float, true);
                assert_eq!(choose(NOTES), PasteTarget::App(NOTES));
                assert_eq!(choose(0), PasteTarget::Nowhere);
            }
        }
    }

    #[test]
    fn notice_grows_away_from_the_nearer_edge() {
        assert_eq!(origin(700, 100), (620, 100));
        // Bottom edge stays where the pill's was: 1100 + 92 = 1032 + 160
        assert_eq!(origin(700, 1100), (620, 1032));
    }

    #[test]
    fn notice_stays_inside_the_work_area() {
        assert_eq!(origin(0, 0), (0, 50));
        assert_eq!(origin(1520, 1158), (1360, 1090));
    }
}
