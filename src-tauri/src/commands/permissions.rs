use serde::Serialize;
use tauri::command;

#[command]
pub async fn request_mic_permission() -> Result<bool, String> {
    // Placeholder: OS-level mic permission request
    Ok(true)
}

#[command]
pub async fn check_mic_permission() -> Result<bool, String> {
    // Placeholder: check current mic permission status
    Ok(true)
}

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
        ax::open_settings_pane();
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

    pub fn open_settings_pane() {
        const URL: &CStr =
            c"x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility";
        // SAFETY: the URL is a NUL-terminated constant; messages to a nil NSURL are no-ops.
        unsafe {
            let url: *mut Object =
                msg_send![class!(NSString), stringWithUTF8String: URL.as_ptr()];
            let url: *mut Object = msg_send![class!(NSURL), URLWithString: url];
            let workspace: *mut Object = msg_send![class!(NSWorkspace), sharedWorkspace];
            let _: objc::runtime::BOOL = msg_send![workspace, openURL: url];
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
}
