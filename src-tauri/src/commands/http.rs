use std::collections::HashMap;
use std::time::Duration;

use serde::Serialize;
use tauri::command;

/// The frontend turns exactly this error into its own message.
const TIMEOUT: &str = "timeout";

#[derive(Debug, Serialize)]
pub struct HttpResponse {
    pub status: u16,
    pub body: String,
}

/// Not being able to connect in time is a connection problem, not a slow server.
fn describe(error: reqwest::Error) -> String {
    if error.is_timeout() && !error.is_connect() {
        TIMEOUT.into()
    } else {
        error.to_string()
    }
}

fn build_client(timeout_ms: u64, connect_timeout_ms: u64) -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .connect_timeout(Duration::from_millis(connect_timeout_ms))
        .timeout(Duration::from_millis(timeout_ms))
        .build()
        .map_err(describe)
}

async fn send(
    mut request: reqwest::RequestBuilder,
    headers: &HashMap<String, String>,
) -> Result<HttpResponse, String> {
    for (key, value) in headers {
        request = request.header(key.as_str(), value.as_str());
    }
    let response = request.send().await.map_err(describe)?;
    let status = response.status().as_u16();
    let body = response.text().await.map_err(describe)?;
    Ok(HttpResponse { status, body })
}

/// Proxy a GET request through Rust, bypassing browser CORS restrictions.
/// The time limits are those of `http_post`.
#[command]
pub async fn http_get(
    url: String,
    headers: HashMap<String, String>,
    timeout_ms: u64,
    connect_timeout_ms: u64,
) -> Result<HttpResponse, String> {
    let client = build_client(timeout_ms, connect_timeout_ms)?;
    send(client.get(&url), &headers).await
}

/// Proxy a JSON POST request through Rust, bypassing browser CORS restrictions.
/// `timeout_ms` covers the whole request, reading the reply included.
#[command]
pub async fn http_post(
    url: String,
    body: String,
    headers: HashMap<String, String>,
    timeout_ms: u64,
    connect_timeout_ms: u64,
) -> Result<HttpResponse, String> {
    let client = build_client(timeout_ms, connect_timeout_ms)?;
    send(client.post(&url).body(body), &headers).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::mpsc;
    use std::thread;

    fn post(port: u16, timeout_ms: u64) -> Result<HttpResponse, String> {
        tauri::async_runtime::block_on(http_post(
            format!("http://127.0.0.1:{port}/v1/chat/completions"),
            "{}".into(),
            HashMap::new(),
            timeout_ms,
            1_000,
        ))
    }

    /// A server that answers one request with `reply` and keeps the connection open
    /// until the returned sender is dropped.
    fn serve(reply: &'static str) -> (u16, mpsc::Sender<()>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let (keep_open, closed) = mpsc::channel::<()>();
        thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let _ = stream.read(&mut [0; 4096]);
            let _ = stream.write_all(reply.as_bytes());
            let _ = closed.recv();
        });
        (port, keep_open)
    }

    #[test]
    fn a_server_that_never_answers_times_out() {
        let (port, _open) = serve("");
        assert_eq!(post(port, 300).unwrap_err(), TIMEOUT);
    }

    #[test]
    fn a_reply_that_stops_halfway_times_out() {
        let (port, _open) = serve("HTTP/1.1 200 OK\r\nContent-Length: 100\r\n\r\n{");
        assert_eq!(post(port, 300).unwrap_err(), TIMEOUT);
    }

    #[test]
    fn a_refused_connection_is_not_a_timeout() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        drop(listener);
        // Windows retries a refused connection for about 2 seconds. Connecting is given up after
        // 1 second, so the whole request needs longer than that to tell the two apart.
        assert_ne!(post(port, 5_000).unwrap_err(), TIMEOUT);
    }

    #[test]
    fn an_answer_in_time_is_returned() {
        let (port, _open) = serve("HTTP/1.1 429 Too Many Requests\r\nContent-Length: 2\r\n\r\n{}");
        let response = post(port, 1_000).unwrap();
        assert_eq!((response.status, response.body.as_str()), (429, "{}"));
    }

    fn get(port: u16, timeout_ms: u64) -> Result<HttpResponse, String> {
        tauri::async_runtime::block_on(http_get(
            format!("http://127.0.0.1:{port}/v1/models"),
            HashMap::from([("Authorization".into(), "Bearer test".into())]),
            timeout_ms,
            1_000,
        ))
    }

    #[test]
    fn get_sends_the_path_and_the_headers() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut request = [0; 4096];
            let length = stream.read(&mut request).unwrap();
            stream
                .write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\n[]")
                .unwrap();
            String::from_utf8_lossy(&request[..length]).to_lowercase()
        });
        let response = get(port, 1_000).unwrap();
        assert_eq!((response.status, response.body.as_str()), (200, "[]"));
        let request = server.join().unwrap();
        assert!(request.starts_with("get /v1/models http/1.1"));
        assert!(request.contains("authorization: bearer test"));
    }

    #[test]
    fn a_get_that_is_never_answered_times_out() {
        let (port, _open) = serve("");
        assert_eq!(get(port, 300).unwrap_err(), TIMEOUT);
    }
}
