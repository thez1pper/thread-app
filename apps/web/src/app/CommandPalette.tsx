import { useQuery } from "@tanstack/react-query";
import { describeCommand, parseCommand, type Command, type GoTarget, type TodayItemDto } from "@thread/core";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router";
import { newClientEntryId, useCheckin, useDeleteCheckin, useToday } from "../api/habits";
import { describeError, useApi, useCreateNote, useDeleteNote, useSettings } from "../api/hooks";
import { useCreateBlock, useCreateProject, useCreateTask, useDeleteBlock, useDeleteTask, useProjects } from "../api/planner";
import { Badge, Banner, useToast } from "../design/components";
import { KIND_LABEL } from "../features/habits/format";
import { closePalette, usePaletteOpen } from "./palette-store";

interface SearchResult {
  notes: Array<{ id: string; snippet: string; dayDate: string | null }>;
  tasks: Array<{ id: string; title: string; status: string }>;
  habits: Array<{ id: string; name: string; kind: "build" | "reduce" | "quit" }>;
  projects: Array<{ id: string; name: string }>;
}

interface Item {
  id: string;
  label: string;
  hint?: string;
  kind: "action" | "go" | "habit" | "note" | "task" | "project";
  run: () => void | Promise<void>;
}

const GO: Array<{ target: GoTarget; label: string; to: string }> = [
  { target: "today", label: "Today", to: "/today" },
  { target: "habits", label: "Habits", to: "/habits" },
  { target: "notebook", label: "Notebook", to: "/notebook" },
  { target: "plan", label: "Plan", to: "/plan" },
  { target: "review", label: "Weekly review", to: "/review" },
  { target: "settings", label: "Settings", to: "/settings" },
];

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

/**
 * ⌘K / Ctrl+K (Phase C1): search, navigation and actions in one place. The grammar lives in core and only ever sees
 * the server's planning date. Private habits appear by their label – the palette never has their names.
 */
export function CommandPalette() {
  const open = usePaletteOpen();
  if (!open) return null;
  return <PaletteDialog />;
}

function PaletteDialog() {
  const navigate = useNavigate();
  const toast = useToast();
  const api = useApi();
  const today = useToday();
  const settings = useSettings();
  const projects = useProjects();
  const createTask = useCreateTask();
  const deleteTask = useDeleteTask();
  const createBlock = useCreateBlock();
  const deleteBlock = useDeleteBlock();
  const createNote = useCreateNote();
  const deleteNote = useDeleteNote();
  const createProject = useCreateProject();
  const checkin = useCheckin();
  const removeCheckin = useDeleteCheckin();
  const [input, setInput] = useState("");
  const [selected, setSelected] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const ctx = useMemo(() => ({ today: today.data?.date ?? "", weekStart: settings.data?.weekStart ?? 1 }), [today.data?.date, settings.data?.weekStart]);
  const command: Command = useMemo(() => parseCommand(input, ctx), [input, ctx]);
  const searchQuery = command.kind === "search" ? command.query.trim() : "";
  const debounced = useDebounced(searchQuery, 250);
  const results = useQuery({
    queryKey: ["palette-search", debounced],
    queryFn: async () => (await api<SearchResult>(`/api/search?q=${encodeURIComponent(debounced)}`)).data,
    enabled: debounced.length >= 2,
  });

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const go = (to: string) => {
    closePalette();
    void navigate(to);
  };

  const findProjectId = async (name: string | null): Promise<string | null> => {
    if (!name) return null;
    const existing = (projects.data ?? []).find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (existing) return existing.id;
    const created = await createProject.mutateAsync(name);
    return created.id;
  };

  const runCommand = async () => {
    setError(null);
    try {
      if (command.kind === "go") {
        go(GO.find((g) => g.target === command.target)!.to);
        return;
      }
      if (command.kind === "task") {
        if (!command.title) return;
        const projectId = await findProjectId(command.projectName);
        const task = await createTask.mutateAsync({ title: command.title.slice(0, 200), projectId, dueDate: command.dueDate ?? undefined });
        let blockId: string | null = null;
        if (command.startMinute !== null) {
          const block = await createBlock.mutateAsync({ localDate: command.dueDate ?? ctx.today, startMinute: command.startMinute, durationMin: 30, title: command.title.slice(0, 120), taskId: task.id, habitId: null, note: null });
          blockId = block.id;
        }
        closePalette();
        toast.show({
          message: blockId ? "Task and block added." : "Task added.",
          undo: async () => {
            if (blockId) await deleteBlock.mutateAsync(blockId);
            await deleteTask.mutateAsync(task.id);
          },
        });
        return;
      }
      if (command.kind === "block") {
        const block = await createBlock.mutateAsync({ localDate: command.date, startMinute: command.startMinute, durationMin: command.durationMin, title: command.title.slice(0, 120), taskId: null, habitId: null, note: null });
        closePalette();
        toast.show({ message: "Block added.", undo: () => deleteBlock.mutateAsync(block.id).then(() => undefined) });
        return;
      }
      if (command.kind === "note") {
        const note = await createNote.mutateAsync({ id: crypto.randomUUID(), body: command.body });
        closePalette();
        void navigate(`/notebook/${note.id}`);
        toast.show({ message: "Note created.", undo: () => deleteNote.mutateAsync(note.id).then(() => void navigate("/notebook")) });
        return;
      }
    } catch (e) {
      setError(describeError(e));
    }
  };

  /** One-tap check-ins for quit and boolean build habits; everything else opens the habit page. */
  const checkInItem = (item: TodayItemDto): Item => {
    const h = item.habit;
    const simple = h.kind === "quit" ? ("quit_kept" as const) : h.kind === "build" && h.rule?.kind === "build" && h.rule.measure.type === "boolean" ? ("build_done" as const) : null;
    const already = h.current?.state !== "pending";
    return {
      id: `habit-${h.id}`,
      label: h.name,
      hint: already ? "already checked in · open" : simple === "quit_kept" ? "kept my rule" : simple === "build_done" ? "done today" : "open to check in",
      kind: "habit",
      run: async () => {
        if (!simple || already) {
          go(`/habits/${h.id}`);
          return;
        }
        const res = await checkin.mutateAsync({ clientEntryId: newClientEntryId(), habitId: h.id, entryType: simple, localDate: h.today, value: null });
        closePalette();
        toast.show({ message: "Checked in.", undo: () => removeCheckin.mutateAsync({ id: res.checkin.id, reason: "undo" }).then(() => undefined) });
      },
    };
  };

  const items: Item[] = useMemo(() => {
    const list: Item[] = [];
    const q = input.trim().toLowerCase();
    if (command.kind === "checkin") {
      const pool = (today.data?.items ?? []).filter((i) => !command.query || i.habit.name.toLowerCase().includes(command.query.toLowerCase()));
      for (const i of pool) list.push(checkInItem(i));
      if (pool.length === 0) list.push({ id: "none", label: "No habit due today matches", kind: "action", run: () => undefined });
      return list;
    }
    if (command.kind !== "search") {
      list.push({ id: "cmd", label: describeCommand(command), kind: "action", run: runCommand });
      return list;
    }
    for (const g of GO) if (!q || g.label.toLowerCase().includes(q)) list.push({ id: `go-${g.target}`, label: g.label, kind: "go", hint: "go to", run: () => go(g.to) });
    const r = results.data;
    if (r && debounced === q && q.length >= 2) {
      for (const h of r.habits) list.push({ id: `h-${h.id}`, label: h.name, hint: KIND_LABEL[h.kind], kind: "habit", run: () => go(`/habits/${h.id}`) });
      for (const n of r.notes) list.push({ id: `n-${n.id}`, label: n.snippet || "Untitled note", hint: n.dayDate ? `journal · ${n.dayDate}` : "note", kind: "note", run: () => go(`/notebook/${n.id}`) });
      for (const t of r.tasks) list.push({ id: `t-${t.id}`, label: t.title, hint: `task · ${t.status}`, kind: "task", run: () => go(`/plan?task=${t.id}`) });
      for (const p of r.projects) list.push({ id: `p-${p.id}`, label: p.name, hint: "project", kind: "project", run: () => go("/plan") });
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input, command, today.data, results.data, debounced]);

  const onInput = (value: string) => {
    setInput(value);
    setSelected(0);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closePalette();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelected((s) => Math.min(items.length - 1, s + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelected((s) => Math.max(0, s - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const item = items[selected];
      if (item) void item.run();
    }
  };

  const busy = createTask.isPending || createBlock.isPending || createNote.isPending || checkin.isPending || createProject.isPending;

  return (
    <div className="sheet-backdrop palette-backdrop" onClick={closePalette} role="presentation">
      <div className="glass sheet palette" role="dialog" aria-modal="true" aria-label="Command palette" onClick={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          className="input palette-input"
          value={input}
          onChange={(e) => onInput(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Search, or type: task …, check in …, block 9-11 …, note …"
          aria-label="Search or type a command"
          aria-controls="palette-results"
          aria-activedescendant={items[selected] ? `palette-item-${items[selected].id}` : undefined}
          autoComplete="off"
          spellCheck={false}
        />
        <div className="palette-hint muted">{busy ? "Working…" : describeCommand(command)}</div>
        {error ? <Banner tone="warn">{error}</Banner> : null}
        <ul id="palette-results" className="palette-list" role="listbox" aria-label="Results">
          {items.map((item, i) => (
            <li
              key={item.id}
              id={`palette-item-${item.id}`}
              role="option"
              aria-selected={i === selected}
              className={`palette-item${i === selected ? " selected" : ""}`}
              onMouseEnter={() => setSelected(i)}
              onMouseDown={(e) => e.preventDefault()} // the input keeps focus and the keyboard keeps working
              onClick={() => void item.run()}
            >
              <span className="palette-label">{item.label}</span>
              {item.hint ? <Badge>{item.hint}</Badge> : null}
            </li>
          ))}
          {items.length === 0 && searchQuery.length >= 2 && results.isFetched ? (
            <li className="muted body" style={{ padding: "var(--sp-8) 0" }}>
              Nothing found for “{searchQuery}”.
            </li>
          ) : null}
        </ul>
        <div className="palette-foot muted">↑↓ choose · Enter run · Esc close</div>
      </div>
    </div>
  );
}
