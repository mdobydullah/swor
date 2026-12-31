import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "../lib/utils";

/** Scrolled up by less than this still counts as reading the end. */
const END_SLACK_PX = 40;

interface LiveTranscriptProps {
  text: string;
  /** Stands in for the text until there is some. */
  placeholder: string;
  /** Whether more text is on its way. The caret stands still when it isn't. */
  live: boolean;
}

/**
 * The text of a recording while it is made, ending in a caret. Keeps the newest text in view
 * unless the user scrolled up to read. Memoised: the page renders every second for its timer.
 */
export const LiveTranscript = memo(function LiveTranscript({
  text,
  placeholder,
  live,
}: Readonly<LiveTranscriptProps>) {
  // One entry per delivery, so only what is new fades in and is announced
  const [parts, setParts] = useState<string[]>([]);
  const shown = parts.join("");
  if (shown !== text) {
    setParts(text.startsWith(shown) ? [...parts, text.slice(shown.length)] : [text]);
  }

  const scrollRef = useRef<HTMLElement>(null);
  const atEndRef = useRef(true);

  function showEnd() {
    const el = scrollRef.current;
    if (el && atEndRef.current) el.scrollTop = el.scrollHeight;
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: the parts are what grows
  useLayoutEffect(showEnd, [parts]);

  // A message below the text takes some of its room
  // biome-ignore lint/correctness/useExhaustiveDependencies: showEnd only reads refs
  useEffect(() => {
    if (!scrollRef.current) return;
    const observer = new ResizeObserver(showEnd);
    observer.observe(scrollRef.current);
    return () => observer.disconnect();
  }, []);

  return (
    <section
      ref={scrollRef}
      aria-label="Transcript"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: scrolls, so the keyboard has to reach it
      tabIndex={0}
      onScroll={(e) => {
        const { scrollHeight, scrollTop, clientHeight } = e.currentTarget;
        atEndRef.current = scrollHeight - scrollTop - clientHeight < END_SLACK_PX;
      }}
      className="fade-scroll-edges min-h-0 flex-1 animate-enter overflow-y-auto px-8 focus-visible:-outline-offset-2"
    >
      <p
        aria-live="polite"
        dir="auto"
        className="prose-text mx-auto max-w-[640px] select-text py-6 text-live text-ink"
      >
        {parts.map((part, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: parts are only ever added at the end
          <span key={i} className="animate-enter">
            {part}
          </span>
        ))}
        <span aria-hidden="true" className={cn("live-caret", live && "animate-caret")} />
        {text === "" && (
          <span aria-live="off" className="select-none ps-2.5 text-ink-3">
            {placeholder}
          </span>
        )}
      </p>
    </section>
  );
});
