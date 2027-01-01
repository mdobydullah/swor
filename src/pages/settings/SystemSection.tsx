import { Callout } from "../../components/ui/Callout";
import { SettingsGroup, SettingsRow } from "../../components/ui/SettingsGroup";
import { Switch } from "../../components/ui/Switch";
import { useLoginItem } from "../../hooks/useLoginItem";
import { isMac, trayName } from "../../lib/platform";
import { MicrophoneGroup } from "./MicrophoneGroup";

export function SystemSection() {
  const loginItem = useLoginItem();

  return (
    <>
      <MicrophoneGroup />
      <SettingsGroup>
        <SettingsRow
          label="Open at login"
          help={`Swor starts with your ${isMac() ? "Mac" : "computer"} and waits in the ${trayName()}.`}
          below={loginItem.problem && <Callout tone="warning">{loginItem.problem}</Callout>}
        >
          <Switch label="Open at login" checked={loginItem.isOn} onChange={loginItem.setOn} />
        </SettingsRow>
      </SettingsGroup>
      {loginItem.debugBuild && (
        <p className="text-label text-ink-3">
          Development build: it is never added to your login items. Switching this off removes the
          installed Swor from them.
        </p>
      )}
    </>
  );
}
