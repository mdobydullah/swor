import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/** Teaches tailwind-merge the names globals.css adds, so `text-body` isn't taken for a colour. */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      spacing: ["control", "control-sm"],
      borderRadius: ["control", "card", "modal"],
    },
    classGroups: {
      "font-size": [{ text: ["caption", "label", "body", "reading", "title", "timer"] }],
      shadow: [{ shadow: ["control", "overlay", "modal"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
