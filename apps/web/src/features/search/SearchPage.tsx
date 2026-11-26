import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { describeError, useApi } from "../../api/hooks";
import { Badge, Banner, Button, Card, EmptyState, PageHead } from "../../design/components";
import { KIND_LABEL, KIND_TONE } from "../habits/format";

interface SearchResult {
  query: string;
  notes: Array<{ id: string; snippet: string; updatedAt: string; dayDate: string | null }>;
  tasks: Array<{ id: string; title: string; status: string; projectId: string | null }>;
  habits: Array<{ id: string; name: string; kind: "build" | "reduce" | "quit"; masked: boolean; archived: boolean }>;
  projects: Array<{ id: string; name: string }>;
}

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const [draft, setDraft] = useState(q);
  const api = useApi();
  const results = useQuery({
    queryKey: ["search", q],
    queryFn: async () => (await api<SearchResult>(`/api/search?q=${encodeURIComponent(q)}`)).data,
    enabled: q.trim().length >= 2,
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (draft.trim().length >= 2) setParams({ q: draft.trim() });
  };
  const r = results.data;
  const total = r ? r.notes.length + r.tasks.length + r.habits.length + r.projects.length : 0;

  return (
    <>
      <PageHead title="Search" sub="Notes, tasks, habits and projects. Private habits match only their discreet label." />
      <form onSubmit={submit} className="row" role="search">
        <input className="input" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="At least two characters…" aria-label="Search" autoFocus />
        <Button type="submit" variant="primary" disabled={draft.trim().length < 2}>
          Search
        </Button>
      </form>
      {results.isError ? <Banner tone="danger">{describeError(results.error)}</Banner> : null}
      {q && r ? (
        total === 0 ? (
          <EmptyState title={`Nothing found for “${q}”`} />
        ) : (
          <>
            {r.habits.length > 0 ? (
              <>
                <div className="section">
                  <span>Habits</span>
                  <span>{r.habits.length}</span>
                </div>
                {r.habits.map((h) => (
                  <Link key={h.id} to={`/habits/${h.id}`} className="glass card card-link">
                    <div className="row-between">
                      <span className="card-title">{h.name}</span>
                      <span className="row">
                        {h.archived ? <Badge>Archived</Badge> : null}
                        {h.masked ? <Badge>Private</Badge> : null}
                        <Badge tone={KIND_TONE[h.kind]}>{KIND_LABEL[h.kind]}</Badge>
                      </span>
                    </div>
                  </Link>
                ))}
              </>
            ) : null}
            {r.notes.length > 0 ? (
              <>
                <div className="section">
                  <span>Notes</span>
                  <span>{r.notes.length}</span>
                </div>
                {r.notes.map((n) => (
                  <Link key={n.id} to={`/notebook/${n.id}`} className="glass card card-link">
                    <div className="muted">{n.dayDate ? `Journal · ${n.dayDate}` : new Date(n.updatedAt).toLocaleDateString("en")}</div>
                    <div>{n.snippet}</div>
                  </Link>
                ))}
              </>
            ) : null}
            {r.tasks.length > 0 ? (
              <>
                <div className="section">
                  <span>Tasks</span>
                  <span>{r.tasks.length}</span>
                </div>
                <Card>
                  <ul className="tasks">
                    {r.tasks.map((t) => (
                      <li key={t.id} className="task-row">
                        <Link to={`/plan?task=${t.id}`} className="link">
                          {t.title}
                        </Link>
                        <Badge>{t.status}</Badge>
                      </li>
                    ))}
                  </ul>
                </Card>
              </>
            ) : null}
            {r.projects.length > 0 ? (
              <>
                <div className="section">
                  <span>Projects</span>
                  <span>{r.projects.length}</span>
                </div>
                <Card>
                  <ul className="tasks">
                    {r.projects.map((p) => (
                      <li key={p.id} className="task-row">
                        <Link to="/plan" className="link">
                          {p.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Card>
              </>
            ) : null}
          </>
        )
      ) : null}
    </>
  );
}
