import { useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router";
import { useSyncFailures, useSyncState } from "../api/sync";
import { useSyncFeed } from "../api/sync-feed";
import { SyncPill } from "../design/SyncPill";
import { useSignOut } from "./useSignOut";

export const APP_TITLE = "Thread";

const NAV = [
  { to: "/today", label: "Today", glyph: "◉" },
  { to: "/habits", label: "Habits", glyph: "∞" },
  { to: "/notebook", label: "Notebook", glyph: "≡" },
  { to: "/plan", label: "Plan", glyph: "▦" },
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

export function AppShell() {
  const { state } = useSyncState();
  const failures = useSyncFailures();
  const signOut = useSignOut();
  const online = useOnline();
  useSyncFeed(online);

  // The title never carries content: no note titles, no habit names.
  useEffect(() => {
    document.title = APP_TITLE;
  });

  const syncTitle = failures.map((f) => f.message).join(" · ") || undefined;

  return (
    <div className="shell">
      <aside className="sidebar" aria-label="Primary">
        <div className="brand">{APP_TITLE}</div>
        <nav>
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} className="navlink">
              {n.label}
            </NavLink>
          ))}
          <NavLink to="/review" className="navlink">
            Review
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
        </div>
      </aside>

      <div>
        <header className="topbar">
          <div className="brand">{APP_TITLE}</div>
          <div className="row">
            <SyncPill state={state} title={syncTitle} />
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
        {failures.length > 0 ? (
          <div className="failures" role="status">
            {failures.map((f, i) => (
              <div key={i}>{f.message}</div>
            ))}
          </div>
        ) : null}
        <main className="content">
          <Outlet />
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
    </div>
  );
}
