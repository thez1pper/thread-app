import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { clearAllSyncFailures, useSyncFailures, useSyncState } from "../api/sync";
import { useSyncFeed } from "../api/sync-feed";
import { Button } from "../design/components";
import { SyncPill } from "../design/SyncPill";
import { ErrorBoundary } from "./ErrorBoundary";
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

function SearchBox({ compact = false }: { compact?: boolean }) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (q.trim().length >= 2) {
      void navigate(`/search?q=${encodeURIComponent(q.trim())}`);
      setQ("");
    }
  };
  return (
    <form onSubmit={submit} className={`searchbox ${compact ? "compact" : ""}`} role="search">
      <input className="input input-sm" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" aria-label="Search notes, tasks, habits" />
    </form>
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

  // The title never carries content: no note titles, no habit names.
  useEffect(() => {
    document.title = APP_TITLE;
  });

  // Screen readers and keyboard users land on the new page's content after a route change.
  useEffect(() => {
    mainRef.current?.focus({ preventScroll: true });
  }, [location.pathname]);

  const syncTitle = failures.map((f) => f.message).join(" · ") || undefined;

  return (
    <div className="shell">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <aside className="sidebar" aria-label="Primary">
        <div className="brand">{APP_TITLE}</div>
        <SearchBox />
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
          <button type="button" className="btn btn-ghost" onClick={() => void signOut()}>
            Sign out
          </button>
          <span className="muted" style={{ fontSize: "var(--fs-12)" }}>
            Press ? for shortcuts
          </span>
        </div>
      </aside>

      <div>
        <header className="topbar">
          <div className="brand">{APP_TITLE}</div>
          <div className="row">
            <SyncPill state={state} title={syncTitle} />
            <NavLink to="/search" className="iconbtn" aria-label="Search">
              ⌕
            </NavLink>
            <NavLink to="/review" className="iconbtn" aria-label="Weekly review">
              ▥
            </NavLink>
            <NavLink to="/settings" className="iconbtn" aria-label="Settings">
              ⚙
            </NavLink>
          </div>
        </header>
        {!online ? (
          <div className="offline" role="status">
            Offline – changes you make now are kept in memory until the connection returns. Don't refresh.
          </div>
        ) : null}
        {updateAvailable && online ? (
          <div className="failures" role="status" data-testid="update-banner">
            A new version of Thread is ready. Finish what you are typing, then reload.
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => window.location.reload()}>
              Reload
            </button>
          </div>
        ) : null}
        {failures.length > 0 ? (
          <div className="failures" role="status">
            {failures.map((f, i) => (
              <div key={i}>{f.message}</div>
            ))}
            <button type="button" className="btn btn-ghost btn-sm" onClick={clearAllSyncFailures}>
              Dismiss
            </button>
          </div>
        ) : null}
        <main id="main" ref={mainRef} tabIndex={-1} className={`content${location.pathname === "/today" ? " wide" : ""}`}>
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
  );
}
