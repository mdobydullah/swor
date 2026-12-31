import { invoke } from "@tauri-apps/api/core";

interface HttpResponse {
  status: number;
  body: string;
}

/** True when running inside any Tauri webview (dev or production). */
function isInTauri(): boolean {
  const w = globalThis.window as unknown as Record<string, unknown> | undefined;
  if (!w) return false;
  // __TAURI_INTERNALS__: always present in Tauri 2
  // __TAURI__: present when withGlobalTauri=true (our tauri.conf.json)
  return w["__TAURI_INTERNALS__"] !== undefined || w["__TAURI__"] !== undefined;
}

/**
 * Browser dev mode: rewrite the known API origins to Vite proxy paths (avoids CORS). Matches
 * the whole origin, so a lookalike such as `https://api.groq.com.example` is left alone.
 */
export function toDevProxyUrl(url: string): string {
  return url
    .replace(/^https:\/\/api\.groq\.com\//, "/groq-api/")
    .replace(/^https:\/\/api\.openai\.com\//, "/openai-api/");
}

/**
 * Platform-aware fetch: calls the Rust `http_post` command in Tauri (bypasses
 * browser CORS), falls back to native fetch in web-only / non-Tauri mode.
 */
export async function httpFetch(url: string, init: RequestInit): Promise<Response> {
  const headers: Record<string, string> = {};
  if (init.headers) {
    const h = new Headers(init.headers);
    h.forEach((value, key) => {
      headers[key] = value;
    });
  }

  // If Tauri IPC is available, route through Rust to bypass CORS
  if (isInTauri()) {
    try {
      const result = await invoke<HttpResponse>("http_post", {
        url,
        body: (init.body as string) ?? "",
        headers,
      });
      return new Response(result.body, { status: result.status });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(`Rust http_post failed: ${msg}`);
    }
  }

  return globalThis.fetch(import.meta.env.DEV ? toDevProxyUrl(url) : url, init);
}
