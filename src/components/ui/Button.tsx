import { type VariantProps, cva } from "class-variance-authority";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/utils";

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-control font-medium transition-colors disabled:pointer-events-none disabled:opacity-45",
  {
    variants: {
      variant: {
        primary:
          "bg-accent text-on-accent shadow-control hover:bg-accent-hover active:bg-accent-active",
        secondary:
          "border border-line-strong bg-raised text-ink shadow-control hover:bg-[image:linear-gradient(var(--hover),var(--hover))] active:bg-[image:linear-gradient(var(--pressed),var(--pressed))]",
        ghost: "text-ink-2 hover:bg-hover hover:text-ink active:bg-pressed",
        danger:
          "bg-danger text-on-accent shadow-control hover:bg-danger-hover active:bg-danger-active",
        "danger-ghost": "text-danger-ink hover:bg-danger-subtle active:bg-danger-line",
      },
      size: {
        md: "h-control px-3 text-body",
        sm: "h-control-sm px-2.5 text-label",
      },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  }
);

type ButtonProps = ComponentProps<"button"> & VariantProps<typeof buttonVariants>;

export function Button({ variant, size, className, ...props }: ButtonProps) {
  return (
    <button type="button" className={cn(buttonVariants({ variant, size }), className)} {...props} />
  );
}

type IconButtonProps = Omit<ComponentProps<"button">, "children" | "aria-label"> & {
  /** Names the action for screen readers and shows as a tooltip. */
  label: string;
  icon: ReactNode;
  size?: "md" | "sm";
  tone?: "neutral" | "danger";
};

export function IconButton({
  label,
  icon,
  size = "md",
  tone = "neutral",
  className,
  ...props
}: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-control text-ink-3 transition-colors disabled:pointer-events-none disabled:opacity-45",
        size === "md" ? "size-7" : "size-6",
        tone === "danger"
          ? "hover:bg-danger-subtle hover:text-danger-ink active:bg-danger-line"
          : "hover:bg-hover hover:text-ink active:bg-pressed aria-expanded:bg-pressed aria-expanded:text-ink",
        className
      )}
      {...props}
    >
      {icon}
    </button>
  );
}
