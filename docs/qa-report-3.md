# QA-Runde 3 (2026-11-26)

Grundlage: `docs/qa-report-2.md` (Stand `c1e7111`, 86/100). Plan von Runde 2 abgearbeitet, dazu eine neue Prüfebene: die echte App wird in jsdom gegen die laufende API gerendert (alle Routen, Fehlerbanner, Titel, axe).

## Punktzahl

| | A Funktioniert | B Ergibt Sinn | C Nützlich | D Reichtum & Verzahnung | E Sicherheit | F Betrieb & Doku | **Gesamt** |
|---|---|---|---|---|---|---|---|
| Runde 2, nach Fixes | 85 | 87 | 84 | 85 | 90 | 86 | **86** |
| Runde 3, nach Fixes | 87 | 89 | 87 | 89 | 90 | 88 | **88** |

Was die Punktzahl hält: F22 (Sichtprüfung, Clerk, Neon, Docker, Gerät – in der Sandbox nicht möglich) deckelt A, E und F; C/D verlieren noch für fehlende Pause bei Krankheit/Reise (F34) und für bewusst ausgelassene Erinnerungen (F23).

## Erledigt aus dem Plan von Runde 2

| # | Befund | Umsetzung | Nachweis |
|---|---|---|---|
| F27 / F32 | Aufgabe/Notiz → Block; Formular reagierte nicht auf URL-Parameter | „Plan"-Knopf je Aufgabe (`/plan?date=&open=1&task=&title=`), „Plan a block" an der Notiz (`?open=1&title=`), Habit-Seite wie gehabt (`?habit=`); das Block-Formular wird bei Parameterwechsel neu aufgebaut; die vorbelegte Aufgabe wird nur übernommen, wenn sie offen ist | Typecheck/Lint, `PlanPage.test.tsx` (Knöpfe vorhanden) |
| F28 | Leerer Neu-Dialog | **„Or start from an example"**: 9 Vorlagen (4 Build, 3 Reduce, 2 Quit) als Vorbelegung des Regelformulars; Name wird nur gesetzt, wenn leer; D30 | Build der Seite, Live-UI-Lauf `/habits/new` |
| F29 | Rückblick wird nicht angestoßen | `TodayDto.reviewNudge` (D31): nur Mo–Mi, nur wenn die Vorwoche keinen abgeschlossenen Rückblick hat und vor Wochenbeginn ein Habit existierte; Banner „Review last week" mit Link auf die Vorwoche | `planner-week.test.ts` (Fenster, Vorbedingung, Abschluss löscht), `TodayPage.test.tsx` (Link) |
| F30 | Ein Chunk 686 kB | Habit-Detail, Neu-Dialog, Rückblick, Suche, Settings werden nachgeladen (D32); Suspense in der Hülle | Build: Hauptchunk 363 kB (105 kB gzip), weitere 3–136 kB |
| F33 | Nachtrag ließ Tage vor Regelbeginn zu | `min` = frühester Regelbeginn; vor dem ersten vergangenen Tag erscheint der Nachtrag gar nicht | Typecheck; API-Ablehnung bleibt als zweite Schranke (Smoke) |
| – | `reviews.completed_at` kam aus `now()` der Datenbank | folgt jetzt der App-Uhr (D33) | `review.test.ts` |

## Neue Prüfebene: Live-UI

`apps/web/src/app/live-ui.test.tsx` (D34) – `npm run test:live` bei laufender API:

| Route | Ergebnis |
|---|---|
| `/today`, `/habits`, `/habits/new`, `/notebook`, `/plan`, `/review`, `/search?q=e2e`, `/settings`, `/habits/:id`, `/notebook/:id` | gerendert mit echten Daten, kein `.banner-danger`, `document.title` konstant „Thread", **0 axe-Verstöße** der Stufen serious/critical (Kontrast ausgenommen – jsdom rendert nicht) |

Das ist keine Sichtprüfung: Layout, Lesbarkeit der Glas-Flächen und Touch-Ziele bleiben über die Preview zu prüfen.

## Neue Befunde dieser Runde

| # | Bereich | Befund | Schwere | Status |
|---|---|---|---|---|
| F34 | Habits | Krankheit/Reise: Archivieren + Wiederherstellen erzeugt für die Lücke „not logged"-Tage und bricht den Streak – es gibt keine ehrliche **Pause** | mittel | **→ Runde 4**: Pausen je Habit (Zeitraum); pausierte Tage sind nicht geplant (weder erfüllt noch nicht geloggt), im Streifen als „paused" sichtbar, im Rückblick gezählt |
| F35 | Diskretion | Maskierte Habits tragen auf Today, in der Liste und in der Suche ein „Private"-Badge neben dem diskreten Label – ein unnötiger Hinweis | niedrig | **→ Runde 4**: Badge nur, wenn Namen bewusst eingeblendet sind oder auf der eigenen Seite |
| F36 | Settings | Tastaturkürzel sind nur über `?` entdeckbar | niedrig | **→ Runde 4**: kurze Liste in den Settings |
| F37 | Live-UI | jsdom-Warnung „HTMLCanvasElement getContext" aus axe (Kontrastregel) | – | akzeptiert, Regel ist deaktiviert |

## Prüfprotokoll (Stand nach den Fixes)

| Prüfung | Ergebnis |
|---|---|
| `npm test` | 420 / 420 grün (35 Dateien; Live-UI übersprungen) |
| `npm run test:live` | 9 / 9 grün gegen die laufende API |
| `npm run lint`, `npm run typecheck` | grün |
| `npm run build` | API 179,9 kB; Web Hauptchunk 363 kB (104,8 kB gzip) + Komponenten 136 kB + Routen-Chunks 3–22 kB |
| `npm run smoke` | 39 / 39 |

## Plan Runde 4

1. F34 Pausen (Engine, Migration, API, Web, Export/Import, Tests).
2. F35 Badge-Diskretion.
3. F36 Kürzel in den Settings.
4. Tests, Live-UI, Smoke, Neubewertung in `qa-report-4.md`.
