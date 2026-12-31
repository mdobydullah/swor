//! What the autostart plugin can't tell about Swor's login item. The plugin writes and removes
//! `~/Library/LaunchAgents/Swor.plist` and only knows whether that file exists.

use std::path::PathBuf;

use serde::Serialize;
use tauri::{async_runtime::spawn_blocking, command, AppHandle, Manager};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginItemReport {
    /// Switched off in System Settings. The file stays, but macOS ignores it.
    blocked: bool,
    /// The file starts Swor from another place, for example because the app was moved.
    outdated: bool,
    /// Started by `tauri dev`. A login item would start `target/debug/swor`.
    debug_build: bool,
}

#[command]
pub async fn check_login_item(app: AppHandle) -> Result<LoginItemReport, String> {
    // Named like the plugin does it
    let file = app
        .path()
        .home_dir()
        .map_err(|e| e.to_string())?
        .join("Library/LaunchAgents")
        .join(format!("{}.plist", app.package_info().name));
    spawn_blocking(move || LoginItemReport {
        blocked: is_blocked(&file),
        outdated: is_outdated(&file),
        debug_build: cfg!(debug_assertions),
    })
    .await
    .map_err(|e| format!("Could not check the login item: {e}"))
}

fn is_outdated(file: &PathBuf) -> bool {
    let Ok(plist) = std::fs::read_to_string(file) else {
        return false;
    };
    std::env::current_exe()
        .and_then(|exe| exe.canonicalize())
        .is_ok_and(|exe| !starts(&plist, &exe.display().to_string()))
}

/// Whether a login item written by the plugin starts this program.
fn starts(plist: &str, exe: &str) -> bool {
    plist.contains(&format!("<string>{exe}</string>"))
}

#[cfg(not(target_os = "macos"))]
fn is_blocked(_file: &PathBuf) -> bool {
    false
}

#[cfg(target_os = "macos")]
fn is_blocked(file: &PathBuf) -> bool {
    use objc::runtime::{Class, Object};
    use objc::{class, msg_send, sel, sel_impl};
    use std::{ffi::CString, os::unix::ffi::OsStrExt};

    /// SMAppServiceStatusRequiresApproval: the user has switched it off.
    const REQUIRES_APPROVAL: isize = 2;

    #[link(name = "ServiceManagement", kind = "framework")]
    extern "C" {}

    let (Some(service), Ok(path)) = (
        Class::get("SMAppService"),
        CString::new(file.as_os_str().as_bytes()),
    ) else {
        return false;
    };
    // SAFETY: `path` is NUL-terminated and outlives the calls. `statusForLegacyURL:` is a class
    // method of macOS 13 and later, the oldest Swor supports, that returns an NSInteger.
    unsafe {
        let pool: *mut Object = msg_send![class!(NSAutoreleasePool), new];
        let path: *mut Object = msg_send![class!(NSString), stringWithUTF8String: path.as_ptr()];
        let url: *mut Object = msg_send![class!(NSURL), fileURLWithPath: path];
        let status: isize = msg_send![service, statusForLegacyURL: url];
        let _: () = msg_send![pool, drain];
        status == REQUIRES_APPROVAL
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn notices_that_the_app_was_moved() {
        let plist = "<array><string>/Applications/Swor.app/Contents/MacOS/swor</string>\
                     <string>--autostart</string></array>";
        assert!(starts(plist, "/Applications/Swor.app/Contents/MacOS/swor"));
        assert!(!starts(plist, "/Applications/Old/Swor.app/Contents/MacOS/swor"));
        assert!(!starts(plist, "/Applications/Swor.app"));
    }

    #[test]
    fn a_missing_login_item_is_neither_blocked_nor_outdated() {
        let file = std::env::temp_dir().join("swor-no-login-item.plist");
        assert!(!is_blocked(&file));
        assert!(!is_outdated(&file));
    }

    #[test]
    #[cfg(target_os = "macos")]
    fn macos_can_be_asked_about_login_items() {
        use objc::{sel, sel_impl};
        let service = objc::runtime::Class::get("SMAppService").expect("framework not linked");
        assert!(service
            .metaclass()
            .instance_method(sel!(statusForLegacyURL:))
            .is_some());
    }
}
