import { skipToken, useQuery } from "@tanstack/react-query";
import type { ProviderServer } from "../lib/providerSetup";
import { listProviderModels } from "../services/modelService";

/** Numbers that stand for API keys, so the query cache never holds a key or anything made from one. */
const keyNumbers = new Map<string, number>();

function getKeyNumber(apiKey: string): number {
  const number = keyNumbers.get(apiKey) ?? keyNumbers.size;
  keyNumbers.set(apiKey, number);
  return number;
}

/**
 * The models a provider lists, for Settings only: dictation never asks. Without a `server` nothing
 * is requested. With `enabled: false` only `refetch` does.
 */
export function useProviderModels(server: ProviderServer | null, { enabled = true } = {}) {
  return useQuery({
    queryKey: [
      "provider-models",
      server && [server.provider, server.baseUrl, getKeyNumber(server.apiKey)],
    ],
    queryFn: server ? () => listProviderModels(server) : skipToken,
    enabled,
    staleTime: 1000 * 60 * 10,
    // The server may be on this computer
    networkMode: "always",
    // "Refresh" is there for trying again
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}
