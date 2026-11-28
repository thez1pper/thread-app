# QA-Bericht Phase B – Rituale (2026-11-28)

Auftrag: `docs/03-umsetzungsplan.md`, Phase B. Entscheidungen D73–D75.

## Gebaut

| Punkt | Umsetzung | Dateien |
|---|---|---|
| B1 Morgen-Pass | Karte `morning-pass` oben auf Today beim ersten Öffnen eines Planungstags auf diesem Gerät; drei Schritte, jeder mit „Skip": 1 „What matters most today?" (Text oder offene Aufgabe → `PUT /api/plan/:date/main`), 2 „When will you do it?" (Block ab der nächsten Viertelstunde, Titel = Commitment, verknüpft mit der Aufgabe), 3 „Which rule will be hard today?" (Chips der heute fälligen Habits → `PUT /api/plan/:date/hard-habit`). „Skip today" schreibt nur das Gerätememo `thread.morningPass`; der Datensatz bleibt unberührt. Solange der Pass offen ist, hat kein anderes Element den Primärstil | `features/today/MorningPass.tsx`, `TodayPage.tsx`, `api/planner.ts` (`useSetHardHabit`), Migration `0022_day_plans_close.sql`, `routes/planner.ts`, `routes/today.ts` (`hardHabitId`) |
| Markiertes Habit | „hard today" als Bernstein-Badge an der Habit-Zeile; die Zeile steht in „Anytime today" vorn | `TodayPage.tsx` |
| B2 Close the day | Knopf „Close the day" in „Still open" (sekundär) öffnet den Ablauf in derselben Karte: 1 offene Check-ins (Check-in-Controls je Habit; „Leave the rest not logged" schreibt nichts), 2 fällige Aufgaben („Tomorrow" = Fälligkeit +1, „Drop"), 3 Main Commitment für morgen (optional), 4 ein Satz fürs Journal (wird an die Tagesnotiz angehängt; „Close without a note" möglich). Ende: `POST /api/plan/:date/close` → Kopfzeile „Day closed." mit Uhrzeit, Liste dessen, was offen blieb („stays not logged"), die Tomorrow-Zeile mit „Plan tomorrow" und „Reopen the day" | `features/today/CloseDay.tsx`, `TodayPage.tsx`, `api/planner.ts` (`useDayAction`), `repos/planner.ts` (`setDayPlanClosed`), Export/Import (`closedAt`, `hardHabitId`) |
| B3 Wochenrückblick als Session | Fünf Schritte mit Fortschrittsleiste: Zahlen (Stat-Kacheln mit Nennern, Vorwoche, „Blocks planned N, kept M, skipped K.", Habits mit Wochenstreifen, Opt-in für private Habits) → Änderung der Vorwoche → ein Hindernis → eine Änderung (Aufgabe / Block / Regeländerung / nur notieren; speichert `completed: false`) → nächste Woche (Tage mit Blöcken und Main Commitment, optionales Commitment für den ersten Tag) → „Close the week" (`completed: true`). Eine abgeschlossene Woche öffnet auf „Week closed." mit Zusammenfassung und „Edit this review" | `features/review/ReviewPage.tsx` |

## Geprüft

| Prüfung | Ergebnis |
|---|---|
| `npm run typecheck`, `npm run lint` | grün |
| `npm test` | 507 / 507 (neu: `day-close.test.ts` – Flag setzen/leeren/unbekanntes Habit/Owner-Trennung, Close/Reopen ohne Nebenwirkungen auf Habits, Aufgaben, Blöcke, Export/Import-Roundtrip, Import-Prüfung „unknown hardHabitId"; `MorningPass.test.tsx` – drei Schritte mit den erwarteten Requests, Skip ohne einen einzigen Schreibzugriff; `TodayPage.test.tsx` – Pass nur einmal pro Tag, Primärregel während des Passes, Ablauf „Close the day" mit `dueDate` = morgen und ohne Check-in-Request, geschlossener Tag; `ReviewPage.test.tsx` – die fünf Schritte in Reihenfolge, Speichern mit `completed: false` dann `true`, Zusammenfassung einer geschlossenen Woche) |
| `npm run test:live` | 11 / 11 (Rückblick-Flow durch die Schritte, Today prüft `still-open` und höchstens einen primären Knopf) |
| Playwright (`npm run e2e`) | Zustände „today-morning-pass", „today-close-day", „review-change-step" in allen 11 Breiten als Teil der Gate-Läufe (Ergebnis im Abschlussbericht von Phase A/B) |

## Prinzipien

- Nichts wird automatisch geloggt: der Pass setzt Commitment/Block/Flag nur auf Tipp; „Leave the rest not logged" sendet keinen Request (Test); „Close the day" schreibt nur `closed_at`.
- Privat: der Pass und die Zeilen zeigen das Label; der API-Test prüft, dass ein anderer Besitzer das Flag weder sieht noch setzen kann.
- Server-Autorität: Datum und „nächste Viertelstunde" kommen aus `nowMinute` des Servers (`/api/today`), nie aus der Geräteuhr.

## Offen

- Der Pass merkt sich den Tag nur je Gerät (gewollt, D73); auf einem zweiten Gerät erscheint er erneut.
- Schritt 5 des Rückblicks zeigt die Folgewoche nur zusammenfassend; Blöcke werden weiterhin in Plan angelegt (ein Link je Tag).
