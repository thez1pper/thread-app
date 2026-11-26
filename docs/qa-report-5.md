# QA-Runde 5 (2026-11-26)

Grundlage: `docs/qa-report-4.md` (Stand `51ca0d8`, 89/100). Robustheit und Löschpfade.

## Punktzahl

| | A Funktioniert | B Ergibt Sinn | C Nützlich | D Reichtum & Verzahnung | E Sicherheit | F Betrieb & Doku | **Gesamt** |
|---|---|---|---|---|---|---|---|
| Runde 1 (Start `1e3eb5d`) | 80 | 78 | 70 | 72 | 88 | 80 | **77** |
| Runde 1, nach Fixes | 83 | 85 | 79 | 81 | 90 | 85 | **83** |
| Runde 2 | 85 | 87 | 84 | 85 | 90 | 86 | **86** |
| Runde 3 | 87 | 89 | 87 | 89 | 90 | 88 | **88** |
| Runde 4 | 88 | 90 | 89 | 90 | 90 | 89 | **89** |
| **Runde 5** | 89 | 90 | 89 | 90 | 90 | 90 | **90** |

## Erledigt aus dem Plan von Runde 4

| # | Befund | Umsetzung | Nachweis |
|---|---|---|---|
| F39 | Kein Error-Boundary | `ErrorBoundary` um den Seiteninhalt (D39): Fehlerkarte mit „Try again" / „Go to Today", Reset bei Routenwechsel, Log nur mit Fehlertyp | Typecheck/Lint; Live-UI unverändert grün |
| F40 | Löschen ohne Rückfrage | Rückfrage für Aufgaben und Blöcke, jeweils mit Hinweis auf Drop/Skip (D40) | – (Dialog, jsdom-neutral) |
| F41 | Settings-Hinweis unvollständig | Zeitzone: „re-evaluates every period in the new zone; check-ins keep their dates" · Wochenstart: „re-cuts weekly periods, past weeks included" | Live-UI `/settings` |
| F42 | Versehentliche Habits nur archivierbar | `DELETE /api/habits/:id` (D38): Kaskade auf eigene Datensätze, `SET NULL` auf Verknüpfungen; Matrix-Eintrag; UI „Delete permanently" mit Rückfrage, Archivieren als umkehrbarer Weg benannt | `habit-delete.test.ts` (Fremdzugriff 404, Löschung, zweite Löschung 404, Notiz/Aufgabe/Block entkoppelt, Export ohne Spuren), Smoke |

## Prüfprotokoll (Stand nach den Fixes)

| Prüfung | Ergebnis |
|---|---|
| `npm test` | 444 / 444 grün (37 Dateien; Live-UI übersprungen) |
| `npm run test:live` | 9 / 9 |
| `npm run lint`, `npm run typecheck` | grün |
| `npm run build` | API 189,6 kB; Web Hauptchunk 364 kB (105 kB gzip) + Chunks |
| `npm run smoke` | 43 / 43 |

## Was in fünf Runden dazugekommen ist

Suche · Tastaturkürzel · „Need a reset?" und Urge-Log direkt auf Today · „Close the day" · Willkommenskarte · Archiv-Ansicht mit Restore und korrekter Archiv-Semantik · Reihenfolge · Block-Edit · Fälligkeiten · „Done today" · Notiz-Filter · Server-Planungstag · Body-Limits · „Log a past day" · fällige Aufgaben auf Today · Wochenleiste · Aufgaben/Projekte editieren · „+ New note" am Habit · Vorlagen · Rückblick-Hinweis · Aufgabe/Notiz → Block · Code-Splitting · Live-UI-Prüfung mit axe · Pausen · Diskretion der Badges · Kürzel in den Settings · Error-Boundary · Rückfragen · endgültiges Löschen.

## Warum hier Schluss ist – und was bis 100 fehlt

Alles, was sich in der Sandbox prüfen und bauen lässt, ist gebaut und grün. Die verbleibenden zehn Punkte liegen außerhalb:

| Lücke | Wer / wie | Punkte (Schätzung) |
|---|---|---|
| Sichtprüfung auf Phone und Desktop: Lesbarkeit der Glas-Flächen, Touch-Ziele, Tastaturfokus, Layout der neuen Karten (Pausen, Wochenleiste, Vorlagen) | du, über die Preview; Befunde in `qa-report-6.md` | 4 |
| Clerk live: Einladung, Anmeldung auf zwei Geräten, zweite gültige Identität ⇒ 403, abgelaufene Sitzung | `setup.md` → „Clerk einrichten"; danach `TOKEN=<Session-Token> npm run smoke` gegen die Instanz | 2 |
| Neon: Rollen `thread_app`/`thread_api`, RLS unter echtem Postgres 15+, Migrationen | `setup.md` → „Neon einrichten", `npm run db:migrate` | 2 |
| Docker-Build und Deployment, PWA-Installation auf einem Gerät, Header am statischen Host | `setup.md` → „API deployen" / „Web deployen" | 2 |

Bewusst nicht als Mangel gewertet, aber offen: keine Erinnerungen/Push (F23), keine automatische Bewertung „hat die Änderung geholfen?" (F24), UI nur Englisch (Entscheidung D3).

Die Zahl 90 ist meine ehrliche Einschätzung des Standes, den ich selbst verifizieren konnte. Eine 100 würde ich erst nach einer Runde mit echten Diensten und echten Geräten vergeben – und auch dann nur, wenn diese Runde keine neuen Befunde bringt.
