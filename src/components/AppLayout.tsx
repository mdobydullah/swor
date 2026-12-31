import { cn } from "@/lib/utils";
import { Link, useRouterState } from "@tanstack/react-router";
import { FileText, History, type LucideIcon, Mic, Settings } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useRef } from "react";
import { useAccessibilityPrompt } from "../hooks/useAccessibilityPrompt";
import { useQuickRecord } from "../hooks/useQuickRecord";
import { SettingsModal } from "../pages/SettingsPage";
import {
  registerDictationShortcut,
  unregisterDictationShortcut,
} from "../services/shortcutService";
import { useSettingsModalStore } from "../stores/settingsModalStore";
import { useSettingsStore } from "../stores/settingsStore";
import { useShortcutStore } from "../stores/shortcutStore";
import { AccessibilityDialog } from "./AccessibilityDialog";
import { QuickRecordNotice } from "./QuickRecordNotice";
import { ThemeToggle } from "./ThemeToggle";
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

  const dictationShortcut = useSettingsStore((s) => s.dictationShortcut);

  const quickRecord = useQuickRecord();
  // Keep a ref so the shortcut callback always sees latest status/actions
  const quickRecordRef = useRef(quickRecord);
  quickRecordRef.current = quickRecord;

  const accessibility = useAccessibilityPrompt();
  const { allowRecording } = accessibility;

  // Register / re-register global shortcut whenever dictationShortcut changes
  useEffect(() => {
    const shortcut = dictationShortcut;
    if (!shortcut) return;

    async function startIfAllowed() {
      if (await allowRecording()) await quickRecordRef.current.start();
    }

    const { setProblem } = useShortcutStore.getState();
    let isCurrent = true;
    registerDictationShortcut(shortcut, () => {
      const { status, stop } = quickRecordRef.current;
      if (status === "recording") {
        void stop();
      } else if (status === "idle") {
        void startIfAllowed();
      }
    }).then(
      () => {
        if (isCurrent) setProblem(null);
      },
      (err: unknown) => {
        if (isCurrent) setProblem(err instanceof Error ? err.message : String(err));
      }
    );

    return () => {
      isCurrent = false;
      void unregisterDictationShortcut(shortcut);
    };
  }, [dictationShortcut, allowRecording]);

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

        <div className="flex items-center gap-1 px-2.5 py-2.5">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className={cn(navItemCls(settingsOpen), "flex-1")}
          >
            <Settings size={15} aria-hidden="true" />
            Settings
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
              label="Open settings"
              icon={<Settings size={16} />}
              onClick={() => setSettingsOpen(true)}
            />
            <ThemeToggle />
          </div>
        </header>

        {/* Content */}
        <div className="relative flex-1 overflow-hidden">
          <div key={currentPath} className="absolute inset-0 animate-enter overflow-y-auto">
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
