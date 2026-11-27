import type { Note } from "@thread/core";
import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { describeError, useCreateNote, useNotes } from "../../api/hooks";
import { Banner, Button, Card, EmptyState, NavTile, PageHead, SegmentedControl } from "../../design/components";
import { NoteEditor } from "./NoteEditor";

export function noteTitle(body: string): string {
  const first = body.split("\n").find((l) => l.trim().length > 0)?.trim() ?? "";
  return first.length > 0 ? first.slice(0, 80) : "Untitled";
}

type NoteFilter = "all" | "journal" | "habit";

function when(iso: string): string {
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

export function NotebookPage() {
  const { id } = useParams<{ id: string }>();
  const notes = useNotes();
  const create = useCreateNote();
  const navigate = useNavigate();

  const newNote = () => {
    // Client-generated id makes a retried create idempotent.
    const noteId = crypto.randomUUID();
    create.mutate({ id: noteId, body: "" }, { onSuccess: (n) => void navigate(`/notebook/${n.id}`) });
  };

  const sorted = [...(notes.data ?? [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const [filter, setFilter] = useState<NoteFilter>("all");
  const visible = sorted.filter((n) => (filter === "all" ? true : filter === "journal" ? n.dayDate !== null : n.habitId !== null));
  const counts: Record<NoteFilter, number> = { all: sorted.length, journal: sorted.filter((n) => n.dayDate).length, habit: sorted.filter((n) => n.habitId).length };

  return (
    <>
      <PageHead
        title="Notebook"
        sub={`Think first – a note can become a habit, a task or a block${notes.data ? ` · ${notes.data.length} note${notes.data.length === 1 ? "" : "s"}` : ""}`}
        right={
          <Button variant="primary" onClick={newNote} disabled={create.isPending}>
            + New note
          </Button>
        }
      />
      {create.isError ? <Banner tone="warn">Couldn't create the note: {describeError(create.error)}</Banner> : null}
      {/* On phones the list and the editor alternate; on desktop both panes are visible (see app.css). */}
      <div className={`notebook ${id ? "has-selection" : ""}`}>
        <div className="note-list-pane">
          {notes.isPending ? (
            <div className="muted" role="status">
              Loading…
            </div>
          ) : notes.isError ? (
            <Banner tone="danger">
              {describeError(notes.error)}
              <Button size="dense" onClick={() => void notes.refetch()}>
                Retry
              </Button>
            </Banner>
          ) : sorted.length === 0 ? (
            <EmptyState title="Start with a note" action={{ label: "+ New note", onClick: newNote }}>
              Write what is on your mind. Link it to a habit or task when useful.
            </EmptyState>
          ) : (
            <>
              {counts.journal > 0 || counts.habit > 0 ? (
                <SegmentedControl
                  label="Filter notes"
                  dense
                  className="note-filter"
                  value={filter}
                  onChange={setFilter}
                  options={[
                    { value: "all", label: `All ${counts.all}` },
                    { value: "journal", label: `Journal ${counts.journal}` },
                    { value: "habit", label: `Habit notes ${counts.habit}` },
                  ]}
                />
              ) : null}
              {visible.length === 0 ? <p className="muted body">No notes match this filter.</p> : <NoteList notes={visible} />}
            </>
          )}
        </div>
        {id ? (
          <NoteEditor key={id} id={id} />
        ) : (
          <Card className="desktop-only" level="quiet">
            <p className="muted body" style={{ margin: 0 }}>
              Select a note or create a new one.
            </p>
          </Card>
        )}
      </div>
    </>
  );
}

function NoteList({ notes }: { notes: Note[] }) {
  return (
    <nav className="note-list" aria-label="Notes">
      {notes.map((n) => (
        <NavTile key={n.id} to={`/notebook/${n.id}`}>
          <div className="title">{n.dayDate && noteTitle(n.body) === "Untitled" ? `Journal · ${n.dayDate}` : noteTitle(n.body)}</div>
          <div className="when">
            {when(n.updatedAt)}
            {n.dayDate ? " · journal" : ""}
            {n.habitId ? " · habit" : ""}
          </div>
        </NavTile>
      ))}
    </nav>
  );
}
