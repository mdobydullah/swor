import { useEffect, useState } from "react";
import { Button } from "../../components/ui/Button";
import { ConfirmDialog } from "../../components/ui/Dialog";
import { Select } from "../../components/ui/Field";
import { SettingsGroup, SettingsRow } from "../../components/ui/SettingsGroup";
import { countOverLimit, getTranscriptCount, trimHistory } from "../../services/storageService";
import { type HistoryLimit, useSettingsStore } from "../../stores/settingsStore";

const LIMITS: readonly HistoryLimit[] = [100, 1000, "all"];

function getLimitLabel(limit: HistoryLimit): string {
  return limit === "all" ? "Everything" : `Last ${limit.toLocaleString()}`;
}

/** A lower limit that needs the user's consent. */
interface PendingLimit {
  limit: HistoryLimit;
  /** How many transcripts it removes. */
  removes: number;
}

export function HistoryGroup({
  onExport,
}: Readonly<{ onExport: (format: "json" | "markdown") => void }>) {
  const historyLimit = useSettingsStore((s) => s.historyLimit);
  const setHistoryLimit = useSettingsStore((s) => s.setHistoryLimit);
  const [count, setCount] = useState<number | null>(null);
  const [pending, setPending] = useState<PendingLimit | null>(null);

  useEffect(() => {
    const refresh = () => void getTranscriptCount().then(setCount);
    refresh();
    window.addEventListener("transcript-saved", refresh);
    return () => window.removeEventListener("transcript-saved", refresh);
  }, []);

  async function choose(limit: HistoryLimit) {
    const removes = countOverLimit(await getTranscriptCount(), limit);
    if (removes > 0) setPending({ limit, removes });
    else setHistoryLimit(limit);
  }

  async function confirm() {
    if (!pending) return;
    setPending(null);
    setHistoryLimit(pending.limit);
    await trimHistory(pending.limit);
    // The History page may be open behind Settings
    globalThis.dispatchEvent(new CustomEvent("transcript-saved"));
  }

  let help = "Older transcripts are removed when a new one is saved";
  if (historyLimit === "all") help = "Nothing is removed. A very long history opens more slowly.";

  return (
    <SettingsGroup title="History">
      <SettingsRow label="Keep history" help={help}>
        <Select
          aria-label="Keep history"
          className="w-32"
          value={historyLimit}
          onChange={(e) => {
            const next = LIMITS.find((limit) => String(limit) === e.target.value);
            if (next) void choose(next);
          }}
        >
          {LIMITS.map((limit) => (
            <option key={limit} value={limit}>
              {getLimitLabel(limit)}
            </option>
          ))}
        </Select>
      </SettingsRow>
      <SettingsRow
        label="Export history"
        help={
          count === 0
            ? "There are no transcripts yet"
            : "Markdown for reading or JSON with every detail"
        }
      >
        <Button
          size="sm"
          disabled={!count}
          onClick={() => onExport("markdown")}
          aria-label="Export history as Markdown"
        >
          Markdown
        </Button>
        <Button
          size="sm"
          disabled={!count}
          onClick={() => onExport("json")}
          aria-label="Export history as JSON"
        >
          JSON
        </Button>
      </SettingsRow>

      <ConfirmDialog
        open={pending !== null}
        title={
          pending?.removes === 1
            ? "Remove 1 transcript?"
            : `Remove ${pending?.removes.toLocaleString() ?? ""} transcripts?`
        }
        confirmLabel="Remove"
        onConfirm={() => void confirm()}
        onCancel={() => setPending(null)}
      >
        Keeping only the last {pending?.limit.toLocaleString()} permanently removes the oldest ones.
        It can&apos;t be undone. To keep a copy, cancel and export your history first.
      </ConfirmDialog>
    </SettingsGroup>
  );
}
