# QA-Bericht Phase F – Aufräumen und Text (2026-11-28)

Auftrag: `docs/03-umsetzungsplan.md`, Phase F. Entscheidung D81.

## Gebaut

| Punkt | Umsetzung | Dateien |
|---|---|---|
| F1 Copy-Guide | Ton, Vokabular für Objekte, Zustände (planned, open, pending, met, met in full, missed, not logged, paused, verified) und Aktionen (Check in, Start, Done, Skip, Drop, Close the day, Close the week, Undo …), der Lapse-Text, verbotene Wörter, Privatsphäre im Text. Die Ersetzungstabelle der externen Review ist vollständig angewendet (D61 + diese Runde: „Offline. Changes wait.", „Day closed.", „Week closed.", „Checked in. Undo") | `docs/04-copy.md` |
| F2 Test verbotene Wörter | Durchsucht alle `.tsx`/`.ts`-Strings und JSX-Texte in `apps/web/src` sowie `packages/core/src/text.ts` nach: shame, purity, clean streak, dopamine, hormone, detox, relapse, willpower, guilt, streak freeze, confetti, cheat day, Erkennungs-/Blockier-Versprechen, positiven Verschlüsselungsaussagen („encrypted" ohne Verneinung); prüft `LAPSE_COPY` = „Rule broken. Streak reset. Your record stays. Pick your next move." und `LAPSE_QUESTION` wörtlich | `apps/web/src/design/copy-forbidden.test.ts` |
| F3 Settings-Reihenfolge | Time (Zeitzone, Wochenstart, Tagesstart) → Privacy (Label-Anzeige mit dem Satz „This is a display setting, not encryption") → Reminders → Data (Export, Import, Markdown, Löschung) → Account (Abmelden, Einführung) → „Keyboard shortcuts" als Gerätekarte darunter | `features/settings/SettingsPage.tsx` |
| F4 Streichliste | siehe unten | – |
| F5 Nicht gebaut | Team, KI-Ratschläge, Gamification, Integrationen (Ausnahme später, optional: read-only Kalenderimport) | – |

## Streichliste (nicht leitsatztauglich)

| Entfernt | Ersetzt durch | Grund |
|---|---|---|
| `SearchPage` (`/search`) | Befehlspalette ⌘K / Ctrl+K; `/search` leitet auf Today mit offener Palette | Eine Eingabezeile für Suchen und Anlegen; eine Seite weniger |
| Diagramme (`HabitStats.tsx`, Wochenreihe, Wochentagsbalken, Risikostunden) und `GET /api/habits/:id/stats` | Sätze mit Nenner und einem Vorschlag (`Patterns.tsx`) | Diagramme verlangen Deutung; der Leitsatz verlangt eine Aussage und einen Schritt |
| Review-Symbol in der Topbar | Dock/Seitenleiste + Palette („go review") | Topbar trägt nur Suche/Befehl und Settings |
| Backup-Hinweis auf Today (D57) | „Last JSON backup from this device" in Settings → Data | Wartung ist nicht der nächste Schritt des Tages |
| Getrennte Habits-Sektion und eigene Tomorrow-Karte auf Today | Eine Zeitleiste; „Tomorrow" nur als Teil von „Close the day" | Ein Blick, eine Entscheidung |
| Bestätigungsdialoge für Notiz löschen und Habit archivieren | Toast mit „Undo" (5 s), serverseitige Gegenaktion | Dialoge nur für Unumkehrbares |

Geblieben, bewusst: „Copy summary" im Rückblick (externe Nutzung für Coach/Therapie, D53), Reorder-Modus der Habit-Liste (eine Entscheidung über Reihenfolge, keine Spielerei), Kalenderraster (Aufzeichnung ohne Score).

## Geprüft

| Prüfung | Ergebnis |
|---|---|
| `copy-forbidden.test.ts` | grün; die Verneinung „not end-to-end encrypted" (Privacy-Hinweis) ist ausdrücklich erlaubt |
| `npm test`, `npm run lint`, `npm run typecheck` | grün |
| Sichtprüfung Settings bei 375 / 1024 / 1440 | Reihenfolge wie oben (`docs/screenshots/after/settings--normal--*`) |

## Offen

- Der Copy-Guide ist deutsch (Projektsprache der Doku), die UI englisch; neue Texte sollten gegen Abschnitt „Vokabular" geprüft werden, bevor der Test sie sieht.
