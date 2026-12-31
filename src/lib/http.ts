import { invoke } from "@tauri-apps/api/core";
import { z } from "zod";
import { CONNECT_TIMEOUT_MS } from "./constants";

const httpResponseSchema = z.object({ status: z.number(), body: z.string() });

/** What the Rust side rejects with when a server takes too long. */
const RUST_TIMEOUT = "timeout";

export class RequestTimeoutError extends Error {
  constructor() {
    super("The request took too long.");
    this.name = "RequestTimeoutError";
  }
}

/**
 * Settle no later than `timeoutMs`, even if the request ignores the signal. Include reading the
 * reply in `run`: a server can also stop halfway through it.
 */
export async function withTimeout<T>(
  timeoutMs: number,
  run: (signal: AbortSignal) => Promise<T>
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new RequestTimeoutError());
      controller.abort();
    }, timeoutMs);
  });
  try {
    return await Promise.race([run(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** True when running inside any Tauri webview (dev or production). */
function isInTauri(): boolean {
  const w = globalThis.window as unknown as Record<string, unknown> | undefined;
  if (!w) return false;
  // __TAURI_INTERNALS__: always present in Tauri 2
  // __TAURI__: present when withGlobalTauri=true (our tauri.conf.json)
  return w.__TAURI_INTERNALS__ !== undefined || w.__TAURI__ !== undefined;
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
 * Send a request and read the whole reply. Uses the Rust command in Tauri (bypasses browser CORS),
 * native fetch in web-only / non-Tauri mode. Rejects with a `RequestTimeoutError` when it takes
 * longer than `timeoutMs`.
 */
async function request(
  command: "http_get" | "http_post",
  url: string,
  init: { headers: Record<string, string>; body?: string },
  timeoutMs: number
): Promise<Response> {
  return withTimeout(timeoutMs, async (signal) => {
    if (isInTauri()) {
      try {
        const result = httpResponseSchema.parse(
          await invoke(command, {
            url,
            ...init,
            timeoutMs,
            connectTimeoutMs: CONNECT_TIMEOUT_MS,
          })
        );
        return new Response(result.body, { status: result.status });
      } catch (err) {
        if (err === RUST_TIMEOUT) throw new RequestTimeoutError();
        throw new Error(`Rust ${command} failed: ${err instanceof Error ? err.message : err}`);
      }
    }

    const target = import.meta.env.DEV ? toDevProxyUrl(url) : url;
    const method = command === "http_get" ? "GET" : "POST";
    const response = await fetch(target, { method, ...init, signal });
    return new Response(await response.text(), { status: response.status });
  });
}

/** GET a URL. See `request`. */
export function httpGet(
  url: string,
  headers: Record<string, string>,
  timeoutMs: number
): Promise<Response> {
  return request("http_get", url, { headers }, timeoutMs);
}

/** POST JSON. See `request`. */
export function httpPost(
  url: string,
  init: { headers: Record<string, string>; body: string },
  timeoutMs: number
): Promise<Response> {
  return request("http_post", url, init, timeoutMs);
}
