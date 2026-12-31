use tauri::command;

#[command]
pub async fn start_recording() -> Result<(), String> {
    // Placeholder — native audio capture will be implemented in step 12 (premium tier)
    Ok(())
}

#[command]
pub async fn stop_recording() -> Result<String, String> {
    // Placeholder — returns path to recorded audio file
    Ok(String::new())
}
