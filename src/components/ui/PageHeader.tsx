import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  meta?: ReactNode;
  actions?: ReactNode;
}

/** Also a place to grab the window by, like any desktop title area. */
export function PageHeader({ title, meta, actions }: Readonly<PageHeaderProps>) {
  return (
    <header data-tauri-drag-region className="shrink-0">
      <div data-tauri-drag-region className="flex h-control items-center justify-between gap-4">
        <h1 className="text-title font-semibold tracking-[-0.01em] text-ink">{title}</h1>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
      {meta && <p className="text-label tabular-nums text-ink-3">{meta}</p>}
    </header>
  );
}
