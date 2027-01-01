//! What the autostart plugin can't tell about Swor's login item. The plugin writes and removes
//! `~/Library/LaunchAgents/Swor.plist` and only knows whether that file exists. On Windows it is a
//! value in the registry and the plugin also knows whether the user has switched it off.

#[cfg(not(windows))]
use std::path::PathBuf;

use serde::Serialize;
#[cfg(not(windows))]
use tauri::Manager;
use tauri::{async_runtime::spawn_blocking, command, AppHandle};

/// Where the plugin keeps the login item: the file or, on Windows, the name of the registry value.
#[cfg(not(windows))]
type LoginItem = PathBuf;
#[cfg(windows)]
type LoginItem = String;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginItemReport {
    /// Switched off in System Settings. The file stays, but macOS ignores it.
    blocked: bool,
    /// It starts Swor from another place, for example because the app was moved.
    outdated: bool,
    /// Started by `tauri dev`. A login item would start `target/debug/swor`.
    debug_build: bool,
}

#[command]
pub async fn check_login_item(app: AppHandle) -> Result<LoginItemReport, String> {
    // Named like the plugin does it
    #[cfg(windows)]
    let item = app.package_info().name.clone();
    #[cfg(not(windows))]
    let item = app
        .path()
        .home_dir()
        .map_err(|e| e.to_string())?
        .join("Library/LaunchAgents")
        .join(format!("{}.plist", app.package_info().name));
    spawn_blocking(move || LoginItemReport {
        blocked: is_blocked(&item),
        outdated: is_outdated(&item),
        debug_build: cfg!(debug_assertions),
    })
    .await
    .map_err(|e| format!("Could not check the login item: {e}"))
}

#[cfg(not(windows))]
fn is_outdated(file: &LoginItem) -> bool {
    let Ok(plist) = std::fs::read_to_string(file) else {
        return false;
    };
    std::env::current_exe()
        .and_then(|exe| exe.canonicalize())
        .is_ok_and(|exe| !starts(&plist, &exe.display().to_string()))
}

#[cfg(windows)]
fn is_outdated(name: &LoginItem) -> bool {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};

    let command = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Run")
        .and_then(|key| key.get_value::<String, _>(name));
    let Ok(command) = command else {
        return false;
    };
    // Not canonicalized: the plugin writes the path as it is
    std::env::current_exe().is_ok_and(|exe| !runs(&command, &exe.display().to_string()))
}

/// Whether a command from the registry runs this program. The path may be quoted and arguments may
/// follow. Without quotes only `exe` tells where a path with spaces ends.
#[cfg(any(windows, test))]
fn runs(command: &str, exe: &str) -> bool {
    let command = command.trim_start().to_lowercase();
    let exe = exe.to_lowercase();
    match command.strip_prefix('"') {
        Some(quoted) => quoted.split('"').next() == Some(exe.as_str()),
        None => command
            .strip_prefix(&exe)
            .is_some_and(|rest| rest.is_empty() || rest.starts_with(char::is_whitespace)),
    }
}

/// Whether a login item written by the plugin starts this program.
#[cfg(any(not(windows), test))]
fn starts(plist: &str, exe: &str) -> bool {
    plist.contains(&format!("<string>{exe}</string>"))
}

#[cfg(not(target_os = "macos"))]
fn is_blocked(_item: &LoginItem) -> bool {
    false
}

#[cfg(target_os = "macos")]
fn is_blocked(file: &LoginItem) -> bool {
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
    fn notices_that_a_registry_command_runs_another_copy() {
        let exe = r"C:\Program Files\Swor\swor.exe";
        for command in [
            r"C:\Program Files\Swor\swor.exe",
            r"c:\program files\swor\SWOR.EXE --autostart",
            r#""C:\Program Files\Swor\swor.exe" --autostart"#,
        ] {
            assert!(runs(command, exe), "{command}");
        }
        for command in [
            "",
            r"E:\swor\target\release\swor.exe --autostart",
            r"C:\Program Files\Swor\swor.exe.old --autostart",
            r#""C:\Program Files\Swor\swor.exe.old" --autostart"#,
        ] {
            assert!(!runs(command, exe), "{command}");
        }
    }

    #[test]
    fn a_missing_login_item_is_neither_blocked_nor_outdated() {
        #[cfg(windows)]
        let item = "swor-no-login-item".to_string();
        #[cfg(not(windows))]
        let item = std::env::temp_dir().join("swor-no-login-item.plist");
        assert!(!is_blocked(&item));
        assert!(!is_outdated(&item));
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
