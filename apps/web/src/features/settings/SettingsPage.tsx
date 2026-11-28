import type { Settings } from "@thread/core";
import { useState, type FormEvent } from "react";
import { ApiRequestError } from "../../api/client";
import { describeError, useSettings, useUpdateSettings } from "../../api/hooks";
import { SHORTCUTS } from "../../app/useShortcuts";
import { useSignOut } from "../../app/useSignOut";
import { Actions, Banner, Button, ButtonLink, Card, Field, PageHead, FlexRow, SelectField, InputField } from "../../design/components";
import { formatMinute } from "../plan/format";
import { DataSection } from "./DataSection";
import { RemindersCard } from "./RemindersCard";
import { TIME_ZONES, WEEKDAYS } from "./timezones";

/** Order: Time → Privacy → Reminders → Data → Account. */
export function SettingsPage() {
  const settings = useSettings();
  const signOut = useSignOut();
  return (
    <>
      <PageHead title="Settings" sub="How Thread works for you: time rules first, then privacy, reminders, data and account." />
      {settings.isPending ? (
        <div className="muted" role="status">
          Loading…
        </div>
      ) : settings.isError ? (
        <Banner tone="danger">
          {describeError(settings.error)}
          <Button size="dense" onClick={() => void settings.refetch()}>
            Retry
          </Button>
        </Banner>
      ) : (
        <SettingsForm settings={settings.data} />
      )}

      <RemindersCard />

      <DataSection />

      <div className="section">
        <span>Account</span>
      </div>
      <Card>
        <p className="muted body" style={{ marginTop: 0 }}>
          Signing out clears everything this browser holds in memory. On a phone, use “Add to Home Screen” to install Thread as an app; the shell works offline, your records always come from the
          server.
        </p>
        <FlexRow className="row wrap">
          <Button variant="danger" onClick={() => void signOut()}>
            Sign out
          </Button>
          <ButtonLink to="/welcome" variant="ghost">
            Show the introduction again
          </ButtonLink>
        </FlexRow>
      </Card>
      <Card level="quiet">
        <h2 className="card-title">Keyboard shortcuts</h2>
        <p className="muted" style={{ margin: "var(--sp-4) 0 var(--sp-12)" }}>
          Desktop only · not while typing
        </p>
        <ul className="shortcuts">
          {SHORTCUTS.map(([key, label]) => (
            <li key={key}>
              <kbd>{key}</kbd> {label}
            </li>
          ))}
        </ul>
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
      <div className="section">
        <span>Time</span>
        <span>applies to every habit period</span>
      </div>
      <Card>
        <Field label="Planning time zone" htmlFor="timezone" hint="Days and weeks close at midnight in this zone. Changing it re-evaluates every period in the new zone; check-ins keep their dates.">
          <SelectField id="timezone" className="select" value={timezone} onChange={(e) => setEdits((p) => ({ ...p, timezone: e.target.value }))}>
            {TIME_ZONES.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </SelectField>
        </Field>
        <Field label="Week starts on" htmlFor="weekStart" hint="Changing it re-cuts weekly periods, past weeks included.">
          <SelectField id="weekStart" className="select" value={weekStart} onChange={(e) => setEdits((p) => ({ ...p, weekStart: Number(e.target.value) }))}>
            {[1, 0, 6, 2, 3, 4, 5].map((d) => (
              <option key={d} value={d}>
                {WEEKDAYS[d]}
              </option>
            ))}
          </SelectField>
        </Field>
        <Field label="Day starts at" htmlFor="dayStart" hint="Late nights belong to the day before. Habits, check-ins and Today switch at this time; calendar dates in Plan stay as they are. Changing it re-evaluates the record.">
          <SelectField id="dayStart" className="select" value={dayStartMinute} onChange={(e) => setEdits((p) => ({ ...p, dayStartMinute: Number(e.target.value) }))}>
            {DAY_STARTS.map((m) => (
              <option key={m} value={m}>
                {formatMinute(m)}
                {m === 0 ? " (midnight)" : ""}
              </option>
            ))}
          </SelectField>
        </Field>
      </Card>

      <div className="section">
        <span>Privacy</span>
      </div>
      <Card>
        <label className="check">
          <InputField type="checkbox" checked={showPrivateNames} onChange={(e) => setEdits((p) => ({ ...p, showPrivateNames: e.target.checked }))} /> Show private habit names and rules in lists and on Today
        </label>
        <p className="muted body" style={{ margin: 0 }}>
          Off by default: outside its own page a private habit shows only its discreet label. This is a display setting, not encryption – the server stores the full record.
        </p>

        {conflict ? (
          <Banner tone="danger" className="mt">
            Settings changed on another device. Reload to see the latest, then apply your change again.
            <Button
              size="dense"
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
            <Button size="dense" type="submit">
              Retry
            </Button>
          </Banner>
        ) : null}

        <Actions>
          {dirty ? <span className="muted">Unsaved changes</span> : null}
          <Button variant="primary" type="submit" disabled={update.isPending} disabledReason={dirty ? null : "Nothing changed yet."}>
            {update.isPending ? "Saving…" : "Save"}
          </Button>
        </Actions>
      </Card>
    </form>
  );
}
