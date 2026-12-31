import { ChevronDown, Eye, EyeOff, TriangleAlert } from "lucide-react";
import { type ComponentProps, type ReactNode, useState } from "react";
import { cn } from "../../lib/utils";
import { IconButton } from "./Button";

const controlCls =
  "w-full rounded-control border border-line-strong bg-field text-body text-ink transition-colors hover:border-ink-3 focus-visible:border-ring focus-visible:outline-1 focus-visible:outline-offset-0 disabled:pointer-events-none disabled:opacity-45";

type TextInputProps = ComponentProps<"input"> & { icon?: ReactNode; trailing?: ReactNode };

/** `className` styles the wrapper; the input always fills it. */
export function TextInput({ icon, trailing, className, ...props }: TextInputProps) {
  return (
    <div className={cn("relative w-full", className)}>
      {icon && (
        <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-ink-3">
          {icon}
        </span>
      )}
      <input
        type="text"
        className={cn(controlCls, "h-control px-2.5", icon && "pl-8", trailing && "pr-8")}
        {...props}
      />
      {trailing && (
        <span className="absolute inset-y-0 right-0.5 flex items-center">{trailing}</span>
      )}
    </div>
  );
}

export function SecretInput(props: Omit<TextInputProps, "type" | "trailing">) {
  const [visible, setVisible] = useState(false);
  return (
    <TextInput
      type={visible ? "text" : "password"}
      autoComplete="off"
      spellCheck={false}
      trailing={
        <IconButton
          size="sm"
          label={visible ? "Hide key" : "Show key"}
          icon={visible ? <EyeOff size={14} /> : <Eye size={14} />}
          onClick={() => setVisible((v) => !v)}
        />
      }
      {...props}
    />
  );
}

export function TextArea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(controlCls, "resize-y px-2.5 py-2 leading-relaxed", className)}
      {...props}
    />
  );
}

export function Select({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <div className={cn("relative", className)}>
      <select
        className={cn(controlCls, "h-control appearance-none truncate pl-2.5 pr-8 shadow-control")}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        size={14}
        aria-hidden="true"
        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-3"
      />
    </div>
  );
}

/** Looks like a `Select` but opens something else, such as a dialog. */
export function PickerButton({ className, children, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        controlCls,
        "flex h-control items-center justify-between gap-2 px-2.5 text-left shadow-control",
        className
      )}
      {...props}
    >
      <span className="min-w-0 truncate">{children}</span>
      <ChevronDown size={14} aria-hidden="true" className="shrink-0 text-ink-3" />
    </button>
  );
}

/** Props that tie a control to the `problem` shown by the `Field` around it. */
export function problemProps(id: string, problem: string | null | undefined) {
  return problem ? ({ "aria-invalid": true, "aria-describedby": `${id}-problem` } as const) : {};
}

/** A label above a control, with optional help below it. */
export function Field({
  label,
  htmlFor,
  help,
  problem,
  trailing,
  children,
}: Readonly<{
  label: string;
  htmlFor: string;
  help?: ReactNode;
  /** What is still missing here. Spread `problemProps` on the control. */
  problem?: string | null;
  trailing?: ReactNode;
  children: ReactNode;
}>) {
  return (
    <div>
      <div className="mb-1.5 flex min-h-[19px] items-center justify-between gap-2">
        <label htmlFor={htmlFor} className="text-body font-medium text-ink">
          {label}
        </label>
        {trailing}
      </div>
      {children}
      {problem && (
        <p
          id={`${htmlFor}-problem`}
          className="mt-1.5 flex items-start gap-1.5 text-label text-warning-ink"
        >
          <TriangleAlert size={13} aria-hidden="true" className="mt-0.5 shrink-0" />
          {problem}
        </p>
      )}
      {help && <p className="mt-1.5 text-label text-ink-3">{help}</p>}
    </div>
  );
}
