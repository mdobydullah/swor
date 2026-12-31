import { cn } from "@/lib/utils";
import { Link, useRouterState } from "@tanstack/react-router";
import { AnimatePresence, motion } from "framer-motion";
import { FileText, History, Mic, Settings } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { useQuickRecord } from "../hooks/useQuickRecord";
import { SettingsModal } from "../pages/SettingsPage";
import {
  registerDictationShortcut,
  unregisterDictationShortcut,
} from "../services/shortcutService";
import { useSettingsModalStore } from "../stores/settingsModalStore";
import { useSettingsStore } from "../stores/settingsStore";
import { ThemeToggle } from "./ThemeToggle";

interface NavItem {
  to?: string;
  icon: ReactNode;
  label: string;
  action?: "settings";
}

const navItems: NavItem[] = [
  { to: "/", icon: <Mic size={14} />, label: "Record" },
  { to: "/notes", icon: <FileText size={14} />, label: "Notes" },
  { to: "/history", icon: <History size={14} />, label: "History" },
];

interface AppLayoutProps {
  readonly children: ReactNode;
}

function navCls(active: boolean): string {
  return cn(
    "relative w-full flex items-center gap-2 pl-3 pr-3 py-[5px] text-[12px] font-medium transition-colors duration-[120ms] text-left rounded-sm overflow-hidden",
    active
      ? "text-zinc-900 dark:text-white"
      : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
  );
}

function iconCls(active: boolean): string {
  return cn(
    "shrink-0 transition-colors duration-[120ms]",
    active ? "text-[#6366f1]" : "text-zinc-400 dark:text-zinc-500"
  );
}

// ─── macOS Accessibility permission modal ───

interface AccessibilityModalProps {
  open: boolean;
  onDismiss: () => void;
}

function AccessibilityModal({ open, onDismiss }: Readonly<AccessibilityModalProps>) {
  async function openSystemSettings() {
    try {
      const { open: shellOpen } = await import("@tauri-apps/plugin-shell");
      await shellOpen(
        "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility"
      );
    } catch {
      // fallback — just dismiss
    }
    onDismiss();
  }

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/50"
            onClick={onDismiss}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
            className="relative bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl p-6 max-w-[340px] mx-4 shadow-2xl"
          >
            <div className="flex items-start gap-3 mb-4">
              <div className="w-9 h-9 rounded-lg bg-indigo-500/10 flex items-center justify-center shrink-0 mt-0.5">
                <Settings size={18} className="text-indigo-500" />
              </div>
              <div>
                <h3 className="text-[14px] font-semibold text-zinc-900 dark:text-white leading-snug">
                  Accessibility Access Required
                </h3>
                <p className="text-[12px] text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">
                  To paste transcribed text automatically, grant Swor access in{" "}
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">
                    System Settings → Privacy &amp; Security → Accessibility
                  </span>{" "}
                  and enable Swor.
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={openSystemSettings}
                className="flex-1 px-3 py-2 rounded-lg bg-indigo-600 text-white text-[12px] font-medium hover:bg-indigo-700 transition-colors"
              >
                Open System Settings
              </button>
              <button
                type="button"
                onClick={onDismiss}
                className="px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 text-[12px] font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                Skip
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

// ─── Main layout ───

export function AppLayout({ children }: AppLayoutProps) {
  const routerState = useRouterState();
  const currentPath = routerState.location.pathname;
  const settingsOpen = useSettingsModalStore((s) => s.open);
  const setSettingsOpen = useSettingsModalStore((s) => s.setOpen);

  const dictationShortcut = useSettingsStore((s) => s.dictationShortcut);
  const hasSeenAccessibilityModal = useSettingsStore((s) => s.hasSeenAccessibilityModal);
  const setHasSeenAccessibilityModal = useSettingsStore((s) => s.setHasSeenAccessibilityModal);

  const quickRecord = useQuickRecord();
  // Keep a ref so the shortcut callback always sees latest status/actions
  const quickRecordRef = useRef(quickRecord);
  quickRecordRef.current = quickRecord;

  const [showAccessModal, setShowAccessModal] = useState(false);

  const isMac = typeof navigator !== "undefined" && /mac/i.test(navigator.userAgent);

  // Clear quick-record result silently (no toast — it can interfere with paste focus)
  useEffect(() => {
    if (quickRecord.result !== null) quickRecord.clearResult();
  }, [quickRecord.result]); // eslint-disable-line react-hooks/exhaustive-deps

  // Register / re-register global shortcut whenever dictationShortcut changes
  useEffect(() => {
    const shortcut = dictationShortcut;
    if (!shortcut) return;

    void registerDictationShortcut(shortcut, () => {
      const { status, start, stop } = quickRecordRef.current;
      if (status === "recording") {
        void stop();
      } else if (status === "idle") {
        // Show accessibility modal on first use (macOS only, once)
        if (isMac && !useSettingsStore.getState().hasSeenAccessibilityModal) {
          setShowAccessModal(true);
          setHasSeenAccessibilityModal(true);
        }
        void start();
      }
    });

    return () => {
      void unregisterDictationShortcut(shortcut);
    };
  }, [dictationShortcut, isMac, setHasSeenAccessibilityModal]);

  function isActive(to?: string): boolean {
    if (!to) return false;
    if (to === "/") return currentPath === "/";
    return currentPath.startsWith(to);
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-white dark:bg-zinc-950">
      {/* Fixed drag bar — spans full window top, passes clicks through */}
      <div
        data-tauri-drag-region
        style={
          {
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            height: "32px",
            zIndex: 9999,
            WebkitAppRegion: "drag",
            cursor: "default",
            pointerEvents: "none",
          } as React.CSSProperties
        }
      />

      {/* Desktop sidebar — visible on md+ */}
      <aside className="hidden md:flex flex-col w-[200px] border-r border-[#e8e6e3] dark:border-[#2e2e2e] bg-[#f5f5f4] dark:bg-[#1a1a1a] shrink-0">
        {/* Traffic light drag region — space for macOS traffic lights */}
        <div data-tauri-drag-region className="h-[44px] shrink-0" />

        {/* Nav items */}
        <nav className="flex flex-col gap-0.5 flex-1 py-1">
          {navItems.map((item) => {
            const active = item.action === "settings" ? settingsOpen : isActive(item.to);
            const inner = (
              <>
                {active && (
                  <motion.span
                    layoutId="active-nav"
                    className="absolute inset-0 bg-[#e8e6e3] dark:bg-[#2e2e2e] rounded-sm"
                    transition={{ type: "spring", stiffness: 400, damping: 35 }}
                  />
                )}
                <span className="relative z-10 flex items-center gap-2">
                  <span className={iconCls(active)}>{item.icon}</span>
                  {item.label}
                </span>
              </>
            );
            return item.action === "settings" ? (
              <button
                key="settings"
                type="button"
                onClick={() => setSettingsOpen(true)}
                className={navCls(active)}
              >
                {inner}
              </button>
            ) : (
              <Link key={item.to} to={item.to ?? "/"} className={navCls(active)}>
                {inner}
              </Link>
            );
          })}
        </nav>

        {/* Settings + Theme toggle + version footer */}
        <div className="px-3 py-3 border-t border-[#e8e6e3] dark:border-[#2e2e2e] flex items-center justify-between">
          <p className="text-zinc-400 dark:text-zinc-600 text-[10px] pl-1">v0.1.0</p>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className={cn(
                "p-1.5 rounded-md transition-colors duration-[120ms]",
                settingsOpen
                  ? "text-[#6366f1] bg-[#e8e6e3] dark:bg-[#2e2e2e]"
                  : "text-zinc-400 dark:text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 hover:bg-[#e8e6e3] dark:hover:bg-[#2e2e2e]"
              )}
              aria-label="Open settings"
            >
              <Settings size={14} />
            </button>
            <ThemeToggle />
          </div>
        </div>
      </aside>

      {/* Main content area */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {/* Desktop drag region strip — top of main content */}
        <div
          data-tauri-drag-region
          className="hidden md:block h-[28px] shrink-0 bg-white dark:bg-zinc-950"
        />

        {/* Mobile header — visible on < md */}
        <header className="md:hidden flex items-center justify-between px-4 h-10 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-5 h-5 rounded-md bg-[#6366f1] flex items-center justify-center">
              <Mic size={10} className="text-white" />
            </div>
            <span className="font-medium text-zinc-900 dark:text-white text-[13px] tracking-tight">
              Swor
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              aria-label="Open settings"
            >
              <Settings size={15} />
            </button>
            <ThemeToggle />
          </div>
        </header>

        {/* Content */}
        <div className="flex-1 overflow-hidden relative">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={currentPath}
              initial={{ opacity: 0, x: 8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -8 }}
              transition={{ duration: 0.2, ease: "easeInOut" }}
              className="absolute inset-0 overflow-y-auto"
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Mobile bottom tab bar — visible on < md */}
        <nav className="md:hidden flex items-center justify-around border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 h-12 shrink-0 px-2">
          {navItems.map((item) => {
            const mobileActive = item.action === "settings" ? settingsOpen : isActive(item.to);
            const mobileCls = cn(
              "relative flex flex-col items-center gap-1 px-3 py-1.5 rounded-md transition-colors duration-[120ms] min-w-0 overflow-hidden",
              mobileActive
                ? "text-[#6366f1]"
                : "text-zinc-400 dark:text-zinc-600 hover:text-zinc-600 dark:hover:text-zinc-400"
            );
            const mobileInner = (
              <>
                {mobileActive && (
                  <motion.span
                    layoutId="active-nav-mobile"
                    className="absolute inset-0 bg-indigo-500/10 rounded-md"
                    transition={{ type: "spring", stiffness: 400, damping: 35 }}
                  />
                )}
                <span className="relative z-10">{item.icon}</span>
                <span className="relative z-10 text-[10px] font-medium leading-none">
                  {item.label}
                </span>
              </>
            );
            return item.action === "settings" ? (
              <button
                key="settings-mobile"
                type="button"
                onClick={() => setSettingsOpen(true)}
                className={mobileCls}
              >
                {mobileInner}
              </button>
            ) : (
              <Link key={item.to} to={item.to ?? "/"} className={mobileCls}>
                {mobileInner}
              </Link>
            );
          })}
        </nav>
      </main>

      {/* Settings modal */}
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />

      {/* macOS Accessibility permission modal — shown once on first quick-record */}
      {isMac && !hasSeenAccessibilityModal && (
        <AccessibilityModal
          open={showAccessModal}
          onDismiss={() => {
            setShowAccessModal(false);
            setHasSeenAccessibilityModal(true);
          }}
        />
      )}
    </div>
  );
}
