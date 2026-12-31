import { shortcutToBadges } from "../../services/shortcutService";

/** A keyboard shortcut as keycaps, drawn like the ones in the floating window. */
export function Keys({ shortcut }: Readonly<{ shortcut: string }>) {
  return (
    <span className="inline-flex gap-[3px] align-middle">
      {shortcutToBadges(shortcut).map((key) => (
        <kbd
          key={key}
          className="min-w-5 rounded-[5px] bg-pressed px-[5px] py-0.5 text-center font-sans text-label font-semibold text-ink"
        >
          {key}
        </kbd>
      ))}
    </span>
  );
}
