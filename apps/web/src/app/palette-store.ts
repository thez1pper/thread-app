import { useSyncExternalStore } from "react";

/** Open/closed state of the command palette, shared between the shell, the shortcut hook and any button that opens it. */
let open = false;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function openPalette(): void {
  if (open) return;
  open = true;
  emit();
}

export function closePalette(): void {
  if (!open) return;
  open = false;
  emit();
}

export function togglePalette(): void {
  open = !open;
  emit();
}

export function usePaletteOpen(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => open,
    () => false,
  );
}
