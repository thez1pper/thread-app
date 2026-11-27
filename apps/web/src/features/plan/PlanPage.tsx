import {
  addDays,
  blocksOverlap,
  type BlockDto,
  type PlanDayDto,
  type ProjectDto,
  type TaskDto,
  type TaskUpdate,
} from "@thread/core";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useHabits, useToday } from "../../api/habits";
import { describeError } from "../../api/hooks";
import {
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
import {
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  Field,
  PageHead,
} from "../../design/components";
import { formatDate } from "../habits/format";
import {
  DURATIONS,
  formatMinute,
  rangeText,
  timeToMinute,
  todayLocal,
} from "./format";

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
        sub={
          formatDate(date, { weekday: "long", month: "long", day: "numeric" }) +
          (plan.data && plan.data.date === plan.data.today ? " · today" : "")
        }
        right={
          <div className="row">
            <Button
              size="sm"
              onClick={() => setDate(addDays(date, -1))}
              aria-label="Previous day"
            >
              ‹
            </Button>
            <input
              className="input input-sm"
              type="date"
              value={date}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              aria-label="Plan date"
              style={{ width: 150 }}
            />
            <Button
              size="sm"
              onClick={() => setDate(addDays(date, 1))}
              aria-label="Next day"
            >
              ›
            </Button>
          </div>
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
          <Button size="sm" onClick={() => void plan.refetch()}>
            Retry
          </Button>
        </Banner>
      ) : (
        <>
          <MainCommitment plan={plan.data} />
          {/* Decide what first (tasks), then when (blocks). */}
          <Projects plan={plan.data} />
          {/* Re-mount the block form when the URL pre-fills it (from a habit, task or note). */}
          <Blocks
            key={["task", "habit", "title", "open"]
              .map((k) => params.get(k) ?? "")
              .join("|")}
            plan={plan.data}
          />
        </>
      )}
    </>
  );
}

/** Seven days at a glance: blocks done/planned, main commitment (dot, green when done), tasks due. Tap a day to plan it. */
function WeekStrip({
  date,
  onPick,
}: {
  date: string;
  onPick: (d: string) => void;
}) {
  const week = useWeek(date);
  const w = week.data;
  if (!w) return null;
  return (
    <div className="weekstrip" role="group" aria-label="Week overview">
      {w.days.map((d) => (
        <button
          key={d.date}
          type="button"
          className={`glass weekday ${d.date === date ? "on" : ""} ${d.date === w.today ? "today" : ""}`}
          onClick={() => onPick(d.date)}
          aria-pressed={d.date === date}
          aria-label={`${formatDate(d.date, { weekday: "long", month: "short", day: "numeric" })}${d.main ? `, main: ${d.main.title}${d.main.completed ? " (done)" : ""}` : ""}, ${d.blocks.done} of ${d.blocks.planned} blocks done, ${d.due} due`}
        >
          <span className="wd">{formatDate(d.date, { weekday: "short" })}</span>
          <span className="dn">{Number(d.date.slice(8))}</span>
          <span className="dots">
            {d.main ? (
              <i
                className={`dot ${d.main.completed ? "done" : ""}`}
                aria-hidden="true"
              />
            ) : null}
            {d.blocks.planned > 0 ? (
              <span className="n">
                {d.blocks.done}/{d.blocks.planned}
              </span>
            ) : null}
            {d.due > 0 ? <span className="n due">{d.due} due</span> : null}
          </span>
        </button>
      ))}
    </div>
  );
}

// ---- Main Commitment --------------------------------------------------------------

function MainCommitment({ plan }: { plan: PlanDayDto }) {
  const setMain = useSetMain();
  const action = useMainAction();
  const [mode, setMode] = useState<"task" | "text">(
    plan.openTasks.length > 0 ? "task" : "text",
  );
  const [taskId, setTaskId] = useState(plan.openTasks[0]?.id ?? "");
  const [text, setText] = useState("");
  const dp = plan.dayPlan;
  const hasMain = Boolean(dp && (dp.mainTaskId || dp.mainText));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (mode === "task" && taskId)
      setMain.mutate({ date: plan.date, main: { taskId } });
    if (mode === "text" && text.trim())
      setMain.mutate(
        { date: plan.date, main: { text: text.trim() } },
        { onSuccess: () => setText("") },
      );
  };

  return (
    <>
      <div className="section">
        <span>Main Commitment</span>
        <span>one per day</span>
      </div>
      <Card>
        {hasMain && dp ? (
          <>
            <div className="row-between">
              <div>
                <div className={`card-title ${dp.completedAt ? "done" : ""}`}>
                  {dp.title}
                </div>
                <div className="muted">
                  {dp.mainTask
                    ? `Task${dp.mainTask.projectId ? " · in a project" : ""}`
                    : "Free text"}
                  {dp.completedAt ? " · done" : ""}
                </div>
              </div>
              <div className="row">
                {dp.completedAt ? (
                  <Button
                    size="sm"
                    onClick={() =>
                      action.mutate({ date: plan.date, action: "reopen" })
                    }
                  >
                    Reopen
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() =>
                      action.mutate({ date: plan.date, action: "complete" })
                    }
                  >
                    Done
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    action.mutate({ date: plan.date, action: "clear" })
                  }
                >
                  Clear
                </Button>
              </div>
            </div>
            {action.isError ? (
              <Banner tone="warn">{describeError(action.error)}</Banner>
            ) : null}
          </>
        ) : (
          <form onSubmit={submit} className="stack">
            <div className="seg" role="radiogroup" aria-label="Commitment type">
              <button
                type="button"
                role="radio"
                aria-checked={mode === "task"}
                className={mode === "task" ? "on" : ""}
                onClick={() => setMode("task")}
              >
                Pick a task
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={mode === "text"}
                className={mode === "text" ? "on" : ""}
                onClick={() => setMode("text")}
              >
                Write a line
              </button>
            </div>
            {mode === "task" ? (
              plan.openTasks.length === 0 ? (
                <p className="muted" style={{ margin: 0 }}>
                  No open tasks yet – add one below or write a line.
                </p>
              ) : (
                <select
                  className="select"
                  value={taskId}
                  onChange={(e) => setTaskId(e.target.value)}
                  aria-label="Task"
                >
                  {plan.openTasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              )
            ) : (
              <input
                className="input"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="The one thing that makes today a success"
                aria-label="Commitment"
              />
            )}
            {setMain.isError ? (
              <Banner tone="warn">{describeError(setMain.error)}</Banner>
            ) : null}
            <div className="row">
              <Button
                type="submit"
                variant="primary"
                disabled={
                  setMain.isPending ||
                  (mode === "task" ? !taskId : text.trim() === "")
                }
              >
                Set as today's commitment
              </Button>
            </div>
          </form>
        )}
      </Card>
    </>
  );
}

// ---- Blocks -----------------------------------------------------------------------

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
  const [taskId, setTaskId] = useState(
    plan.openTasks.some((t) => t.id === prefillTask) ? prefillTask : "",
  );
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
      },
      {
        onSuccess: () => {
          setTitle("");
          setTaskId("");
          setHabitId("");
          setOpen(false);
        },
      },
    );
  };

  const pendingStart = timeToMinute(time);
  const overlapping =
    pendingStart === null
      ? []
      : plan.blocks.filter(
          (b) =>
            b.status !== "skipped" &&
            blocksOverlap(
              { startMinute: pendingStart, durationMin: duration },
              b,
            ),
        );

  return (
    <>
      <div className="section">
        <span>Blocks</span>
        <span className="row">
          <span>
            {plan.blocks.length === 0
              ? ""
              : `${plan.blocks.filter((b) => b.status === "done").length} of ${plan.blocks.length} done`}
          </span>
          <Button
            size="sm"
            variant={open ? "ghost" : undefined}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? "Close" : "+ Add block"}
          </Button>
        </span>
      </div>
      {plan.blocks.length === 0 ? (
        <EmptyState title="No blocks planned">
          Blocks give a habit or a task a time and a place. Link a block to a
          habit to see it under Today's next block.
        </EmptyState>
      ) : (
        <ol className="timeline">
          {plan.blocks.map((b) => (
            <BlockRow
              key={b.id}
              block={b}
              highlight={Boolean(highlightTask && b.taskId === highlightTask)}
              onStatus={(status) =>
                update.mutate({ id: b.id, patch: { status } })
              }
              onEdit={(patch) => update.mutate({ id: b.id, patch })}
              onDelete={() => {
                if (
                  window.confirm(
                    `Delete the block “${b.title}”? Marking it skipped keeps it in the record.`,
                  )
                )
                  remove.mutate(b.id);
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
                  <input
                    id="blk-time"
                    className="input"
                    type="time"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                  />
                </Field>
                <Field label="Duration" htmlFor="blk-dur">
                  <select
                    id="blk-dur"
                    className="select"
                    value={duration}
                    onChange={(e) => setDuration(Number(e.target.value))}
                  >
                    {DURATIONS.map((d) => (
                      <option key={d} value={d}>
                        {d} min
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label="Title" htmlFor="blk-title">
                <input
                  id="blk-title"
                  className="input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Writing"
                />
              </Field>
              <div className="grid2">
                <Field label="Linked task (optional)" htmlFor="blk-task">
                  <select
                    id="blk-task"
                    className="select"
                    value={taskId}
                    onChange={(e) => setTaskId(e.target.value)}
                  >
                    <option value="">—</option>
                    {plan.openTasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Linked habit (optional)" htmlFor="blk-habit">
                  <select
                    id="blk-habit"
                    className="select"
                    value={habitId}
                    onChange={(e) => setHabitId(e.target.value)}
                  >
                    <option value="">—</option>
                    {(habits.data ?? []).map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              {overlapping.length > 0 ? (
                <Banner tone="warn">
                  Overlaps with{" "}
                  {overlapping.map((b) => `“${b.title}”`).join(", ")}. Allowed,
                  but worth a look.
                </Banner>
              ) : null}
              {create.isError ? (
                <Banner tone="danger">{describeError(create.error)}</Banner>
              ) : null}
              <div className="row">
                <Button
                  type="submit"
                  variant="primary"
                  disabled={
                    create.isPending ||
                    pendingStart === null ||
                    title.trim() === ""
                  }
                >
                  Add block
                </Button>
                <Button variant="ghost" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          </Card>
        </div>
      ) : null}
      {update.isError ? (
        <Banner tone="warn">{describeError(update.error)}</Banner>
      ) : null}
    </>
  );
}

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
  onEdit: (patch: {
    startMinute: number;
    durationMin: number;
    title: string;
  }) => void;
  onDelete: () => void;
}) {
  const done = block.status === "done" || block.status === "skipped";
  const [editing, setEditing] = useState(false);
  const [time, setTime] = useState(formatMinute(block.startMinute));
  const [duration, setDuration] = useState(block.durationMin);
  const [title, setTitle] = useState(block.title);
  const durations = DURATIONS.includes(duration)
    ? DURATIONS
    : [...DURATIONS, duration].sort((a, b) => a - b);
  const saveEdit = (e: FormEvent) => {
    e.preventDefault();
    const startMinute = timeToMinute(time);
    if (startMinute === null || !title.trim()) return;
    onEdit({ startMinute, durationMin: duration, title: title.trim() });
    setEditing(false);
  };
  return (
    <li
      className={`glass plan-block ${block.status} ${highlight ? "highlight" : ""}`}
    >
      <div className="when">
        {rangeText(block.startMinute, block.durationMin)}
      </div>
      <div className="body">
        <div className="row-between">
          <span className="title">{block.title}</span>
          <span className={`badge status-${block.status}`}>{block.status}</span>
        </div>
        <div className="row wrap muted">
          {block.task ? <span>task: {block.task.title}</span> : null}
          {block.habit ? (
            <Link to={`/habits/${block.habit.id}`} className="link">
              habit: {block.habit.name}
            </Link>
          ) : null}
          {block.note ? <span>· {block.note}</span> : null}
        </div>
        {editing ? (
          <form
            className="row wrap"
            style={{ marginTop: 8 }}
            onSubmit={saveEdit}
            aria-label={`Edit block ${block.title}`}
          >
            <input
              type="time"
              className="input input-sm"
              style={{ width: "auto" }}
              value={time}
              onChange={(e) => setTime(e.target.value)}
              aria-label="Start"
            />
            <select
              className="select input-sm"
              style={{ width: "auto" }}
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
              aria-label="Duration"
            >
              {durations.map((d) => (
                <option key={d} value={d}>
                  {d} min
                </option>
              ))}
            </select>
            <input
              className="input input-sm"
              style={{ flex: 1, width: "auto", minWidth: 120 }}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="Title"
            />
            <Button
              size="sm"
              variant="primary"
              type="submit"
              disabled={timeToMinute(time) === null || title.trim() === ""}
            >
              Save
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </form>
        ) : (
          <div className="row wrap" style={{ marginTop: 6 }}>
            {block.status === "planned" ? (
              <Button
                size="sm"
                variant="primary"
                onClick={() => onStatus("started")}
              >
                Start
              </Button>
            ) : null}
            {!done ? (
              <>
                <Button size="sm" onClick={() => onStatus("done")}>
                  Done
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => onStatus("skipped")}
                >
                  Skip
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onStatus("planned")}
              >
                Reopen
              </Button>
            )}
            {!done ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setEditing(true)}
              >
                Edit
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" onClick={onDelete}>
              Delete
            </Button>
          </div>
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
      tasks: plan.openTasks.filter(
        (t) => !t.projectId || !plan.projects.some((p) => p.id === t.projectId),
      ),
    },
  ];

  const addTask = (projectId: string | null) => {
    const title = (newTask[projectId ?? "none"] ?? "").trim();
    if (!title) return;
    createTask.mutate(
      { title, projectId },
      {
        onSuccess: () =>
          setNewTask((m) => ({ ...m, [projectId ?? "none"]: "" })),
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
            <div className="row-between">
              {project ? (
                <ProjectHeader
                  project={project}
                  onRename={(name) =>
                    updateProject.mutate({ id: project.id, patch: { name } })
                  }
                  onArchive={() =>
                    updateProject.mutate({
                      id: project.id,
                      patch: { archived: true },
                    })
                  }
                />
              ) : (
                <h2 className="card-title">
                  {plan.projects.length === 0 ? "Tasks" : "No project"}
                </h2>
              )}
            </div>
            {tasks.length === 0 ? (
              <p className="muted">No open tasks.</p>
            ) : (
              <ul className="tasks">
                {tasks.map((t) => (
                  <TaskRow
                    key={t.id}
                    task={t}
                    today={plan.today}
                    date={plan.date}
                    onUpdate={(patch) => updateTask.mutate({ id: t.id, patch })}
                    onDelete={() => {
                      if (
                        window.confirm(
                          `Delete the task “${t.title}”? Dropping it keeps it in the record.`,
                        )
                      )
                        deleteTask.mutate(t.id);
                    }}
                  />
                ))}
              </ul>
            )}
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                addTask(project?.id ?? null);
              }}
            >
              <input
                className="input input-sm"
                style={{ flex: 1, width: "auto" }}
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
              <Button size="sm" type="submit" disabled={createTask.isPending}>
                Add
              </Button>
            </form>
          </Card>
        ),
      )}
      {plan.doneTasks.length > 0 ? (
        <Card data-testid="done-today">
          <h2 className="card-title">
            Done {plan.date === plan.today ? "today" : "on this day"}
          </h2>
          <ul className="tasks">
            {plan.doneTasks.map((t) => (
              <li key={t.id} className="task-row">
                <span className="done">{t.title}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    updateTask.mutate({ id: t.id, patch: { status: "open" } })
                  }
                >
                  Reopen
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim())
            createProject.mutate(name.trim(), { onSuccess: () => setName("") });
        }}
      >
        <input
          className="input input-sm"
          style={{ flex: 1, width: "auto" }}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New project"
          aria-label="New project"
        />
        <Button size="sm" type="submit" disabled={createProject.isPending}>
          Add project
        </Button>
      </form>
      {createTask.isError ? (
        <Banner tone="warn">{describeError(createTask.error)}</Banner>
      ) : null}
      <p className="muted" style={{ marginTop: 10 }}>
        Done and dropped tasks stay in your record and in the export; the weekly
        review will show them.
      </p>
    </>
  );
}

function ProjectHeader({
  project,
  onRename,
  onArchive,
}: {
  project: ProjectDto;
  onRename: (name: string) => void;
  onArchive: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(project.name);
  if (editing) {
    return (
      <form
        className="row"
        style={{ flex: 1 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onRename(name.trim());
          setEditing(false);
        }}
      >
        <input
          className="input input-sm"
          style={{ flex: 1, width: "auto" }}
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label="Project name"
        />
        <Button
          size="sm"
          variant="primary"
          type="submit"
          disabled={name.trim() === ""}
        >
          Save
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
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
        <Button
          size="sm"
          variant="ghost"
          aria-label={`Rename project ${project.name}`}
          onClick={() => setEditing(true)}
        >
          Rename
        </Button>
        <Button size="sm" variant="ghost" onClick={onArchive}>
          Archive
        </Button>
      </span>
    </>
  );
}

/** One open task: tick, due date, plan a block for it, inline edit of title and notes, drop, delete. */
function TaskRow({
  task: t,
  today,
  date,
  onUpdate,
  onDelete,
}: {
  task: TaskDto;
  today: string;
  date: string;
  onUpdate: (patch: TaskUpdate) => void;
  onDelete: () => void;
}) {
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(t.title);
  const [notes, setNotes] = useState(t.notes ?? "");
  if (editing) {
    return (
      <li className="task-row">
        <form
          className="stack"
          style={{ flex: 1 }}
          aria-label={`Edit task: ${t.title}`}
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim()) return;
            onUpdate({ title: title.trim(), notes: notes.trim() || null });
            setEditing(false);
          }}
        >
          <input
            className="input input-sm"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            aria-label="Task title"
          />
          <textarea
            className="textarea"
            style={{ minHeight: 56 }}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notes (optional)"
            aria-label="Task notes"
          />
          <span className="row">
            <Button
              size="sm"
              variant="primary"
              type="submit"
              disabled={title.trim() === ""}
            >
              Save
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </span>
        </form>
      </li>
    );
  }
  return (
    <li className="task-row">
      <label className="check" style={{ margin: 0, flex: 1 }}>
        <input
          type="checkbox"
          checked={false}
          onChange={() => onUpdate({ status: "done" })}
          aria-label={`Done: ${t.title}`}
        />
        <span>
          {t.title}
          {t.habitId ? <Badge>habit</Badge> : null}
          {t.noteId ? <Badge>from note</Badge> : null}
          {t.notes ? <span className="muted task-notes">{t.notes}</span> : null}
        </span>
      </label>
      <span className="row">
        <TaskDue
          task={t}
          today={today}
          onChange={(dueDate) => onUpdate({ dueDate })}
        />
        <Button
          size="sm"
          variant="ghost"
          aria-label={`Plan a block for: ${t.title}`}
          onClick={() =>
            void navigate(
              `/plan?date=${date}&open=1&task=${t.id}&title=${encodeURIComponent(t.title.slice(0, 120))}`,
            )
          }
        >
          Plan
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-label={`Edit task: ${t.title}`}
          onClick={() => setEditing(true)}
        >
          Edit
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => onUpdate({ status: "dropped" })}
        >
          Drop
        </Button>
        <Button size="sm" variant="ghost" onClick={onDelete}>
          Delete
        </Button>
      </span>
    </li>
  );
}

/** Compact due-date control: a label until tapped, then a date input. Overdue dates are tinted. */
function TaskDue({
  task,
  today,
  onChange,
}: {
  task: TaskDto;
  today: string;
  onChange: (dueDate: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  if (!open) {
    const overdue = task.dueDate !== null && task.dueDate < today;
    return (
      <Button
        size="sm"
        variant="ghost"
        onClick={() => setOpen(true)}
        style={overdue ? { color: "var(--st-missed)" } : undefined}
        aria-label={`Due date: ${task.title}`}
      >
        {task.dueDate
          ? `${overdue ? "overdue · " : "due "}${formatDate(task.dueDate, { month: "short", day: "numeric" })}`
          : "Due"}
      </Button>
    );
  }
  return (
    <span className="row">
      <input
        type="date"
        className="input input-sm"
        style={{ width: "auto" }}
        value={task.dueDate ?? ""}
        onChange={(e) => {
          onChange(e.target.value || null);
          setOpen(false);
        }}
        aria-label={`Due date: ${task.title}`}
      />
      {task.dueDate ? (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            onChange(null);
            setOpen(false);
          }}
        >
          Clear
        </Button>
      ) : null}
      <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
        Cancel
      </Button>
    </span>
  );
}

export { formatMinute };
