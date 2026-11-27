# Runde 10 – Verbindungen und Texte (2026-11-27)

Fortsetzung. Vier kleine Ergänzungen, die Teile verbinden, und zwei Tests für Dinge, die bisher nur per Code-Lesen geprüft waren.

## Was gebaut wurde

| Bereich | Inhalt | Entscheidung |
|---|---|---|
| Habit-Seite | „Why this matters to me" auch für Build- und Reduce-Habits: im Detail-Editor erfassbar, unter der Regel als Zitat sichtbar (Quit-Habits behalten den Grund im Reset-Plan) | D54 |
| Today | Ab 18 Uhr eine **„Tomorrow"**-Karte unter „Close the day": Blöcke, Main Commitment, fällige Aufgaben von morgen, Link „Plan tomorrow" | D54 |
| Rückblick | **„Copy summary as text"**: Nenner, Vorwoche, gezeigte Habits, Plan-Zahlen, Hindernis/Änderung – private Habits nur, wenn eingeblendet; Hinweis nach dem Kopieren | D53 |
| Notizbuch | Tagesnotiz mit Platzhalter statt leerem Feld; kein Text wird eingefügt | D54 |
| Tests | `ErrorBoundary.test.tsx`: Wiederherstellungskarte statt leerer App, nur der Fehlertyp im Log, „Try again" und Routenwechsel setzen zurück; Rückblick-Test prüft den kopierten Text (inkl. „kein Klartext privater Namen") | – |

## Prüfprotokoll

| Prüfung | Ergebnis |
|---|---|
| `npm run typecheck` / `npm run lint` | grün |
| `npm test` | 460 / 460, 0 Warnungen |
| `npm run smoke` | 44 / 44 |
| `npm run test:live` | 11 / 11 |
| `npm run build` | grün |

## Nachtrag (Runde 11, gleicher Tag)

| Bereich | Inhalt |
|---|---|
| Today | Ein mit einem Habit verknüpfter Block zeigt „not checked in yet" bzw. „checked in ✓" – Block erledigt ist kein Check-in (D55) |
| Plan | Notizfeld beim Anlegen eines Blocks (Cue, Ort, erster Schritt); erscheint auf Today im Block |
| Habit-Seite | Eintrag löschen mit Inline-Grund statt Browser-Prompt |
| README | Verweis auf die aktuelle Runde korrigiert |

## Stand nach zehn Runden

Alle Befunde aus der Preview sind umgesetzt (Plan-Reihenfolge, Add-block-Kasten, Dock-Kacheln, Reset/Urge-Beschriftung, Gast-Knopf), dazu Onboarding, Today v2, Pausen, Tag kopieren, Suche, Kürzel, Vorlagen, Rückblick-Vergleich, Kalenderraster, Update-Hinweis und die Schutzmechanismen (Abmelden, Error-Boundary). Was bleibt, ist unverändert das, was nur du prüfen kannst: Sichtprüfung auf echten Geräten, Clerk und Neon live, Docker-Build.
