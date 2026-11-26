# Phase 4 – Review (abgeschlossen 2026-11-26)

## Ergebnis in einem Satz

Notizbuch und Plan sind ein System: eine Notiz wird zur Gewohnheit (mit sichtbarer Herkunft), eine Gewohnheit bekommt Cue, Alternativhandlung und einen verknüpften Block, Today zeigt genau eine Main Commitment und den nächsten Block – und veraltete Notiz-Edits enden als sichtbarer Konflikt mit beiden Fassungen statt als stiller Überschreiber. **361 von 361 Tests grün** (Phase 3: 260), Lint, Typecheck und Builds grün.

## Lieferumfang nach Schritten

| Schritt | Inhalt | Tests | Commit |
|---|---|---|---|
| 1 `packages/db` + `core` | Migrationen 0013–0015: `projects`, `tasks`, `plan_blocks` (Planungsminuten), `day_plans` (eine Main Commitment pro Tag: Aufgabe **oder** Text), Verknüpfungen Habit↔Notiz↔Aufgabe, Tagesnotiz (`notes.day_date`, eindeutig pro Tag); owner-gebundene Fremdschlüssel mit spaltengenauem `ON DELETE SET NULL`; `core/plan.ts` (`minuteOf`, `nextBlock`, `blocksOverlap`, Formatierung) | 34 db · 45 core | `c4c4dc0` |
| 2 `apps/api` | Projekte, Aufgaben, Blöcke, Day-Plan; Notiz-Konflikte auflisten/auflösen (Wiederherstellen behält die ersetzte Fassung); Notiz-Metadaten (gehört zu Habit); Tagesnotiz; Change-Feed `GET /api/sync?since=`; Today mit Main Commitment, nächstem Block, Tagesnotiz-ID; Export/Löschung decken Planer ab; Sicherheitsmatrix um alle Routen erweitert | 361 gesamt | `f078cf7` |
| 3 `apps/web` | Plan-Seite (Datumsnavigation, Blöcke mit Status/Links/Überlappungshinweis, Main Commitment, Projekte & Aufgaben), Today-Karten, Notiz-Aktionen („Make this a habit", „Add as task", „Belongs to"), Konfliktliste, Habit-Verknüpfungen, Reset-Sheet „open linked task", Sync-Feed-Polling, Offline-Hinweis | (in 361 enthalten) | `f078cf7` |

## Abnahmekriterien (aus `phase-4-plan.md`)

| # | Kriterium | Status |
|---|---|---|
| 1 | Notiz → Gewohnheit mit sichtbarer Herkunft; Gewohnheit mit Cue, Alternativhandlung, verknüpftem Block | erfüllt – `sourceNoteId` am Habit, Rückverweis `notes.habit_id`; Wizard übernimmt die erste Notizzeile; Verbindungskarte auf der Habit-Seite; Live-Smoke „note became a habit" / „note linked back" |
| 2 | Today: Check-ins → genau eine Main Commitment → nächster Block | erfüllt – `TodayPage.test` prüft die DOM-Reihenfolge; `nextBlock`: gestarteter Block gewinnt, sonst laufendes Fenster, sonst nächster geplanter |
| 3 | Veralteter Notiz-Edit → sichtbarer Konflikt, beide Fassungen erreichbar und auflösbar | erfüllt – `If-Match` + 409 mit `current`, Konfliktzeile serverseitig; Web: „Load theirs / Keep mine / Copy my text", Konfliktliste mit „Restore this version" (ersetzte Fassung bleibt als neuer Konflikt) |
| 4 | Zwei Sitzungen: Änderungen in ≤ 20 s bzw. bei Fokuswechsel; Retry speichert genau einmal | erfüllt per Test und Design – Feed-Polling alle 5 s mit 5-s-Überlappung, Refetch bei Fokus; Idempotenz über Client-UUID (`checkins`, `urges`, Notiz-Create). **Nicht** mit zwei physischen Geräten geprüft (kein Browser in der Sandbox). |
| 5 | Sicherheitsmatrix grün in beiden RLS-Modi inkl. neuer Routen | erfüllt – Matrix über alle `/api`-Routen × {RLS an, RLS umgangen}: 401 ohne Token, 403 für zweite Identität, 404 für fremde IDs |
| 6 | `npm test`, `lint`, `typecheck`, `build` grün | erfüllt |

## Entscheidungen dieser Phase

D18 (owner-gebundene zusammengesetzte Fremdschlüssel), D22 (spaltengenaues `ON DELETE SET NULL`), D23 (Geschäftszeitstempel folgen der App-Uhr) – siehe `02-entscheidungen.md`.

## Bekannte Risiken / offen

- Visuelle Abnahme (Layout auf Phone/Desktop, Glass-Lesbarkeit) nur über die Preview durch dich; in der Sandbox gibt es keinen Browser.
- Der Entwurf einer Notiz lebt bei Verbindungsverlust ausschließlich im Speicher (Absicht, siehe Spezifikation); die App warnt vor Reload/Schließen und bietet „Copy text".
- Blöcke ließen sich zunächst nur im Status ändern; Bearbeiten von Zeit/Dauer/Titel kam in der QA-Schleife nach (`qa-report-1.md`).
