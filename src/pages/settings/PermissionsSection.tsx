import { CircleCheck, CircleDashed, TriangleAlert } from "lucide-react";
import { type ReactNode, useState } from "react";
import { AccessibilitySteps } from "../../components/AccessibilityDialog";
import { Button } from "../../components/ui/Button";
import { Callout } from "../../components/ui/Callout";
import { SettingsGroup, SettingsRow } from "../../components/ui/SettingsGroup";
import { usePermissions } from "../../hooks/usePermissions";
import {
  PERMISSION_NAMES,
  type PermissionId,
  getBlocked,
  isAllGranted,
} from "../../lib/permissions";
import { describeMicError } from "../../services/audioRecorderService";
import {
  type Permission,
  openPrivacySettings,
  requestAccessibilityAccess,
  requestAutomationAccess,
  requestMicrophoneAccess,
} from "../../services/permissionService";

const HELP: Record<PermissionId, string> = {
  microphone: "To record your voice.",
  accessibility: "To press ⌘V for you in the app you're typing in.",
  automation: "Swor asks System Events, a part of macOS, to press the keys.",
};

const STATUS: Record<Permission, { text: string; icon: ReactNode }> = {
  granted: {
    text: "Allowed",
    icon: <CircleCheck size={14} aria-hidden="true" className="text-success-ink" />,
  },
  denied: {
    text: "Not allowed",
    icon: <TriangleAlert size={14} aria-hidden="true" className="text-warning-ink" />,
  },
  restricted: {
    text: "Blocked on this Mac",
    icon: <TriangleAlert size={14} aria-hidden="true" className="text-warning-ink" />,
  },
  "not-determined": {
    text: "Not asked yet",
    icon: <CircleDashed size={14} aria-hidden="true" className="text-ink-3" />,
  },
  unknown: {
    text: "Checked when you paste",
    icon: <CircleDashed size={14} aria-hidden="true" className="text-ink-3" />,
  },
};

interface PermissionRowProps {
  id: PermissionId;
  /** Null while it isn't needed. */
  status: Permission | null;
  action?: ReactNode;
  below?: ReactNode;
}

function PermissionRow({ id, status, action, below }: Readonly<PermissionRowProps>) {
  return (
    <SettingsRow label={PERMISSION_NAMES[id]} help={HELP[id]} below={below}>
      <span aria-live="polite" className="inline-flex items-center gap-1.5 text-label text-ink-2">
        {status ? STATUS[status].icon : null}
        {status ? STATUS[status].text : "Not needed"}
      </span>
      {action}
    </SettingsRow>
  );
}

/** What macOS lets Swor do, with a way to allow the rest. Only shown on macOS. */
export function PermissionsSection() {
  const { report, failed, refresh, pastes } = usePermissions();
  const [asking, setAsking] = useState<PermissionId | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (failed) {
    return (
      <Callout
        tone="danger"
        action={
          <Button size="sm" onClick={() => void refresh()}>
            Try again
          </Button>
        }
      >
        Swor couldn't check its permissions.
      </Callout>
    );
  }
  if (!report) return <p className="text-body text-ink-3">Checking permissions…</p>;

  /** Have macOS ask, then show the answer. */
  async function ask(id: PermissionId, request: () => Promise<void>) {
    setAsking(id);
    setError(null);
    let problem: unknown = null;
    try {
      await request();
    } catch (err) {
      problem = err;
    }
    const { data } = await refresh();
    // A refusal shows in the row
    if (problem !== null && data?.microphone !== "denied") setError(describeMicError(problem));
    setAsking(null);
  }

  function getAction(id: "microphone" | "automation", request: () => Promise<void>, verb: string) {
    if (report?.[id] === "granted" || report?.[id] === "restricted") return null;
    if (report?.[id] === "denied") {
      return (
        <Button size="sm" onClick={() => void openPrivacySettings(id)}>
          Open System Settings
        </Button>
      );
    }
    return (
      <Button size="sm" disabled={asking !== null} onClick={() => void ask(id, request)}>
        {asking === id ? "Waiting for macOS…" : verb}
      </Button>
    );
  }

  const blocked = getBlocked(report, pastes);
  const { granted, pane } = report.accessibility;

  return (
    <>
      {blocked.length > 0 ? (
        <Callout tone="warning">
          Not allowed: {blocked.map((id) => PERMISSION_NAMES[id]).join(", ")}.
          {blocked.includes("microphone") ? "" : " Until then, Swor copies the text instead."}
        </Callout>
      ) : (
        <Callout tone="info">
          {isAllGranted(report, pastes)
            ? "Swor has all the permissions it needs."
            : "Nothing is blocked. macOS asks for the rest when Swor first needs it."}
        </Callout>
      )}
      {error && <Callout tone="danger">{error}</Callout>}

      <SettingsGroup>
        <PermissionRow
          id="microphone"
          status={report.microphone}
          action={getAction("microphone", requestMicrophoneAccess, "Allow")}
        />
        <PermissionRow
          id="accessibility"
          status={pastes ? (granted ? "granted" : "denied") : null}
          action={
            pastes && !granted ? (
              <Button size="sm" onClick={() => void requestAccessibilityAccess()}>
                Open System Settings
              </Button>
            ) : null
          }
          below={
            pastes && !granted ? (
              <>
                <AccessibilitySteps pane={pane} />
                <p className="mt-2 text-body text-ink-2">
                  If Swor is already switched on in that list, remove it and add it again. This
                  happens after an update.
                </p>
              </>
            ) : null
          }
        />
        <PermissionRow
          id="automation"
          status={pastes ? report.automation : null}
          action={
            pastes
              ? getAction(
                  "automation",
                  requestAutomationAccess,
                  report.automation === "unknown" ? "Test paste permission" : "Allow"
                )
              : null
          }
        />
      </SettingsGroup>

      {!pastes && (
        <p className="text-label text-ink-3">
          Dictated text is only copied, as chosen in Preferences. That needs no permission to paste.
        </p>
      )}
      {report.debugBuild && (
        <p className="text-label text-ink-3">
          Development build: these are the permissions of the terminal or IDE that started Swor.
        </p>
      )}
    </>
  );
}
