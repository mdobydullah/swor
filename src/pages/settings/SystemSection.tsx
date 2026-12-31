import { SettingsGroup, SwitchRow } from "../../components/ui/SettingsGroup";
import { useSettingsStore } from "../../stores/settingsStore";

export function SystemSection() {
  const launchAtLogin = useSettingsStore((s) => s.launchAtLogin);
  const setLaunchAtLogin = useSettingsStore((s) => s.setLaunchAtLogin);
  const runInBackground = useSettingsStore((s) => s.runInBackground);
  const setRunInBackground = useSettingsStore((s) => s.setRunInBackground);

  return (
    <SettingsGroup>
      <SwitchRow
        label="Launch at login"
        help="Start Swor automatically when you log in"
        checked={launchAtLogin}
        onChange={setLaunchAtLogin}
      />
      <SwitchRow
        label="Run in background"
        help="Closing the window keeps Swor running. Click its menu bar icon to reopen it."
        checked={runInBackground}
        onChange={setRunInBackground}
      />
    </SettingsGroup>
  );
}
