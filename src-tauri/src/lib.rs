mod commands;

use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager,
};

/// Check if `runInBackground` is enabled in the persisted settings store.
fn should_start_hidden(app: &tauri::App) -> bool {
    let Ok(data_dir) = app.path().app_data_dir() else {
        return false;
    };
    let path = data_dir.join("settings.json");
    let Ok(raw) = std::fs::read_to_string(&path) else {
        return false;
    };
    // The store file is { "settings": "<stringified JSON>" }
    let Ok(outer) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return false;
    };
    let Some(inner_str) = outer.get("settings").and_then(|v| v.as_str()) else {
        return false;
    };
    let Ok(inner) = serde_json::from_str::<serde_json::Value>(inner_str) else {
        return false;
    };
    inner
        .get("state")
        .and_then(|s| s.get("runInBackground"))
        .and_then(|v| v.as_bool())
        .unwrap_or(false)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--autostart".into()]),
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

            // If auto-launched with "Run in background" enabled, start hidden in tray
            let is_autostarted = std::env::args().any(|a| a == "--autostart");
            if is_autostarted && should_start_hidden(app) {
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
        .run(|app, event| {
            if let tauri::RunEvent::Reopen { .. } = event {
                commands::window::show_dock_icon(app.clone());
            }
        });
}
