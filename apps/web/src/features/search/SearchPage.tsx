import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { describeError, useApi } from "../../api/hooks";
import { Badge, Banner, Button, Card, CardLink, EmptyState, PageHead, Row } from "../../design/components";
import { KIND_LABEL } from "../habits/format";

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
      <form onSubmit={submit} className="row wrap" role="search" style={{ marginBottom: "var(--sp-12)" }}>
        <input className="input input-fill" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="At least two characters…" aria-label="Search" autoFocus />
        <Button type="submit" variant="primary" disabledReason={draft.trim().length < 2 ? "Type at least two characters." : null}>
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
                  <CardLink key={h.id} to={`/habits/${h.id}`}>
                    <div className="row-between">
                      <span className="card-title">{h.name}</span>
                      <span className="row">
                        {h.archived ? <Badge>Archived</Badge> : null}
                        <Badge>{KIND_LABEL[h.kind]}</Badge>
                      </span>
                    </div>
                  </CardLink>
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
                  <CardLink key={n.id} to={`/notebook/${n.id}`}>
                    <div className="muted">{n.dayDate ? `Journal · ${n.dayDate}` : new Date(n.updatedAt).toLocaleDateString("en")}</div>
                    <div>{n.snippet}</div>
                  </CardLink>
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
                  <ul className="rows">
                    {r.tasks.map((t) => (
                      <Row as="li" key={t.id} kind="record" trailing={<Badge>{t.status}</Badge>}>
                        <Link to={`/plan?task=${t.id}`} className="link title-link">
                          {t.title}
                        </Link>
                      </Row>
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
                  <ul className="rows">
                    {r.projects.map((p) => (
                      <Row as="li" key={p.id} kind="record">
                        <Link to="/plan" className="link title-link">
                          {p.name}
                        </Link>
                      </Row>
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
