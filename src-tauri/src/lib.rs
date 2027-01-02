mod commands;

use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};

/// Passed by the login item, so that a launch at login can be told from one by the user.
const AUTOSTART_ARG: &str = "--autostart";

/// A launch at login starts in the menu bar. Any other shows the window.
fn starts_hidden(mut args: impl Iterator<Item = String>) -> bool {
    args.any(|arg| arg == AUTOSTART_ARG)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg_attr(not(windows), allow(unused_mut))]
    let mut context = tauri::generate_context!();
    #[cfg(windows)]
    commands::window::keep_float_from_activating(context.config_mut());

    let builder = tauri::Builder::default();

    // A second launch shows the window of the first and ends. macOS does this by itself, see
    // RunEvent::Reopen. Has to be the first plugin, so that the second launch starts nothing else.
    #[cfg(not(target_os = "macos"))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
        if !starts_hidden(args.into_iter()) {
            commands::window::show_main_window(app.clone());
        }
    }));

    builder
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![AUTOSTART_ARG]),
        ))
        .plugin(tauri_plugin_http::init())
        .plugin(commands::storage::save_on_exit())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            let quit = MenuItem::with_id(app, "quit", "Quit Swor", true, None::<&str>)?;
            let show = MenuItem::with_id(app, "show", "Show Swor", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit])?;

            // macOS tints a black template image to suit the menu bar. Elsewhere it would be drawn
            // as it is and not show up on a dark taskbar, so the app's own icon is used.
            #[cfg(target_os = "macos")]
            let tray_icon = tauri::include_image!("icons/tray-icon.png");
            #[cfg(not(target_os = "macos"))]
            let tray_icon = tauri::include_image!("icons/32x32.png");

            let _tray = TrayIconBuilder::new()
                .menu(&menu)
                // A left click opens the window, a right click the menu
                .show_menu_on_left_click(false)
                .icon_as_template(cfg!(target_os = "macos"))
                .icon(tray_icon)
                .tooltip("Swor")
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        commands::window::show_dock_icon(app.clone());
                    }
                })
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "quit" => {
                        app.exit(0);
                    }
                    "show" => {
                        commands::window::show_dock_icon(app.clone());
                    }
                    _ => {}
                })
                .build(app)?;

            // Track the last non-Swor frontmost app so paste always has a target
            #[cfg(any(target_os = "macos", windows))]
            commands::window::start_frontmost_tracker();

            #[cfg(target_os = "macos")]
            commands::window::keep_float_from_activating(app.handle());

            #[cfg(windows)]
            commands::permissions::allow_microphone(app.handle());

            if starts_hidden(std::env::args()) {
                commands::window::hide_dock_icon(app.handle().clone());
            } else {
                // The user can type right away. Does nothing if the window already has the keyboard.
                #[cfg(windows)]
                commands::window::show_main_window(app.handle().clone());
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::asr::asr_list_models,
            commands::asr::asr_download_model,
            commands::asr::asr_delete_model,
            commands::asr::asr_check_ready,
            commands::asr::asr_transcribe,
            commands::permissions::check_accessibility_access,
            commands::permissions::request_accessibility_access,
            commands::permissions::check_permissions,
            commands::permissions::request_automation_access,
            commands::permissions::open_privacy_settings,
            commands::http::http_get,
            commands::http::http_post,
            commands::login_item::check_login_item,
            commands::storage::save_store,
            commands::paste::hide_and_paste,
            commands::paste::paste_if_frontmost,
            commands::window::save_focus,
            commands::window::show_float_window,
            commands::window::hide_float_window,
            commands::window::expand_float_window,
            commands::window::collapse_float_window,
            commands::window::hide_dock_icon,
            commands::window::show_dock_icon,
            commands::window::show_main_window,
            commands::window::begin_recording_activity,
            commands::window::end_recording_activity,
            commands::window::enter_recording_keepalive,
            commands::window::exit_recording_keepalive,
        ])
        .build(context)
        .expect("error while building tauri application")
        .run(|app, event| match event {
            #[cfg(target_os = "macos")]
            tauri::RunEvent::Reopen { .. } => commands::window::show_dock_icon(app.clone()),
            // The page turns closing into hiding (useCloseToMenuBar.ts). If it hasn't loaded, the
            // window really closes. The float would keep Swor alive with nothing to reopen: quit.
            tauri::RunEvent::WindowEvent {
                label,
                event: tauri::WindowEvent::Destroyed,
                ..
            } if label == "main" => app.exit(0),
            _ => {}
        });
}

#[cfg(test)]
mod tests {
    use super::starts_hidden;

    #[test]
    fn only_a_launch_at_login_starts_hidden() {
        let launch = |args: &[&str]| starts_hidden(args.iter().map(ToString::to_string));
        assert!(launch(&["/Applications/Swor.app/Contents/MacOS/swor", "--autostart"]));
        assert!(!launch(&["/Applications/Swor.app/Contents/MacOS/swor"]));
        assert!(!launch(&[]));
    }
}
