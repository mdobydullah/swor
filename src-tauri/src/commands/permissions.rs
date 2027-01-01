use serde::{Deserialize, Serialize};
use tauri::command;

/// Whether Swor may send keystrokes to other apps and the name of the System
/// Settings pane (under Privacy & Security) that controls it.
#[derive(Serialize)]
pub struct AccessibilityStatus {
    granted: bool,
    pane: &'static str,
}

/// Only macOS restricts pasting, so other platforms always report access.
#[command]
pub fn check_accessibility_access() -> AccessibilityStatus {
    #[cfg(target_os = "macos")]
    return AccessibilityStatus {
        granted: ax::is_trusted(false),
        pane: accessibility_pane(),
    };
    #[cfg(not(target_os = "macos"))]
    AccessibilityStatus { granted: true, pane: "" }
}

/// Ask macOS for access, which makes it offer Swor in System Settings, then open
/// the pane where the user can allow it.
#[command]
pub fn request_accessibility_access() {
    #[cfg(target_os = "macos")]
    {
        ax::is_trusted(true);
        open_settings(
            c"x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
        );
    }
}

/// Let the main window's page use the microphone without WebView2 asking first. Its question names
/// an address the user doesn't know and can't be seen while the window is hidden, so a recording
/// would wait forever. Windows' own microphone setting still applies. Call once at app setup.
#[cfg(windows)]
pub fn allow_microphone(app: &tauri::AppHandle) {
    use tauri::Manager;
    use webview2_com::{
        Microsoft::Web::WebView2::Win32::{
            COREWEBVIEW2_PERMISSION_KIND, COREWEBVIEW2_PERMISSION_KIND_MICROPHONE,
            COREWEBVIEW2_PERMISSION_STATE_ALLOW,
        },
        PermissionRequestedEventHandler,
    };

    let Some(win) = app.get_webview_window("main") else {
        return;
    };
    // If any of this fails, WebView2 asks the user as before
    let _ = win.with_webview(|webview| unsafe {
        let Ok(page) = webview.controller().CoreWebView2() else {
            return;
        };
        let handler = PermissionRequestedEventHandler::create(Box::new(|_, request| {
            let Some(request) = request else {
                return Ok(());
            };
            let mut kind = COREWEBVIEW2_PERMISSION_KIND::default();
            request.PermissionKind(&mut kind)?;
            if kind == COREWEBVIEW2_PERMISSION_KIND_MICROPHONE {
                request.SetState(COREWEBVIEW2_PERMISSION_STATE_ALLOW)?;
            }
            Ok(())
        }));
        // The page holds on to the handler. The token is only needed to remove it.
        let mut token = 0;
        let _ = page.add_PermissionRequested(&handler, &mut token);
    });
}

/// What macOS says about a permission.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
// Elsewhere everything is granted
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub enum Permission {
    Granted,
    Denied,
    /// Not allowed by a profile or parental controls, so the user can't change it here.
    Restricted,
    /// macOS will ask the first time.
    NotDetermined,
    /// macOS can't tell right now.
    Unknown,
}

/// Everything Swor needs from macOS.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PermissionReport {
    microphone: Permission,
    accessibility: AccessibilityStatus,
    automation: Permission,
    /// Started by `tauri dev`: all of this is about the terminal or IDE it was started from.
    debug_build: bool,
}

/// Look at every permission without asking for any. macOS only answers about System Events while
/// that is running, so `start_system_events` starts it. It has no window.
#[command]
pub async fn check_permissions(start_system_events: bool) -> Result<PermissionReport, String> {
    #[cfg(target_os = "macos")]
    let (microphone, automation) = tauri::async_runtime::spawn_blocking(move || {
        (microphone::check(), automation::check(start_system_events))
    })
    .await
    .map_err(|e| format!("Could not check the permissions: {e}"))?;
    #[cfg(not(target_os = "macos"))]
    let (microphone, automation) = {
        let _ = start_system_events;
        (Permission::Granted, Permission::Granted)
    };

    Ok(PermissionReport {
        microphone,
        accessibility: check_accessibility_access(),
        automation,
        debug_build: cfg!(debug_assertions),
    })
}

/// Make macOS ask whether Swor may control System Events. Goes the same way as pasting but only
/// counts the running apps, so nothing is typed. Returns once the user has answered.
#[command]
pub async fn request_automation_access() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    tauri::async_runtime::spawn_blocking(|| {
        // The answer is read with `check_permissions`
        let _ = super::paste::tell_system_events("count processes");
    })
    .await
    .map_err(|e| format!("Could not ask for access: {e}"))?;
    Ok(())
}

/// A pane under Privacy & Security that has no request of its own.
#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PrivacyPane {
    Microphone,
    Automation,
}

#[command]
pub fn open_privacy_settings(pane: PrivacyPane) {
    #[cfg(target_os = "macos")]
    open_settings(match pane {
        PrivacyPane::Microphone => {
            c"x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone"
        }
        PrivacyPane::Automation => {
            c"x-apple.systempreferences:com.apple.preference.security?Privacy_Automation"
        }
    });
    #[cfg(not(target_os = "macos"))]
    let _ = pane;
}

#[cfg(target_os = "macos")]
fn open_settings(url: &std::ffi::CStr) {
    use objc::{class, msg_send, runtime::Object, sel, sel_impl};
    // SAFETY: `url` is NUL-terminated; messages to a nil NSURL are no-ops.
    unsafe {
        let url: *mut Object = msg_send![class!(NSString), stringWithUTF8String: url.as_ptr()];
        let url: *mut Object = msg_send![class!(NSURL), URLWithString: url];
        let workspace: *mut Object = msg_send![class!(NSWorkspace), sharedWorkspace];
        let _: objc::runtime::BOOL = msg_send![workspace, openURL: url];
    }
}

/// macOS 27.3 renamed the pane and uses "Accessibility" for something else.
#[cfg(target_os = "macos")]
pub(crate) fn accessibility_pane() -> &'static str {
    if ax::all_apps_option().is_some() {
        "System & App Protection Override"
    } else {
        "Accessibility"
    }
}

#[cfg(target_os = "macos")]
mod ax {
    use objc::runtime::{Object, NO, YES};
    use objc::{class, msg_send, sel, sel_impl};
    use std::ffi::{c_char, c_void, CStr};

    #[link(name = "ApplicationServices", kind = "framework")]
    extern "C" {
        static kAXTrustedCheckOptionPrompt: *mut Object;
        fn AXIsProcessTrustedWithOptions(options: *const Object) -> u8;
    }

    extern "C" {
        fn dlsym(handle: *mut c_void, symbol: *const c_char) -> *mut c_void;
    }

    /// Read a CFString constant that older macOS versions don't have.
    fn optional_constant(name: &CStr) -> Option<*mut Object> {
        // RTLD_DEFAULT: search every loaded library
        let handle = -2isize as *mut c_void;
        // SAFETY: `name` is NUL-terminated and both names looked up below are
        // CFStringRef globals, so a found symbol points to an object pointer.
        unsafe {
            let symbol = dlsym(handle, name.as_ptr()) as *const *mut Object;
            symbol.as_ref().copied()
        }
    }

    /// Option key and value asking about access to every app (macOS 27.3+). There,
    /// the plain check is also true when the user allowed just one app, which is
    /// not enough to send keystrokes.
    pub fn all_apps_option() -> Option<(*mut Object, *mut Object)> {
        Some((
            optional_constant(c"kAXTrustedCheckOptionTargetBundleIdentifier")?,
            optional_constant(c"kAXTrustedCheckTargetAllApplications")?,
        ))
    }

    /// macOS attributes this to the "responsible" process, as it does for the
    /// osascript child that pastes. When started from a terminal, that is the
    /// terminal, not Swor.
    pub fn is_trusted(prompt: bool) -> bool {
        // SAFETY: standard Foundation calls with non-null arguments. NSDictionary is
        // toll-free bridged to the CFDictionary the function expects.
        unsafe {
            let options: *mut Object = msg_send![class!(NSMutableDictionary), dictionary];
            let flag = if prompt { YES } else { NO };
            let flag: *mut Object = msg_send![class!(NSNumber), numberWithBool: flag];
            let _: () = msg_send![options, setObject: flag forKey: kAXTrustedCheckOptionPrompt];
            if let Some((key, all_apps)) = all_apps_option() {
                let _: () = msg_send![options, setObject: all_apps forKey: key];
            }
            AXIsProcessTrustedWithOptions(options) != 0
        }
    }
}

#[cfg(target_os = "macos")]
mod microphone {
    use super::Permission;
    use objc::runtime::Object;
    use objc::{class, msg_send, sel, sel_impl};

    #[link(name = "AVFoundation", kind = "framework")]
    extern "C" {
        static AVMediaTypeAudio: *mut Object;
    }

    /// The webview records on behalf of Swor, so this is also the answer for `getUserMedia`.
    pub fn check() -> Permission {
        // SAFETY: a class method that takes an NSString constant and returns an NSInteger.
        let status: isize = unsafe {
            msg_send![class!(AVCaptureDevice), authorizationStatusForMediaType: AVMediaTypeAudio]
        };
        from_status(status)
    }

    /// The values of AVAuthorizationStatus.
    pub(super) fn from_status(status: isize) -> Permission {
        match status {
            0 => Permission::NotDetermined,
            1 => Permission::Restricted,
            2 => Permission::Denied,
            3 => Permission::Granted,
            _ => Permission::Unknown,
        }
    }
}

#[cfg(target_os = "macos")]
mod automation {
    use super::Permission;
    use std::ffi::c_void;
    use std::process::Command;
    use std::time::Duration;

    const SYSTEM_EVENTS: &str = "com.apple.systemevents";
    const TYPE_APPLICATION_BUNDLE_ID: u32 = u32::from_be_bytes(*b"bund");
    const TYPE_WILD_CARD: u32 = u32::from_be_bytes(*b"****");

    /// The target app isn't running, so macOS doesn't answer.
    pub(super) const PROC_NOT_FOUND: i32 = -600;

    /// AEDataModel.h packs it to 2 bytes.
    #[repr(C, packed(2))]
    struct AEDesc {
        descriptor_type: u32,
        data_handle: *mut c_void,
    }

    #[link(name = "CoreServices", kind = "framework")]
    extern "C" {
        fn AECreateDesc(kind: u32, data: *const c_void, size: isize, result: *mut AEDesc) -> i16;
        fn AEDisposeDesc(desc: *mut AEDesc) -> i16;
        fn AEDeterminePermissionToAutomateTarget(
            target: *const AEDesc,
            event_class: u32,
            event_id: u32,
            ask_user_if_needed: u8,
        ) -> i32;
    }

    /// macOS attributes this to the responsible process, as it does for the osascript child that
    /// pastes. So the answer is about the same permission.
    fn determine() -> i32 {
        let mut target = AEDesc {
            descriptor_type: 0,
            data_handle: std::ptr::null_mut(),
        };
        // SAFETY: the descriptor copies the identifier, is only used when it was created and is
        // disposed of once.
        unsafe {
            let created = AECreateDesc(
                TYPE_APPLICATION_BUNDLE_ID,
                SYSTEM_EVENTS.as_ptr().cast(),
                SYSTEM_EVENTS.len() as isize,
                &mut target,
            );
            if created != 0 {
                return created.into();
            }
            let status = AEDeterminePermissionToAutomateTarget(
                &target,
                TYPE_WILD_CARD,
                TYPE_WILD_CARD,
                0,
            );
            AEDisposeDesc(&mut target);
            status
        }
    }

    pub fn check(start: bool) -> Permission {
        let mut status = determine();
        if start && status == PROC_NOT_FOUND {
            // In the background and hidden. Pasting starts it as well
            let _ = Command::new("open")
                .args(["-g", "-j", "-b", SYSTEM_EVENTS])
                .status();
            for _ in 0..20 {
                std::thread::sleep(Duration::from_millis(50));
                status = determine();
                if status != PROC_NOT_FOUND {
                    break;
                }
            }
        }
        from_status(status)
    }

    pub(super) fn from_status(status: i32) -> Permission {
        match status {
            0 => Permission::Granted,
            // errAEEventNotPermitted
            -1743 => Permission::Denied,
            // errAEEventWouldRequireUserConsent
            -1744 => Permission::NotDetermined,
            _ => Permission::Unknown,
        }
    }
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::*;

    /// The result depends on who runs the tests. This exercises the system calls
    /// themselves, without prompting: run with --nocapture to see the answer.
    #[test]
    fn checks_access_without_prompting() {
        let status = check_accessibility_access();
        println!("granted: {}, pane: {}", status.granted, status.pane);
        assert!(!status.pane.is_empty());
    }

    #[test]
    fn reads_the_answers_of_macos() {
        use Permission::*;
        for (status, expected) in [
            (0, NotDetermined),
            (1, Restricted),
            (2, Denied),
            (3, Granted),
            (9, Unknown),
        ] {
            assert_eq!(microphone::from_status(status), expected);
        }
        for (status, expected) in [
            (0, Granted),
            (-1743, Denied),
            (-1744, NotDetermined),
            (automation::PROC_NOT_FOUND, Unknown),
            (-50, Unknown),
        ] {
            assert_eq!(automation::from_status(status), expected);
        }
    }

    /// The result is about whatever runs the tests. Asks for nothing and starts nothing: run with
    /// --nocapture to see the answer.
    #[test]
    fn checks_every_permission_without_prompting() {
        let report = tauri::async_runtime::block_on(check_permissions(false)).unwrap();
        println!("{}", serde_json::to_string(&report).unwrap());
        assert!(report.debug_build);
    }

    /// Also starts System Events, which has no window. Still asks for nothing.
    #[test]
    #[ignore = "starts System Events"]
    fn checks_automation_with_system_events_running() {
        let report = tauri::async_runtime::block_on(check_permissions(true)).unwrap();
        println!("{}", serde_json::to_string(&report).unwrap());
        assert_ne!(report.automation, Permission::Unknown);
    }
}
