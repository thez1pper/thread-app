# QA-Bericht Phase E – Einsichten statt Diagramme (2026-11-28)

Auftrag: `docs/03-umsetzungsplan.md`, Phase E. Entscheidung D78. Commit `b85314a`.

## Gebaut

| Punkt | Umsetzung | Dateien |
|---|---|---|
| E1 Muster als Sätze | `missedWeekdayPattern` („Missed 4 of 7 Fridays."), `unloggedWeekdayPattern` („Not logged on 5 of 8 Mondays."), `urgeWindowPattern` („Most urges between 21:00 and 23:00 (12 of 14)."); `patternsFor` liefert höchstens drei, stärkste Evidenz zuerst. Schwellen stehen im Code: `PATTERN_THRESHOLDS = { weekdayMinScheduled: 6, weekdayMinShare: 0.5, urgesMin: 10, urgeWindowMinShare: 0.4 }`. Nur geschlossene Tagesperioden zählen; pending und pausierte Tage nie | `packages/core/src/patterns.ts` |
| E2 Ein Vorschlag je Satz | Wochentag mit Misses → „Block <Wochentag> 07:30" (30-Minuten-Block am nächsten solchen Wochentag, verknüpft mit dem Habit); nicht geloggt → „Daily reminder at 20:30"; Urge-Fenster → tägliche Erinnerung 30 Minuten vor dem Fenster; Regeländerung → öffnet den Regeleditor. Ausführung erzeugt genau ein Objekt, Toast mit „Undo" (Block löschen bzw. Erinnerung wieder aus) | `apps/web/src/features/habits/Patterns.tsx` |
| E3 Review | Schritt 1 zeigt „Blocks planned N, kept M, skipped K." (bestand seit B3) und einen Abschnitt „Patterns" mit höchstens drei Sätzen über alle gezeigten Habits (private nur bei Opt-in, dann mit Label) | `ReviewPage.tsx`, `apps/api/src/routes/review.ts` (`ReviewDto.patterns`) |
| E4 Diagramme entfernt | `HabitStats.tsx`, Wochenreihe/Wochentag/Risikostunden aus `Charts.tsx` (nur `StripWeek` bleibt), `useHabitStats`, Endpunkt `GET /api/habits/:id/stats`, `HabitStatsDto`; das Kalenderraster (12 Wochen) bleibt in „History & connections" als Aufzeichnung | `apps/web/src/features/habits/HabitDetailPage.tsx`, `apps/web/src/api/review.ts`, `apps/api/src/app.ts`, `packages/core/src/api.ts` |
| API | `HabitDetailDto.patterns` (Habit-Seite, Urges über den ganzen Datensatz, Stunden in der Zeitzone des Besitzers), `ReviewDto.patterns` | `apps/api/src/services/habits.ts` (`habitPatterns`), `routes/review.ts` |

## Geprüft

| Prüfung | Ergebnis |
|---|---|
| `packages/core/test/patterns.test.ts` | Schwellen (5 von 5 Freitagen → nichts; 6 → Satz), Nenner, Sortierung, Urge-Fenster über zwei Stunden, höchstens drei Sätze |
| `apps/api/test/patterns.test.ts` | Habit-Seite „Missed 4 of 7 Fridays." mit Block-Vorschlag (Wochentag 5), Quit-Habit mit „Most urges between 21:00 and 23:00 (12 of 12)." in Europe/Berlin (Server rechnet mit der Zeitzone des Besitzers, nicht der Maschine), junges Habit ohne Sätze, Review ohne privaten Namen (nur Label „Focus", auch bei `includePrivate=1`), höchstens drei |
| `apps/web/src/features/habits/Patterns.test.tsx` | Sätze mit Nenner, genau ein Knopf je Satz, Block am nächsten Freitag mit Undo (DELETE), Erinnerung mit Undo (`minute: null`), kompakte Form im Review mit Label-Präfix |
| `npm run smoke` | Review und Habit-Seite liefern `patterns` (leer, solange keine Evidenz) |
| Entfernt | `review.test.ts` „habit stats", `security.test.ts` Stats-Route, Smoke-Check „12 weeks + 24 risk hours" |

## Prinzipien

- Jede Quote nennt ihren Nenner – im Satz und noch einmal in der Zeile darunter („4 of 7").
- Kein Urteil: Sätze beschreiben, der Vorschlag ist einer, nicht drei; unter der Schwelle sagt Thread nichts.
- Privat: Die Review bekommt Sätze privater Habits nur bei Opt-in und nur mit Label; auf der eigenen Seite steht der Name wie überall dort.

## Offen

- Muster brauchen sechs geschlossene Wochentage; in der Screenshot-Datenbank (Habits von heute) gibt es daher keine Bilder davon. Die Darstellung ist durch den Web-Test abgedeckt.
