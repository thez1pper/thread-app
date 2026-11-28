# QA-Bericht Phase D – Sichtbare Beziehungen (2026-11-28)

Auftrag: `docs/03-umsetzungsplan.md`, Phase D. Entscheidung D79. Commit `b85314a` (zusammen mit Phase C/E).

## Gebaut

| Punkt | Umsetzung | Dateien |
|---|---|---|
| D1 Eine Zeitleiste | Today führt Blöcke, fällige Aufgaben und Habits ohne Block in einer Liste: Blöcke chronologisch mit „now"-Linie, darunter „Anytime today" mit Aufgaben und offenen Habit-Zeilen (das als „hard today" markierte Habit zuerst), erledigte Habits eingeklappt unter „Done today". Die getrennte Habits-Sektion ist weg. Jede Zeile trägt ihre Herkunft: `block · from Plan`, `· rule: <Label>`, `task · from Plan · from note · linked to a habit`, Projektname | `features/today/TodayPage.tsx` |
| D2 Habit-Blöcke | „Start" am geplanten Block; läuft die Zeit ab, steht einmal „Time is up. Done? Only your tap records it; the habit check-in stays separate." mit „Done" / „Skip". Nichts wird automatisch gesetzt; der Habit-Check-in steht als eigene Aktion daneben („not checked in yet" / „checked in ✓") | `TodayPage.tsx` (`BlockRow`), `api/planner.ts` (`useUpdateBlock`, optimistisch mit Undo) |
| D3 Notiz → Objekt | Unter dem Editor ein Knopf **„Turn into…"** (Komponente `Menu`) mit „Make this a habit", „Add as task", „Plan a block"; daneben „Belongs to <Habit>". Bei leerer Notiz zeigt der Knopf den Grund („Write something first."). Die Habit-Seite zeigt unter „Connections" die drei neuesten verknüpften Notizen mit Datum („Latest notes") | `features/notes/NoteEditor.tsx`, `design/components.tsx` (`Menu`), `features/habits/HabitDetailPage.tsx` |
| D4 Beziehungslabels | Aufgabe → Habit/Notiz („from note", „linked to a habit", Plan: „main commitment"), Block → Habit/Aufgabe („rule: …", „task: … · finish this"), Review-Änderung → Aufgabe/Block (Schritt 4 verlinkt das erzeugte Objekt), Notiz → Habit („belongs to habit: …"), Habit → Quelle („from note …") | `TodayPage.tsx`, `PlanPage.tsx`, `ReviewPage.tsx`, `NoteEditor.tsx`, `HabitDetailPage.tsx` |

## Geprüft

| Prüfung | Ergebnis |
|---|---|
| `TodayPage.test.tsx` | Reihenfolge der Zeitleiste, Herkunftstexte, „Done?" erst nach Ablauf, Primärregel (genau ein primäres Element), Pass/Close-Day-Integration |
| `reachability.test.tsx` | jede Kernaktion ist von Today aus mit einem aktivierten Bedienelement erreichbar (nicht hinter zugeklappten Abschnitten) |
| `live-ui.test.tsx` (Notebook) | Notiz anlegen → „Turn into…" öffnen → „Make this a habit" und „Plan a block" aktiviert → Löschen ohne Dialog, Undo-Toast |
| `HabitDetailPage`-Tests | „Latest notes" in Connections, Kalenderraster bleibt |
| Screenshots | `today--normal--*` (Zeitleiste), `notebook--normal--*` (Menü) in `docs/screenshots/after/` |

## Prinzipien

- Ein abgelaufener Block erzeugt keinen Eintrag; „Done?" ist eine Frage, die Antwort ist der Tipp.
- Herkunftslabels nennen private Habits nur mit Label (`rule: Focus`), geprüft in `privacy.test.tsx`.

## Offen

- Keine Drag-and-drop-Umplanung auf der Zeitleiste; Umplanen bleibt in Plan (bewusst: Today ist zum Handeln da).
