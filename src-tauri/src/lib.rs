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
    tauri::Builder::default()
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
        .setup(|app| {
            let quit = MenuItem::with_id(app, "quit", "Quit Swor", true, None::<&str>)?;
            let show = MenuItem::with_id(app, "show", "Show Swor", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit])?;

            let _tray = TrayIconBuilder::new()
                .menu(&menu)
                // A left click opens the window, a right click the menu
                .show_menu_on_left_click(false)
                .icon_as_template(true)
                .icon(tauri::include_image!("icons/tray-icon.png"))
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
            #[cfg(target_os = "macos")]
            commands::window::start_frontmost_tracker();

            #[cfg(target_os = "macos")]
            commands::window::keep_float_from_activating(app.handle());

            if starts_hidden(std::env::args()) {
                commands::window::hide_dock_icon(app.handle().clone());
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
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| match event {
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
