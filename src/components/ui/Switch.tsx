import { cn } from "../../lib/utils";

interface SwitchProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function Switch({ label, checked, onChange }: Readonly<SwitchProps>) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "inline-flex h-5 w-[34px] shrink-0 items-center rounded-full p-0.5 transition-colors",
        checked ? "bg-accent hover:bg-accent-hover" : "bg-track hover:bg-ink-3"
      )}
    >
      <span
        className={cn(
          "size-4 rounded-full bg-white shadow-control transition-transform",
          checked && "translate-x-3.5"
        )}
      />
    </button>
  );
}
