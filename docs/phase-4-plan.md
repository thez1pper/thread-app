# Phase 4 – Plan: Notizbuch & Plan

Status: **zur Freigabe** (nach Abnahme von Phase 3).

## Ziel

Ein System statt drei Werkzeuge: **Eine Notiz kann eine Gewohnheit werden. Eine Gewohnheit kann einen Cue, eine Alternativhandlung und einen verknüpften Arbeitsblock haben.** Today zeigt nach den Check-ins **eine Main Commitment** und den **nächsten geplanten Block**. Notiz-Konflikte sind vollständig sichtbar und auflösbar, ein Änderungsfeed hält zwei Geräte aktuell, und ein offener Entwurf überlebt einen Verbindungsabbruch im Speicher.

Nicht in Phase 4: Wochenrückblick und Diagramme (5), Backup/Import, PWA, Kontolöschung (6).

## Datenmodell (Migrationen 0013–0016)

```
projects
  id · owner_id · name (≤120) · sort_order · created_at · updated_at · archived_at

tasks
  id · owner_id · project_id null (FK (owner_id, project_id) → projects) · title (≤200) · notes text null (≤2000)
  status ('open'|'done'|'dropped') · due_date date null · sort_order
  habit_id null (FK (owner_id, habit_id) → habits)      -- „linked task" einer Gewohnheit
  note_id null (FK (owner_id, note_id) → notes)          -- aus einer Notiz entstanden
  created_at · updated_at · completed_at null · deleted_at null

plan_blocks
  id · owner_id · local_date date · start_minute smallint (0–1439) · duration_min smallint (5–720) · title (≤120)
  task_id null · habit_id null (owner-gebundene FKs) · note text null
  status ('planned'|'started'|'done'|'skipped') · started_at · completed_at · created_at · updated_at · deleted_at
  index (owner_id, local_date, start_minute)

day_plans
  (owner_id, local_date) PK · main_task_id null (owner-gebundene FK → tasks) · main_text text null (≤200)
  completed_at null · updated_at · check: höchstens eines von main_task_id / main_text gesetzt

habits (erweitert)
  source_note_id null (FK (owner_id, source_note_id) → notes)   -- „aus Notiz entstanden"
  linked_task_id null (FK (owner_id, linked_task_id) → tasks)   -- für „Open my linked task – 5 minutes"
notes (erweitert)
  habit_id null (FK (owner_id, habit_id) → habits)              -- Notiz gehört zu einer Gewohnheit
```

Zeiten von Blöcken sind Planungs-Minuten des Tages (keine Zeitstempel), damit Zeitzonenwechsel und DST den Plan nicht verschieben. Alle Tabellen folgen dem RLS-/FK-Muster; die Meta-Tests erzwingen es.

## API

| Methode | Pfad | Zweck |
|---|---|---|
| GET/POST | `/api/projects` · PUT `/api/projects/:id` | Projekte (Archivieren statt Löschen) |
| GET | `/api/tasks?status=&projectId=` · POST `/api/tasks` · PUT `/api/tasks/:id` · DELETE `/api/tasks/:id` | Aufgaben; `PUT` mit `status` (done/open/dropped) setzt `completed_at` |
| GET | `/api/plan?date=` | Tagesplan: Blöcke des Tages, Day-Plan (Main Commitment), offene Aufgaben zum Verknüpfen |
| POST/PUT/DELETE | `/api/blocks` · `/api/blocks/:id` | Blöcke; `PUT` mit `status` (started/done/skipped) |
| PUT | `/api/plan/:date/main` | Main Commitment setzen/ersetzen (Task **oder** Freitext), `DELETE` entfernt, `POST …/complete` schließt ab |
| GET | `/api/today` | zusätzlich `mainCommitment` und `nextBlock` (laufender Block, sonst nächster nach der aktuellen Planungsminute) |
| GET | `/api/notes/:id/conflicts` · POST `/api/notes/:id/conflicts/:cid/resolve` `{ action: 'keep_current' \| 'restore_conflict' }` | gespeicherte Konfliktfassungen sichtbar machen und auflösen; „restore" schreibt die Konfliktfassung als neue Revision (die bisherige bleibt als Konflikt erhalten) |
| PUT | `/api/habits/:id` | zusätzlich `linkedTaskId`, `sourceNoteId` · POST `/api/habits` akzeptiert `sourceNoteId` |
| PUT | `/api/notes/:id` | zusätzlich `habitId` (Notiz einer Gewohnheit zuordnen) |
| GET | `/api/sync?since=<ISO>` | Änderungsfeed: je Tabelle geänderte IDs seit `since − 5 s` (Überlappung gegen Commit-Reihenfolge) + `serverTime`; Client invalidiert gezielt |

Validierung: Blöcke dürfen sich überlappen (Hinweis statt Verbot); `main_text` oder `main_task_id`; Datum ≤ heute + 365.

## `packages/core`

- `plan.ts`: `nextBlock(blocks, nowMinute)` (laufend vor geplant, sortiert nach Start), `blockEndMinute`, Überlappungsprüfung, `minuteOf(instant, tz)`.
- Schemas/DTOs für Projekte, Aufgaben, Blöcke, Day-Plan, Konflikte, Sync.

## Web

- **Notebook**: Aktion „Make this a habit" (öffnet den Wizard mit vorbelegter Aktion/Regel aus der ersten Zeile, setzt `sourceNoteId`), „Add task from note", Zuordnung „Belongs to habit"; Abschnitt **Conflicts** im Editor (beide Fassungen nebeneinander, „Keep current" / „Restore this version" / „Copy").
- **Plan**: Tagesnavigation (gestern/heute/morgen, Datum), Blöcke-Liste mit Start/Dauer/Titel, Verknüpfung zu Aufgabe oder Gewohnheit, Status-Buttons (Start/Done/Skip); Main Commitment setzen (Aufgabe wählen oder Freitext); Projekte mit Aufgaben (anlegen, erledigen, verwerfen, verschieben).
- **Today**: Karte „Main Commitment" (Text, Done, Link zur Aufgabe/zum Projekt) und Karte „Next block" (Zeit, Titel, verknüpfte Gewohnheit mit direktem Check-in-Link, Start/Done/Skip) – unter den Check-ins, wie spezifiziert.
- **Habit-Detail**: „Linked task" wählen; ResetSheet-Option „Open my linked task – 5 minutes" springt zur Aufgabe; „Source note" verlinkt.
- **Sync**: Hook `useSyncFeed()` fragt `/api/sync` bei Fokuswechsel und alle 20 s ab und invalidiert nur betroffene Queries; Shell zeigt bei fehlgeschlagenen Mutationen eine Liste mit „Retry"/„Copy".
- **Entwürfe**: bei Netzverlust bleibt der Notiz-Entwurf im Speicher (existiert), Warnung beim Verlassen (existiert); neu: dieselbe Mechanik für Aufgaben-/Block-Formulare und ein „Offline – changes are kept in memory"-Hinweis in der Shell (`navigator.onLine` + fehlgeschlagener Request).

## Tests

### core
- `nextBlock`: laufender Block gewinnt; sonst nächster Start ≥ jetzt; keiner → null; Mitternacht/DST-Tag ändern Minuten nicht.

### db / api
- Meta-Tests decken die neuen Tabellen und owner-gebundenen FKs automatisch ab; Paritätstest erweitert.
- Sicherheitsmatrix um alle neuen Routen (beide RLS-Modi); Fremd-IDs → 404 inkl. Konfliktauflösung und Sync-Feed (B sieht keine Änderungen von A).
- Day-Plan: zweites `PUT …/main` ersetzt, legt kein Duplikat an; Task **oder** Text.
- Konflikte: veralteter Edit → gespeicherte Fassung erscheint in `GET …/conflicts`; „restore" erzeugt neue Revision, verliert nichts; „keep_current" markiert `resolved_at`.
- Sync-Feed: Änderung in Sitzung A erscheint in B's `/api/sync?since=`; Überlappungsfenster liefert die Änderung auch bei Cursor knapp nach dem Commit.
- Today: `nextBlock` korrekt relativ zur Planungszeit (Test mit fester Uhr und Zeitzone), Main Commitment aus Task und aus Text.

### web
- Today rendert Main Commitment und Next block **nach** den Check-ins; Block mit Gewohnheit verlinkt zur Habit-Seite.
- Notiz → „Make this a habit" öffnet den Wizard mit vorbelegter Regel.
- Konfliktabschnitt zeigt beide Fassungen und die drei Aktionen.
- Offline-Hinweis erscheint bei fehlgeschlagenem Request und verschwindet nach erfolgreichem Retry.

## Arbeitsschritte mit Checkpoints

| # | Schritt | Checkpoint |
|---|---|---|
| 1 | `db` 0013–0016 + `core/plan.ts` + Schemas | db- und core-Tests grün |
| 2 | `api`: Projekte, Aufgaben, Blöcke, Day-Plan, Konflikte, Sync-Feed, Today-Erweiterung, Matrix | api-Tests grün |
| 3 | `web`: Plan-Seite, Today-Karten, Notebook-Aktionen, Konflikt-UI, Sync-Feed, Offline-Hinweis, Habit-Verknüpfungen | Preview: Notiz → Gewohnheit, Block mit Gewohnheit, Main Commitment auf Today, Konflikt auflösen |
| 4 | Review `phase-4-review.md` + Plan `phase-5-plan.md` | Freigabe |

## Abnahmekriterien Phase 4

1. Notiz → Gewohnheit mit sichtbarer Herkunft; Gewohnheit mit Cue (Regel), Alternativhandlung (Reset-Plan) und verknüpftem Block (Plan) – in der Preview durchspielbar.
2. Today: Check-ins zuerst, dann genau eine Main Commitment, dann der nächste Block (Test + Preview).
3. Veralteter Notiz-Edit erzeugt einen sichtbaren Konflikt; beide Fassungen bleiben erreichbar und sind auflösbar, ohne Text zu verlieren.
4. Zwei Sitzungen: Änderungen erscheinen über den Sync-Feed innerhalb von 20 s bzw. beim Fokuswechsel; Retry nach Netzfehler speichert genau einmal.
5. Sicherheitsmatrix grün in beiden Modi inklusive aller neuen Routen.
6. `npm test`, `lint`, `typecheck`, `build` grün.
