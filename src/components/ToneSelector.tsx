import { PenLine } from "lucide-react";
import { describeReplacedTone, getSelectableTones, getToneInUse } from "../lib/tones";
import { useRecordingStore } from "../stores/recordingStore";
import { useSettingsModalStore } from "../stores/settingsModalStore";
import { useSettingsStore } from "../stores/settingsStore";
import { MenuFooter, MenuItem, MenuNote } from "./ui/Menu";
import { Selector, type SelectorVariant } from "./ui/Selector";

export function ToneSelector({ variant }: Readonly<{ variant?: SelectorVariant }>) {
  const toneMode = useRecordingStore((s) => s.toneMode);
  const setToneMode = useRecordingStore((s) => s.setToneMode);
  const tones = useSettingsStore((s) => s.tones);
  const openSettings = useSettingsModalStore((s) => s.setOpen);

  const toneInUse = getToneInUse(toneMode, tones);
  const replaced = describeReplacedTone(toneMode, tones, "selected");

  return (
    <Selector
      label="Tone"
      value={toneInUse.name}
      variant={variant}
      attention={replaced !== null && "not the tone you selected"}
    >
      {(close) => (
        <>
          {replaced && <MenuNote warning>{replaced}</MenuNote>}
          {getSelectableTones(tones).map(({ id, name }) => (
            <MenuItem
              key={id}
              checked={toneInUse.id === id}
              onSelect={() => {
                setToneMode(id);
                close();
              }}
            >
              <bdi>{name}</bdi>
            </MenuItem>
          ))}
          <MenuFooter>
            <MenuItem
              icon={<PenLine size={14} />}
              onSelect={() => {
                close();
                openSettings(true, "tones");
              }}
            >
              Manage tones
            </MenuItem>
          </MenuFooter>
        </>
      )}
    </Selector>
  );
}
