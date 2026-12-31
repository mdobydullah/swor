import {
  BookA,
  HardDrive,
  Info,
  type LucideIcon,
  Mic,
  Monitor,
  PenLine,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { AttentionDot } from "../components/ui/AttentionDot";
import { IconButton } from "../components/ui/Button";
import { Dialog } from "../components/ui/Dialog";
import { navItemCls } from "../components/ui/navItem";
import { hasPermissions, usePermissionProblem } from "../hooks/usePermissions";
import { cn } from "../lib/utils";
import { useSettingsModalStore } from "../stores/settingsModalStore";
import { AboutSection } from "./settings/AboutSection";
import { ActionsSection } from "./settings/ActionsSection";
import { DataSection } from "./settings/DataSection";
import { DictionarySection } from "./settings/DictionarySection";
import { IntelligenceSection } from "./settings/IntelligenceSection";
import { PermissionsSection } from "./settings/PermissionsSection";
import { PreferencesSection } from "./settings/PreferencesSection";
import { SystemSection } from "./settings/SystemSection";
import { TonesSection } from "./settings/TonesSection";
import { TranscriptionSection } from "./settings/TranscriptionSection";

type SettingsSection = ReturnType<typeof useSettingsModalStore.getState>["section"];

interface SectionItem {
  id: SettingsSection;
  label: string;
  icon: LucideIcon;
  description?: string;
  content: ReactNode;
}

/** Grouped by what they are about: how you work, speech, this computer, the app itself. */
const SECTION_GROUPS: SectionItem[][] = [
  [
    {
      id: "preferences",
      label: "Preferences",
      icon: SlidersHorizontal,
      content: <PreferencesSection />,
    },
  ],
  [
    {
      id: "transcription",
      label: "Transcription",
      icon: Mic,
      description: "Choose how Swor transcribes your voice.",
      content: <TranscriptionSection />,
    },
    {
      id: "intelligence",
      label: "Intelligence",
      icon: Sparkles,
      description: "Choose the AI model that cleans and transforms your text.",
      content: <IntelligenceSection />,
    },
    {
      id: "actions",
      label: "Actions",
      icon: Zap,
      description:
        "Actions are prompts that run on your transcript after recording. Turn one on here to be able to select it when you record.",
      content: <ActionsSection />,
    },
    {
      id: "tones",
      label: "Tones",
      icon: PenLine,
      description:
        "An action is a prompt that runs on your transcript. A tone is the writing style the action applies. Turn a tone on here to be able to select it when you record. “No tone” is always there and keeps your own style. To skip AI entirely, turn your actions off.",
      content: <TonesSection />,
    },
    {
      id: "dictionary",
      label: "Dictionary",
      icon: BookA,
      description: "Teach Swor the names and words it gets wrong.",
      content: <DictionarySection />,
    },
  ],
  [
    { id: "data", label: "Data", icon: HardDrive, content: <DataSection /> },
    { id: "system", label: "System", icon: Monitor, content: <SystemSection /> },
    {
      id: "permissions",
      label: "Permissions",
      icon: ShieldCheck,
      description: "What macOS lets Swor do on this Mac.",
      content: <PermissionsSection />,
    },
  ],
  [{ id: "about", label: "About", icon: Info, content: <AboutSection /> }],
];

/** Whether a section exists on this system. */
const isAvailable = ({ id }: SectionItem) => id !== "permissions" || hasPermissions();

const SECTIONS = SECTION_GROUPS.flat();

interface SettingsModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

export function SettingsModal({ open, onClose }: SettingsModalProps) {
  const initialSection = useSettingsModalStore((s) => s.section);
  const [section, setSection] = useState<SettingsSection>(initialSection);

  useEffect(() => {
    if (open) setSection(initialSection);
  }, [open, initialSection]);

  const hasPermissionProblem = usePermissionProblem();
  const current = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0];

  return (
    <Dialog
      open={open}
      onClose={onClose}
      label="Settings"
      className="flex h-[min(600px,92vh)] w-[min(840px,94vw)] max-sm:h-screen max-sm:w-screen max-sm:flex-col max-sm:rounded-none max-sm:border-0"
    >
      {/* Section navigation: a sidebar or an icon row when the window is narrow */}
      <nav
        aria-label="Settings sections"
        className="flex shrink-0 border-line bg-panel max-sm:justify-between max-sm:border-b max-sm:p-2 sm:w-[188px] sm:flex-col sm:gap-4 sm:border-r sm:p-2.5"
      >
        <h2 className="px-2.5 pt-1.5 text-[15px] font-semibold leading-snug text-ink max-sm:hidden">
          Settings
        </h2>
        {SECTION_GROUPS.map((group) => (
          <div key={group[0].id} className="flex gap-0.5 sm:flex-col">
            {group.filter(isAvailable).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                aria-current={section === id ? "true" : undefined}
                aria-label={
                  id === "permissions" && hasPermissionProblem
                    ? `${label}, something isn't allowed`
                    : label
                }
                className={cn(
                  navItemCls(section === id),
                  "relative max-sm:size-10 max-sm:justify-center"
                )}
              >
                <Icon size={15} aria-hidden="true" />
                <span className="max-sm:hidden">{label}</span>
                {id === "permissions" && hasPermissionProblem && (
                  <AttentionDot className="ml-auto max-sm:absolute max-sm:top-1.5 max-sm:right-1.5" />
                )}
              </button>
            ))}
          </div>
        ))}
      </nav>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-line pr-3 pl-6">
          <h1 className="text-[15px] font-semibold text-ink">{current.label}</h1>
          <IconButton label="Close settings" icon={<X size={16} />} onClick={onClose} />
        </div>

        {/* Keyed so each section starts at its top */}
        <div key={section} className="min-h-0 flex-1 animate-enter overflow-y-auto px-6 pt-5 pb-7">
          <div className="flex flex-col gap-6">
            {current.description && (
              <p className="max-w-[60ch] text-body text-ink-2">{current.description}</p>
            )}
            {current.content}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
