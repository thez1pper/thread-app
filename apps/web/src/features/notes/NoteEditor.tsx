import type { Note } from "@thread/core";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ApiRequestError } from "../../api/client";
import { describeError, queryKeys, useDeleteNote, useNote, useSaveNote } from "../../api/hooks";
import { clearSyncFailure, reportSyncFailure } from "../../api/sync";
import { Banner, Button, Card } from "../../design/components";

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

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
      clearSyncFailure(syncKey);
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

  const deleteNote = () => {
    if (!window.confirm("Delete this note? It stays in your export history but disappears from the notebook.")) return;
    remove.mutate(id, { onSuccess: () => void navigate("/notebook") });
  };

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
          <Button size="sm" onClick={() => void note.refetch()}>
            Retry
          </Button>
        </Banner>
        <Link to="/notebook" className="btn btn-ghost">
          ‹ Back to notes
        </Link>
      </Card>
    );
  }

  return (
    <Card>
      <div className="row-between" style={{ marginBottom: 10 }}>
        <Link to="/notebook" className="btn btn-ghost btn-sm">
          ‹ Notes
        </Link>
        <div className="row">
          <span className="muted">{save.isPending ? "Saving…" : unsaved ? "Unsaved" : `Saved · rev ${baseRevision ?? "–"}`}</span>
          <Button size="sm" variant="danger" onClick={deleteNote} disabled={remove.isPending}>
            Delete
          </Button>
        </div>
      </div>

      {conflict ? (
        <Banner tone="danger">
          This note changed on another device (revision {conflict.revision}). Your text is kept here and on the server as a conflict.
          <Button size="sm" onClick={loadTheirs}>
            Load theirs
          </Button>
          <Button size="sm" onClick={keepMine}>
            Keep mine
          </Button>
          <Button size="sm" onClick={() => void copyDraft()}>
            Copy my text
          </Button>
        </Banner>
      ) : failure ? (
        <Banner tone="warn">
          Not synced: {failure}. Your text is kept in memory – refreshing or closing this tab will lose it.
          <Button size="sm" onClick={() => persist(latest.current)}>
            Retry
          </Button>
          <Button size="sm" onClick={() => void copyDraft()}>
            Copy text
          </Button>
        </Banner>
      ) : null}

      <label htmlFor="note-body" className="visually-hidden">
        Note text
      </label>
      <textarea id="note-body" className="textarea" value={text} onChange={(e) => onChange(e.target.value)} placeholder="Write…" spellCheck />
    </Card>
  );
}
