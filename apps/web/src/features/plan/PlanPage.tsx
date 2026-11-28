import { addDays, blocksOverlap, type BlockDto, type PlanDayDto, type ProjectDto, type TaskDto, type TaskUpdate } from "@thread/core";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useHabits, useToday } from "../../api/habits";
import { describeError } from "../../api/hooks";
import {
  useCopyBlocks,
  useCreateBlock,
  useCreateProject,
  useCreateTask,
  useDeleteBlock,
  useDeleteTask,
  useMainAction,
  usePlan,
  useSetMain,
  useUpdateBlock,
  useUpdateProject,
  useUpdateTask,
  useWeek,
} from "../../api/planner";
import { Actions, Badge, Banner, Button, Card, Checkbox, Disclosure, EmptyState, Field, OverflowMenu, PageHead, Row, SegmentedControl, Tile, SelectField, InputField, FlexRow } from "../../design/components";
import { formatDate } from "../habits/format";
import { DURATIONS, formatMinute, rangeText, timeToMinute, todayLocal } from "./format";

export function PlanPage() {
  const [params, setParams] = useSearchParams();
  const todayQ = useToday();
  // The server's planning day wins over the browser clock (time zone, travel, midnight).
  const today = todayQ.data?.date ?? todayLocal();
  const date = params.get("date") ?? today;
  const plan = usePlan(date);
  const setDate = (d: string) => setParams(d === today ? {} : { date: d });

  return (
    <>
      <PageHead
        title="Plan"
        sub={formatDate(date, { weekday: "long", month: "long", day: "numeric" }) + (plan.data && plan.data.date === plan.data.today ? " · today" : "")}
        right={
          <span className="row nowrap">
            <Button size="icon" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day">
              ‹
            </Button>
            <input className="input input-date" type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Plan date" />
            <Button size="icon" onClick={() => setDate(addDays(date, 1))} aria-label="Next day">
              ›
            </Button>
          </span>
        }
      />
      <WeekStrip date={date} onPick={setDate} />
      {plan.isPending ? (
        <div className="muted" role="status">
          Loading…
        </div>
      ) : plan.isError ? (
        <Banner tone="danger">
          {describeError(plan.error)}
          <Button size="dense" onClick={() => void plan.refetch()}>
            Retry
          </Button>
        </Banner>
      ) : (
        <div className="columns-2">
          <div className="col">
            <MainCommitment plan={plan.data} />
            {/* Decide what first (tasks), then when (blocks). */}
            <Projects plan={plan.data} />
          </div>
          <div className="col">
            {/* Re-mount the block form when the URL pre-fills it (from a habit, task or note). */}
            <Blocks key={["task", "habit", "title", "open"].map((k) => params.get(k) ?? "").join("|")} plan={plan.data} />
          </div>
        </div>
      )}
    </>
  );
}

/** Seven days at a glance: blocks done/planned, main commitment (dot, green when done), tasks due. Tap a day to plan it. */
function WeekStrip({ date, onPick }: { date: string; onPick: (d: string) => void }) {
  const week = useWeek(date);
  const w = week.data;
  if (!w) return null;
  return (
    <div className="weekstrip" role="group" aria-label="Week overview">
      {w.days.map((d) => (
        <Tile
          key={d.date}
          className={`weekday ${d.date === w.today ? "today" : ""}`}
          onClick={() => onPick(d.date)}
          pressed={d.date === date}
          aria-label={`${formatDate(d.date, { weekday: "long", month: "short", day: "numeric" })}${d.main ? `, main: ${d.main.title}${d.main.completed ? " (done)" : ""}` : ""}, ${d.blocks.done} of ${d.blocks.planned} blocks done, ${d.due} due`}
        >
          <span className="wd">{formatDate(d.date, { weekday: "short" })}</span>
          <span className="dn">{Number(d.date.slice(8))}</span>
          <span className="dots">
            {d.main ? <i className={`dot ${d.main.completed ? "done" : ""}`} aria-hidden="true" /> : null}
            {d.blocks.planned > 0 ? (
              <span className="n">
                {d.blocks.done}/{d.blocks.planned}
              </span>
            ) : null}
            {d.due > 0 ? <span className="n due">{d.due} due</span> : null}
          </span>
        </Tile>
      ))}
    </div>
  );
}

// ---- Main Commitment --------------------------------------------------------------

function MainCommitment({ plan }: { plan: PlanDayDto }) {
  const setMain = useSetMain();
  const action = useMainAction();
  const [mode, setMode] = useState<"task" | "text">(plan.openTasks.length > 0 ? "task" : "text");
  const [taskId, setTaskId] = useState(plan.openTasks[0]?.id ?? "");
  const [text, setText] = useState("");
  const dp = plan.dayPlan;
  const hasMain = Boolean(dp && (dp.mainTaskId || dp.mainText));
  const reason = mode === "task" ? (taskId ? null : "Pick a task first – or write a line instead.") : text.trim() === "" ? "Write one line first." : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (mode === "task" && taskId) setMain.mutate({ date: plan.date, main: { taskId } });
    if (mode === "text" && text.trim()) setMain.mutate({ date: plan.date, main: { text: text.trim() } }, { onSuccess: () => setText("") });
  };

  return (
    <>
      <div className="section">
        <span>Main Commitment</span>
      </div>
      <Card level={hasMain && dp && !dp.completedAt ? "hero" : "default"}>
        {hasMain && dp ? (
          <>
            <Row
              kind="action"
              trailing={
                <>
                  {dp.completedAt ? (
                    <Button size="dense" onClick={() => action.mutate({ date: plan.date, action: "reopen" })}>
                      Reopen
                    </Button>
                  ) : (
                    <Button size="dense" onClick={() => action.mutate({ date: plan.date, action: "complete" })}>
                      Done
                    </Button>
                  )}
                  <Button size="dense" variant="ghost" onClick={() => action.mutate({ date: plan.date, action: "clear" })}>
                    Clear
                  </Button>
                </>
              }
            >
              <div className={`card-title ${dp.completedAt ? "done" : ""}`}>{dp.title}</div>
              <div className="row-meta">
                {dp.mainTask ? `Task${dp.mainTask.projectId ? " · in a project" : ""}` : "Free text"}
                {dp.completedAt ? " · done" : " · one per day"}
              </div>
            </Row>
            {action.isError ? <Banner tone="warn">{describeError(action.error)}</Banner> : null}
          </>
        ) : (
          <form onSubmit={submit} className="stack">
            <p className="muted body" style={{ margin: 0 }}>
              One thing that matters most today – a task you already have, or one line.
            </p>
            <SegmentedControl
              label="Commitment type"
              value={mode}
              onChange={setMode}
              options={[
                { value: "task", label: "Pick a task" },
                { value: "text", label: "Write a line" },
              ]}
            />
            {mode === "task" ? (
              plan.openTasks.length === 0 ? (
                <p className="muted body" style={{ margin: 0 }}>
                  No open tasks. Add a task below or write a Main Commitment.
                </p>
              ) : (
                <SelectField className="select" value={taskId} onChange={(e) => setTaskId(e.target.value)} aria-label="Task">
                  {plan.openTasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </SelectField>
              )
            ) : (
              <InputField className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="One thing I want to move forward today" aria-label="Commitment" />
            )}
            {setMain.isError ? <Banner tone="warn">{describeError(setMain.error)}</Banner> : null}
            <Actions>
              <Button type="submit" variant="primary" disabled={setMain.isPending} disabledReason={reason}>
                Set as today's commitment
              </Button>
            </Actions>
          </form>
        )}
      </Card>
    </>
  );
}

// ---- Blocks -----------------------------------------------------------------------

/** Routine days: bring another day's blocks over as planned blocks. The server leaves out skipped ones and exact duplicates. */
function CopyDay({ date, onClose }: { date: string; onClose: () => void }) {
  const [from, setFrom] = useState(addDays(date, -1));
  const source = usePlan(from);
  const copy = useCopyBlocks();
  const candidates = (source.data?.blocks ?? []).filter((b) => b.status !== "skipped");
  const sameDay = from === date;
  const reason = sameDay ? "That is this day." : source.isPending ? "Looking…" : candidates.length === 0 ? "No blocks on that day." : null;
  return (
    <Card level="quiet" data-testid="copy-day">
      <FlexRow className="row wrap">
        <label className="row muted body" style={{ gap: "var(--sp-8)" }}>
          Copy blocks from
          <input type="date" className="input input-date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} aria-label="Copy blocks from" />
        </label>
        <Button size="dense" variant="ghost" onClick={() => setFrom(addDays(date, -1))}>
          Yesterday
        </Button>
        <Button size="dense" variant="ghost" onClick={() => setFrom(addDays(date, -7))}>
          Same weekday last week
        </Button>
      </FlexRow>
      <p className="muted body" style={{ margin: "var(--sp-8) 0" }}>
        {reason ?? candidates.map((b) => `${formatMinute(b.startMinute)} ${b.title}`).join(" · ")}
      </p>
      {copy.isSuccess ? <Banner tone="info">{copy.data.created.length === 0 ? "Nothing new – these blocks are already on this day." : `Copied ${copy.data.created.length} block${copy.data.created.length === 1 ? "" : "s"} as planned.`}</Banner> : null}
      {copy.isError ? <Banner tone="warn">{describeError(copy.error)}</Banner> : null}
      <Actions align="start">
        <Button size="dense" disabled={copy.isPending} disabledReason={reason} onClick={() => copy.mutate({ from, to: date })}>
          Copy {candidates.length} block{candidates.length === 1 ? "" : "s"} to this day
        </Button>
        <Button size="dense" variant="ghost" onClick={onClose}>
          Close
        </Button>
      </Actions>
      <p className="muted" style={{ margin: "var(--sp-8) 0 0" }}>
        Skipped blocks and blocks already on this day are left out. Copies start as planned; links to tasks stay only while the task is open.
      </p>
    </Card>
  );
}

function Blocks({ plan }: { plan: PlanDayDto }) {
  const create = useCreateBlock();
  const update = useUpdateBlock();
  const remove = useDeleteBlock();
  const habits = useHabits();
  const [params] = useSearchParams();
  const highlightTask = params.get("task");
  // A habit page, a task or a note can land here with the form pre-filled and open.
  const prefillHabit = params.get("habit") ?? "";
  const prefillTask = params.get("task") ?? "";
  const openedByUrl = Boolean(prefillHabit) || params.get("open") === "1";
  const [open, setOpen] = useState(openedByUrl);
  const [copyOpen, setCopyOpen] = useState(false);
  const formRef = useRef<HTMLDivElement>(null);
  // Arriving from a task, note or habit: bring the pre-filled form into view (it sits below the task list).
  useEffect(() => {
    if (openedByUrl)
      formRef.current?.scrollIntoView?.({
        block: "center",
        behavior: "smooth",
      });
  }, [openedByUrl]);
  const [time, setTime] = useState("09:00");
  const [duration, setDuration] = useState(30);
  const [title, setTitle] = useState((params.get("title") ?? "").slice(0, 120));
  const [note, setNote] = useState("");
  const [taskId, setTaskId] = useState(plan.openTasks.some((t) => t.id === prefillTask) ? prefillTask : "");
  const [habitId, setHabitId] = useState(prefillHabit);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const startMinute = timeToMinute(time);
    if (startMinute === null || !title.trim()) return;
    create.mutate(
      {
        localDate: plan.date,
        startMinute,
        durationMin: duration,
        title: title.trim(),
        taskId: taskId || null,
        habitId: habitId || null,
        note: note.trim() || null,
      },
      {
        onSuccess: () => {
          setTitle("");
          setNote("");
          setTaskId("");
          setHabitId("");
          setOpen(false);
        },
      },
    );
  };

  const pendingStart = timeToMinute(time);
  const overlapping = pendingStart === null ? [] : plan.blocks.filter((b) => b.status !== "skipped" && blocksOverlap({ startMinute: pendingStart, durationMin: duration }, b));
  const addReason = pendingStart === null ? "Pick a start time." : title.trim() === "" ? "Give the block a title." : null;

  return (
    <>
      <div className="section">
        <span>Blocks</span>
        <span>
          <span>{plan.blocks.length === 0 ? "" : `${plan.blocks.filter((b) => b.status === "done").length} of ${plan.blocks.length} done`}</span>
          <Button size="dense" variant={open ? "ghost" : "secondary"} onClick={() => setOpen((v) => !v)}>
            {open ? "Close" : "+ Add block"}
          </Button>
        </span>
      </div>
      {plan.blocks.length === 0 && !open ? (
        <EmptyState title="No blocks planned" action={{ label: "Add the first block", onClick: () => setOpen(true) }} actionVariant="secondary">
          Blocks give a habit or a task a time and a place. A block records nothing by itself.
        </EmptyState>
      ) : (
        <ol className="timeline">
          {plan.blocks.map((b) => (
            <BlockRow
              key={b.id}
              block={b}
              highlight={Boolean(highlightTask && b.taskId === highlightTask)}
              onStatus={(status) => update.mutate({ id: b.id, patch: { status } })}
              onEdit={(patch) => update.mutate({ id: b.id, patch })}
              onDelete={() => {
                if (window.confirm(`Delete the block “${b.title}”? Marking it skipped keeps it in the record.`)) remove.mutate(b.id);
              }}
            />
          ))}
        </ol>
      )}
      {open ? (
        <div ref={formRef}>
          <Card>
            <form onSubmit={submit}>
              <div className="grid2">
                <Field label="Start" htmlFor="blk-time">
                  <InputField id="blk-time" className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
                </Field>
                <Field label="Duration" htmlFor="blk-dur">
                  <SelectField id="blk-dur" className="select" value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
                    {DURATIONS.map((d) => (
                      <option key={d} value={d}>
                        {d} min
                      </option>
                    ))}
                  </SelectField>
                </Field>
              </div>
              <Field label="Title" htmlFor="blk-title">
                <InputField id="blk-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Writing" />
              </Field>
              <Field label="Note (optional)" htmlFor="blk-note" hint="Shown with the block on Today – a cue, a place, a first step.">
                <InputField id="blk-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="coffee, laptop closed" maxLength={1000} />
              </Field>
              <div className="grid2">
                <Field label="Linked task (optional)" htmlFor="blk-task">
                  <SelectField id="blk-task" className="select" value={taskId} onChange={(e) => setTaskId(e.target.value)}>
                    <option value="">—</option>
                    {plan.openTasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </SelectField>
                </Field>
                <Field label="Linked habit (optional)" htmlFor="blk-habit">
                  <SelectField id="blk-habit" className="select" value={habitId} onChange={(e) => setHabitId(e.target.value)}>
                    <option value="">—</option>
                    {(habits.data ?? []).map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </SelectField>
                </Field>
              </div>
              {overlapping.length > 0 ? <Banner tone="warn">Overlaps with {overlapping.map((b) => `“${b.title}”`).join(", ")}. Allowed, but worth a look.</Banner> : null}
              {create.isError ? <Banner tone="danger">{describeError(create.error)}</Banner> : null}
              <Actions>
                <Button variant="ghost" title="Bring another day's blocks over as planned blocks" onClick={() => setCopyOpen((v) => !v)}>
                  {copyOpen ? "Hide copy" : "Copy day…"}
                </Button>
                <Button variant="ghost" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={create.isPending} disabledReason={addReason}>
                  Add block
                </Button>
              </Actions>
            </form>
          </Card>
          {copyOpen ? <CopyDay date={plan.date} onClose={() => setCopyOpen(false)} /> : null}
        </div>
      ) : null}
      {update.isError ? <Banner tone="warn">{describeError(update.error)}</Banner> : null}
    </>
  );
}

const STATUS_TONE: Record<BlockDto["status"], "neutral" | "active" | "met"> = { planned: "neutral", started: "active", done: "met", skipped: "neutral" };

function BlockRow({
  block,
  highlight,
  onStatus,
  onEdit,
  onDelete,
}: {
  block: BlockDto;
  highlight: boolean;
  onStatus: (s: BlockDto["status"]) => void;
  onEdit: (patch: { startMinute: number; durationMin: number; title: string }) => void;
  onDelete: () => void;
}) {
  const done = block.status === "done" || block.status === "skipped";
  const [editing, setEditing] = useState(false);
  const [time, setTime] = useState(formatMinute(block.startMinute));
  const [duration, setDuration] = useState(block.durationMin);
  const [title, setTitle] = useState(block.title);
  const durations = DURATIONS.includes(duration) ? DURATIONS : [...DURATIONS, duration].sort((a, b) => a - b);
  const saveEdit = (e: FormEvent) => {
    e.preventDefault();
    const startMinute = timeToMinute(time);
    if (startMinute === null || !title.trim()) return;
    onEdit({ startMinute, durationMin: duration, title: title.trim() });
    setEditing(false);
  };
  return (
    <li className={`glass plan-block ${block.status} ${highlight ? "highlight" : ""}`}>
      <div className="when">{rangeText(block.startMinute, block.durationMin)}</div>
      <div className="body">
        <FlexRow className="row-between">
          <span className="title">{block.title}</span>
          <Badge tone={STATUS_TONE[block.status]}>{block.status}</Badge>
        </FlexRow>
        <FlexRow className="row wrap muted body">
          {block.task ? <span>task: {block.task.title}</span> : null}
          {block.habit ? (
            <Link to={`/habits/${block.habit.id}`} className="link title-link">
              rule: {block.habit.name}
            </Link>
          ) : null}
          {block.note ? <span>· {block.note}</span> : null}
        </FlexRow>
        {editing ? (
          <form className="row wrap" style={{ marginTop: "var(--sp-8)" }} onSubmit={saveEdit} aria-label={`Edit block ${block.title}`}>
            <input type="time" className="input input-sm" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Start" />
            <SelectField className="select input-sm" value={duration} onChange={(e) => setDuration(Number(e.target.value))} aria-label="Duration">
              {durations.map((d) => (
                <option key={d} value={d}>
                  {d} min
                </option>
              ))}
            </SelectField>
            <input className="input input-fill" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Title" />
            <Button size="dense" variant="primary" type="submit" disabledReason={timeToMinute(time) === null ? "Pick a start time." : title.trim() === "" ? "Give the block a title." : null}>
              Save
            </Button>
            <Button size="dense" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </form>
        ) : (
          <FlexRow className="row wrap" style={{ marginTop: "var(--sp-8)" }}>
            {block.status === "planned" ? (
              <Button size="dense" onClick={() => onStatus("started")}>
                Start
              </Button>
            ) : null}
            {!done ? (
              <>
                <Button size="dense" variant={block.status === "started" ? "secondary" : "ghost"} onClick={() => onStatus("done")}>
                  Done
                </Button>
                <Button size="dense" variant="ghost" onClick={() => onStatus("skipped")}>
                  Skip
                </Button>
              </>
            ) : (
              <Button size="dense" variant="ghost" onClick={() => onStatus("planned")}>
                Reopen
              </Button>
            )}
            <OverflowMenu label={`More for block: ${block.title}`}>
              {!done ? (
                <Button size="dense" variant="ghost" onClick={() => setEditing(true)}>
                  Edit
                </Button>
              ) : null}
              <Button size="dense" variant="ghost" onClick={onDelete}>
                Delete
              </Button>
            </OverflowMenu>
          </FlexRow>
        )}
      </div>
    </li>
  );
}

// ---- Projects & tasks -------------------------------------------------------------

function Projects({ plan }: { plan: PlanDayDto }) {
  const createProject = useCreateProject();
  const updateProject = useUpdateProject();
  const createTask = useCreateTask();
  const updateTask = useUpdateTask();
  const deleteTask = useDeleteTask();
  const [name, setName] = useState("");
  const [newTask, setNewTask] = useState<Record<string, string>>({});
  const groups: { project: ProjectDto | null; tasks: TaskDto[] }[] = [
    ...plan.projects.map((p) => ({
      project: p,
      tasks: plan.openTasks.filter((t) => t.projectId === p.id),
    })),
    {
      project: null,
      tasks: plan.openTasks.filter((t) => !t.projectId || !plan.projects.some((p) => p.id === t.projectId)),
    },
  ];

  const addTask = (projectId: string | null) => {
    const title = (newTask[projectId ?? "none"] ?? "").trim();
    if (!title) return;
    createTask.mutate(
      { title, projectId },
      {
        onSuccess: () => setNewTask((m) => ({ ...m, [projectId ?? "none"]: "" })),
      },
    );
  };

  return (
    <>
      <div className="section">
        <span>Projects & tasks</span>
        <span>{plan.openTasks.length} open</span>
      </div>
      {groups.map(({ project, tasks }) =>
        !project && tasks.length === 0 && plan.projects.length > 0 ? null : (
          <Card key={project?.id ?? "none"}>
            <FlexRow className="row-between">
              {project ? (
                <ProjectHeader
                  project={project}
                  onRename={(name) => updateProject.mutate({ id: project.id, patch: { name } })}
                  onArchive={() =>
                    updateProject.mutate({
                      id: project.id,
                      patch: { archived: true },
                    })
                  }
                />
              ) : (
                <h2 className="card-title">{plan.projects.length === 0 ? "Tasks" : "No project"}</h2>
              )}
            </FlexRow>
            {tasks.length === 0 ? (
              <p className="muted body">No open tasks.</p>
            ) : (
              <ul className="rows">
                {tasks.map((t) => (
                  <TaskRow
                    key={t.id}
                    task={t}
                    today={plan.today}
                    date={plan.date}
                    isMain={plan.dayPlan?.mainTaskId === t.id}
                    onUpdate={(patch) => updateTask.mutate({ id: t.id, patch })}
                    onDelete={() => {
                      if (window.confirm(`Delete the task “${t.title}”? Dropping it keeps it in the record.`)) deleteTask.mutate(t.id);
                    }}
                  />
                ))}
              </ul>
            )}
            <form
              className="row"
              style={{ marginTop: "var(--sp-12)" }}
              onSubmit={(e) => {
                e.preventDefault();
                addTask(project?.id ?? null);
              }}
            >
              <input
                className="input input-fill"
                value={newTask[project?.id ?? "none"] ?? ""}
                onChange={(e) =>
                  setNewTask((m) => ({
                    ...m,
                    [project?.id ?? "none"]: e.target.value,
                  }))
                }
                placeholder="New task"
                aria-label={`New task${project ? ` in ${project.name}` : ""}`}
              />
              <Button type="submit" disabled={createTask.isPending}>
                Add
              </Button>
            </form>
          </Card>
        ),
      )}
      {plan.doneTasks.length > 0 ? (
        <Disclosure compact className="done-list" summary={`Done ${plan.date === plan.today ? "today" : "on this day"} (${plan.doneTasks.length})`} data-testid="done-today">
          <ul className="rows">
            {plan.doneTasks.map((t) => (
              <Row
                as="li"
                key={t.id}
                kind="record"
                trailing={
                  <Button size="dense" variant="ghost" onClick={() => updateTask.mutate({ id: t.id, patch: { status: "open" } })}>
                    Reopen
                  </Button>
                }
              >
                <span className="done-text">{t.title}</span>
              </Row>
            ))}
          </ul>
        </Disclosure>
      ) : null}
      <form
        className="row"
        style={{ marginTop: "var(--sp-12)" }}
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) createProject.mutate(name.trim(), { onSuccess: () => setName("") });
        }}
      >
        <input className="input input-fill" value={name} onChange={(e) => setName(e.target.value)} placeholder="New project" aria-label="New project" />
        <Button type="submit" disabled={createProject.isPending}>
          Add project
        </Button>
      </form>
      {createTask.isError ? <Banner tone="warn">{describeError(createTask.error)}</Banner> : null}
      <p className="muted" style={{ marginTop: "var(--sp-12)" }}>
        Done and dropped tasks stay in your record and in the export; the weekly review will show them.
      </p>
    </>
  );
}

function ProjectHeader({ project, onRename, onArchive }: { project: ProjectDto; onRename: (name: string) => void; onArchive: () => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(project.name);
  if (editing) {
    return (
      <form
        className="row wrap"
        style={{ flex: 1 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onRename(name.trim());
          setEditing(false);
        }}
      >
        <input className="input input-fill" value={name} onChange={(e) => setName(e.target.value)} aria-label="Project name" />
        <Button size="dense" variant="primary" type="submit" disabledReason={name.trim() === "" ? "Give the project a name." : null}>
          Save
        </Button>
        <Button size="dense" variant="ghost" onClick={() => setEditing(false)}>
          Cancel
        </Button>
      </form>
    );
  }
  return (
    <>
      <h2 className="card-title">{project.name}</h2>
      <span className="row">
        <span className="muted">
          {project.openTasks} open · {project.doneTasks} done
        </span>
        <OverflowMenu label={`More for project: ${project.name}`}>
          <Button size="dense" variant="ghost" aria-label={`Rename project ${project.name}`} onClick={() => setEditing(true)}>
            Rename
          </Button>
          <Button size="dense" variant="ghost" onClick={onArchive}>
            Archive
          </Button>
        </OverflowMenu>
      </span>
    </>
  );
}

/** One open task: tick, due date, plan a block for it, drop; edit and delete behind the row menu. */
function TaskRow({ task: t, today, date, isMain, onUpdate, onDelete }: { task: TaskDto; today: string; date: string; isMain: boolean; onUpdate: (patch: TaskUpdate) => void; onDelete: () => void }) {
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(t.title);
  const [notes, setNotes] = useState(t.notes ?? "");
  if (editing) {
    return (
      <Row as="li" kind="action">
        <form
          className="stack"
          aria-label={`Edit task: ${t.title}`}
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim()) return;
            onUpdate({ title: title.trim(), notes: notes.trim() || null });
            setEditing(false);
          }}
        >
          <InputField className="input" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Task title" />
          <textarea className="textarea short" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes (optional)" aria-label="Task notes" />
          <Actions>
            <Button size="dense" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button size="dense" variant="primary" type="submit" disabledReason={title.trim() === "" ? "Give the task a title." : null}>
              Save
            </Button>
          </Actions>
        </form>
      </Row>
    );
  }
  return (
    <Row
      as="li"
      kind="action"
      leading={<Checkbox checked={false} onChange={() => onUpdate({ status: "done" })} aria-label={`Done: ${t.title}`} />}
      trailing={
        <>
          <TaskDue task={t} today={today} onChange={(dueDate) => onUpdate({ dueDate })} />
          <Button
            size="dense"
            variant="ghost"
            aria-label={`Plan a block for: ${t.title}`}
            onClick={() => void navigate(`/plan?date=${date}&open=1&task=${t.id}&title=${encodeURIComponent(t.title.slice(0, 120))}`)}
          >
            Plan
          </Button>
          <Button size="dense" variant="ghost" onClick={() => onUpdate({ status: "dropped" })}>
            Drop
          </Button>
          <OverflowMenu label={`More for task: ${t.title}`}>
            <Button size="dense" variant="ghost" aria-label={`Edit task: ${t.title}`} onClick={() => setEditing(true)}>
              Edit
            </Button>
            <Button size="dense" variant="ghost" onClick={onDelete}>
              Delete
            </Button>
          </OverflowMenu>
        </>
      }
    >
      <div className="row-title">{t.title}</div>
      <div className="row-meta row wrap" style={{ gap: "var(--sp-4) var(--sp-8)" }}>
        {isMain ? <Badge tone="active">main commitment</Badge> : null}
        {t.habitId ? <Badge>habit</Badge> : null}
        {t.noteId ? <Badge>from note</Badge> : null}
        {t.notes ? <span className="task-notes">{t.notes}</span> : null}
      </div>
    </Row>
  );
}

/** Compact due-date control: a label until tapped, then a date input. Overdue dates are amber. */
function TaskDue({ task, today, onChange }: { task: TaskDto; today: string; onChange: (dueDate: string | null) => void }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    const overdue = task.dueDate !== null && task.dueDate < today;
    return (
      <Button size="dense" variant="ghost" onClick={() => setOpen(true)} className={overdue ? "text-warn" : ""} aria-label={`Due date: ${task.title}`}>
        {task.dueDate ? `${overdue ? "overdue · " : "due "}${formatDate(task.dueDate, { month: "short", day: "numeric" })}` : "Due"}
      </Button>
    );
  }
  return (
    <span className="row wrap">
      <input
        type="date"
        className="input input-date"
        value={task.dueDate ?? ""}
        onChange={(e) => {
          onChange(e.target.value || null);
          setOpen(false);
        }}
        aria-label={`Due date: ${task.title}`}
      />
      {task.dueDate ? (
        <Button
          size="dense"
          variant="ghost"
          onClick={() => {
            onChange(null);
            setOpen(false);
          }}
        >
          Clear
        </Button>
      ) : null}
      <Button size="dense" variant="ghost" onClick={() => setOpen(false)}>
        Cancel
      </Button>
    </span>
  );
}

export { formatMinute };
