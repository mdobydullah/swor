import type { ReactNode } from "react";
import { LevelMeter } from "../../components/LevelMeter";
import { Button } from "../../components/ui/Button";
import { Select } from "../../components/ui/Field";
import { SettingsGroup, SettingsRow } from "../../components/ui/SettingsGroup";
import { useMicrophoneCheck } from "../../hooks/useMicrophoneCheck";
import { describeMissingMicrophone } from "../../services/microphoneService";
import { useSettingsStore } from "../../stores/settingsStore";

const SYSTEM_DEFAULT = "";

/** Keeps the microphone open while it is on screen, so the user can see that the choice works. */
export function MicrophoneGroup() {
  const selected = useSettingsStore((s) => s.microphone);
  const setMicrophone = useSettingsStore((s) => s.setMicrophone);
  const { microphones, error, isOpen, isRecording, subscribeToLevel, check } = useMicrophoneCheck();

  const isListed = microphones?.some((m) => m.deviceId === selected?.deviceId) ?? false;
  // Without a list nobody knows
  const isMissing = selected !== null && microphones !== null && !isListed;

  let below: ReactNode = null;
  if (error) {
    below = (
      <div className="flex items-center justify-between gap-3">
        <p role="alert" className="text-label text-warning-ink">
          {error}
        </p>
        <Button size="sm" onClick={check}>
          Try again
        </Button>
      </div>
    );
  } else if (isMissing) {
    below = (
      <output className="block text-label text-warning-ink [overflow-wrap:anywhere]">
        {describeMissingMicrophone(selected)} Swor goes back to it when it is connected again.
      </output>
    );
  } else if (microphones === null && !isOpen) {
    below = (
      <div className="flex items-center justify-between gap-3">
        <p className="text-label text-ink-3">
          Swor can list your microphones once it has used one.
        </p>
        <Button size="sm" onClick={check}>
          Show microphones
        </Button>
      </div>
    );
  }

  let help = "Used for every recording";
  if (isRecording) help = "In use by a recording. The level shows again when it ends.";

  return (
    <SettingsGroup>
      <SettingsRow
        label="Microphone"
        help={help}
        below={
          (isOpen || below) && (
            <div className="space-y-2">
              {isOpen && (
                <div className="flex items-center gap-3 text-label text-ink-3">
                  <span className="shrink-0 text-accent-ink">
                    <LevelMeter
                      key={selected?.deviceId}
                      subscribe={subscribeToLevel}
                      paused={false}
                    />
                  </span>
                  The bars move when you speak
                </div>
              )}
              {below}
            </div>
          )
        }
      >
        <Select
          aria-label="Microphone"
          className="w-60"
          value={selected?.deviceId ?? SYSTEM_DEFAULT}
          onChange={(e) =>
            setMicrophone(microphones?.find((m) => m.deviceId === e.target.value) ?? null)
          }
        >
          <option value={SYSTEM_DEFAULT}>System default</option>
          {selected && !isListed && (
            <option value={selected.deviceId}>
              {selected.label}
              {isMissing && " (Not connected)"}
            </option>
          )}
          {microphones?.map(({ deviceId, label }) => (
            <option key={deviceId} value={deviceId}>
              {label}
            </option>
          ))}
        </Select>
      </SettingsRow>
    </SettingsGroup>
  );
}
