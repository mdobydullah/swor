import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { describeLoginItemError, getLoginItem, setLoginItem } from "../services/loginItemService";
import { onWindowFocus } from "../services/permissionService";
import { useSettingsStore } from "../stores/settingsStore";

/** Whether Swor opens at login, as macOS sees it, for Settings → System. */
export function useLoginItem() {
  const launchAtLogin = useSettingsStore((s) => s.launchAtLogin);
  const synced = useSettingsStore((s) => s.loginItemSynced);
  const { data, isError, refetch } = useQuery({
    queryKey: ["login-item"],
    queryFn: getLoginItem,
    staleTime: 0,
    // An old answer must not show up when Settings opens again
    gcTime: 0,
    retry: false,
    networkMode: "always",
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const change = useMutation({
    mutationFn: setLoginItem,
    networkMode: "always",
    onSettled: () => refetch(),
  });

  // The user may come back from System Settings
  useEffect(() => onWindowFocus(() => void refetch()), [refetch]);

  function getProblem(): string | null {
    if (change.isError) return describeLoginItemError(change.error);
    if (isError) return "Swor couldn't check your login items.";
    if (change.isPending || !data) return null;
    if (data.state === "blocked" && launchAtLogin) {
      return "Swor is switched off in System Settings → General → Login Items. Switch it on there.";
    }
    // The first start tried to add it
    if (data.state === "off" && launchAtLogin && !synced && !data.debugBuild) {
      return "Swor couldn't be added to your login items. Switch this on to try again.";
    }
    return null;
  }

  return {
    // The setting only stands in until macOS has answered
    isOn: data ? data.state === "on" : launchAtLogin,
    problem: getProblem(),
    debugBuild: data?.debugBuild ?? false,
    setOn: (on: boolean) => {
      if (!change.isPending) change.mutate(on);
    },
  };
}
