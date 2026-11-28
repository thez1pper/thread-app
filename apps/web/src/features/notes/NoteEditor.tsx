import type { Note } from "@thread/core";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ApiRequestError } from "../../api/client";
import { useHabits } from "../../api/habits";
import { describeError, queryKeys, useDeleteNote, useNote, useSaveNote } from "../../api/hooks";
import { useCreateTask, useNoteConflicts, useNoteMeta, useResolveConflict } from "../../api/planner";
import { clearSyncFailure, markDirty, reportSyncFailure } from "../../api/sync";
import { Badge, Banner, Button, ButtonLink, Card, Menu, Row, FlexRow, TextAreaField, SelectField } from "../../design/components";
import { formatDate } from "../habits/format";
import { noteTitle } from "./NotebookPage";

const AUTOSAVE_MS = 800;

/**
 * Autosaving editor with optimistic concurrency. The draft lives in memory only: a failed save keeps it,
 * a stale save surfaces as a conflict with both versions available, and leaving the page warns while unsaved.
 */
export function NoteEditor({ id }: { id: string }) {
  const note = useNote(id);
  const save = useSaveNote();
  const remove = useDeleteNote();
  const qc = useQueryClient();
  const navigate = useNavigate();

  // null = untouched since load; otherwise the user's current text.
  const [draft, setDraft] = useState<string | null>(null);
  // Revision the next save is based on; falls back to the loaded record until the first save.
  const [savedRevision, setSavedRevision] = useState<number | null>(null);
  const [conflict, setConflict] = useState<Note | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<string>("");
  const syncKey = `note:${id}`;

  const serverBody = note.data?.body ?? "";
  const text = draft ?? serverBody;
  const baseRevision = savedRevision ?? note.data?.revision ?? null;
  const unsaved = draft !== null && draft !== serverBody;

  useEffect(() => {
    latest.current = text;
  }, [text]);

  // Refreshing or closing would lose the in-memory draft.
  useEffect(() => {
    if (!unsaved) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [unsaved]);

  // Signing out asks first while text is still only here.
  useEffect(() => {
    markDirty(syncKey, unsaved);
  }, [syncKey, unsaved]);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
      clearSyncFailure(syncKey);
      markDirty(syncKey, false);
    };
  }, [syncKey]);

  const persist = (body: string) => {
    if (baseRevision === null || conflict) return;
    save.mutate(
      { id, body, ifMatch: baseRevision },
      {
        onSuccess: (saved) => {
          setSavedRevision(saved.revision);
          setFailure(null);
          clearSyncFailure(syncKey);
          if (latest.current === saved.body) setDraft(null);
        },
        onError: (err) => {
          if (err instanceof ApiRequestError && err.status === 409) {
            const current = (err.body as { current?: Note } | null)?.current ?? null;
            setConflict(current);
            reportSyncFailure(syncKey, { kind: "conflict", message: "Note changed on another device" });
          } else {
            const msg = describeError(err);
            setFailure(msg);
            reportSyncFailure(syncKey, { kind: "not-synced", message: `${msg} – your text is kept in memory` });
          }
        },
      },
    );
  };

  const onChange = (value: string) => {
    setDraft(value);
    latest.current = value;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => persist(value), AUTOSAVE_MS);
  };

  const copyDraft = async () => {
    try {
      await navigator.clipboard.writeText(latest.current);
    } catch {
      /* clipboard may be unavailable; the text stays on screen */
    }
  };

  const loadTheirs = () => {
    if (conflict) qc.setQueryData(queryKeys.note(id), conflict);
    setSavedRevision(conflict?.revision ?? null);
    setConflict(null);
    setDraft(null);
    clearSyncFailure(syncKey);
    void note.refetch();
  };

  const keepMine = () => {
    if (!conflict) return;
    const mine = latest.current;
    const base = conflict.revision;
    setSavedRevision(base);
    setConflict(null);
    clearSyncFailure(syncKey);
    save.mutate(
      { id, body: mine, ifMatch: base },
      {
        onSuccess: (saved) => {
          setSavedRevision(saved.revision);
          if (latest.current === saved.body) setDraft(null);
        },
        onError: (err) => setFailure(describeError(err)),
      },
    );
  };

  // No dialog: the toast offers Undo for five seconds, and the server keeps the note for a restore.
  const deleteNote = () => remove.mutate(id, { onSuccess: () => void navigate("/notebook", { replace: true }) });

  // Deleted: nothing to show while the navigation back to the list completes.
  if (remove.isSuccess) return null;
  if (note.isPending) {
    return (
      <Card>
        <div className="muted" role="status">
          Loading note…
        </div>
      </Card>
    );
  }
  if (note.isError) {
    return (
      <Card>
        <Banner tone="danger">
          {describeError(note.error)}
          <Button size="dense" onClick={() => void note.refetch()}>
            Retry
          </Button>
        </Banner>
        <ButtonLink to="/notebook" variant="ghost">
          ‹ Back to notes
        </ButtonLink>
      </Card>
    );
  }

  return (
    <div className="stack">
      <Card>
        <FlexRow className="row-between" style={{ marginBottom: "var(--sp-12)" }}>
          <ButtonLink to="/notebook" variant="ghost" size="dense">
            ‹ Notes
          </ButtonLink>
          <FlexRow className="row">
            <span className="muted" title={baseRevision !== null ? `Saved version ${baseRevision}` : undefined}>
              {save.isPending ? "Saving…" : unsaved ? "Unsaved" : "Saved"}
            </span>
            <Button size="dense" variant="ghost" onClick={deleteNote} disabled={remove.isPending}>
              Delete
            </Button>
          </FlexRow>
        </FlexRow>

        {conflict ? (
          <Banner tone="danger">
            This note changed on another device (revision {conflict.revision}). Your text is kept here and on the server as a conflict.
            <Button size="dense" onClick={loadTheirs}>
              Load theirs
            </Button>
            <Button size="dense" onClick={keepMine}>
              Keep mine
            </Button>
            <Button size="dense" onClick={() => void copyDraft()}>
              Copy my text
            </Button>
          </Banner>
        ) : failure ? (
          <Banner tone="warn">
            Not synced ({failure}). This draft is in memory only and will be lost if you close or refresh. Copy it or retry.
            <Button size="dense" onClick={() => persist(latest.current)}>
              Retry
            </Button>
            <Button size="dense" onClick={() => void copyDraft()}>
              Copy text
            </Button>
          </Banner>
        ) : null}

        <label htmlFor="note-body" className="visually-hidden">
          Note text
        </label>
        <TextAreaField
          id="note-body"
          className="textarea"
          value={text}
          onChange={(e) => onChange(e.target.value)}
          placeholder={note.data.dayDate ? "What happened today? What got in the way? One thing for tomorrow." : "Write…"}
          spellCheck
        />
      </Card>

      <NoteLinks note={note.data} text={text} />
      <ConflictList noteId={id} />
    </div>
  );
}

/** Where the note belongs, and one menu for what it can become (D66, Phase D). The editor stays dominant. */
function NoteLinks({ note, text }: { note: Note; text: string }) {
  const habits = useHabits();
  const meta = useNoteMeta();
  const createTask = useCreateTask();
  const navigate = useNavigate();
  const linkedHabit = habits.data?.find((h) => h.id === note.habitId);
  const [taskDone, setTaskDone] = useState<string | null>(null);
  const empty = text.trim() === "";
  const emptyReason = empty ? "Write something first." : null;

  return (
    <Card level="quiet">
      {note.dayDate || linkedHabit ? (
        <FlexRow className="row wrap" style={{ marginBottom: "var(--sp-4)" }}>
          {note.dayDate ? <Badge tone="private">Journal · {formatDate(note.dayDate, { month: "short", day: "numeric" })}</Badge> : null}
          {linkedHabit ? (
            <Link to={`/habits/${linkedHabit.id}`} className="link title-link">
              <Badge tone="active">belongs to habit: {linkedHabit.name}</Badge>
            </Link>
          ) : null}
        </FlexRow>
      ) : null}
      <FlexRow className="row wrap" style={{ gap: "var(--sp-12)", alignItems: "center" }}>
        {empty ? (
          <Button size="dense" disabledReason={emptyReason}>
            Turn into…
          </Button>
        ) : (
          <Menu label="Turn into…" data-testid="note-into">
            <Button variant="ghost" onClick={() => void navigate(`/habits/new?fromNote=${note.id}`)} title="A rule you can read in one sentence; the note stays linked as its source.">
              Make this a habit
            </Button>
            <Button variant="ghost" disabled={createTask.isPending} title="The first line becomes a task in Plan, linked to this note." onClick={() => createTask.mutate({ title: noteTitle(text).slice(0, 200), noteId: note.id }, { onSuccess: (t) => setTaskDone(t.title) })}>
              Add as task
            </Button>
            <Button variant="ghost" title="Give it a time: opens Plan with the block form pre-filled." onClick={() => void navigate(`/plan?open=1&title=${encodeURIComponent(noteTitle(text).slice(0, 120))}`)}>
              Plan a block
            </Button>
          </Menu>
        )}
        <label className="row wrap muted body" style={{ gap: "var(--sp-8)", margin: 0 }}>
          Belongs to
          <SelectField className="select input-fill" value={note.habitId ?? ""} onChange={(e) => meta.mutate({ noteId: note.id, patch: { habitId: e.target.value || null } })} aria-label="Belongs to habit">
            <option value="">no habit</option>
            {(habits.data ?? []).map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </SelectField>
        </label>
      </FlexRow>
      {taskDone ? (
        <Banner tone="info">
          Task “{taskDone}” added.{" "}
          <Link to="/plan" className="link">
            Open Plan
          </Link>
        </Banner>
      ) : null}
      {createTask.isError ? <Banner tone="warn">{describeError(createTask.error)}</Banner> : null}
      {meta.isError ? <Banner tone="warn">{describeError(meta.error)}</Banner> : null}
    </Card>
  );
}

/** Stored versions from stale saves. Both sides stay available until you decide. */
export function ConflictList({ noteId }: { noteId: string }) {
  const conflicts = useNoteConflicts(noteId);
  const resolve = useResolveConflict();
  if (!conflicts.data || conflicts.data.length === 0) return null;
  return (
    <Card data-testid="conflict-list">
      <h2 className="card-title">Conflicting versions ({conflicts.data.length})</h2>
      <p className="muted body">These were saved from another device over a newer version. Nothing is deleted until you choose.</p>
      <ul className="rows">
        {conflicts.data.map((c) => (
          <Row as="li" key={c.id} kind="history">
            <div className="muted">
              based on revision {c.baseRevision} · {new Date(c.createdAt).toLocaleString("en")}
            </div>
            <pre className="conflict-body">{c.body.slice(0, 600)}</pre>
            <FlexRow className="row wrap">
              <Button size="dense" variant="primary" disabled={resolve.isPending} onClick={() => resolve.mutate({ noteId, conflictId: c.id, action: "restore_conflict" })}>
                Restore this version
              </Button>
              <Button size="dense" disabled={resolve.isPending} onClick={() => resolve.mutate({ noteId, conflictId: c.id, action: "keep_current" })}>
                Keep current
              </Button>
              <Button size="dense" variant="ghost" onClick={() => void navigator.clipboard?.writeText(c.body)}>
                Copy
              </Button>
            </FlexRow>
          </Row>
        ))}
      </ul>
      {resolve.isError ? <Banner tone="warn">{describeError(resolve.error)}</Banner> : null}
    </Card>
  );
}
