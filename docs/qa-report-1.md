# QA-Runde 1 (2026-11-26)

Rollen in dieser Runde (ein Agent, vier Hüte): **Data/API**, **Web**, **QA/Review**, **Docs/Ops**. Geprüft wurde der Stand nach Phase 6 (`1e3eb5d`), dann wurden die Befunde behoben und der Stand erneut bewertet.

Prüfmethode: alle Seiten und Flows im Code durchgegangen (Today, Habits, Neu-Dialog, Habit-Detail, Notizbuch, Plan, Rückblick, Settings), API-Verträge gegen die Spezifikation gelesen, automatisierte Tests, HTTP-Smoke gegen den laufenden Dev-Stack. **Kein Browser in der Sandbox** – visuelle und mobile Prüfung bleibt dir über die Preview.

## Rubrik

| Kürzel | Dimension | Gewicht | Frage |
|---|---|---|---|
| A | Funktioniert | 30 % | Tests, Smoke, Fehlerpfade, Korrektheit der Streak-Regeln |
| B | Ergibt Sinn | 20 % | Ist die Schleife erkennbar? Widerspricht sich etwas? Sind Zustände ehrlich benannt? |
| C | Nützlich | 20 % | Hilft es an einem normalen Tag und im schwierigen Moment? Wenig Reibung? |
| D | Funktionsreichtum & Verzahnung | 15 % | Greifen Notiz, Habit, Plan, Rückblick ineinander? Fehlt etwas Naheliegendes? |
| E | Sicherheit & Privatsphäre | 10 % | Owner-Trennung, Maskierung, Logging, Grenzen |
| F | Betrieb & Doku | 5 % | Setup, Backup, Löschung, Phasen-Doku |

## Punktzahl

| | A | B | C | D | E | F | **Gesamt** |
|---|---|---|---|---|---|---|---|
| Vor der Runde (`1e3eb5d`) | 80 | 78 | 70 | 72 | 88 | 80 | **77** |
| Nach den Fixes dieser Runde | 83 | 85 | 79 | 81 | 90 | 85 | **83** |

Warum nicht höher: siehe „Offen" – vor allem F17/F18/F26 (Nützlichkeit), F21 (Bundle) und F22 (in der Sandbox nicht prüfbar). Eine 100 setzt voraus, dass die offenen Nutzlücken geschlossen sind **und** die nicht prüfbaren Punkte auf einem echten Gerät mit echten Diensten bestätigt wurden – Letzteres kann ich hier nicht leisten und werde es nicht behaupten.

## Befunde

Schwere: **hoch** = verhindert einen Kernnutzen oder verfälscht Daten · **mittel** = spürbare Reibung oder Lücke · **niedrig** = Politur.

| # | Bereich | Befund | Schwere | Status |
|---|---|---|---|---|
| F1 | Today | „Need a reset?" und Urge-Log nur auf der Habit-Seite – das Werkzeug für den Moment war zwei Tipps entfernt | hoch | **behoben** – `QuickReset` auf jeder Quit-Karte; maskierte Habits öffnen ihre Seite mit `?reset=1`, der Plan öffnet sich sofort |
| F2 | Today | Kein Tagesabschluss: offene Check-ins kippen um Mitternacht stumm auf „not logged" | mittel | **behoben** – „Close the day": offene Check-ins, unbestätigte Reduce-Summen, offene Main Commitment, Blöcke, fehlende Tagesnotiz; nichts wird automatisch ausgefüllt |
| F3 | Today | Erster Start zeigt „Nothing scheduled today" ohne Erklärung der Schleife | mittel | **behoben** – Willkommenskarte mit den vier Schritten, nur wenn es noch kein Habit gibt |
| F4 | Habits | Archivierte Habits waren unerreichbar (keine Liste, kein Wiederherstellen) | hoch | **behoben** – „Show archived" + Restore in Liste und Detail; Check-in-Steuerung bei archivierten ausgeblendet |
| F5 | Engine | Archivierte Habits erzeugten weiter „not logged"-Perioden; Zähler und Streaks wurden verfälscht | hoch | **behoben** – D26: Perioden enden am Archivdatum, unprotokollierter Archivtag entfällt, Eintrag am Archivtag bleibt; 3 Engine-Tests |
| F6 | Habits | Keine Reihenfolge änderbar (`sortOrder` nur in der API) | niedrig | **behoben** – Reorder-Modus mit ↑/↓, explizite Neunummerierung |
| F7 | Plan | Blöcke nicht editierbar – das Beispiel des Rückblicks („move the block to 7:30") ging nur per Löschen + Neuanlegen | hoch | **behoben** – Edit (Zeit, Dauer, Titel) je Block |
| F8 | Plan | Fälligkeiten angezeigt, aber nicht setzbar | mittel | **behoben** – kompakte Fälligkeitssteuerung, überfällig eingefärbt |
| F9 | Plan | Abgehakte Aufgabe verschwand spurlos vom Tag | mittel | **behoben** – „Done today" mit Reopen; API `PlanDayDto.doneTasks` (Planungszeitzone) |
| F10 | Plan | Browser-Uhr bestimmte den Standardtag, nicht die Planungszeitzone | mittel | **behoben** – Server-Tag aus `/api/today` gewinnt |
| F11 | Verzahnung | Von der Habit-Seite kein direkter Weg zu „Block dafür planen" | niedrig | **behoben** – `/plan?habit=<id>` öffnet das Formular vorbelegt |
| F12 | Notizbuch | Kein Filter, keine Suche – alte Notizen nur per Scrollen | hoch | **behoben** – Filter (All / Journal / Habit notes) + globale Suche (D27) über Notizen, Aufgaben, Habits, Projekte; private Habits nur über ihr Label |
| F13 | Hülle | Fehlgeschlagene Syncs ließen sich nicht ausblenden | niedrig | **behoben** – „Dismiss" |
| F14 | Hülle | Rückblick auf dem Phone nur über ein Topbar-Symbol auffindbar | niedrig | **behoben** – Link am Ende von Today, Eintrag in der Seitenleiste (D25) |
| F15 | API | Keine Größenbegrenzung für Request-Bodies | mittel | **behoben** – 1 MB / 25 MB Import, 413 (D28), Test |
| F16 | Desktop | Keine Tastaturnavigation | niedrig | **behoben** – Einzeltasten + `?`-Hilfe (D29) |
| F17 | Habits | Vergessenen Tag nachtragen geht nur über „heute einchecken, dann Datum korrigieren" – hinterlässt ein „edited" an einem legitimen Nachtrag | mittel | **offen → Runde 2**: „Log a past day" auf der Habit-Seite (Server markiert „late entry" selbst) |
| F18 | Plan | Keine Wochenübersicht; die nächste Woche planen heißt Tag für Tag klicken | mittel | **offen → Runde 2**: 7-Tage-Leiste (Blöcke, Main Commitment, Fälligkeiten) |
| F19 | Plan | Aufgaben/Projekte nicht umbenennbar, Aufgabennotizen unsichtbar | niedrig | **offen → Runde 2** |
| F20 | Verzahnung | Notiz zu einem Habit nur von der Notizseite aus anhängbar | niedrig | **offen → Runde 2**: „New note about this habit" |
| F21 | Web | Bundle 678 kB (194 kB gzip) in einem Chunk | niedrig | **offen** – Code-Splitting (Rückblick/Statistik/Sign-in) |
| F22 | alle | In der Sandbox nicht prüfbar: Layout auf Phone/Desktop, Clerk live, Neon, Docker-Build, PWA-Installation | – | **offen (naturgemäß)** – Preview durch dich; `setup.md` beschreibt die Schritte nach dem Deployment |
| F23 | Produkt | Keine Erinnerungen/Benachrichtigungen | – | **bewusst nicht in v1** – keine Push-Infrastruktur; die Spezifikation verlangt nur, dass private Namen nie in Benachrichtigungen auftauchen |
| F24 | Rückblick | „Hat die Änderung geholfen?" wird nicht berechnet | – | **bewusst** – Vorwoche steht neben den Zahlen; das Urteil bleibt bei dir |
| F25 | Texte | „Revision 3" (Settings) und „Saved · rev 7" (Notiz) sind Technikjargon | niedrig | **offen → Runde 2** |
| F26 | Today | Fällige/überfällige Aufgaben erscheinen nicht auf Today | mittel | **offen → Runde 2**: `TodayDto.dueTasks` unter der Main Commitment |

## Was in dieser Runde gebaut wurde

- **API**: `GET /api/search` (D27), Body-Limits (D28), `PlanDayDto.doneTasks`, Archiv-Semantik in `evaluateRows` (`until`), Sicherheitsmatrix um `/api/search` erweitert.
- **Core**: `EvaluateInput.until`, Archivregel (D26).
- **Web**: Suche (Seite + Suchfeld in der Seitenleiste + Topbar-Symbol), Tastaturkürzel, `QuickReset`, „Close the day", Willkommenskarte, Archiv-Ansicht + Restore, Reorder, Block-Edit, Fälligkeiten, „Done today", Notiz-Filter, Server-Tag im Plan, „Dismiss" für Sync-Fehler, Rückblick-Links, `?habit=`-Vorbelegung, `?reset=1`-Autoöffnen.
- **Docs**: Phasen-Reviews 4–6, Phasenplan-Status, D22–D29, README-Funktionsliste.

## Prüfprotokoll (Stand nach den Fixes)

| Prüfung | Ergebnis |
|---|---|
| `npm test` | 412 / 412 grün (33 Dateien: core 53, db, api, web) |
| `npm run lint`, `npm run typecheck` | grün |
| `npm run build` | API-Bundle 177,9 kB; Web 678 kB (193,8 kB gzip) + 18 kB CSS |
| `BASE=http://localhost:5173 node scripts/e2e-smoke.mjs` | 35 / 35 (neu: Suche, Maskierung in der Suche, Block-Umplanung, Done-Liste, Archivregel, 413) |

## Plan Runde 2

1. F17 „Log a past day" (Habit-Seite, alle drei Arten; Server setzt `isLate`).
2. F26 fällige/überfällige Aufgaben auf Today, abhakbar.
3. F18 Wochenleiste im Plan (`GET /api/plan/week?start=`).
4. F19 Umbenennen von Aufgaben/Projekten, Aufgabennotizen.
5. F20 „New note about this habit".
6. F25 Wortlaut entschärfen.
7. Danach: Tests, Smoke, Neubewertung in `qa-report-2.md`.
