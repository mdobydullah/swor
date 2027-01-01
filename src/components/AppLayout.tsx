import { cn } from "@/lib/utils";
import { Link, useRouterState } from "@tanstack/react-router";
import { CircleArrowUp, FileText, History, type LucideIcon, Mic, Settings } from "lucide-react";
import type { ReactNode } from "react";
import { useAccessibilityPrompt } from "../hooks/useAccessibilityPrompt";
import { useCloseToMenuBar } from "../hooks/useCloseToMenuBar";
import { usePermissionProblem, useRefreshPermissionsOnFocus } from "../hooks/usePermissions";
import { useQuickRecord } from "../hooks/useQuickRecord";
import { useQuickRecordShortcuts } from "../hooks/useQuickRecordShortcuts";
import { SettingsModal } from "../pages/SettingsPage";
import { useSettingsModalStore } from "../stores/settingsModalStore";
import { useUpdateStore } from "../stores/updateStore";
import { AccessibilityDialog } from "./AccessibilityDialog";
import { QuickRecordNotice } from "./QuickRecordNotice";
import { ThemeToggle } from "./ThemeToggle";
import { AttentionDot } from "./ui/AttentionDot";
import { IconButton } from "./ui/Button";
import { navItemCls } from "./ui/navItem";

interface NavItem {
  to: string;
  icon: LucideIcon;
  label: string;
}

const navItems: NavItem[] = [
  { to: "/", icon: Mic, label: "Record" },
  { to: "/notes", icon: FileText, label: "Notes" },
  { to: "/history", icon: History, label: "History" },
];

interface AppLayoutProps {
  readonly children: ReactNode;
}

// ─── Main layout ───

export function AppLayout({ children }: AppLayoutProps) {
  const routerState = useRouterState();
  const currentPath = routerState.location.pathname;
  const settingsOpen = useSettingsModalStore((s) => s.open);
  const setSettingsOpen = useSettingsModalStore((s) => s.setOpen);

  // The page on screen. The address changes before its page is there: with that as the key, the old
  // page would be mounted once more under the new one.
  const pagePath = routerState.matches.at(-1)?.pathname;

  const quickRecord = useQuickRecord();
  const accessibility = useAccessibilityPrompt();
  useQuickRecordShortcuts(quickRecord, accessibility.allowRecording);
  useCloseToMenuBar(quickRecord.status !== "idle");

  const hasPermissionProblem = usePermissionProblem();
  const update = useUpdateStore((s) => s.state);
  const newVersion = update.status === "available" ? update.version : null;
  useRefreshPermissionsOnFocus();

  function isActive(to: string): boolean {
    return to === "/" ? currentPath === "/" : currentPath.startsWith(to);
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-canvas">
      {/* Fixed drag bar: spans full window top, passes clicks through */}
      <div
        data-tauri-drag-region
        className="pointer-events-none fixed inset-x-0 top-0 z-[9999] h-8"
      />

      {/* Sidebar, visible on md+ */}
      <aside className="hidden w-[196px] shrink-0 flex-col border-r border-line bg-panel md:flex">
        {/* Space for the macOS traffic lights */}
        <div data-tauri-drag-region className="h-[44px] shrink-0" />

        <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5 px-2.5 py-1">
          {navItems.map(({ to, icon: Icon, label }) => (
            <Link
              key={to}
              to={to}
              draggable={false}
              aria-current={isActive(to) ? "page" : undefined}
              className={navItemCls(isActive(to))}
            >
              <Icon size={15} aria-hidden="true" />
              {label}
            </Link>
          ))}
        </nav>

        {newVersion && (
          <div className="px-2.5">
            <button
              type="button"
              onClick={() => setSettingsOpen(true, "about")}
              className={cn(navItemCls(false), "text-accent-ink [&>svg]:text-accent-ink")}
            >
              <CircleArrowUp size={15} aria-hidden="true" />
              Update to {newVersion}
            </button>
          </div>
        )}

        <div className="flex items-center gap-1 px-2.5 py-2.5">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className={cn(navItemCls(settingsOpen), "flex-1")}
          >
            <Settings size={15} aria-hidden="true" />
            Settings
            {hasPermissionProblem && (
              <>
                <span className="sr-only">, a permission is missing</span>
                <AttentionDot className="ml-auto" />
              </>
            )}
          </button>
          <ThemeToggle />
        </div>
      </aside>

      {/* Main content area */}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Drag region strip at the top of the main content */}
        <div data-tauri-drag-region className="hidden h-[28px] shrink-0 md:block" />

        {/* Narrow window header, visible on < md */}
        <header className="flex h-11 shrink-0 items-center justify-between border-b border-line bg-panel px-4 md:hidden">
          <span className="text-body font-semibold text-ink">Swor</span>
          <div className="flex items-center gap-1">
            <IconButton
              label={
                hasPermissionProblem ? "Open settings, a permission is missing" : "Open settings"
              }
              icon={
                <span className="relative">
                  <Settings size={16} />
                  {hasPermissionProblem && <AttentionDot className="absolute -top-0.5 -right-1" />}
                </span>
              }
              onClick={() => setSettingsOpen(true)}
            />
            <ThemeToggle />
          </div>
        </header>

        {/* Content */}
        <div className="relative flex-1 overflow-hidden">
          <div key={pagePath} className="absolute inset-0 animate-enter overflow-y-auto">
            {children}
          </div>
        </div>

        {/* Narrow window bottom tab bar, visible on < md */}
        <nav
          aria-label="Main"
          className="flex h-14 shrink-0 items-stretch border-t border-line bg-panel px-2 py-1 md:hidden"
        >
          {navItems.map(({ to, icon: Icon, label }) => (
            <Link
              key={to}
              to={to}
              aria-current={isActive(to) ? "page" : undefined}
              className={cn(
                "flex flex-1 flex-col items-center justify-center gap-0.5 rounded-control text-caption font-medium transition-colors",
                isActive(to) ? "text-accent-ink" : "text-ink-3 hover:text-ink"
              )}
            >
              <Icon size={18} aria-hidden="true" />
              {label}
            </Link>
          ))}
        </nav>
      </main>

      {/* Settings modal */}
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />

      {/* Only set once pasting is over, so it can't disturb the paste. Successful pastes show nothing. */}
      <QuickRecordNotice notice={quickRecord.notice} onDismiss={quickRecord.clearResult} />

      <AccessibilityDialog
        prompt={accessibility.prompt}
        onOpenSettings={accessibility.openSettings}
        onDismiss={accessibility.dismiss}
      />
    </div>
  );
}
