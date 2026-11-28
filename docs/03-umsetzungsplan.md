# Umsetzungsplan – „Thread fertig machen" (2026-11-27)

Auftrag: die Aufgabenstellung „Make Thread a finished, best-in-class productivity app" (Phasen A–F, Definition of Done). Dieses Dokument ist die Arbeitsliste. Ein Punkt wird erst abgehakt, wenn er verifiziert ist (Test, Screenshot oder grep – steht jeweils dabei).

Leitsatz, gegen den jeder Bildschirm geprüft wird: **„Thread zeigt dir in jedem Moment genau einen nächsten Schritt und sagt dir ehrlich, wo du stehst."**

## 0 · Ausgangslage und Abgleich mit der Aufgabenstellung

Die Aufgabenstellung wurde gegen den Stand D1–D59 geschrieben. Das Repo steht bei **D69** (Commit `c249346`): drei Update-Releases aus derselben externen Review sind bereits umgesetzt (D60–D69, `docs/qa-report-13…15.md`). Was davon die Aufgabenstellung schon abdeckt, wird nicht neu gebaut, sondern geprüft und angepasst:

| Aufgabe verlangt | Stand heute | Konsequenz |
|---|---|---|
| Tokens (Abstände, Typo, Radien, Steuerhöhen, Zustandsfarben) | D62: `--fs-12…40`, `--sp-1…8`, Radien 8/14/pill, `.btn` 44 / `.btn-sm` 40 | **Neu fassen** (A1): Abstände 4–48, Typo 5 Stufen mit festen Zeilenhöhen, Radien 8/12/20, 44/36, Zustandsfarben als benannte Tokens (teal = geplant/aktiv, grün = met, rot = missed, grau gestrichelt = not logged, violett = privat). D62 wird dadurch ersetzt → neue Entscheidung. |
| Eine Komponentenbibliothek, keine Ad-hoc-Controls | `components.tsx` hat Card, Button (+Aliasse), Badge, StateBadge, RowMenu, EmptyState, Banner, Field, PageHead; Features nutzen daneben ~60 rohe `className="btn…"`-Links, rohe `<button>` (Chips, Segmente, Kacheln), eigene Zeilenklassen | **Vollständig ersetzen** (A2), Beweis per grep. |
| Main-Commitment-Bug (Segmented, grauer Primärknopf) | `.seg` ist `inline-flex` mit `padding: 4px`, aktive Segmente haben eigene Höhe; Primärknopf `disabled` ohne Grund | A1/A2: `SegmentedControl` + `Button disabledReason`. |
| Visuelle Regression (Playwright, 11 Breiten, 5 Zustände, Overflow/Touch/Kontrast) | nur jsdom-Live-Test mit axe (ohne Kontrast) | **Neu** (A4): Chromium läuft jetzt in der Sandbox (Systembibliotheken nachinstalliert, `scripts/sandbox-setup.sh`). |
| Rituale (Morgen, Tagesabschluss, Wochenrückblick als Session) | Today hat „Still open" mit Tomorrow-Zeile (D60); Review ist ein Formular | **Neu** (B). |
| ⌘K-Palette, optimistische Updates, Erreichbarkeit, Performance | Suche als eigene Route; Mutationen ohne Optimismus; kein Toast | **Neu** (C). |
| Eine Zeitleiste, Herkunftslabels, Habit-Block „Done?", Notiz → Objekt | Agenda + getrennte Habit-Liste; Beziehungszeilen (D55/D60); „Turn this note into…" als Disclosure (D66) | **Zusammenführen** (D). |
| Muster als Sätze mit Nenner | Diagramme (`Charts.tsx`, `HabitStats.tsx`), `riskWindow` im Stats-Endpunkt | **Ersetzen** (E). |
| Copy-Guide, verbotene Wörter, Settings-Reihenfolge, Streichliste | Ersetzungstabelle der Review angewendet (D61); Settings: Zeit → Privat → Erinnerungen → Daten → Kürzel → Konto | **Vervollständigen** (F). |

Abweichungen von der Aufgabenstellung, die aus den Prinzipien folgen (werden als Entscheidungen festgehalten):

- **Primärakzent = Teal.** Die Aufgabe will einen klaren Primärakzent und zugleich Violett als Farbe für „privat". Beides zusammen schließt Violett als Primärakzent aus. Teal ist bereits „jetzt/aktiv" (Now-Linie, laufender Block) – der eine nächste Schritt wird teal. Die Verlaufskante violett→teal aus D68 wird zur reinen Teal-Kante.
- **Reduce-Credit und `met_full`:** grün ist „met"; der volle Zielwert (`met_full`) bleibt unterscheidbar (gefüllt vs. Umriss), weil die Definitionen ihn kennen.
- **Pill-Radius** bleibt als vierter Wert für Badges und Pills; die Skala 8/12/20 gilt für Controls, Karten und Flächen.
- **„Offline. Changes wait."** wird wörtlich übernommen; daneben steht weiterhin, dass Entwürfe nur im Speicher liegen (Prinzip Entwürfe).
- **Lighthouse < 1 s**: wird gemessen und ehrlich berichtet (kalt und warm mit Service-Worker-Cache). Wenn der Wert unter Standard-Drosselung nicht erreichbar ist, steht die Zahl im Bericht, nicht ein Haken.

## Phase A – GUI-Fundament und Responsive-Fix

### A0 · Vorher-Aufnahmen (vor jeder Code-Änderung)
- [x] Playwright-Harness (`playwright.config.ts`, `e2e/`) mit eigener API (Port 8788, frische PGlite-Datenbank `.data/e2e`) und eigenem Vite (5174); Anmeldung über den Dev-Identitätsanbieter; Seeding über die API; Dev-Banner im Screenshot ausgeblendet (dokumentiert).
- [x] Baseline-Lauf `E2E_MODE=baseline`: alle Hauptbildschirme, Zustände „first run / normal / all done / offline / error", 11 Breiten; Prüfungen laufen, schlagen aber nicht fehl, Ergebnis in `e2e/output/baseline/report.json`.
- [x] Vorher-Bilder 375/1024/1440 (normal) nach `docs/screenshots/before/`.
- **Akzeptanz:** Baseline-Report vorhanden; Zahlen (Overflow, abgeschnittene Knöpfe, Touch-Ziele, Kontrast) im Abschlussbericht.

### A1 · Tokens in `app.css`
- [x] Abstände `--sp-4 … --sp-48` (4/8/12/16/24/32/48).
- [x] Typo `--fs-12/14/16/20/28` mit festen Zeilenhöhen `--lh-*` (16/20/24/28/34); `--fs-40` entfällt.
- [x] Radien `--r-8/--r-12/--r-20` (+ `--r-pill`); Karten 20, Controls 12, kleine Flächen 8.
- [x] Steuerhöhen `--control: 44px`, `--control-dense: 36px` (dense nur ≥ 640 px).
- [x] Zustandsfarben: `--c-active` (teal), `--c-met` (grün), `--c-missed` (rot), `--c-nolog` (grau, gestrichelt), `--c-private` (violett); alle `--st-*`-Nutzungen umgestellt; Legenden und Kalender folgen.
- [x] Primärakzent teal (`.btn-primary`), Kante teal, Wortmarke teal.
- **Akzeptanz:** `grep -cE "font-size: *[0-9]" app.css` = 0; kein `--st-`, kein `--fs-40`; Dateien: `apps/web/src/design/app.css`.

### A2 · Eine Komponentenbibliothek (`components.tsx`)
- [x] `Button`: primary / secondary / ghost / danger; `size="dense"`; `disabledReason` (sichtbarer Hilfetext + `aria-describedby`); kein ausgegrauter Primärknopf ohne Grund.
- [x] `ButtonLink` (Router-Link in Knopfform) – ersetzt alle `className="btn …"`-Links.
- [x] `SegmentedControl`: 100 % Breite, gleich breite Segmente, gleiche Höhe, aktive Fläche *innerhalb* der Spur, `role="radiogroup"`, Pfeiltasten (roving tabindex).
- [x] `Card` mit `level="hero" | "default" | "quiet"`.
- [x] `Row` (leading / body / trailing; `kind="action" | "record" | "history"`).
- [x] `Badge` (Art/Attribut) und `StatePill` (Periodenzustand, Farbe + Glyphe + Text).
- [x] `OverflowMenu` (aus `RowMenu`).
- [x] `Toast` + `ToastProvider` + `useToast()` mit Undo (5 s, `role="status"`).
- [x] `EmptyState` mit **genau einer** Aktion (`action`-Prop; Kinder nur Text).
- [x] `Chip`, `ChoiceCard`, `Disclosure`, `Actions` (Formular-Aktionsleiste), `Stat`.
- [x] Alle Features umgestellt: Today, Habits, HabitDetail, NewHabit, RuleForm, PrivateCommitmentSetup, ResetPanel/Sheet, Backfill, AfterLapse, CheckinControls, Notebook/NoteEditor, Plan, Review, Settings/Reminders/Data, Welcome, Search, AppShell.
- **Akzeptanz (grep, alle 0 in `apps/web/src/features` und `apps/web/src/app`):** `className="btn`, `className={\`btn`, `className="badge`, `"glass card`, `-row"`, `<button` (außer in `design/`), `className="seg"`, `className="chip`. Beweis steht im QA-Bericht.

### A3 · Layoutregeln
- [x] `Actions`: unter 640 px volle Breite (gestapelt), ab 640 px rechtsbündig mit Auto-Breite – umgesetzt als Container-Query auf dem Formular-Container (Karte < 480 px ⇔ Viewport < 640 px bei Standardabständen).
- [x] Knopfreihen: `flex-wrap` + `gap`, `min-width: 0`, kein Abschneiden (`white-space: nowrap` nur mit Platz, sonst Umbruch).
- [x] Keine festen Pixelbreiten auf Controls (grep `width: 1[0-9][0-9]` / `style={{ width:` → 0 in Features).
- [x] Container-Queries: `.card { container-type: inline-size }`, `grid2` und Formularzeilen reagieren auf die Kartenbreite.
- [x] Desktop: Lese-Bildschirme max. 720 px (Habit-Detail, Notizeditor, Settings, New habit, Welcome); Plan und Review zweispaltig ab 1100 px.
- **Akzeptanz:** Playwright-Prüfungen (A4) grün; Bilder bei 320 und 1920 gesichtet.

### A4 · Visuelle Regression (Playwright)
- [x] Bildschirme: Today, Habits, Habit-Detail, New habit, Notebook (Liste + Editor), Plan, Review, Settings, Welcome; dazu Palette, Morgen-Pass, Tagesabschluss, Review-Schritt „eine Änderung".
- [x] Zustände je Bildschirm: first run, normal day, everything done, offline, error.
- [x] Breiten 320, 360, 375, 414, 600, 768, 900, 1024, 1280, 1440, 1920.
- [x] Automatische Prüfungen (Lauf schlägt fehl): horizontaler Overflow (Dokument und Elemente), abgeschnittener Knopftext, Touch-Ziel < 44×44 bei ≤ 414 px (Knöpfe, Links in Knopfform, Eingaben, Segmente, Zeilenmenüs, Kacheln; Fließtext-Links ausgenommen und benannt), Kontrast unter WCAG AA (axe `color-contrast`, Verstöße serious/critical).
- [x] Sichtprüfung der Bilder; Unebenheiten in einer Liste im QA-Bericht (`qa-report-phase-a.md`), danach behoben.
- **Akzeptanz:** `npm run e2e` grün; `e2e/output/after/report.json` ohne Verstöße.

### A5 · Glass mit Charakter, lesbar
- [x] Mesh-Hintergrund nach Tageszeit (kühl morgens, warm abends) über `data-daypart` am `<html>`, abgeleitet aus der Planungsminute von `/api/today` (Fallback Gerätestunde); keine Animation, Wechsel nur beim Laden/Refetch.
- [x] Kartenopazität so, dass Fließtext und `--muted` AA erreichen (axe-Kontrast in A4 ist die Messung).
- [x] Ein Primärakzent (teal); Bewegung nur bei Zustandswechseln (150–200 ms), `prefers-reduced-motion` respektiert.
- **Akzeptanz:** Kontrastprüfung grün bei allen Breiten und Zuständen; Entscheidung D70–D72 eingetragen.

### A6 · Bericht
- [x] `docs/qa-report-phase-a.md`: gebaut, geprüft (Breiten, Zustände, Zahlen vorher/nachher), offen.

## Phase B – Rituale

### B1 · Morgen-Pass
- [x] Karte auf Today beim ersten Öffnen nach Tagesstart (gerätelokal gemerkt: `thread.morning.<date>`); drei Schritte: Main Commitment → Block dafür → „Which rule will be hard today?" (markiert ein Habit: `day_plans.hard_habit_id`, Migration 0022); jeder Schritt überspringbar; „Skip today" blendet den Pass für den Tag aus, ohne Spur im Datensatz.
- [x] Das markierte Habit trägt auf Today die Zeile „Hard today" und steht in der Zeitleiste oben bei „Anytime".
- **Tests:** API (hard habit setzen/leeren, Owner-Trennung), Web (Schritte, Skip, nur einmal pro Tag), Privacy (nur Label).
- **Akzeptanz:** ≤ 60 s mit drei Taps durchlaufbar; keine automatische Erzeugung von Einträgen.

### B2 · „Close the day" als geführter Ablauf
- [x] Ersetzt die Tomorrow-Zeile: Schritte 1) offene Habits eintragen oder bewusst „leave not logged", 2) offene Aufgaben auf morgen schieben oder droppen, 3) Main Commitment für morgen (optional), 4) ein Satz ins Journal (optional); Endzustand „Day closed." (`day_plans.closed_at`, Migration 0022, `POST /api/plan/:date/close` / `…/reopen`).
- [x] Nichts wird automatisch geloggt; „leave not logged" erzeugt keinen Eintrag.
- **Tests:** API (close/reopen, Owner-Trennung, Export/Import der Spalte), Web (Ablauf, Endzustand, Reopen).
- **Akzeptanz:** Still open zeigt nach Abschluss „Day closed." mit dem, was offen blieb.

### B3 · Wochenrückblick als Session
- [x] Feste Reihenfolge: 1 Zahlen mit Nennern → 2 Rückblick auf die Änderung der Vorwoche → 3 ein Hindernis → 4 eine Änderung (Aufgabe / Block / Regeländerung) → 5 nächste Woche skizzieren (Wochenleiste der Folgewoche, Main Commitment für den ersten Tag optional); Endzustand „Week closed." (`reviews.completed_at`).
- **Tests:** Web (Schritte, Endzustand, Wiederöffnen), bestehende API-Tests.
- **Akzeptanz:** Private Habits weiter nur per Opt-in sichtbar; jede Quote mit Nenner.

### B4 · Bericht
- [x] `docs/qa-report-phase-b.md` (Berichte heißen `qa-report-phase-<a–f>.md`).

## Phase C – Geschwindigkeit wie ein Profi-Werkzeug

### C1 · Befehlspalette ⌘K / Ctrl+K
- [x] `packages/core/src/commands.ts`: Parser für `task <Titel> [heute|tomorrow|mon…sun] [HH:MM] [#Projekt]`, `check in <Label>`, `block [HH[:MM]]-[HH[:MM]] <Titel>`, `note <Text>`, `go <Ziel>`, sonst Suche; Datumslogik relativ zu `today` und `weekStart` vom Server (nie Geräteuhr). Tests für alle Ausdrücke, Grenzen (24:00, Wochenenden, „fri" am Freitag = nächster Freitag).
- [x] `apps/web/src/app/CommandPalette.tsx`: Öffnen per ⌘K/Ctrl+K und Knopf; Suche (bestehender `/api/search`), Navigation, Aktionen; private Habits nur per Label; Tastatur komplett; ersetzt `/search` (Route leitet auf Today mit offener Palette).
- **Akzeptanz:** Privacy-Test (kein privater Name in der Palette, auch nicht in Vorschlägen); `SearchPage` entfernt und in der Streichliste.

### C2 · Optimistische Updates + Toast „Undo"
- [x] `packages/core/src/optimistic.ts`: `applyCheckinOptimistically(habit, entry)` – spiegelt die Engine-Regeln für die laufende Periode (Tests gegen `evaluateHabit`).
- [x] Mutationen mit `onMutate`/Rollback: Check-in, Aufgabe erledigen, Block start/done/skip, Main Commitment done, Notiz anlegen; Toast „Checked in. Undo" (5 s); Undo = serverseitige Gegenaktion (Eintrag löschen mit Grund `undo`, Aufgabe wieder öffnen, Blockstatus zurück, Notiz löschen).
- [x] Bestätigungsdialoge nur noch für Unumkehrbares (Habit endgültig löschen, Aufgabe/Block löschen, Abmelden mit Entwürfen); Notiz löschen und Habit archivieren bekommen Undo (Notiz: `POST /api/notes/:id/restore`).
- **Akzeptanz:** Tests für Rollback bei Fehler; Undo-Toast nie mit privatem Namen.

### C3 · Erreichbarkeit – jede Kernaktion in höchstens einem Tipp von Today

| Kernaktion | Von Today aus | Taps |
|---|---|---|
| Check-in (Build boolean, Quit) | Zeile in der Zeitleiste / „Anytime" → Knopf | 1 |
| Check-in (Build mit Menge, Reduce) | Zeile → Schnellwert-Chip bzw. „+1" | 1 (Eingabe eines freien Werts: 2) |
| Aufgabe erledigen | Haken an der Aufgabenzeile | 1 |
| Block starten / beenden | Start / Done an der Blockzeile | 1 |
| Notiz anlegen | „Write one" in Still open (Journal) oder ⌘K „note …" | 1 |
| Reset-Plan öffnen | „Need a reset?" an der Quit-Zeile | 1 |
| Main Commitment erledigen | Done an der Pin-Karte | 1 |

- [x] Tabelle gegen die Implementierung geprüft (`apps/web/src/features/today/reachability.test.tsx`: jede Kernaktion ein aktiviertes Bedienelement auf Today, nicht hinter zugeklappten Abschnitten).

### C4 · Performance
- [x] Lighthouse Mobile gegen `vite preview` (Produktions-Build) für `/today`: kalt und warm (SW-Cache); Zahlen im Bericht; Optimierungen: Vorladen von `/api/today`, kleinere Initial-Chunks, keine blockierenden Fonts.
- [x] Offline: gecachte Hüllenansicht mit „Offline. Changes wait." (Banner-Text wörtlich) + Hinweis, dass Entwürfe nur im Speicher liegen; SW cached weiterhin nie API-Antworten.
- **Akzeptanz:** Messprotokoll mit Methodik; Entwurfsregel unverändert (Test `useSignOut`/NoteEditor bestehen).

### C5 · Bericht
- [x] `docs/qa-report-phase-c.md`.

## Phase D – Sichtbare Beziehungen

- [x] D1 Eine Zeitleiste auf Today: Blöcke, fällige Aufgaben und Habits ohne Block („Anytime") in einer Liste; die getrennte Habits-Sektion entfällt; erledigte Habits unter „Done today" eingeklappt; jede Zeile mit Herkunft („from Plan", „rule: <Label>", „from note", Projektname).
- [x] D2 Habit-Blöcke: „Start"; nach Ablauf einmal inline „Done?" – erst der Tipp loggt den Block; der Habit-Check-in bleibt getrennt und steht daneben.
- [x] D3 Notizen: „Turn into…" als Menü (Habit, Aufgabe, Block); Habit-Seite zeigt die drei neuesten verknüpften Notizen mit Datum oben in „Connections".
- [x] D4 Beziehungslabels überall, wo Objekte verknüpft sind (Aufgabe → Habit/Notiz, Block → Habit/Aufgabe, Review-Änderung → Aufgabe/Block, Notiz → Habit).
- **Tests:** TodayPage (Reihenfolge, Herkunft, „Done?"), NoteEditor, HabitDetail.
- [x] D5 Bericht `docs/qa-report-phase-d.md`.

## Phase E – Einsichten statt Diagramme

- [x] E1 `packages/core/src/patterns.ts`: Muster als Sätze mit Nenner – Wochentag („Missed 4 of 6 Fridays."), Urge-Fenster („Most urges between 21:00 and 23:00 (9 of 14)."), Nicht-geloggt-Häufung („Not logged on 5 of 8 weekends."). Schwellen im Code dokumentiert: mindestens 6 geschlossene Perioden am betreffenden Wochentag und Anteil ≥ 50 %; mindestens 10 Urges und Fenster ≥ 40 %. Tests.
- [x] E2 Jedes Muster bietet genau einen Ein-Tipp-Vorschlag: Block am betreffenden Wochentag nächste Woche, tägliche Erinnerung vor dem Fenster, Regeländerung ab nächster Periode (öffnet den Regeleditor). Ausführung mit Toast + Undo.
- [x] E3 Review: „Blocks planned 12, kept 8." neutral; Muster-Abschnitt (höchstens drei Sätze).
- [x] E4 Diagramme entfernt (`Charts.tsx` bis auf `StripWeek`, `HabitStats.tsx`, Stats-Endpunkt), Kalenderraster bleibt als Aufzeichnung.
- [x] E5 Bericht `docs/qa-report-phase-e.md`.

## Phase F – Aufräumen und Text

- [x] F1 Copy-Guide vollständig umgesetzt (Tabelle der Review + Ton/Vokabular); `docs/04-copy.md` (Ton, Vokabular für Zustände und Aktionen, verbotene Wörter).
- [x] F2 Test `apps/web/src/design/copy-forbidden.test.ts`: durchsucht alle UI-Strings (`.tsx` in `apps/web/src`, `packages/core/src/text.ts`) nach verbotenen Wörtern (shame, purity, dopamine, hormone, clean streak, detox, relapse, guilt, willpower, streak freeze, confetti …).
- [x] F3 Settings-Reihenfolge: Time → Privacy → Reminders → Data → Account (Kürzel unter Account „This device").
- [x] F4 Streichliste (nicht leitsatztauglich): `SearchPage` (→ Palette), Diagramme (→ Sätze), Topbar-Suchsymbol, „Copy summary"? (bleibt: externe Nutzung), Reorder-Modus? (bleibt: eine Entscheidung der Reihenfolge). Endgültige Liste im Bericht.
- [x] F5 Nicht gebaut: Team, KI-Ratschläge, Gamification, Integrationen (Ausnahme später: read-only Kalenderimport).
- [x] F6 Bericht `docs/qa-report-phase-f.md`.

## Prinzipien → Tests (Abschnitt 1 der Aufgabe)

| Prinzip | Test |
|---|---|
| Nicht geloggt bleibt nicht geloggt; nichts wird automatisch ausgefüllt | `packages/core/test/engine.test.ts`, `apps/api/test/today.test.ts` (Tagesabschluss „leave not logged" erzeugt keinen Eintrag – neu in B2) |
| Miss bricht, ruhiger Tag stoppt nur | Engine-Tests (bestehend) |
| Reduce nur nach Bestätigung, Überschreitung endgültig | Engine- und Check-in-Tests (bestehend), `optimistic.test.ts` (neu) |
| Jede Quote nennt ihren Nenner | `review.test.ts`, `patterns.test.ts` (neu) |
| Keine Scham-/Reinheits-/Gesundheitsbegriffe | `copy-forbidden.test.ts` (neu) |
| Lapse-Text wörtlich + genau eine Frage | `AfterLapse`-Test (bestehend) + Forbidden-Test prüft die Konstante |
| Privatsphäre (Today, Listen, Suche, Review, URLs, Titel, Benachrichtigungen, Logs, Palette, Undo-Toasts) | `privacy.test.tsx` (neu, Web) + API-Tests (bestehend: search, today, reminders) |
| Server ist Autorität für Zeit | `day-start.test.ts`, Palette-Parser nimmt `today` vom Server (Test) |
| Entwürfe nur im Speicher, Warnung vor Verlust | NoteEditor-/Sign-out-Tests (bestehend) |
| Benachrichtigungen nur Zahlen | `reminders.test.ts` (bestehend) |

## Definition of Done – Zuordnung

| DoD | Phase | Nachweis |
|---|---|---|
| Main-Commitment-Bug und ähnliche Layoutfehler bei 11 Breiten; Overflow/Touch/Kontrast grün | A | `npm run e2e` |
| Keine Ad-hoc-Controls | A2 | grep im Bericht |
| Morgen-Pass, Tagesabschluss, Wochenrückblick als Abläufe | B | Web-Tests, Screenshots |
| ⌘K, Optimismus mit Undo, Today < 1 s | C | Tests, Lighthouse-Protokoll |
| Zeitleiste, Beziehungslabels, Notiz → Objekt per Menü | D | Tests, Screenshots |
| Muster-Sätze mit Nenner und einem Vorschlag | E | Core-Tests |
| Jedes Prinzip durch Tests abgedeckt | alle | Tabelle oben |
| Doku: Entscheidungen, Plan, Copy-Guide, QA-Berichte | alle | `02-entscheidungen.md` (D70–D81), dieses Dokument, `04-copy.md`, `qa-report-phase-*.md`, `qa-report-final.md` |
| Abschlussbericht mit Vorher/Nachher bei 375/1024/1440 | Ende | `docs/qa-report-final.md`, `docs/screenshots/before|after/` |

## Arbeitsweise

Pro Phase: Plan → Umsetzung → Tests (unit, API, e2e) → Bilder ansehen → beheben → wiederholen, bis sauber. Die Suite bleibt grün (`npm test`, `npm run lint`, `npm run typecheck`, `npm run smoke`, `npm run test:live`, `npm run e2e`). Kleine Commits je Punkt. Nach jeder Phase ein Bericht.

Sandbox-Hinweis: Die Umgebung setzt sich gelegentlich zurück (Abhängigkeiten und Systempakete weg, Repo und Dev-Datenbank bleiben). `scripts/sandbox-setup.sh` stellt alles in einem Schritt wieder her.
