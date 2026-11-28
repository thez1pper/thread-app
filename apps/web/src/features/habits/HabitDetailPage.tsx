import { addDays, periodScopeOf, type CheckinDto, type HabitDetailDto, type PauseDto } from "@thread/core";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { useAddRuleVersion, useCorrectCheckin, useDeleteCheckin, useDeleteHabit, useHabit, useUpdateHabit } from "../../api/habits";
import { useCreatePause, useDeletePause, useUpdatePause } from "../../api/pauses";
import { describeError, useCreateNote, useNotes, useSettings } from "../../api/hooks";
import { useNoteMeta, useTasks } from "../../api/planner";
import { Backfill } from "./Backfill";
import { CalendarGrid } from "./CalendarGrid";
import { Patterns } from "./Patterns";
import { Actions, Badge, Banner, Button, ButtonLink, Card, Chip, Disclosure, Field, PageHead, Row, Stat, useToast, FlexRow, InputField, SelectField } from "../../design/components";
import { CheckinControls } from "./CheckinControls";
import { ENTRY_LABEL, formatDate, KIND_LABEL, periodLabel, progressText, STATE_LABEL } from "./format";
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
          <Button size="dense" onClick={() => void habit.refetch()}>
            Retry
          </Button>
        </Banner>
        <ButtonLink to="/habits" variant="ghost">
          ‹ Habits
        </ButtonLink>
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
  const toast = useToast();
  const [editingRule, setEditingRule] = useState(params.get("editRule") === "1");
  const [editingDetails, setEditingDetails] = useState(false);
  const currentEntries = habit.current ? habit.entries.filter((e) => e.localDate >= habit.current!.start && e.localDate <= habit.current!.end && !e.deletedAt) : [];
  const recentPeriods = [...habit.periods].reverse().slice(0, 21);
  const entries = [...habit.entries].filter((e) => !e.deletedAt).reverse();
  const upcoming = habit.ruleEffectiveFrom > habit.today;
  const firstStart = habit.ruleVersions.reduce((m, v) => (v.effectiveFrom < m ? v.effectiveFrom : m), habit.ruleEffectiveFrom);
  // The check-in header states where this period stands; "checked in" covers kept, met and a recorded miss alike.
  const checkinState = upcoming ? `Starts ${formatDate(habit.ruleEffectiveFrom, { month: "short", day: "numeric" })}` : !habit.current ? "not scheduled" : habit.current.state === "pending" ? "open" : "Checked in for this period";
  // Archiving is reversible, so it needs no dialog: the toast offers Undo and the archived list offers Restore.
  const archive = () =>
    update.mutate(
      { id: habit.id, patch: { archived: true } },
      {
        onSuccess: () => {
          void navigate("/habits");
          toast.show({ message: "Habit archived.", undo: () => update.mutateAsync({ id: habit.id, patch: { archived: false } }).then(() => undefined) });
        },
      },
    );
  const destroyForever = () => {
    if (window.confirm(`Delete “${habit.name}” permanently, with all its check-ins, urges, resets and pauses? This cannot be undone. Archiving keeps the record.`)) {
      destroy.mutate(habit.id, { onSuccess: () => void navigate("/habits", { replace: true }) });
    }
  };

  return (
    <>
      <FlexRow className="row" style={{ marginBottom: "var(--sp-4)" }}>
        <ButtonLink to="/habits" variant="ghost" size="dense">
          ‹ Habits
        </ButtonLink>
      </FlexRow>
      <PageHead title={habit.name} sub={habit.isPrivate ? `Private · shown as “${habit.displayLabel ?? "Private habit"}” elsewhere` : undefined} right={<Badge>{KIND_LABEL[habit.kind]}</Badge>} />
      {habit.archivedAt ? (
        <Banner tone="info">
          Archived on {new Date(habit.archivedAt).toLocaleDateString("en")} – no new periods since then; history stays.
          <Button size="dense" disabled={update.isPending} onClick={() => update.mutate({ id: habit.id, patch: { archived: false } })}>
            Restore
          </Button>
        </Banner>
      ) : null}

      <Card>
        <div className="lbl">My rule · version {habit.ruleVersion} since {formatDate(habit.ruleEffectiveFrom, { month: "short", day: "numeric" })}</div>
        <p className="sentence">{habit.sentence}</p>
        <div className="lbl">What counts</div>
        <p className="muted body" style={{ marginTop: 0 }}>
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
          <FlexRow className="row wrap">
            <Button size="dense" onClick={() => setEditingRule(true)}>
              Change rule
            </Button>
            <Button size="dense" variant="ghost" onClick={() => setEditingDetails(true)}>
              Edit details
            </Button>
          </FlexRow>
        )}
      </Card>

      {/* D63: rule → check-in → reset → history & connections (collapsed) → danger zone. */}
      {!habit.archivedAt ? (
        <>
          <div className="section">
            <span>Check-in</span>
            <span>{checkinState}</span>
          </div>
          <Card level={!upcoming && habit.current?.state === "pending" ? "hero" : "default"} data-testid="checkin-card">
            {upcoming ? (
              <p className="muted body" style={{ margin: 0 }}>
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

      <Patterns patterns={habit.patterns} today={habit.today} />

      <Disclosure summary="History & connections" data-testid="history" open={habit.archivedAt ? true : undefined}>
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
        <div className="muted" style={{ margin: "var(--sp-8) 2px 0" }}>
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
          <ul className="rows">
            {recentPeriods.map((p) => (
              <Row as="li" key={p.key} kind="history">
                <span className="when">{periodLabel(p)}</span> <span className={`state state-${p.state}`}>{STATE_LABEL[p.state]}</span>{" "}
                <span className="muted body">
                  {progressText(p)}
                  {p.hasLateEntries ? " · late entry" : ""}
                  {p.ruleVersion !== habit.ruleVersion ? ` · rule v${p.ruleVersion}` : ""}
                </span>
              </Row>
            ))}
          </ul>
        </Card>

        <div className="section">
          <span>Entries</span>
          <span>{entries.length}</span>
        </div>
        <Card>
          {entries.length === 0 ? (
            <p className="muted body" style={{ margin: 0 }}>
              No check-ins in this range.
            </p>
          ) : (
            <ul className="rows">
              {entries.map((e) => (
                <EntryRow key={e.id} entry={e} habit={habit} />
              ))}
            </ul>
          )}
        </Card>

        {habit.periods.some((p) => p.scope === "day") ? (
          <>
            <div className="section">
              <span>Last 12 weeks</span>
              <span>one square per scheduled day</span>
            </div>
            <Card>
              <CalendarGrid periods={habit.periods} weekStart={settings.data?.weekStart ?? 1} today={habit.today} />
            </Card>
          </>
        ) : null}

        {habit.ruleVersions.length > 1 ? (
          <>
            <div className="section">
              <span>Rule versions</span>
            </div>
            <Card>
              <ul className="rows">
                {[...habit.ruleVersions].reverse().map((v) => (
                  <Row as="li" key={v.id} kind="history">
                    <span className="muted body">
                      v{v.version} · from {formatDate(v.effectiveFrom, { month: "short", day: "numeric", year: "numeric" })}
                    </span>{" "}
                    <span>{v.sentence}</span>
                  </Row>
                ))}
              </ul>
            </Card>
          </>
        ) : null}
      </Disclosure>

      <div className="section">
        <span>Danger zone</span>
      </div>
      <Card className="danger-zone" level="quiet" data-testid="danger-zone">
        <FlexRow className="row wrap">
          {!habit.archivedAt ? (
            <Button size="dense" disabled={update.isPending} onClick={archive}>
              Archive
            </Button>
          ) : null}
          <Button size="dense" variant="danger" disabled={destroy.isPending} onClick={destroyForever}>
            Delete permanently
          </Button>
        </FlexRow>
        <p className="muted" style={{ margin: "var(--sp-8) 0 0" }}>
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
        <InputField id="details-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
      </Field>
      {habit.kind !== "quit" ? (
        <Field label="Why I chose this rule (optional)" htmlFor="details-reason" hint="Shown under the rule – a reminder, not a motivational quote.">
          <InputField id="details-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
        </Field>
      ) : null}
      <label className="check">
        <InputField type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} /> Private habit – show only a discreet label outside this page
      </label>
      {isPrivate ? (
        <Field label="Discreet label" htmlFor="details-label" hint="A display setting, not encryption – the server stores the full record.">
          <InputField id="details-label" className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Focus" maxLength={40} />
        </Field>
      ) : null}
      {update.isError ? <Banner tone="warn">{describeError(update.error)}</Banner> : null}
      <Actions>
        <Button size="dense" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button size="dense" variant="primary" type="submit" disabled={update.isPending} disabledReason={name.trim() === "" ? "Give the habit a name." : null}>
          Save
        </Button>
      </Actions>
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
    create.mutate(
      { habitId: habit.id, from, to, reason: reason.trim() || null },
      {
        onSuccess: () => {
          setOpen(false);
          setReason("");
        },
      },
    );
  };
  const error = create.error ?? update.error ?? remove.error;

  return (
    <>
      <div className="section">
        <span>Pauses</span>
        <Button size="dense" variant="ghost" onClick={() => setOpen((v) => !v)}>
          {open ? "Close" : "+ Pause"}
        </Button>
      </div>
      <Card data-testid="pauses">
        {active ? (
          <Banner tone="info">
            Paused until {fmt(active.to)}
            {active.reason ? ` · ${active.reason}` : ""}. Nothing is asked for paused days; they count neither as met nor as missed.
            <Button size="dense" disabled={update.isPending || remove.isPending} onClick={() => endNow(active)}>
              End pause now
            </Button>
          </Banner>
        ) : null}
        {open ? (
          <form onSubmit={submit} className="stack" aria-label="New pause">
            <div className="grid2">
              <Field label="From" htmlFor="pause-from">
                <InputField id="pause-from" className="input" type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />
              </Field>
              <Field label="To" htmlFor="pause-to">
                <InputField id="pause-to" className="input" type="date" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} />
              </Field>
            </div>
            <Field label="Reason (optional)" htmlFor="pause-reason" hint="Stays in your record and in the export.">
              <InputField id="pause-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="flu, travel…" maxLength={200} />
            </Field>
            <Actions>
              <Button size="dense" variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="dense" disabled={create.isPending} disabledReason={to < from ? "The end must not be before the start." : null}>
                Pause {fmt(from)} – {fmt(to)}
              </Button>
            </Actions>
          </form>
        ) : null}
        {habit.pauses.length === 0 && !open ? (
          <p className="muted body" style={{ margin: 0 }}>
            No pauses. Use one for illness or travel – the record stays honest without archiving the habit.
          </p>
        ) : habit.pauses.length > 0 ? (
          <ul className="rows">
            {[...habit.pauses].reverse().map((p) => (
              <Row
                as="li"
                key={p.id}
                kind="history"
                trailing={
                  <>
                    {p.to >= habit.today ? (
                      <Button size="dense" variant="ghost" disabled={update.isPending || remove.isPending} onClick={() => endNow(p)}>
                        End now
                      </Button>
                    ) : null}
                    <Button size="dense" variant="ghost" disabled={remove.isPending} onClick={() => remove.mutate(p.id)}>
                      Delete
                    </Button>
                  </>
                }
              >
                <span className="when">
                  {fmt(p.from)} – {fmt(p.to)}
                </span>
                {p.reason ? <span className="muted body"> · “{p.reason}”</span> : null}
                <span className="tag">{p.to < habit.today ? "past" : p.from > habit.today ? "upcoming" : "active"}</span>
              </Row>
            ))}
          </ul>
        ) : null}
        {error ? <Banner tone="warn">{describeError(error)}</Banner> : null}
      </Card>
    </>
  );
}

/** Connections: the note it came from, the task it links to, the latest notes about it, and a way to give it time. */
function HabitLinks({ habit }: { habit: HabitDetailDto }) {
  const update = useUpdateHabit();
  const tasks = useTasks({ status: "open" });
  const notes = useNotes();
  const createNote = useCreateNote();
  const meta = useNoteMeta();
  const navigate = useNavigate();
  const about = (notes.data ?? []).filter((n) => n.habitId === habit.id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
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
            <Link to={`/notebook/${habit.sourceNoteId}`} className="link title-link">
              Open the note this habit came from
            </Link>
          ) : (
            <span className="muted body">—</span>
          )}
        </div>
        <div className="kv">
          <span className="lbl">Linked task</span>
          <span className="row wrap">
            <SelectField className="select input-fill" value={habit.linkedTaskId ?? ""} onChange={(e) => update.mutate({ id: habit.id, patch: { linkedTaskId: e.target.value || null } })} aria-label="Linked task">
              <option value="">none</option>
              {(tasks.data ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
              {habit.linkedTaskId && !linked ? <option value={habit.linkedTaskId}>(linked task, not open)</option> : null}
            </SelectField>
            {habit.linkedTaskId ? (
              <ButtonLink to={`/plan?task=${habit.linkedTaskId}`} size="dense">
                Open in Plan
              </ButtonLink>
            ) : null}
          </span>
        </div>
        <div className="kv">
          <span className="lbl">Latest notes</span>
          <span className="row wrap">
            {about.slice(0, 3).map((n) => (
              <Chip key={n.id} to={`/notebook/${n.id}`} quiet>
                {formatDate(n.updatedAt.slice(0, 10), { month: "short", day: "numeric" })} · {n.body.split("\n").find((l) => l.trim())?.slice(0, 40) || "Untitled"}
              </Chip>
            ))}
            {about.length > 3 ? <span className="muted">+{about.length - 3} more in the Notebook</span> : null}
            <Button size="dense" variant="ghost" disabled={createNote.isPending || meta.isPending} onClick={newNote}>
              + New note
            </Button>
          </span>
        </div>
        {createNote.isError ? <Banner tone="warn">{describeError(createNote.error)}</Banner> : null}
        {update.isError ? <Banner tone="warn">{describeError(update.error)}</Banner> : null}
        <p className="muted body" style={{ margin: "var(--sp-8) 0 0" }}>
          Give this habit a time:{" "}
          <Link to={`/plan?habit=${habit.id}`} className="link">
            plan a block for it
          </Link>{" "}
          – it then appears in Today's timeline. The block records nothing by itself.
        </p>
      </Card>
    </>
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
      style={{ marginTop: "var(--sp-12)" }}
    >
      <RuleForm draft={draft} onChange={setDraft} />
      <RulePreview draft={draft} />
      <Banner tone="info">Applies from today. Days before today keep the current rule and their results.</Banner>
      {add.isError ? <Banner tone="danger">{describeError(add.error)}</Banner> : null}
      <Actions>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button variant="primary" type="submit" disabled={add.isPending} disabledReason={parsed.rule ? null : "Complete the rule first."}>
          {add.isPending ? "Saving…" : "Apply from today"}
        </Button>
      </Actions>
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
    <Row
      as="li"
      kind="history"
      trailing={
        <>
          <Button size="dense" variant="ghost" onClick={() => setEditing((v) => !v)}>
            {editing ? "Close" : "Correct"}
          </Button>
          <Button size="dense" variant="ghost" disabled={remove.isPending} onClick={() => setDeleting((v) => !v)}>
            {deleting ? "Keep" : "Delete"}
          </Button>
        </>
      }
    >
      <span>
        <span className="when">{formatDate(entry.localDate, { weekday: "short", month: "short", day: "numeric" })}</span> {ENTRY_LABEL[entry.entryType]}
        {entry.value !== null ? ` ${entry.value}` : ""}
        {entry.note ? <span className="muted body"> · “{entry.note}”</span> : null}
        {entry.nextAction ? <span className="muted body"> · next: {entry.nextAction}</span> : null}
        {entry.isLate ? <span className="tag">late entry</span> : null}
        {entry.editedAt ? <span className="tag">edited</span> : null}
      </span>
      {deleting ? (
        <form
          className="row wrap correction"
          aria-label="Delete entry"
          onSubmit={(e) => {
            e.preventDefault();
            remove.mutate({ id: entry.id, reason: deleteReason.trim() || undefined }, { onSuccess: () => setDeleting(false) });
          }}
        >
          <input className="input input-fill" value={deleteReason} onChange={(e) => setDeleteReason(e.target.value)} placeholder="Reason (optional) – stays in the record" aria-label="Reason for deleting" maxLength={300} />
          <Button size="dense" variant="danger" type="submit" disabled={remove.isPending}>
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
                <InputField id={`v-${entry.id}`} className="input" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
              </Field>
            ) : null}
            <Field label="Date" htmlFor={`d-${entry.id}`}>
              <InputField id={`d-${entry.id}`} className="input" type="date" value={localDate} max={habit.today} onChange={(e) => setLocalDate(e.target.value)} />
            </Field>
          </div>
          <Field label="Note" htmlFor={`n-${entry.id}`}>
            <InputField id={`n-${entry.id}`} className="input" value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <Field label="Reason for the correction (optional)" htmlFor={`r-${entry.id}`}>
            <InputField id={`r-${entry.id}`} className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="typo, wrong day…" />
          </Field>
          {correct.isError ? <Banner tone="danger">{describeError(correct.error)}</Banner> : null}
          <Actions align="start">
            <Button size="dense" variant="primary" onClick={submit} disabled={correct.isPending}>
              Save correction
            </Button>
            <span className="muted">The previous values stay in the record as a revision.</span>
          </Actions>
        </div>
      ) : null}
      {entry.revisions && entry.revisions.length > 0 ? (
        <div className="muted">Previously: {entry.revisions.map((r) => `${r.localDate}${r.value !== null ? ` · ${r.value}` : ""}${r.reason ? ` (${r.reason})` : ""}`).join("; ")}</div>
      ) : null}
    </Row>
  );
}
