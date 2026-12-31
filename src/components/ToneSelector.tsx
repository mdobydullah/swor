import { useRecordingStore } from "../stores/recordingStore";
import { TONE_OPTIONS, getToneLabel } from "../types/tone";
import { MenuItem } from "./ui/Menu";
import { Selector, type SelectorVariant } from "./ui/Selector";

export function ToneSelector({ variant }: Readonly<{ variant?: SelectorVariant }>) {
  const toneMode = useRecordingStore((s) => s.toneMode);
  const setToneMode = useRecordingStore((s) => s.setToneMode);

  return (
    <Selector label="Tone" value={getToneLabel(toneMode)} variant={variant}>
      {(close) =>
        TONE_OPTIONS.map(({ value, label }) => (
          <MenuItem
            key={value}
            checked={toneMode === value}
            onSelect={() => {
              setToneMode(value);
              close();
            }}
          >
            {label}
          </MenuItem>
        ))
      }
    </Selector>
  );
}
