import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Our shadow and radius names, so a caller's `shadow-popover` replaces a component's `shadow-xs`.
const merge = extendTailwindMerge({
  extend: {
    classGroups: {
      shadow: [{ shadow: ["xs", "sm", "rest", "frame", "picked", "sheet", "plane", "toast", "popover", "dialog", "sticky"] }],
    },
  },
});

/** Class names joined, later Tailwind utilities winning over earlier ones (shadcn's `cn`). */
export function cn(...inputs: ClassValue[]) { return merge(clsx(inputs)) }
