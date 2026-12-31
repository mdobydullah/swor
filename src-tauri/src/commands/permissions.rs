use tauri::command;

#[command]
pub async fn request_mic_permission() -> Result<bool, String> {
    // Placeholder — OS-level mic permission request
    Ok(true)
}

#[command]
pub async fn check_mic_permission() -> Result<bool, String> {
    // Placeholder — check current mic permission status
    Ok(true)
}
