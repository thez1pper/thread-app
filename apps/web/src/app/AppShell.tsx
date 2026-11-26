import { useEffect } from "react";
import { NavLink, Outlet } from "react-router";
import { useSyncState } from "../api/sync";
import { SyncPill } from "../design/SyncPill";
import { useSignOut } from "./useSignOut";

export const APP_TITLE = "Thread";

const NAV = [
  { to: "/today", label: "Today", glyph: "◉" },
  { to: "/habits", label: "Habits", glyph: "∞" },
  { to: "/notebook", label: "Notebook", glyph: "≡" },
  { to: "/plan", label: "Plan", glyph: "▦" },
];

export function AppShell() {
  const { state, failures } = useSyncState();
  const signOut = useSignOut();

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
            <NavLink to="/settings" className="iconbtn" aria-label="Settings">
              ⚙
            </NavLink>
          </div>
        </header>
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
