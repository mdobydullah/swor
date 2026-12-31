import { cn } from "../lib/utils";
import { resolveIntelligence } from "../services/llmService";
import { useRecordingStore } from "../stores/recordingStore";
import { useSettingsModalStore } from "../stores/settingsModalStore";
import { useSettingsStore } from "../stores/settingsStore";
import { MenuItem } from "./ui/Menu";
import { Selector, type SelectorVariant } from "./ui/Selector";

const noteCls = "max-w-[240px] px-2 py-1.5 text-label text-ink-3";

export function ActionSelector({ variant }: Readonly<{ variant?: SelectorVariant }>) {
  const selectedActionIds = useRecordingStore((s) => s.selectedActionIds);
  const setSelectedActionIds = useRecordingStore((s) => s.setSelectedActionIds);
  const aiActions = useSettingsStore((s) => s.aiActions);
  const setupProblem = useSettingsStore((s) => {
    const setup = resolveIntelligence(s);
    return setup.ready ? null : setup.reason;
  });
  const openSettings = useSettingsModalStore((s) => s.setOpen);

  const enabledActions = aiActions.filter((a) => a.enabled);

  // Filter to only valid enabled action IDs, preserving order
  const validSelectedIds = selectedActionIds.filter((id) =>
    enabledActions.some((a) => a.id === id)
  );

  function toggle(id: string) {
    if (validSelectedIds.includes(id)) {
      setSelectedActionIds(validSelectedIds.filter((x) => x !== id));
    } else {
      setSelectedActionIds([...validSelectedIds, id]);
    }
  }

  const isBlocked = setupProblem !== null && validSelectedIds.length > 0;

  let value = `${validSelectedIds.length} actions`;
  if (validSelectedIds.length === 0) value = variant === "compact" ? "No actions" : "Off";
  if (validSelectedIds.length === 1) {
    const title = enabledActions.find((a) => a.id === validSelectedIds[0])?.title;
    value = variant === "compact" || !title ? "1 action" : title;
  }

  return (
    <Selector label="Actions" value={value} variant={variant} attention={isBlocked} align="end">
      {(close) =>
        enabledActions.length === 0 ? (
          <>
            <p className={noteCls}>No actions are enabled. Turn one on to clean up transcripts.</p>
            <MenuItem
              onSelect={() => {
                close();
                openSettings(true, "actions");
              }}
            >
              Open Settings → Actions
            </MenuItem>
          </>
        ) : (
          <>
            {enabledActions.map((action) => {
              const order = validSelectedIds.indexOf(action.id);
              return (
                <MenuItem
                  key={action.id}
                  multiple
                  checked={order !== -1}
                  detail={order !== -1 && validSelectedIds.length > 1 ? order + 1 : undefined}
                  onSelect={() => toggle(action.id)}
                >
                  {action.title}
                </MenuItem>
              );
            })}
            {isBlocked ? (
              <>
                <p className={cn(noteCls, "text-warning-ink")}>
                  {setupProblem} Until then, your text is kept as dictated.
                </p>
                <MenuItem
                  onSelect={() => {
                    close();
                    openSettings(true, "intelligence");
                  }}
                >
                  Open Settings → Intelligence
                </MenuItem>
              </>
            ) : (
              <p className={noteCls}>Actions run in the order you select them.</p>
            )}
          </>
        )
      }
    </Selector>
  );
}
