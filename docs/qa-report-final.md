# Abschlussbericht – „Make Thread a finished, best-in-class productivity app" (2026-11-28)

Auftrag: Phasen A–F mit Definition of Done. Arbeitsliste: `docs/03-umsetzungsplan.md` (alle Punkte abgehakt, jeder mit Nachweis). Entscheidungen D70–D81 in `docs/02-entscheidungen.md`. Berichte je Phase: `docs/qa-report-phase-a.md` … `-f.md`. Commits: `d48ce6d` (Harness + Baseline), `ac6150a` (Phase A), `e882a0a` (Phase B), `b85314a` (Phasen C–E), Abschluss-Commit (Harness-Token, Prefetch, Berichte).

Leitsatz, gegen den gebaut wurde: **„Thread zeigt dir in jedem Moment genau einen nächsten Schritt und sagt dir ehrlich, wo du stehst."**

## Definition of Done – Stand

| DoD | Stand | Nachweis |
|---|---|---|
| Main-Commitment-Bug und Layoutfehler bei 11 Breiten behoben; automatische Prüfungen (Overflow, abgeschnittene Knöpfe, Touch-Ziele, Kontrast) grün | **erfüllt** | `npm run e2e`, Modus `after`: 473 Aufnahmen (first run 88, normal 132 inkl. Palette, offline 88, error 77, everything done 88), 0 Befunde (`docs/screenshots/after/report.json`, Lauf vom 2026-11-28, 17,8 min); Baseline davor: 429 Aufnahmen, 154 mit Befund (1 706 Touch-Ziele, 93 Overflow) |
| Keine Ad-hoc-Controls | **erfüllt** | grep in `features/` und `app/`: `className="btn` 0, `` className={`btn `` 0, `className="badge` 0, `"glass card` 0, `-row"` 0, `<button` 0, `className="seg"` 0, `className="chip` 0 |
| Rituale als geführte Abläufe (Morgen-Pass, Tagesabschluss, Wochenrückblick) | **erfüllt** | `MorningPass.test.tsx`, `TodayPage.test.tsx`, `ReviewPage.test.tsx`, API `day-close.test.ts`; Bilder `today-morning-pass--*`, `today-close-day--*`, `review-change-step--*` |
| ⌘K-Palette, optimistische Updates mit Undo | **erfüllt** | `commands.test.ts`, `optimistic.test.ts`, `privacy.test.tsx`, `live-ui.test.tsx`; Bild `today-palette--*` |
| Today interaktiv < 1 s (Lighthouse Mobile) | **nicht erfüllt** | FCP 0,77 s, aber LCP/TTI kalt 2,7 s, warm 1,3–1,6 s (Median aus je drei Läufen, simuliertes langsames 4G + 4× CPU; `docs/perf/lighthouse-today.json`). Startpfad um 40 kB gzip verkleinert, Today parallel zu `/api/me` vorgeladen; die verbleibende Kette Skript → Token → Daten braucht zwei Netzrunden, die mit dem heutigen Auth-Modell (Bearer-Token aus dem SDK) nicht wegfallen. Details `docs/qa-report-phase-c.md` |
| Gemeinsame Zeitleiste, Beziehungslabels, Notiz → Objekt per Menü | **erfüllt** | `TodayPage.test.tsx`, `reachability.test.tsx`, Live-Test Notebook; Bilder `today--normal--*`, `notebook--normal--*` |
| Muster als Sätze mit Nenner und genau einem Vorschlag | **erfüllt** | `packages/core/test/patterns.test.ts`, `apps/api/test/patterns.test.ts`, `Patterns.test.tsx` |
| Jedes Prinzip durch Tests abgedeckt | **erfüllt** | Tabelle „Prinzipien → Tests" in `docs/03-umsetzungsplan.md`; neu in dieser Runde: `privacy.test.tsx`, `copy-forbidden.test.ts`, `reachability.test.tsx`, `optimistic.test.ts`, `commands.test.ts`, `patterns.test.ts` (core + API), `day-close.test.ts` |
| Doku: Entscheidungen, Plan, Copy-Guide, QA-Berichte | **erfüllt** | D70–D81; `03-umsetzungsplan.md`; `04-copy.md`; `qa-report-phase-a…f.md`; README und `docs/setup.md` (Gate, Lighthouse, Sandbox) |
| Abschlussbericht mit Vorher/Nachher bei 375 / 1024 / 1440 | dieses Dokument | unten |

## Prüfläufe zum Abschluss

| Prüfung | Ergebnis |
|---|---|
| `npm run typecheck`, `npm run lint` | grün |
| `npm test` | 600 bestanden, 11 übersprungen (57 Dateien; die Live-Datei läuft nur mit `LIVE_API`) |
| `npm run test:live` | 11 / 11 |
| `npm run smoke` | 47 / 47 |
| `npm run e2e` (Modus `after`, 11 Breiten × 5 Zustände + Rituale + Palette) | 7 / 7 Schritte, 473 Aufnahmen, 0 Befunde |
| `npm run e2e:quick` (375 / 1024 / 1440) nach der letzten CSS-Korrektur (Notizliste, siehe Sichtprüfung) | 7 / 7 Schritte, 0 Befunde (5,0 min); die Bilder in `docs/screenshots/after/` stammen aus diesem Lauf, `report.json` aus dem vollen Lauf |
| Lighthouse Mobile (`scripts/perf-lighthouse.mjs`) | kalt 96 / warm 100 (Performance-Score); Zahlen oben |

## Vorher / Nachher je Hauptbildschirm

Alle Bilder liegen in `docs/screenshots/before/` (Stand vor Phase A, Commit `d48ce6d`) und `docs/screenshots/after/` (Abschlusslauf). Je Bildschirm 375 px (Phone, dazu `--fold` = erster Bildschirm), 1024 px und 1440 px, Zustand „normal day" (Welcome: „first run").

| Bildschirm | Vorher | Nachher | Was sich geändert hat |
|---|---|---|---|
| Today | `before/today--normal--{375,1024,1440}.jpg` | `after/today--normal--{375,1024,1440}.jpg` | Eine Zeitleiste statt Agenda + Habit-Liste; genau ein primärer Knopf; Herkunft je Zeile; Still open mit „Close the day"; Morgen-Pass (`after/today-morning-pass--*`), Tagesabschluss (`after/today-close-day--*`), Palette (`after/today-palette--*`) |
| Habits | `before/habits--normal--*` | `after/habits--normal--*` | `Row`/`StatePill`, neutrale Art-Badges, 44-px-Ziele, Zustandsfarben D71 |
| Habit-Detail | `before/habit-detail--normal--*` | `after/habit-detail--normal--*` | Muster-Sätze statt Diagramme, Kalenderraster bleibt; Archivieren mit Undo; 720-px-Lesebreite |
| New habit | `before/new-habit--normal--*` | `after/new-habit--normal--*` | `ChoiceCard`, `SegmentedControl`, Knöpfe mit Grund |
| Notebook | `before/notebook--normal--*` | `after/notebook--normal--*` | „Turn into…"-Menü, Löschen mit Undo, Zeilenfamilie `record` |
| Plan | `before/plan--normal--*` | `after/plan--normal--*` | Main-Commitment-Segmente in voller Breite und gleicher Höhe, kein grauer Primärknopf ohne Grund, zwei Spalten ab 1100 px, Zeilenmenüs, optimistische Aufgaben- und Blockaktionen |
| Review | `before/review--normal--*` | `after/review--normal--*` | Session in fünf Schritten mit „Week closed."; `after/review-change-step--*`; Muster-Abschnitt; „Blocks planned N, kept M, skipped K." |
| Settings | `before/settings--normal--*` | `after/settings--normal--*` | Reihenfolge Time → Privacy → Reminders → Data → Account; Privacy-Satz; Save mit Grund |
| Welcome | `before/welcome--first-run--*` | `after/welcome--first-run--*` | Komponentenbibliothek, Knopfreihen umbrechend, Kontrast |

Zustände bei 375 px: `after/today--{first-run,all-done,offline,error}--375.jpg` (vorher: `before/today--*--375.jpg`). Offline zeigt den Banner „Offline. Changes wait. Drafts stay in memory on this device – don't refresh."; Fehler zeigt den Fehlerbanner mit „Retry" statt leerer Fläche.

## Sichtprüfung des Abschlusslaufs

Durchgesehen: Today (375 fold, 1440), Palette (375 fold, 1440), Plan (375 fold), Habit-Detail (1024), Notebook (1024), Review-Schritt (375), Settings (375). Befund: In der Notizliste bei 1024 px wurde ein langer Titel an der Spaltenkante abgeschnitten statt mit Auslassungspunkten gekürzt (`min-width: 0` fehlte am Grid-Kind). Behoben in `app.css` (`.note-list`, `.note-item`), danach `npm run e2e:quick` bei 375 / 1024 / 1440 ohne Befund und Bild erneut gesichtet. Sonst keine Layoutfehler; Hinweis zur Palette unten unter „Offen".

## Prinzipien – wo sie geprüft werden

| Prinzip | Nachweis |
|---|---|
| Nicht geloggt bleibt nicht geloggt; nichts wird automatisch ausgefüllt | Engine-Tests; „Leave the rest not logged" ohne Request (`TodayPage.test.tsx`); Morgen-Pass „Skip today" ohne Schreibzugriff; Block „Done?" erst auf Tipp |
| Miss bricht, ruhiger Tag stoppt nur; Reduce-Credit nur nach Bestätigung, Überschreitung endgültig | `engine.test.ts`, `optimistic.test.ts` |
| Jede Quote nennt ihren Nenner | `review.test.ts`, `patterns.test.ts` (core, API), Review-Texte |
| Keine Scham-, Reinheits-, Dopamin-, Hormon-, Gesundheitsbegriffe, kein „clean streak", keine Gamification, kein Konfetti | `copy-forbidden.test.ts`; nichts davon gebaut |
| Lapse-Text wörtlich + genau eine Frage | `copy-forbidden.test.ts` (Konstanten), `AfterLapse`-Tests |
| Privat: Name nur auf der eigenen Habit-Seite | `privacy.test.tsx` (Today, Toast, Palette), API-Tests search/today/review/patterns/reminders; Palette und Toasts nennen nur Label bzw. Handlung |
| Server ist Autorität für Zeit | `day-start.test.ts`, `commands.test.ts` (Parser bekommt `today`/`weekStart`), API-Test Urge-Fenster in Europe/Berlin |
| Entwürfe nur im Speicher, Warnung vor Verlust | NoteEditor-/Sign-out-Tests; Offline-Banner |
| Benachrichtigungen nur Zahlen | `reminders.test.ts` |
| UI Englisch, Doku Deutsch, Single-User, PWA, dunkles Glass | unverändert |

## Nicht gebaut (Auftrag § 3 F)

Team-Funktionen, KI-Ratschläge, Gamification, Integrationen. Einzige spätere Option: read-only Kalenderimport.

## Offen

- **Today < 1 s** unter Lighthouse-Mobile-Drosselung (siehe oben). Nächster Schritt wäre ein Auth-Modell ohne Token-Rundreise vor dem ersten Datenabruf.
- Die Palette zeigt das Fälligkeitsdatum in der Vorschau als ISO-Datum („due 2026-11-29"); Plan und Today schreiben „Nov 29". Kleine Textangleichung, nach dem Gate-Lauf nicht mehr angefasst, damit die Aufnahmen zum Code passen.
- Muster brauchen sechs geschlossene Wochentage; die Screenshot-Datenbank (Habits von heute) zeigt daher keine. Nachweis über Tests.
- Echte Geräte (iOS-Safari-Blur, Tastatur-Einblendung, Push) bleiben außerhalb der Sandbox prüfbar.

## Nachtrag 2026-11-28 (vormittags)

- **D82 – Aufgaben an zweiter Stelle auf Today.** In „Anytime today" stehen die fälligen und überfälligen Aufgaben jetzt vor den offenen Habit-Zeilen (Rückmeldung aus der Preview). `TodayPage.test.tsx` prüft die Reihenfolge; Primärregel und Herkunftslabels unverändert.
- **D83 – Kontrast unabhängig von der Tageszeit.** Der erste Gate-Lauf am Vormittag fiel auf Welcome mit zehn Kontrast-Befunden (3,5–4,3:1) aus: Alle bisherigen Läufe hatten nachts stattgefunden und damit nur die Nachtpalette des Mesh geprüft. Die Alphas der Tages-, Morgen- und Abendglows sind jetzt so begrenzt, dass kein Glow heller ist als der Hauptglow der Nachtpalette; die Kontrastprüfung in `e2e/lib.ts` setzt den Text über die Glows aller vier Paletten zusammen. Damit ist das Ergebnis des Gates nicht mehr davon abhängig, wann es läuft.
- Prüfung danach: `npm run e2e:quick` (375 / 1024 / 1440, alle Zustände) 7 / 7 Schritte, 0 Befunde; `docs/screenshots/after/` mit diesem Lauf aufgefrischt (Morgenpalette im Bild); `npm test`, `npm run lint`, `npm run typecheck` grün. Der volle Lauf über 11 Breiten vom Abschluss (473 Aufnahmen) bleibt die Referenz für die Breiten; die Palettenprüfung deckt ihn seit D83 mit ab.
