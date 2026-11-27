# Runde 9 – Vergleich, Überblick, Robustheit (2026-11-27)

Fortsetzung des Auftrags „so lange wie möglich weiter verbessern". Fünf Ergänzungen, jede klein, jede mit Test.

## Was gebaut wurde

| Bereich | Inhalt | Entscheidung |
|---|---|---|
| Rückblick | Zeile **„Last week: N met · N missed · N not logged – of N closed scheduled periods"** unter den Summen; `ReviewDto.previousTotals` aus denselben Habits mit derselben Privat-Regel, null ohne geplante Perioden | D49 |
| Habit-Seite | **Kalenderraster** 12 Wochen × 7 Tage über den Wochenbalken (nur tagesbasierte Habits); Farben wie im Verlaufsstreifen, nicht geplante Tage blass, künftige leer, Tooltip je Tag | D50 |
| Installierte App | Banner **„A new version of Thread is ready … Reload"**, sobald ein neuer Service Worker hinter der offenen Seite installiert wurde; kein automatischer Wechsel | D51 |
| Hülle | Fokus auf den Inhalt nach jedem Seitenwechsel (ohne Scrollen); Sprungmarke aus Runde 8 führt dorthin | D52 |
| Settings → Your data | „Last JSON backup from this device: …" bzw. „No backup downloaded from this device yet." (lokal im Browser) | D52 |

## Prüfprotokoll

| Prüfung | Ergebnis |
|---|---|
| `npm run typecheck` / `npm run lint` | grün |
| `npm test` | 457 / 457 (neu: `review-previous.test.ts` – Vorwoche inkl. Maskierung und `includePrivate`, null ohne Daten; Shell-Test für Update-Banner, Fokus und Sprungmarke; Rückblick-Fixture mit Vorwoche), 0 Warnungen |
| `npm run smoke` | 44 / 44 |
| `npm run test:live` | 11 / 11 |
| `npm run build` | grün; Hauptchunk 372 kB (107 kB gzip) |

## Eigener Fehler, gefunden durch den Test

Der neue Rückblick-Test datierte einen Check-in in die Zukunft des Testuhrwerks; die API lehnt das ab (400), also fehlte der „missed"-Tag. Der Test setzt die Uhr jetzt korrekt – die API-Regel „keine Einträge in der Zukunft" hat sich damit nebenbei noch einmal bewiesen.
