# Runde 7 – Today v2: Agenda zuerst (2026-11-27)

Auslöser: dein Eindruck nach der Preview – die Oberfläche soll klarer machen, welches Feature wofür ist; die erste Seite soll ein Tagesüberblick sein, zeitlich geordnet, darunter nur Habits und Erinnerungen. Entwurf `drafts/today-v2.html`; deine Entscheidungen: Desktop zweispaltig, kompakte Habit-Zeilen mit eingeklappten erledigten, Aufgaben ohne Zeit als „Anytime today" in der Agenda.

## Was gebaut wurde

| Bereich | Inhalt |
|---|---|
| API | `TodayDto.blocks` (alle Blöcke des Tages, chronologisch), `yesterdayUnlogged` (Habits mit geschlossenem, nicht protokolliertem Vortag; Namen maskiert wie überall), `pausesEnding` (aktive Pausen, die heute oder in den nächsten zwei Tagen enden) – D43 |
| Today | Kopf mit Datum und Zusammenfassung („2 blocks · 1 habit to check in · 1 due"), aktiver Reset oben, **Your day** (Main Commitment angeheftet, Blöcke als Zeitleiste mit „now"-Linie, laufender Block hervorgehoben, nächster markiert, erledigte durchgestrichen, Start/Done/Skip inline, „Anytime today" mit Abhaken und „Plan", „+ Add block"), **Habits** (Ein-Tipp-Zeilen mit Zustand und Streak, Quit-Zeilen mit „Need a reset?" und „Log urge", erledigte unter „Done today (N)" eingeklappt), **Reminders** (offener Rückblick, gestern ohne Check-in mit Link zum Nachtrag, endende Pausen, fehlende Tagesnotiz; Hinweis „never fill anything in"), **Close the day** kompakt; Desktop zweispaltig per CSS-Grid-Areas, Phone eine Spalte – D41 |
| Navigation | Seitenleiste mit Zweckzeile je Ziel; Habits/Notebook mit Zweck im Untertitel – D42 |
| Nebenbefund | Beim Löschen einer Notiz konnte kurz „Not found" aufblitzen (Einzelabfrage wurde aus dem Cache entfernt und sofort neu geladen); behoben, der Editor zeigt nach dem Löschen nichts mehr bis zur Rückkehr in die Liste |

## Prüfprotokoll

| Prüfung | Ergebnis |
|---|---|
| `npm run typecheck` / `npm run lint` | grün |
| `npm test` | 446 / 446 (neu: `today.test.ts` – Reihenfolge der Blöcke, Vortag ohne Check-in inkl. Maskierung, Nachtrag entfernt den Eintrag, endende Pausen, pausiertes Habit verlässt die Check-in-Liste; `TodayPage.test.tsx` neu geschrieben: DOM-Reihenfolge, Zeitleiste, Zusammenfassung, Erinnerungen, Einklappen, leere Agenda, Willkommenskarte); 0 Warnungen |
| `npm run test:live` | 10 / 10 mit Console-Capture – hat während der Arbeit zwei echte Fehler gefangen (verschachteltes `<p>` im leeren Agenda-Zustand; „Not found"-Flackern nach Notizlöschung) |
| `npm run smoke` | 44 / 44 (neu: Agenda- und Erinnerungsfelder, Blöcke sortiert) |
| `npm run build` | grün; Hauptchunk 368 kB (106 kB gzip) |

## Offen für deine Sichtprüfung

- Zweispaltiges Layout ab 900 px Breite: Verhältnis 1.25 : 0.95; schmale Phones stapeln Habit-Zeilen (Aktionen unter dem Namen).
- Die Zeitleiste zeigt Blöcke des Tages; Habits ohne Block erscheinen nur unter „Habits" – bewusst, damit die Agenda nur enthält, was eine Zeit hat.
- Punktzahl unverändert 90/100; die Runde ändert Struktur und Klarheit, keine Prüfgrenzen.

## Nachtrag aus der Preview (Plan)

| Befund | Fix |
|---|---|
| Aufgaben sollen über den Blöcken stehen | Reihenfolge Main Commitment → Projekte & Aufgaben → Blöcke (D44) |
| Der „Add block"-Kasten überlappte den „Blocks"-Kasten | Ursache: der leere Zustand hatte keinen Abstand nach unten (`.empty` ohne `margin-bottom`), der Knopf bzw. das Formular saß direkt darauf. Fix: gleicher Rhythmus wie Karten; „+ Add block" in die Abschnittszeile verschoben (öffnet/schließt das Formular), das Formular scrollt in den Blick, wenn man von Aufgabe, Notiz oder Habit kommt |

Geprüft: Web-Tests 24 / 24, Live-UI 10 / 10, Lint und Typecheck grün.
