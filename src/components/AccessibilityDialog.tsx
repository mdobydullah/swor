import { CircleCheck } from "lucide-react";
import type { AccessibilityPrompt } from "../hooks/useAccessibilityPrompt";
import { shortcutToBadges } from "../lib/shortcut";
import { useSettingsStore } from "../stores/settingsStore";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";

interface AccessibilityDialogProps {
  prompt: AccessibilityPrompt | null;
  onOpenSettings: () => void;
  onDismiss: () => void;
}

/** Explains why pasting needs macOS's permission and follows the user through granting it. */
export function AccessibilityDialog({
  prompt,
  onOpenSettings,
  onDismiss,
}: Readonly<AccessibilityDialogProps>) {
  const shortcut = useSettingsStore((s) => shortcutToBadges(s.dictationShortcut).join(""));
  const press = useSettingsStore((s) => (s.shortcutMode === "hold" ? "Hold" : "Press"));

  return (
    <Dialog
      open={prompt !== null}
      onClose={onDismiss}
      labelledBy="accessibility-title"
      className="mx-4 w-[400px] p-5"
    >
      {prompt?.phase === "granted" ? (
        <div aria-live="polite" className="flex items-start gap-2.5">
          <CircleCheck size={18} className="mt-px shrink-0 text-accent-ink" aria-hidden="true" />
          <div>
            <h2
              id="accessibility-title"
              className="text-[15px] font-semibold leading-snug text-ink"
            >
              Swor can paste for you now
            </h2>
            <p className="mt-1 text-body text-ink-2">
              {press} {shortcut} in any app to dictate.
            </p>
          </div>
        </div>
      ) : (
        <>
          <h2 id="accessibility-title" className="text-[15px] font-semibold leading-snug text-ink">
            Let Swor paste for you
          </h2>
          {prompt?.phase === "explain" ? <Explanation shortcut={shortcut} press={press} /> : null}
          {prompt?.phase === "steps" || prompt?.phase === "still-missing" ? (
            <AccessibilitySteps pane={prompt.pane} />
          ) : null}
          <div aria-live="polite">
            {prompt?.phase === "still-missing" && (
              <p className="mt-3 rounded-control border border-line bg-panel px-3 py-2 text-body text-ink">
                Swor doesn’t have access yet. If you already allowed it, quit and reopen Swor. If
                that doesn’t help, remove Swor from the list and add it again. You can come back to
                this in Settings → Permissions.
              </p>
            )}
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button onClick={onDismiss}>Not now</Button>
            <Button data-autofocus variant="primary" onClick={onOpenSettings}>
              Open System Settings
            </Button>
          </div>
        </>
      )}
    </Dialog>
  );
}

function Explanation({ shortcut, press }: Readonly<{ shortcut: string; press: string }>) {
  return (
    <div className="mt-1 space-y-2 text-body text-ink-2">
      <p>
        Swor pastes your dictation into the app you’re typing in by pressing ⌘V for you. macOS
        blocks that until you allow it.
      </p>
      <p>
        Without access, Swor copies the text and you paste it yourself. You can allow it later in
        Settings → Permissions.
      </p>
      <p>
        Recording hasn’t started. {press} {shortcut} again when you’re ready.
      </p>
    </div>
  );
}

/** How to allow pasting in the System Settings pane macOS calls `pane`. */
export function AccessibilitySteps({ pane }: Readonly<{ pane: string }>) {
  const paneName = <span className="font-medium text-ink">Privacy &amp; Security → {pane}</span>;
  if (pane === "Accessibility") {
    return (
      <p className="mt-1 text-body text-ink-2">
        In {paneName}, turn on Swor. If it isn’t listed, click + and choose Swor.
      </p>
    );
  }
  // macOS 27.3 and later: apps are added by hand and can be limited to certain apps
  return (
    <>
      <ol className="mt-1 list-decimal space-y-1 pl-5 text-body text-ink-2">
        <li>In {paneName}, click +.</li>
        <li>Choose Swor. It may be under Recently Requested.</li>
        <li>
          Choose <span className="font-medium text-ink">Override System Protections</span>. Allowing
          only certain apps isn’t enough for pasting.
        </li>
      </ol>
      <p className="mt-2 text-body text-ink-2">
        macOS will warn that this gives full control of your Mac. Swor only uses it to press ⌘V.
      </p>
    </>
  );
}
