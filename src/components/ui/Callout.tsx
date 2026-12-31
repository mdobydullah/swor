import { CircleAlert, Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../../lib/utils";

type CalloutTone = "info" | "warning" | "danger";

const TONES = {
  info: { box: "border-line bg-panel dark:bg-raised", icon: "text-ink-3", Icon: Info },
  warning: {
    box: "border-warning-line bg-warning-subtle",
    icon: "text-warning-ink",
    Icon: TriangleAlert,
  },
  danger: {
    box: "border-danger-line bg-danger-subtle",
    icon: "text-danger-ink",
    Icon: CircleAlert,
  },
} as const;

interface CalloutProps {
  tone: CalloutTone;
  /** A button that fixes the problem. */
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** An inline message: what happened or what to know and optionally how to fix it. */
export function Callout({ tone, action, className, children }: Readonly<CalloutProps>) {
  const { box, icon, Icon } = TONES[tone];
  return (
    <div
      role={tone === "danger" ? "alert" : undefined}
      className={cn("flex items-start gap-2.5 rounded-card border px-3 py-2.5", box, className)}
    >
      <Icon size={15} aria-hidden="true" className={cn("mt-0.5 shrink-0", icon)} />
      <div className="min-w-0 flex-1 select-text text-body text-ink [overflow-wrap:anywhere]">
        {children}
      </div>
      {action}
    </div>
  );
}
