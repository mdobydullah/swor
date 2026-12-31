import { ArrowUpRight } from "lucide-react";

export function ExternalLink({ url, label }: Readonly<{ url: string; label: string }>) {
  async function handleClick(e: React.MouseEvent) {
    e.preventDefault();
    try {
      const { open } = await import("@tauri-apps/plugin-shell");
      await open(url);
    } catch {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  }

  return (
    <a
      href={url}
      onClick={handleClick}
      className="inline-flex items-center gap-0.5 rounded-[3px] font-medium text-accent-ink underline decoration-accent-line underline-offset-[3px] transition-colors hover:decoration-current"
    >
      {label}
      <ArrowUpRight size={12} aria-hidden="true" />
    </a>
  );
}
