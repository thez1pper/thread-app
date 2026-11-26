# QA-Runde 4 (2026-11-26)

Grundlage: `docs/qa-report-3.md` (Stand `d5a7ab8`, 88/100). Plan von Runde 3 abgearbeitet: Pausen als ehrliche Alternative zum Archivieren, Diskretion der Badges, Kürzel in den Settings.

## Punktzahl

| | A Funktioniert | B Ergibt Sinn | C Nützlich | D Reichtum & Verzahnung | E Sicherheit | F Betrieb & Doku | **Gesamt** |
|---|---|---|---|---|---|---|---|
| Runde 3, nach Fixes | 87 | 89 | 87 | 89 | 90 | 88 | **88** |
| Runde 4, nach Fixes | 88 | 90 | 89 | 90 | 90 | 89 | **89** |

## Erledigt aus dem Plan von Runde 3

| # | Befund | Umsetzung | Nachweis |
|---|---|---|---|
| F34 | Krankheit/Reise erzwang Archivieren und erzeugte „not logged"-Lücken | **Pausen** (D35): Migration 0018 `habit_pauses` (RLS, owner-gebundener FK, Kaskade), Engine `pauses` (Tag nicht geplant; Woche nur pausiert, wenn vollständig; `current` null während der Pause; `pausedUntil`, `pausedDays`), API `POST /api/habits/:id/pauses`, `PUT/DELETE /api/pauses/:id` (Überlappung ⇒ 409, Archiv ⇒ 400, Check-in an pausiertem Tag ⇒ 400), Export/Import (`habitPauses`, Referenzprüfung), Rückblick `pausedDays` + Satz für ganz pausierte Wochen, Sync über `habits.updated_at` (D37); Web: Pausen-Karte auf der Habit-Seite (anlegen, „End pause now", Liste mit past/active/upcoming), „Paused until …" in Liste und Check-in-Karte, Rückblick-Hinweis | 4 Engine-Tests, `pauses.test.ts` (3 Tests: Verlauf, Today, Ablehnung, Überlappung, Rückblick, Export/Import-Rundreise, Dry-Run-Probleme, Fremdzugriff), Migrations-/RLS-Meta-Tests, Matrix (3 Routen), Smoke (3 Checks) |
| F35 | „Private"-Badge neben dem diskreten Label | Badge nur noch, wenn Namen bewusst eingeblendet sind (D36); Suche ohne Badge | `TodayPage.test` (maskiert, kein Klartext) |
| F36 | Kürzel nur über `?` entdeckbar | Liste in den Settings | Live-UI `/settings` |

## Neue Befunde dieser Runde

| # | Bereich | Befund | Schwere | Status |
|---|---|---|---|---|
| F38 | Rückblick | Ein Habit, das die ganze Woche pausiert war, fiel aus dem Rückblick heraus (keine Perioden) | niedrig | **behoben** – bleibt gelistet mit „Paused N days – nothing scheduled so far this week" |
| F39 | Hülle | Kein React-Error-Boundary: ein Renderfehler auf einer Seite würde die ganze App leeren | mittel | **→ Runde 5** |
| F40 | Plan | Aufgaben und Blöcke werden ohne Rückfrage gelöscht | niedrig | **→ Runde 5**: Rückfrage wie bei Notizen |
| F41 | Settings | Wechsel von Zeitzone/Wochenstart bewertet den gesamten Verlauf neu – der Hinweis sagt das nicht | niedrig | **→ Runde 5** |
| F42 | Habits | Versehentlich angelegte Habits lassen sich nur archivieren; sie bleiben in Suche und Rückblick | niedrig | **→ Runde 5**: endgültiges Löschen mit Rückfrage (Kaskade auf Check-ins, Urges, Resets, Pausen; Verknüpfungen werden gelöst) |

## Prüfprotokoll (Stand nach den Fixes)

| Prüfung | Ergebnis |
|---|---|
| `npm test` | 439 / 439 grün (36 Dateien; Live-UI übersprungen) |
| `npm run test:live` | 9 / 9 |
| `npm run lint`, `npm run typecheck` | grün |
| `npm run build` | API 188,9 kB; Web Hauptchunk 362 kB (104,6 kB gzip) + Chunks |
| `npm run smoke` | 42 / 42 (neu: Pause heute ⇒ nicht auf Today, Check-in abgelehnt, Pause beendet ⇒ zurück mit intaktem Check-in) |

## Ehrliche Einordnung

Innerhalb der Sandbox ist der Stand funktional vollständig gegen die Spezifikation plus den Erweiterungen aus vier Runden. Was fehlt, um eine 100 zu vergeben, liegt überwiegend außerhalb der Sandbox: Sichtprüfung auf Phone und Desktop, Clerk mit echten Sitzungen, Neon mit echten Rollen, Docker-Build, PWA-Installation auf einem Gerät. Dazu kommen bewusste Produktentscheidungen (keine Erinnerungen, keine automatische „hat es geholfen?"-Bewertung), die ich nicht als Mangel werte, aber offenlege.

## Plan Runde 5

1. F39 Error-Boundary in der Hülle (ohne Inhalte in Logs).
2. F40 Rückfragen vor dem Löschen von Aufgaben und Blöcken.
3. F41 Settings-Hinweis zur Neubewertung.
4. F42 Habit endgültig löschen (API + Matrix + Tests + UI).
5. Tests, Smoke, Live-UI, `qa-report-5.md`.
