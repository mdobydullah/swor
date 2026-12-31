import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { Switch } from "./Switch";

interface SettingsGroupProps {
  title?: string;
  description?: ReactNode;
  children: ReactNode;
}

/** Related settings in one box, separated by hairlines. */
export function SettingsGroup({ title, description, children }: Readonly<SettingsGroupProps>) {
  return (
    <section>
      {title && <h3 className="text-body font-semibold text-ink">{title}</h3>}
      {description && <p className="mt-0.5 text-label text-ink-3">{description}</p>}
      <div
        className={`divide-y divide-line rounded-card border border-line bg-field ${title || description ? "mt-2" : ""}`}
      >
        {children}
      </div>
    </section>
  );
}

interface SettingsRowProps {
  label: string;
  help?: ReactNode;
  /** Briefly confirms a change that has no other visible effect. */
  saved?: boolean;
  /** The control, at the end of the row. */
  children?: ReactNode;
  /** Anything that needs the full width, under the row. */
  below?: ReactNode;
}

export function SettingsRow({ label, help, saved, children, below }: Readonly<SettingsRowProps>) {
  return (
    <div className="px-3.5 py-2.5">
      <div className="flex min-h-control items-center justify-between gap-6">
        <div className="min-w-0">
          <p className="text-body font-medium text-ink">{label}</p>
          {help && <p className="mt-px text-label text-ink-3">{help}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          {saved && <SavedBadge />}
          {children}
        </div>
      </div>
      {below && <div className="mt-2">{below}</div>}
    </div>
  );
}

export function SwitchRow({
  label,
  help,
  checked,
  onChange,
}: Readonly<{
  label: string;
  help: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}>) {
  return (
    <SettingsRow label={label} help={help}>
      <Switch label={label} checked={checked} onChange={onChange} />
    </SettingsRow>
  );
}

export function SavedBadge() {
  return (
    <output className="inline-flex animate-enter items-center gap-1 text-label font-medium text-success-ink">
      <Check size={13} aria-hidden="true" />
      Saved
    </output>
  );
}
