import { type RefObject, useLayoutEffect, useRef } from "react";

const DURATION_MS = 180;

interface Handoff {
  rect: DOMRect;
  hadFocus: boolean;
}

/** Where the last control was. Keep one per pair of controls, above both of them. */
export type HandoffRef = RefObject<Handoff | null>;

/**
 * Lets one round control turn into the next: when a group is replaced by another, the main
 * control of the new one starts out where the old one was and takes over the keyboard focus.
 * Only the transform is animated.
 */
export function useHandoff<Group extends HTMLElement>(handoff: HandoffRef) {
  const groupRef = useRef<Group>(null);
  const controlRef = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const group = groupRef.current;
    const control = controlRef.current;
    if (!group || !control) return;

    const from = handoff.current;
    handoff.current = null;
    let animation: Animation | undefined;
    if (from) {
      if (from.hadFocus) control.focus({ preventScroll: true });
      if (!globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const to = control.getBoundingClientRect();
        const x = from.rect.left + from.rect.width / 2 - (to.left + to.width / 2);
        const y = from.rect.top + from.rect.height / 2 - (to.top + to.height / 2);
        const scale = from.rect.width / to.width;
        animation = control.animate(
          [{ transform: `translate(${x}px, ${y}px) scale(${scale})` }, { transform: "none" }],
          { duration: DURATION_MS, easing: "cubic-bezier(0.4, 0, 0.2, 1)" }
        );
      }
    }

    return () => {
      // Still in the document here, wherever an unfinished animation has it
      handoff.current = {
        rect: control.getBoundingClientRect(),
        hadFocus: group.contains(document.activeElement),
      };
      animation?.cancel();
    };
  }, [handoff]);

  return { groupRef, controlRef };
}
