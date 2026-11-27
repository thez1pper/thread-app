import type { Settings } from "@thread/core";
import { useState, type FormEvent } from "react";
import { ApiRequestError } from "../../api/client";
import { describeError, useSettings, useUpdateSettings } from "../../api/hooks";
import { Link } from "react-router";
import { SHORTCUTS } from "../../app/useShortcuts";
import { useSignOut } from "../../app/useSignOut";
import { Banner, Button, Card, Field, PageHead } from "../../design/components";
import { formatMinute } from "../plan/format";
import { DataSection } from "./DataSection";
import { RemindersCard } from "./RemindersCard";
import { TIME_ZONES, WEEKDAYS } from "./timezones";

export function SettingsPage() {
  const settings = useSettings();
  const signOut = useSignOut();
  return (
    <>
      <PageHead title="Settings" sub="Planning time zone and week start apply to every habit period." />
      {settings.isPending ? (
        <div className="muted" role="status">
          Loading…
        </div>
      ) : settings.isError ? (
        <Banner tone="danger">
          {describeError(settings.error)}
          <Button size="sm" onClick={() => void settings.refetch()}>
            Retry
          </Button>
        </Banner>
      ) : (
        <SettingsForm settings={settings.data} />
      )}

      <RemindersCard />

      <DataSection />

      <div className="section">
        <span>Keyboard shortcuts</span>
        <span>desktop · not while typing</span>
      </div>
      <Card>
        <ul className="shortcuts">
          {SHORTCUTS.map(([key, label]) => (
            <li key={key}>
              <kbd>{key}</kbd> {label}
            </li>
          ))}
        </ul>
      </Card>

      <div className="section">
        <span>Account</span>
      </div>
      <Card>
        <p className="muted" style={{ marginTop: 0 }}>
          Signing out clears everything this browser holds in memory. On a phone, use “Add to Home Screen” to install Thread as an app; the shell works offline, your records always come from the
          server.
        </p>
        <div className="row wrap">
          <Button variant="danger" onClick={() => void signOut()}>
            Sign out
          </Button>
          <Link to="/welcome" className="btn btn-ghost">
            Show the introduction again
          </Link>
        </div>
      </Card>
    </>
  );
}

interface Edits {
  timezone?: string;
  weekStart?: number;
  showPrivateNames?: boolean;
  dayStartMinute?: number;
}

/** Half-hour steps from midnight to 05:30. */
const DAY_STARTS = Array.from({ length: 12 }, (_, i) => i * 30);

/** Form values are derived from the server record plus local edits, so remote changes show up until the user touches a field. */
function SettingsForm({ settings }: { settings: Settings }) {
  const update = useUpdateSettings();
  const [edits, setEdits] = useState<Edits>({});
  const timezone = edits.timezone ?? settings.timezone;
  const weekStart = edits.weekStart ?? settings.weekStart;
  const showPrivateNames = edits.showPrivateNames ?? settings.showPrivateNames;
  const dayStartMinute = edits.dayStartMinute ?? settings.dayStartMinute;
  const dirty = Object.keys(edits).length > 0;
  const conflict = update.isError && update.error instanceof ApiRequestError && update.error.status === 409;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    update.mutate({ patch: { timezone, weekStart, showPrivateNames, dayStartMinute }, ifMatch: settings.revision }, { onSuccess: () => setEdits({}) });
  };

  return (
    <form onSubmit={submit}>
      <Card>
        <Field label="Planning time zone" htmlFor="timezone" hint="Days and weeks close at midnight in this zone. Changing it re-evaluates every period in the new zone; check-ins keep their dates.">
          <select id="timezone" className="select" value={timezone} onChange={(e) => setEdits((p) => ({ ...p, timezone: e.target.value }))}>
            {TIME_ZONES.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Week starts on" htmlFor="weekStart" hint="Changing it re-cuts weekly periods, past weeks included.">
          <select
            id="weekStart"
            className="select"
            value={weekStart}
            onChange={(e) => setEdits((p) => ({ ...p, weekStart: Number(e.target.value) }))}
          >
            {[1, 0, 6, 2, 3, 4, 5].map((d) => (
              <option key={d} value={d}>
                {WEEKDAYS[d]}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Day starts at"
          htmlFor="dayStart"
          hint="Late nights belong to the day before. Habits, check-ins and Today switch at this time; calendar dates in Plan stay as they are. Changing it re-evaluates the record."
        >
          <select id="dayStart" className="select" value={dayStartMinute} onChange={(e) => setEdits((p) => ({ ...p, dayStartMinute: Number(e.target.value) }))}>
            {DAY_STARTS.map((m) => (
              <option key={m} value={m}>
                {formatMinute(m)}
                {m === 0 ? " (midnight)" : ""}
              </option>
            ))}
          </select>
        </Field>

        <div className="field">
          <label>Private habits</label>
          <label className="check">
            <input type="checkbox" checked={showPrivateNames} onChange={(e) => setEdits((p) => ({ ...p, showPrivateNames: e.target.checked }))} /> Show private habit names and rules in lists
            and on Today
          </label>
          <span className="hint">Off by default: outside its own page a private habit shows only its discreet label. This is a display setting, not encryption.</span>
        </div>

        {conflict ? (
          <Banner tone="danger">
            Settings changed on another device. Reload to see the latest, then apply your change again.
            <Button
              size="sm"
              onClick={() => {
                setEdits({});
                update.reset();
              }}
            >
              Reload latest
            </Button>
          </Banner>
        ) : update.isError ? (
          <Banner tone="warn">
            Not synced: {describeError(update.error)}
            <Button size="sm" type="submit">
              Retry
            </Button>
          </Banner>
        ) : null}

        <div className="row">
          <Button variant="primary" type="submit" disabled={!dirty || update.isPending}>
            {update.isPending ? "Saving…" : "Save"}
          </Button>
          {dirty ? <span className="muted">Unsaved changes</span> : null}
        </div>
      </Card>
    </form>
  );
}
