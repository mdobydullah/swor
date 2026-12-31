import type { PermissionReport } from "../services/permissionService";

export type PermissionId = "microphone" | "accessibility" | "automation";

export const PERMISSION_NAMES: Record<PermissionId, string> = {
  microphone: "Microphone",
  accessibility: "Paste into other apps",
  automation: "Send ⌘V through System Events",
};

/** The permissions the current settings need. Copying needs no permission. */
function getNeeded(pastes: boolean): PermissionId[] {
  return pastes ? ["microphone", "accessibility", "automation"] : ["microphone"];
}

/**
 * The needed permissions that are switched off. One that macOS hasn't asked about yet isn't among
 * them: it asks by itself when Swor first needs it.
 */
export function getBlocked(report: PermissionReport, pastes: boolean): PermissionId[] {
  return getNeeded(pastes).filter((id) => {
    if (id === "accessibility") return !report.accessibility.granted;
    return report[id] === "denied" || report[id] === "restricted";
  });
}

/** Whether macOS confirms every needed permission. */
export function isAllGranted(report: PermissionReport, pastes: boolean): boolean {
  return getNeeded(pastes).every((id) =>
    id === "accessibility" ? report.accessibility.granted : report[id] === "granted"
  );
}
