use std::collections::HashMap;

use serde::Serialize;
use tauri::command;

#[derive(Serialize)]
pub struct HttpResponse {
    pub status: u16,
    pub body: String,
}

/// Proxy a JSON POST request through Rust, bypassing browser CORS restrictions.
#[command]
pub async fn http_post(
    url: String,
    body: String,
    headers: HashMap<String, String>,
) -> Result<HttpResponse, String> {
    let client = reqwest::Client::new();
    let mut builder = client.post(&url).body(body);

    for (key, value) in &headers {
        builder = builder.header(key.as_str(), value.as_str());
    }

    let response = builder.send().await.map_err(|e| e.to_string())?;
    let status = response.status().as_u16();
    let response_body = response.text().await.map_err(|e| e.to_string())?;

    Ok(HttpResponse {
        status,
        body: response_body,
    })
}
