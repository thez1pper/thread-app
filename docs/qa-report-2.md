# QA-Runde 2 (2026-11-26)

Grundlage: `docs/qa-report-1.md` (Stand `63fe2b6`, 83/100). Diese Runde hat den Plan aus Runde 1 abgearbeitet, die App erneut gegen die Rubrik geprüft und neue Befunde aufgenommen.

## Punktzahl

| | A Funktioniert | B Ergibt Sinn | C Nützlich | D Reichtum & Verzahnung | E Sicherheit | F Betrieb & Doku | **Gesamt** |
|---|---|---|---|---|---|---|---|
| Runde 1, nach Fixes | 83 | 85 | 79 | 81 | 90 | 85 | **83** |
| Runde 2, nach Fixes | 85 | 87 | 84 | 85 | 90 | 86 | **86** |

Was die Punktzahl noch hält: F22 (in der Sandbox nicht prüfbar – Layout, Clerk, Neon, Docker, Gerät) deckelt A und F; C und D verlieren Punkte für die unter „Offen" genannten Lücken (Vorlagen, Rückblick-Erinnerung, Aufgabe → Block).

## Erledigt aus dem Plan von Runde 1

| # | Befund | Umsetzung | Nachweis |
|---|---|---|---|
| F17 | Vergessenen Tag nachtragen nur über Korrektur-Umweg | **„Log a past day"** auf der Habit-Seite: Datum (Standard gestern, max. gestern), Steuerung je Art (Build Ja/Nein oder Menge, Reduce Gesamt/Ereignis, Quit gehalten/gebrochen), zeigt bereits vorhandene Einträge des Tages; Server markiert `isLate`; vor Regelbeginn lehnt der Server ab („This habit starts on …") | `Backfill.test.tsx` (Datum, Request-Body, Text), API-Test `habits.test.ts` (isLate), Smoke „no check-in before the rule started" |
| F26 | Fällige Aufgaben fehlten auf Today | `TodayDto.dueTasks` (offen, fällig ≤ heute, früheste zuerst); Karte **„Due"** unter der Main Commitment mit Abhaken, „overdue"-Badge; „Close the day" zählt sie mit | `planner-week.test.ts` („due tasks on Today"), `TodayPage.test.tsx`, Smoke |
| F18 | Keine Wochenübersicht im Plan | `GET /api/plan/week?date=` (7 Tage ab Wochenstart der Planung: Blöcke geplant/erledigt/übersprungen, Main Commitment + erledigt, Fälligkeiten); **Wochenleiste** im Plan, Tag antippen = planen, heute und Auswahl markiert; in der Sicherheitsmatrix | `planner-week.test.ts`, `PlanPage.test.tsx` (aria-pressed, Beschriftung), Smoke |
| F19 | Aufgaben/Projekte nicht umbenennbar, Notizen unsichtbar | Inline-Edit je Aufgabe (Titel + Notizen), Notizen unter dem Titel; Projekt umbenennen | `PlanPage.test.tsx` |
| F20 | Notiz zum Habit nur von der Notizseite | **„+ New note"** in den Verbindungen der Habit-Seite: legt die Notiz an, hängt sie an das Habit und öffnet sie | Typecheck/Lint; manuell über die Preview zu prüfen |
| F25 | Technikjargon „Revision 3", „Saved · rev 7" | Settings: „Unsaved changes" nur bei Änderungen; Notiz: „Saved" (Version im Tooltip) | – |
| F9 | Smoke hinterließ nach einem Abbruch Daten | Smoke räumt vorab Reste früherer Läufe weg („E2E"-Präfix) und räumt im `finally` immer auf | Lauf nach absichtlichem Abbruch: Dev-Datenbank sauber |

## Neue Befunde dieser Runde

| # | Bereich | Befund | Schwere | Status |
|---|---|---|---|---|
| F27 | Verzahnung | Aus einer Aufgabe oder Notiz lässt sich kein Block vorbelegen (nur aus dem Habit) | mittel | **→ Runde 3**: „Plan"-Knopf je Aufgabe, „Plan a block" an der Notiz, Formular über URL vorbelegt |
| F28 | Onboarding | Der Neu-Dialog startet leer; Beispiele würden die erste Regel in Sekunden setzen | mittel | **→ Runde 3**: „Start from an example" (Vorlagen sind Vorbelegungen, keine Programme) |
| F29 | Schleife | Der Rückblick wird nicht angestoßen – wer Today nutzt, vergisst ihn | mittel | **→ Runde 3**: Hinweis auf Today in den ersten drei Tagen der Woche, solange die Vorwoche keinen abgeschlossenen Rückblick hat (kein Push, keine Dauer-Nörgelei) |
| F30 | Web | Ein Chunk, 686 kB (195 kB gzip) | niedrig | **→ Runde 3**: Rückblick, Suche, Settings, Habit-Detail (Diagramme), Neu-Dialog nachladen |
| F31 | Smoke | Spät-Eintrag live nur prüfbar, wenn ein Habit älter als heute existiert; sonst „skipped" mit Verweis auf den API-Test | niedrig | **akzeptiert** – ehrlich ausgewiesen |
| F32 | Plan | Vorbelegung des Block-Formulars aus der URL greift nur beim Einhängen der Komponente | niedrig | **→ Runde 3** zusammen mit F27 (Formular wird bei Parameterwechsel neu aufgebaut) |
| F33 | Habit | Check-in vor Regelbeginn: Fehlertext des Servers ist klar, aber das Datumsfeld lässt solche Tage zu | niedrig | **→ Runde 3**: `min` = Regelbeginn (`ruleEffectiveFrom` der ersten Version) |

## Prüfprotokoll (Stand nach den Fixes)

| Prüfung | Ergebnis |
|---|---|
| `npm test` | 419 / 419 grün (35 Dateien) |
| `npm run lint`, `npm run typecheck` | grün |
| `npm run build` | API 179,9 kB; Web 685,7 kB (195,3 kB gzip) + 19 kB CSS |
| `BASE=http://localhost:5173 node scripts/e2e-smoke.mjs` | 38 / 38 (neu: fällige Aufgabe auf Today, Wochenübersicht, Ablehnung vor Regelbeginn, bedingter Spät-Eintrag) |

## Plan Runde 3

1. F27 + F32: Aufgabe → Block, Notiz → Block; Formular reagiert auf URL-Parameter.
2. F28: Vorlagen im Neu-Dialog.
3. F29: Rückblick-Hinweis auf Today (`TodayDto.reviewNudge`).
4. F30: Routen nachladen.
5. F33: Datumsuntergrenze im Nachtrag.
6. Tests, Smoke, Neubewertung in `qa-report-3.md`.
