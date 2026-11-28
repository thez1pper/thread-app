import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { openPalette, togglePalette } from "./palette-store";

export const SHORTCUTS: Array<[string, string]> = [
  ["⌘K", "Search or command (Ctrl+K)"],
  ["/", "Search or command"],
  ["t", "Today"],
  ["h", "Habits"],
  ["n", "Notebook"],
  ["p", "Plan"],
  ["r", "Weekly review"],
  ["s", "Settings"],
  ["?", "This help"],
];

const TARGETS: Record<string, string> = { t: "/today", h: "/habits", n: "/notebook", p: "/plan", r: "/review", s: "/settings" };

function typing(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

/** ⌘K / Ctrl+K opens the command palette anywhere; single-key navigation on desktop, ignored while typing or with other modifiers. */
export function useShortcuts(): { helpOpen: boolean; closeHelp: () => void } {
  const navigate = useNavigate();
  const [helpOpen, setHelpOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setHelpOpen(false);
        togglePalette();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      if (e.key === "Escape") {
        setHelpOpen(false);
        return;
      }
      if (e.key === "?") {
        e.preventDefault();
        setHelpOpen((v) => !v);
        return;
      }
      if (e.key === "/") {
        e.preventDefault();
        setHelpOpen(false);
        openPalette();
        return;
      }
      const to = TARGETS[e.key];
      if (to) {
        e.preventDefault();
        setHelpOpen(false);
        void navigate(to);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);
  return { helpOpen, closeHelp: () => setHelpOpen(false) };
}
