import { Suspense, useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import { useToday } from "../api/habits";
import { clearAllSyncFailures, useSyncFailures, useSyncState } from "../api/sync";
import { useSyncFeed } from "../api/sync-feed";
import { Button, ButtonLink, ToastProvider } from "../design/components";
import { SyncPill } from "../design/SyncPill";
import { CommandPalette } from "./CommandPalette";
import { ErrorBoundary } from "./ErrorBoundary";
import { openPalette } from "./palette-store";
import { useUpdateAvailable } from "./update-store";
import { SHORTCUTS, useShortcuts } from "./useShortcuts";
import { useSignOut } from "./useSignOut";

export const APP_TITLE = "Thread";

/** Each destination carries its purpose, so it is obvious what to use for what. */
const NAV = [
  { to: "/today", label: "Today", glyph: "◉", hint: "do and check in" },
  { to: "/habits", label: "Habits", glyph: "∞", hint: "rules and their history" },
  { to: "/notebook", label: "Notebook", glyph: "≡", hint: "think first" },
  { to: "/plan", label: "Plan", glyph: "▦", hint: "give things a time" },
];

/** Screens that use the full width on desktop (two columns from 1100px). */
const WIDE_ROUTES = ["/today", "/plan", "/review"];

function useOnline(): boolean {
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);
  return online;
}

export type Daypart = "morning" | "day" | "evening" | "night";

/** Decorative only (D72): the mesh follows the planning minute when Today is loaded, the device hour otherwise. */
export function daypartOf(minuteOfDay: number): Daypart {
  const m = ((minuteOfDay % 1440) + 1440) % 1440;
  if (m >= 5 * 60 && m < 11 * 60) return "morning";
  if (m >= 11 * 60 && m < 17 * 60) return "day";
  if (m >= 17 * 60 && m < 22 * 60) return "evening";
  return "night";
}

function useDaypart(): void {
  const today = useToday();
  const minute = today.data?.nowMinute;
  useEffect(() => {
    const now = new Date();
    const fallback = now.getHours() * 60 + now.getMinutes();
    document.documentElement.dataset.daypart = daypartOf(minute ?? fallback);
  }, [minute]);
}

/** One entry point for search, navigation and quick actions: the command palette (⌘K / Ctrl+K). */
function SearchButton({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <Button size="icon" variant="ghost" aria-label="Search or command" title="Search or command (⌘K)" onClick={openPalette}>
        <span aria-hidden="true">⌕</span>
      </Button>
    );
  }
  return (
    <div className="searchbox">
      <Button className="searchbox-button" onClick={openPalette}>
        <span aria-hidden="true">⌕</span> Search or command <kbd aria-hidden="true">⌘K</kbd>
      </Button>
    </div>
  );
}

export function AppShell() {
  const { state } = useSyncState();
  const failures = useSyncFailures();
  const signOut = useSignOut();
  const online = useOnline();
  const { helpOpen, closeHelp } = useShortcuts();
  const location = useLocation();
  const updateAvailable = useUpdateAvailable();
  const mainRef = useRef<HTMLElement>(null);
  useSyncFeed(online);
  useDaypart();

  // The title never carries content: no note titles, no habit names.
  useEffect(() => {
    document.title = APP_TITLE;
  });

  // Screen readers and keyboard users land on the new page's content after a route change.
  useEffect(() => {
    mainRef.current?.focus({ preventScroll: true });
  }, [location.pathname]);

  const syncTitle = failures.map((f) => f.message).join(" · ") || undefined;
  const wide = WIDE_ROUTES.some((p) => location.pathname === p || location.pathname.startsWith(`${p}/`));

  return (
    <ToastProvider>
      <div className="shell">
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <aside className="sidebar" aria-label="Primary">
          <div className="brand">{APP_TITLE}</div>
          <SearchButton />
          <nav>
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} className="navlink">
                <span>{n.label}</span>
                <small>{n.hint}</small>
              </NavLink>
            ))}
            <NavLink to="/review" className="navlink">
              <span>Review</span>
              <small>weekly: one obstacle, one change</small>
            </NavLink>
          </nav>
          <div className="sidebar-foot">
            <SyncPill state={state} title={syncTitle} />
            <NavLink to="/settings" className="navlink">
              Settings
            </NavLink>
            <Button variant="ghost" onClick={() => void signOut()}>
              Sign out
            </Button>
            <span className="muted">Press ? for shortcuts</span>
          </div>
        </aside>

        <div>
          <header className="topbar">
            <div className="brand">{APP_TITLE}</div>
            <div className="row">
              <SyncPill state={state} title={syncTitle} />
              {/* Two icons fit next to the sync state on a 320px phone; the review is reached from Today and the sidebar. */}
              <SearchButton compact />
              <ButtonLink to="/settings" size="icon" variant="ghost" aria-label="Settings">
                <span aria-hidden="true">⚙</span>
              </ButtonLink>
            </div>
          </header>
          {!online ? (
            <div className="offline" role="status">
              Offline. Changes wait. Drafts stay in memory on this device – don't refresh.
            </div>
          ) : null}
          {updateAvailable && online ? (
            <div className="failures" role="status" data-testid="update-banner">
              A new version of Thread is ready. Finish what you are typing, then reload.
              <Button size="dense" variant="ghost" onClick={() => window.location.reload()}>
                Reload
              </Button>
            </div>
          ) : null}
          {failures.length > 0 ? (
            <div className="failures" role="status">
              {failures.map((f, i) => (
                <div key={i}>{f.message}</div>
              ))}
              <Button size="dense" variant="ghost" onClick={clearAllSyncFailures}>
                Dismiss
              </Button>
            </div>
          ) : null}
          <main id="main" ref={mainRef} tabIndex={-1} className={`content${wide ? " wide" : ""}`}>
            <ErrorBoundary resetKey={location.pathname}>
              <Suspense
                fallback={
                  <div className="muted" role="status">
                    Loading…
                  </div>
                }
              >
                <Outlet />
              </Suspense>
            </ErrorBoundary>
          </main>
        </div>

        <nav className="tabbar" aria-label="Primary">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} className="tab">
              <span className="glyph" aria-hidden="true">
                {n.glyph}
              </span>
              {n.label}
            </NavLink>
          ))}
        </nav>

        <CommandPalette />

        {helpOpen ? (
          <div className="sheet-backdrop" onClick={closeHelp} role="presentation">
            <div className="glass sheet" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title" onClick={(e) => e.stopPropagation()}>
              <h2 id="shortcuts-title" className="sheet-title">
                Keyboard shortcuts
              </h2>
              <ul className="shortcuts">
                {SHORTCUTS.map(([key, label]) => (
                  <li key={key}>
                    <kbd>{key}</kbd> {label}
                  </li>
                ))}
              </ul>
              <Button variant="primary" block onClick={closeHelp}>
                Close
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </ToastProvider>
  );
}
