import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { getBlocked } from "../lib/permissions";
import { isMac } from "../lib/platform";
import {
  type PermissionReport,
  getPermissions,
  onWindowFocus,
} from "../services/permissionService";
import { isInTauri } from "../services/sttService";
import { useSettingsStore } from "../stores/settingsStore";

const KEY = "permissions";
const SUMMARY_KEY = [KEY, "summary"];

/** Only macOS has these permissions. */
export function hasPermissions(): boolean {
  return isMac() && isInTauri();
}

const COMMON = {
  staleTime: 0,
  retry: false,
  networkMode: "always",
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
} as const;

/** What macOS says about every permission, for Settings → Permissions. */
export function usePermissions() {
  const client = useQueryClient();
  // Automation only matters for pasting, so System Events isn't started without a need
  const pastes = useSettingsStore((s) => s.afterDictation === "paste");
  const query = useQuery({
    ...COMMON,
    queryKey: [KEY, "detailed", pastes],
    queryFn: async () => {
      const report = await getPermissions(pastes);
      client.setQueryData(SUMMARY_KEY, report);
      return report;
    },
    // An old answer must not show up when Settings opens again
    gcTime: 0,
  });
  return { report: query.data, failed: query.isError, refresh: query.refetch, pastes };
}

/** Whether a permission the current settings need is switched off. Never starts System Events. */
export function usePermissionProblem(): boolean {
  const pastes = useSettingsStore((s) => s.afterDictation === "paste");
  const { data } = useQuery<PermissionReport>({
    ...COMMON,
    queryKey: SUMMARY_KEY,
    queryFn: () => getPermissions(false),
    enabled: hasPermissions(),
  });
  return data !== undefined && getBlocked(data, pastes).length > 0;
}

/** Look again when the user comes back to Swor, maybe from System Settings. Call it once. */
export function useRefreshPermissionsOnFocus() {
  const client = useQueryClient();
  useEffect(() => {
    if (!hasPermissions()) return;
    return onWindowFocus(() => void client.invalidateQueries({ queryKey: [KEY] }));
  }, [client]);
}
