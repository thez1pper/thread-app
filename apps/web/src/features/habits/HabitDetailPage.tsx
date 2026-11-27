import { addDays, periodScopeOf, type CheckinDto, type HabitDetailDto, type PauseDto } from "@thread/core";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { useAddRuleVersion, useCorrectCheckin, useDeleteCheckin, useDeleteHabit, useHabit, useUpdateHabit } from "../../api/habits";
import { useCreatePause, useDeletePause, useUpdatePause } from "../../api/pauses";
import { describeError, useCreateNote, useNotes, useSettings } from "../../api/hooks";
import { useNoteMeta, useTasks } from "../../api/planner";
import { Backfill } from "./Backfill";
import { HabitStats } from "./HabitStats";
import { Badge, Banner, Button, Card, Field, PageHead } from "../../design/components";
import { CheckinControls } from "./CheckinControls";
import { ENTRY_LABEL, formatDate, KIND_LABEL, KIND_TONE, periodLabel, progressText, STATE_LABEL } from "./format";
import { PeriodStrip } from "./PeriodStrip";
import { ResetPanel } from "./ResetPanel";
import { draftFromRule, draftToRule, RuleForm, RulePreview, type RuleDraft } from "./RuleForm";

export function HabitDetailPage() {
  const { id } = useParams<{ id: string }>();
  const habit = useHabit(id);

  if (habit.isPending) {
    return (
      <div className="muted" role="status">
        Loading…
      </div>
    );
  }
  if (habit.isError) {
    return (
      <>
        <PageHead title="Habit" />
        <Banner tone="danger">
          {describeError(habit.error)}
          <Button size="sm" onClick={() => void habit.refetch()}>
            Retry
          </Button>
        </Banner>
        <Link to="/habits" className="btn btn-ghost">
          ‹ Habits
        </Link>
      </>
    );
  }
  return <Detail habit={habit.data} />;
}

function Detail({ habit }: { habit: HabitDetailDto }) {
  const navigate = useNavigate();
  const update = useUpdateHabit();
  const destroy = useDeleteHabit();
  const [params] = useSearchParams();
  const settings = useSettings();
  const [editingRule, setEditingRule] = useState(params.get("editRule") === "1");
  const [editingDetails, setEditingDetails] = useState(false);
  const currentEntries = habit.current ? habit.entries.filter((e) => e.localDate >= habit.current!.start && e.localDate <= habit.current!.end && !e.deletedAt) : [];
  const recentPeriods = [...habit.periods].reverse().slice(0, 21);
  const entries = [...habit.entries].filter((e) => !e.deletedAt).reverse();
  const upcoming = habit.ruleEffectiveFrom > habit.today;
  const firstStart = habit.ruleVersions.reduce((m, v) => (v.effectiveFrom < m ? v.effectiveFrom : m), habit.ruleEffectiveFrom);
  // The check-in header states where this period stands; "checked in" covers kept, met and a recorded miss alike.
  const checkinState = upcoming ? `Starts ${formatDate(habit.ruleEffectiveFrom, { month: "short", day: "numeric" })}` : !habit.current ? "not scheduled" : habit.current.state === "pending" ? "open" : "Checked in for this period";
  const archive = () => {
    if (window.confirm("Archive this habit? It disappears from Today and lists; history stays.")) {
      update.mutate({ id: habit.id, patch: { archived: true } }, { onSuccess: () => void navigate("/habits") });
    }
  };
  const destroyForever = () => {
    if (window.confirm(`Delete “${habit.name}” permanently, with all its check-ins, urges, resets and pauses? This cannot be undone. Archiving keeps the record.`)) {
      destroy.mutate(habit.id, { onSuccess: () => void navigate("/habits", { replace: true }) });
    }
  };

  return (
    <>
      <div className="row" style={{ marginBottom: 6 }}>
        <Link to="/habits" className="btn btn-ghost btn-sm">
          ‹ Habits
        </Link>
      </div>
      <PageHead
        title={habit.name}
        sub={habit.isPrivate ? `Private · shown as “${habit.displayLabel ?? "Private habit"}” elsewhere` : undefined}
        right={<Badge tone={KIND_TONE[habit.kind]}>{KIND_LABEL[habit.kind]}</Badge>}
      />
      {habit.archivedAt ? (
        <Banner tone="info">
          Archived on {new Date(habit.archivedAt).toLocaleDateString("en")} – no new periods since then; history stays.
          <Button size="sm" disabled={update.isPending} onClick={() => update.mutate({ id: habit.id, patch: { archived: false } })}>
            Restore
          </Button>
        </Banner>
      ) : null}

      <Card>
        <div className="lbl">My rule · version {habit.ruleVersion} since {formatDate(habit.ruleEffectiveFrom, { month: "short", day: "numeric" })}</div>
        <p className="sentence">{habit.sentence}</p>
        <div className="lbl">What counts</div>
        <p className="muted" style={{ marginTop: 0 }}>
          {habit.example}
        </p>
        {habit.kind !== "quit" && habit.reason?.trim() ? (
          <>
            <div className="lbl">Why I chose this rule</div>
            <p className="quote" style={{ marginTop: 2 }}>
              “{habit.reason}”
            </p>
          </>
        ) : null}
        {editingRule ? (
          <RuleEditor habit={habit} onDone={() => setEditingRule(false)} />
        ) : editingDetails ? (
          <DetailsEditor habit={habit} onDone={() => setEditingDetails(false)} />
        ) : (
          <div className="row wrap">
            <Button size="sm" onClick={() => setEditingRule(true)}>
              Change rule
            </Button>
            <Button size="sm" variant="quiet" onClick={() => setEditingDetails(true)}>
              Edit details
            </Button>
          </div>
        )}
      </Card>

      {/* D63: rule → check-in → reset → history & connections (collapsed) → danger zone. */}
      {!habit.archivedAt ? (
        <>
          <div className="section">
            <span>Check-in</span>
            <span>{checkinState}</span>
          </div>
          <Card data-testid="checkin-card">
            {upcoming ? (
              <p className="muted" style={{ margin: 0 }}>
                Starts {formatDate(habit.ruleEffectiveFrom, { weekday: "long", month: "long", day: "numeric" })}. Nothing is scheduled or logged before that day.
              </p>
            ) : (
              <>
                <CheckinControls habit={habit} entries={currentEntries} />
                <Backfill habit={habit} startDate={firstStart} />
              </>
            )}
          </Card>
        </>
      ) : null}

      {habit.kind === "quit" ? <ResetPanel habit={habit} /> : null}

      <details className="disclosure" data-testid="history" open={habit.archivedAt ? true : undefined}>
        <summary>History & connections</summary>
        <div className="stats">
          {habit.kind === "build" ? (
            <>
              <Stat value={habit.streaks.participation} label="participation streak" />
              <Stat value={habit.streaks.full} label="full-target streak" />
              <Stat value={habit.streaks.bestParticipation} label="best" />
            </>
          ) : (
            <>
              <Stat value={habit.streaks.participation} label={`${periodScopeOf(habit.rule) === "week" ? "weeks" : "days"} in a row · verified`} />
              <Stat value={habit.streaks.bestParticipation} label="personal best" />
              <Stat value={`${habit.allCounts.met}/${habit.allCounts.scheduled - habit.allCounts.pending}`} label={`${habit.kind === "quit" ? "kept" : "met"} of closed periods`} />
            </>
          )}
        </div>
        <div className="muted" style={{ margin: "6px 2px 0" }}>
          {habit.allCounts.met} met · {habit.allCounts.missed} missed · {habit.allCounts.notLogged} not logged · {habit.allCounts.pending} pending – of {habit.allCounts.scheduled} scheduled
        </div>

        <HabitLinks habit={habit} />

        {!habit.archivedAt ? <PausePanel habit={habit} /> : null}

        <div className="section">
          <span>History</span>
          <span>last {Math.min(14, habit.periods.length)} periods</span>
        </div>
        <Card>
          <PeriodStrip periods={habit.periods} />
          <ul className="periods">
            {recentPeriods.map((p) => (
              <li key={p.key}>
                <span className="when">{periodLabel(p)}</span>
                <span className={`state state-${p.state}`}>{STATE_LABEL[p.state]}</span>
                <span className="muted">
                  {progressText(p)}
                  {p.hasLateEntries ? " · late entry" : ""}
                  {p.ruleVersion !== habit.ruleVersion ? ` · rule v${p.ruleVersion}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </Card>

        <div className="section">
          <span>Entries</span>
          <span>{entries.length}</span>
        </div>
        <Card>
          {entries.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              No check-ins in this range.
            </p>
          ) : (
            <ul className="entries">
              {entries.map((e) => (
                <EntryRow key={e.id} entry={e} habit={habit} />
              ))}
            </ul>
          )}
        </Card>

        <HabitStats habit={habit} weekStart={settings.data?.weekStart ?? 1} />

        {habit.ruleVersions.length > 1 ? (
          <>
            <div className="section">
              <span>Rule versions</span>
            </div>
            <Card>
              <ul className="versions">
                {[...habit.ruleVersions].reverse().map((v) => (
                  <li key={v.id}>
                    <span className="muted">
                      v{v.version} · from {formatDate(v.effectiveFrom, { month: "short", day: "numeric", year: "numeric" })}
                    </span>
                    <span>{v.sentence}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </>
        ) : null}
      </details>

      <div className="section">
        <span>Danger zone</span>
      </div>
      <Card className="danger-zone" data-testid="danger-zone">
        <div className="row wrap">
          {!habit.archivedAt ? (
            <Button size="sm" disabled={update.isPending} onClick={archive}>
              Archive
            </Button>
          ) : null}
          <Button size="sm" variant="destructive" disabled={destroy.isPending} onClick={destroyForever}>
            Delete permanently
          </Button>
        </div>
        <p className="muted" style={{ margin: "8px 0 0" }}>
          Archiving removes the habit from Today and lists and keeps the record. Deleting removes everything – check-ins, urges, resets and pauses – and cannot be undone.
        </p>
        {destroy.isError ? <Banner tone="warn">{describeError(destroy.error)}</Banner> : null}
      </Card>
    </>
  );
}

/** Name, privacy and discreet label – none of these touch the rule or the record. */
function DetailsEditor({ habit, onDone }: { habit: HabitDetailDto; onDone: () => void }) {
  const update = useUpdateHabit();
  const [name, setName] = useState(habit.name);
  const [isPrivate, setIsPrivate] = useState(habit.isPrivate);
  const [label, setLabel] = useState(habit.displayLabel ?? "");
  const [reason, setReason] = useState(habit.reason ?? "");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    update.mutate(
      {
        id: habit.id,
        patch: {
          name: name.trim(),
          isPrivate,
          displayLabel: isPrivate && label.trim() ? label.trim() : null,
          // Quit habits edit their reason in the reset plan; build/reduce habits keep it here.
          ...(habit.kind !== "quit" ? { reason: reason.trim() || null } : {}),
        },
      },
      { onSuccess: onDone },
    );
  };
  return (
    <form onSubmit={submit} className="stack" aria-label="Edit habit details">
      <Field label="Name" htmlFor="details-name">
        <input id="details-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
      </Field>
      {habit.kind !== "quit" ? (
        <Field label="Why I chose this rule (optional)" htmlFor="details-reason" hint="Shown under the rule – a reminder, not a motivational quote.">
          <input id="details-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
        </Field>
      ) : null}
      <label className="check">
        <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} /> Private habit – show only a discreet label outside this page
      </label>
      {isPrivate ? (
        <Field label="Discreet label" htmlFor="details-label" hint="A display setting, not encryption – the server stores the full record.">
          <input id="details-label" className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Focus" maxLength={40} />
        </Field>
      ) : null}
      {update.isError ? <Banner tone="warn">{describeError(update.error)}</Banner> : null}
      <div className="row">
        <Button size="sm" variant="primary" type="submit" disabled={update.isPending || name.trim() === ""}>
          Save
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Pauses: illness, travel. A paused day is not scheduled – neither met nor "not logged" – and the pause stays in the record. */
function PausePanel({ habit }: { habit: HabitDetailDto }) {
  const create = useCreatePause();
  const update = useUpdatePause();
  const remove = useDeletePause();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(habit.today);
  const [to, setTo] = useState(addDays(habit.today, 6));
  const [reason, setReason] = useState("");
  const active = habit.pauses.find((p) => p.from <= habit.today && habit.today <= p.to) ?? null;
  const fmt = (d: string) => formatDate(d, { month: "short", day: "numeric" });
  // Ending today keeps the days that already passed; a pause that has not started yet is simply removed.
  const endNow = (p: PauseDto) => (p.from < habit.today ? update.mutate({ id: p.id, to: addDays(habit.today, -1) }) : remove.mutate(p.id));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!from || !to || to < from) return;
    create.mutate({ habitId: habit.id, from, to, reason: reason.trim() || null }, { onSuccess: () => { setOpen(false); setReason(""); } });
  };
  const error = create.error ?? update.error ?? remove.error;

  return (
    <>
      <div className="section">
        <span>Pauses</span>
        <Button size="sm" variant="ghost" onClick={() => setOpen((v) => !v)}>
          {open ? "Close" : "+ Pause"}
        </Button>
      </div>
      <Card data-testid="pauses">
        {active ? (
          <Banner tone="info">
            Paused until {fmt(active.to)}
            {active.reason ? ` · ${active.reason}` : ""}. Nothing is asked for paused days; they count neither as met nor as missed.
            <Button size="sm" disabled={update.isPending || remove.isPending} onClick={() => endNow(active)}>
              End pause now
            </Button>
          </Banner>
        ) : null}
        {open ? (
          <form onSubmit={submit} className="stack" aria-label="New pause">
            <div className="grid2">
              <Field label="From" htmlFor="pause-from">
                <input id="pause-from" className="input" type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />
              </Field>
              <Field label="To" htmlFor="pause-to">
                <input id="pause-to" className="input" type="date" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} />
              </Field>
            </div>
            <Field label="Reason (optional)" htmlFor="pause-reason" hint="Stays in your record and in the export.">
              <input id="pause-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="flu, travel…" maxLength={200} />
            </Field>
            <div className="row">
              <Button type="submit" variant="primary" size="sm" disabled={create.isPending || to < from}>
                Pause {fmt(from)} – {fmt(to)}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : null}
        {habit.pauses.length === 0 && !open ? (
          <p className="muted" style={{ margin: 0 }}>
            No pauses. Use one for illness or travel – the record stays honest without archiving the habit.
          </p>
        ) : habit.pauses.length > 0 ? (
          <ul className="entries">
            {[...habit.pauses].reverse().map((p) => (
              <li key={p.id}>
                <div className="row-between">
                  <span>
                    <span className="when">
                      {fmt(p.from)} – {fmt(p.to)}
                    </span>
                    {p.reason ? <span className="muted"> · “{p.reason}”</span> : null}
                    <span className="tag">{p.to < habit.today ? "past" : p.from > habit.today ? "upcoming" : "active"}</span>
                  </span>
                  <span className="row">
                    {p.to >= habit.today ? (
                      <Button size="sm" variant="ghost" disabled={update.isPending || remove.isPending} onClick={() => endNow(p)}>
                        End now
                      </Button>
                    ) : null}
                    <Button size="sm" variant="ghost" disabled={remove.isPending} onClick={() => remove.mutate(p.id)}>
                      Delete
                    </Button>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
        {error ? <Banner tone="warn">{describeError(error)}</Banner> : null}
      </Card>
    </>
  );
}

/** Connections: the note it came from, the task it links to, notes about it, planned blocks live in Plan. */
function HabitLinks({ habit }: { habit: HabitDetailDto }) {
  const update = useUpdateHabit();
  const tasks = useTasks({ status: "open" });
  const notes = useNotes();
  const createNote = useCreateNote();
  const meta = useNoteMeta();
  const navigate = useNavigate();
  const about = (notes.data ?? []).filter((n) => n.habitId === habit.id);
  const linked = (tasks.data ?? []).find((t) => t.id === habit.linkedTaskId);
  // A note that starts from the habit page belongs to the habit from the first keystroke.
  const newNote = () =>
    createNote.mutate(
      { id: crypto.randomUUID(), body: "" },
      { onSuccess: (n) => meta.mutate({ noteId: n.id, patch: { habitId: habit.id } }, { onSettled: () => void navigate(`/notebook/${n.id}`) }) },
    );
  return (
    <>
      <div className="section">
        <span>Connections</span>
      </div>
      <Card>
        <div className="kv">
          <span className="lbl">Source note</span>
          {habit.sourceNoteId ? (
            <Link to={`/notebook/${habit.sourceNoteId}`} className="link">
              Open the note this habit came from
            </Link>
          ) : (
            <span className="muted">—</span>
          )}
        </div>
        <div className="kv">
          <span className="lbl">Linked task</span>
          <span className="row wrap">
            <select
              className="select input-sm"
              style={{ width: "auto" }}
              value={habit.linkedTaskId ?? ""}
              onChange={(e) => update.mutate({ id: habit.id, patch: { linkedTaskId: e.target.value || null } })}
              aria-label="Linked task"
            >
              <option value="">none</option>
              {(tasks.data ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
              {habit.linkedTaskId && !linked ? <option value={habit.linkedTaskId}>(linked task, not open)</option> : null}
            </select>
            {habit.linkedTaskId ? (
              <Link to={`/plan?task=${habit.linkedTaskId}`} className="btn btn-sm">
                Open in Plan
              </Link>
            ) : null}
          </span>
        </div>
        <div className="kv">
          <span className="lbl">Notes about this habit</span>
          <span className="row wrap">
            {about.map((n) => (
              <Link key={n.id} to={`/notebook/${n.id}`} className="chip">
                {n.body.split("\n").find((l) => l.trim())?.slice(0, 40) || "Untitled"}
              </Link>
            ))}
            <Button size="sm" variant="ghost" disabled={createNote.isPending || meta.isPending} onClick={newNote}>
              + New note
            </Button>
          </span>
        </div>
        {createNote.isError ? <Banner tone="warn">{describeError(createNote.error)}</Banner> : null}
        {update.isError ? <Banner tone="warn">{describeError(update.error)}</Banner> : null}
        <p className="muted" style={{ margin: "8px 0 0" }}>
          Give this habit a time:{" "}
          <Link to={`/plan?habit=${habit.id}`} className="link">
            plan a block for it
          </Link>{" "}
          – it then appears as Today's next block.
        </p>
      </Card>
    </>
  );
}

function Stat({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="glass stat">
      <b>{value}</b>
      <small>{label}</small>
    </div>
  );
}

function RuleEditor({ habit, onDone }: { habit: HabitDetailDto; onDone: () => void }) {
  const add = useAddRuleVersion();
  const [draft, setDraft] = useState<RuleDraft>(() => draftFromRule(habit.rule));
  const parsed = draftToRule(draft);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!parsed.rule) return;
        add.mutate({ id: habit.id, rule: parsed.rule }, { onSuccess: onDone });
      }}
      style={{ marginTop: 10 }}
    >
      <RuleForm draft={draft} onChange={setDraft} />
      <RulePreview draft={draft} />
      <Banner tone="info">Applies from today. Days before today keep the current rule and their results.</Banner>
      {add.isError ? <Banner tone="danger">{describeError(add.error)}</Banner> : null}
      <div className="row">
        <Button variant="primary" type="submit" disabled={!parsed.rule || add.isPending}>
          {add.isPending ? "Saving…" : "Apply from today"}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function EntryRow({ entry, habit }: { entry: CheckinDto; habit: HabitDetailDto }) {
  const correct = useCorrectCheckin();
  const remove = useDeleteCheckin();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteReason, setDeleteReason] = useState("");
  const [value, setValue] = useState(entry.value === null ? "" : String(entry.value));
  const [localDate, setLocalDate] = useState(entry.localDate);
  const [note, setNote] = useState(entry.note ?? "");
  const [reason, setReason] = useState("");
  const hasValue = entry.entryType === "build_done" ? habit.rule.kind === "build" && habit.rule.measure.type !== "boolean" : entry.entryType.startsWith("reduce");

  const submit = () => {
    correct.mutate(
      {
        id: entry.id,
        patch: {
          ...(hasValue ? { value: value.trim() === "" ? null : Number(value) } : {}),
          localDate,
          note: note.trim() || null,
          ...(reason.trim() ? { reason: reason.trim() } : {}),
        },
      },
      { onSuccess: () => setEditing(false) },
    );
  };

  return (
    <li>
      <div className="row-between">
        <span>
          <span className="when">{formatDate(entry.localDate, { weekday: "short", month: "short", day: "numeric" })}</span> {ENTRY_LABEL[entry.entryType]}
          {entry.value !== null ? ` ${entry.value}` : ""}
          {entry.note ? <span className="muted"> · “{entry.note}”</span> : null}
          {entry.nextAction ? <span className="muted"> · next: {entry.nextAction}</span> : null}
          {entry.isLate ? <span className="tag">late entry</span> : null}
          {entry.editedAt ? <span className="tag">edited</span> : null}
        </span>
        <span className="row">
          <Button size="sm" variant="ghost" onClick={() => setEditing((v) => !v)}>
            {editing ? "Close" : "Correct"}
          </Button>
          <Button size="sm" variant="ghost" disabled={remove.isPending} onClick={() => setDeleting((v) => !v)}>
            {deleting ? "Keep" : "Delete"}
          </Button>
        </span>
      </div>
      {deleting ? (
        <form
          className="row wrap correction"
          aria-label="Delete entry"
          onSubmit={(e) => {
            e.preventDefault();
            remove.mutate({ id: entry.id, reason: deleteReason.trim() || undefined }, { onSuccess: () => setDeleting(false) });
          }}
        >
          <input className="input input-sm" style={{ flex: 1, minWidth: 160 }} value={deleteReason} onChange={(e) => setDeleteReason(e.target.value)} placeholder="Reason (optional) – stays in the record" aria-label="Reason for deleting" maxLength={300} />
          <Button size="sm" variant="danger" type="submit" disabled={remove.isPending}>
            Delete entry
          </Button>
          {remove.isError ? <Banner tone="warn">{describeError(remove.error)}</Banner> : null}
        </form>
      ) : null}
      {editing ? (
        <div className="correction">
          <div className="grid2">
            {hasValue ? (
              <Field label="Value" htmlFor={`v-${entry.id}`}>
                <input id={`v-${entry.id}`} className="input" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
              </Field>
            ) : null}
            <Field label="Date" htmlFor={`d-${entry.id}`}>
              <input id={`d-${entry.id}`} className="input" type="date" value={localDate} max={habit.today} onChange={(e) => setLocalDate(e.target.value)} />
            </Field>
          </div>
          <Field label="Note" htmlFor={`n-${entry.id}`}>
            <input id={`n-${entry.id}`} className="input" value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <Field label="Reason for the correction (optional)" htmlFor={`r-${entry.id}`}>
            <input id={`r-${entry.id}`} className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="typo, wrong day…" />
          </Field>
          {correct.isError ? <Banner tone="danger">{describeError(correct.error)}</Banner> : null}
          <div className="row">
            <Button size="sm" variant="primary" onClick={submit} disabled={correct.isPending}>
              Save correction
            </Button>
            <span className="muted">The previous values stay in the record as a revision.</span>
          </div>
        </div>
      ) : null}
      {entry.revisions && entry.revisions.length > 0 ? (
        <div className="muted" style={{ fontSize: "var(--fs-12)" }}>
          Previously: {entry.revisions.map((r) => `${r.localDate}${r.value !== null ? ` · ${r.value}` : ""}${r.reason ? ` (${r.reason})` : ""}`).join("; ")}
        </div>
      ) : null}
    </li>
  );
}
