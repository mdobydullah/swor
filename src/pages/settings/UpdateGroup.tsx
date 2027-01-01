import { Button } from "../../components/ui/Button";
import { Callout } from "../../components/ui/Callout";
import { SettingsGroup, SettingsRow, SwitchRow } from "../../components/ui/SettingsGroup";
import { isMac } from "../../lib/platform";
import {
  RELEASES_URL,
  canUpdate,
  checkForUpdate,
  installUpdate,
} from "../../services/updateService";
import { useSettingsStore } from "../../stores/settingsStore";
import { type UpdateState, useUpdateStore } from "../../stores/updateStore";
import { ExternalLink } from "./ExternalLink";

const CHECK_HELP =
  "When Swor starts, it asks its release page on GitHub whether there is a newer version. It sends nothing about you.";

function describe(state: UpdateState): { label: string; help?: string } {
  switch (state.status) {
    case "checking":
      return { label: "Checking for updates" };
    case "current":
      return { label: "Swor is up to date" };
    case "available":
      return {
        label: `Swor ${state.version} is available`,
        help: "Swor downloads it, installs it and starts again.",
      };
    case "installing":
      return {
        label: `Installing Swor ${state.version}`,
        help: "Swor starts again when it is done.",
      };
    case "failed":
      return { label: state.version ? `Swor ${state.version} is available` : "Updates" };
    default:
      return { label: "Updates" };
  }
}

function UpdateControl({ state }: Readonly<{ state: UpdateState }>) {
  if (state.status === "checking") return null;
  if (state.status === "installing") {
    return (
      <output className="text-body tabular-nums text-ink-2">
        {state.progress === null ? "Downloading" : `${Math.round(state.progress * 100)}%`}
      </output>
    );
  }
  if (state.status === "available" || (state.status === "failed" && state.version)) {
    return (
      <Button variant="primary" onClick={() => void installUpdate()}>
        Update and restart
      </Button>
    );
  }
  return <Button onClick={() => void checkForUpdate()}>Check now</Button>;
}

/** Settings → About: whether Swor looks for updates, what it found and the button to install it. */
export function UpdateGroup() {
  const state = useUpdateStore((s) => s.state);
  const autoUpdate = useSettingsStore((s) => s.autoUpdate);
  const setAutoUpdate = useSettingsStore((s) => s.setAutoUpdate);

  if (!canUpdate()) return null;

  const { label, help } = describe(state);
  const losesPastePermission = isMac() && state.status === "available";

  return (
    <SettingsGroup>
      <SwitchRow
        label="Check for updates"
        help={CHECK_HELP}
        checked={autoUpdate}
        onChange={setAutoUpdate}
      />
      <SettingsRow
        label={label}
        help={help}
        below={
          <>
            {losesPastePermission && (
              <Callout tone="info">
                macOS sees the new version as a different app. After the update it asks you to allow
                pasting again.
              </Callout>
            )}
            {state.status === "failed" && (
              <Callout tone="warning">
                {state.message} <ExternalLink url={RELEASES_URL} label="Releases" />
              </Callout>
            )}
          </>
        }
      >
        <UpdateControl state={state} />
      </SettingsRow>
    </SettingsGroup>
  );
}
