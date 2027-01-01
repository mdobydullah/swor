import { useQuery } from "@tanstack/react-query";
import appIcon from "../../../src-tauri/icons/128x128.png";
import { SettingsGroup, SettingsRow } from "../../components/ui/SettingsGroup";
import { getAppVersion } from "../../services/appService";
import { ExternalLink } from "./ExternalLink";
import { UpdateGroup } from "./UpdateGroup";

const DATA_HELP =
  "API keys, notes and history are stored on this device. Audio is sent only to the transcription provider you choose. Text is sent only to the one you choose for Intelligence. On-device transcription sends no audio.";

export function AboutSection() {
  const version = useQuery({
    queryKey: ["app-version"],
    queryFn: getAppVersion,
    staleTime: Number.POSITIVE_INFINITY,
    networkMode: "always",
  });

  return (
    <>
      <div className="flex items-center gap-3.5">
        <img src={appIcon} alt="" width={52} height={52} draggable={false} />
        <div>
          <h2 className="text-title font-semibold tracking-[-0.01em] text-ink">Swor</h2>
          <p className="text-body text-ink-2">
            Voice dictation with AI text cleanup, in the languages you choose
          </p>
        </div>
      </div>

      <SettingsGroup>
        <SettingsRow label="Version">
          <span className="select-text text-body tabular-nums text-ink-2">
            {version.isError ? "Unknown" : version.data}
          </span>
        </SettingsRow>
        <SettingsRow
          label="Free and open source"
          help="Works with your own API keys. On-device transcription needs none."
        />
        <SettingsRow label="Your data" help={DATA_HELP} />
        <SettingsRow
          label="On-device speech engine"
          help="TinyASR, open source under the Apache 2.0 license"
        >
          <span className="text-body">
            <ExternalLink
              url="https://huggingface.co/TelegramMessenger/TinyASR"
              label="huggingface.co"
            />
          </span>
        </SettingsRow>
      </SettingsGroup>

      <UpdateGroup />
    </>
  );
}
