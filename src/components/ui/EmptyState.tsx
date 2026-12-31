import type { ReactNode } from "react";

interface EmptyStateProps {
  title: string;
  /** What this place is for or how to get started. */
  children: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ title, children, action }: Readonly<EmptyStateProps>) {
  return (
    <div className="flex flex-1 animate-enter flex-col items-center justify-center px-8 py-6 text-center">
      <h2 className="text-[15px] font-semibold leading-snug text-ink">{title}</h2>
      <div className="mt-1 max-w-[42ch] text-balance text-body text-ink-3">{children}</div>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
