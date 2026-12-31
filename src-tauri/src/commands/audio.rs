use tauri::command;

#[command]
pub async fn start_recording() -> Result<(), String> {
    // Placeholder: audio is recorded in the webview (audioRecorderService.ts)
    Ok(())
}

#[command]
pub async fn stop_recording() -> Result<String, String> {
    // Placeholder: returns path to recorded audio file
    Ok(String::new())
}
