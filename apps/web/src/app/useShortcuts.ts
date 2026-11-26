import { useEffect, useState } from "react";
import { useNavigate } from "react-router";

export const SHORTCUTS: Array<[string, string]> = [
  ["t", "Today"],
  ["h", "Habits"],
  ["n", "Notebook"],
  ["p", "Plan"],
  ["r", "Weekly review"],
  ["s", "Settings"],
  ["/", "Search"],
  ["?", "This help"],
];

const TARGETS: Record<string, string> = { t: "/today", h: "/habits", n: "/notebook", p: "/plan", r: "/review", s: "/settings", "/": "/search" };

function typing(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

/** Single-key navigation on desktop; ignored while typing or with modifier keys. */
export function useShortcuts(): { helpOpen: boolean; closeHelp: () => void } {
  const navigate = useNavigate();
  const [helpOpen, setHelpOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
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
