# Runde 14 – Update-Release 1: der Kerntag fühlt sich fertig an (2026-11-27)

Auftrag: Release 1 aus `docs/update-plan.md` (abgeleitet aus der externen Review `docs/reviews/2026-11-27-external-review.md`), mit deinen drei Entscheidungen: „Reduce" bleibt, der Opt-in „Show N private (masked)" im Rückblick bleibt, ein fehlendes Main Commitment ist nur ein stiller Link.

## 1 · Today-Hierarchie (D60)

| Bereich | Vorher | Nachher |
|---|---|---|
| Abschnitte | Your day · Habits · Reminders · Close the day · Tomorrow (ab 18 Uhr) · Backup-Hinweis | **Your day · Habits · Still open** |
| Primäres Element | jede Zeile mit eigenem gefüllten Knopf | **genau eines**: die Aktion des gerade laufenden Blocks, sonst der Check-in des ersten offenen Habits; alle anderen Knöpfe sekundär (Umriss) oder still (Text) |
| Main Commitment | Karte mit Knopf „Choose one thing" auch wenn leer | gesetzt: einzige gefüllte Fläche der Agenda (`.pin.emphasis`), erledigt: tritt zurück; leer: „No main commitment yet. Choose one thing ›" als stille Zeile |
| Blöcke | jede Glass-Karte gleich schwer, erledigte durchgestrichen in der Liste | erledigte/übersprungene eingeklappt unter **„Earlier today (N)"**; offene als ruhige Umrisse ohne Glow/Blur; der laufende mit Teal-Ring |
| Beziehungen | „habit: Name · not checked in yet" | **„Habit Name · check in separately / checked in ✓"**, „Task Titel · finish this", Notiz als Cue |
| Überfällig | rot (Quit-Ton) | **bernstein** (`badge-reduce`); Rot bleibt dem bestätigten Miss vorbehalten |
| Still open | zwei Karten (Reminders, Close the day) mit zwei Ehrlichkeitssätzen | eine Karte: offene Check-ins (mit „events recorded, total unconfirmed" bei Reduce), Main Commitment, Blöcke, fällige Aufgaben, gestern ohne Check-in (Link „Log a past day"), endende Pausen, offener Rückblick, Tagesnotiz („Write one" / „Open"), ab 18 Uhr **eine Zeile „Tomorrow: …"** mit „Plan tomorrow"; ein Satz: „Nothing is recorded until you check in."; leer: „Nothing is waiting for a check-in." + „all clear" |
| Backup | Hinweis auf Today (D57) | entfällt auf Today; der lokale Hinweis bleibt in Settings → Your data |
| Titelzeile | Notiz-Knopf rechts oben | entfällt; die Tagesnotiz steht in Still open |

`CheckinControls` bekommt `emphasis="primary" | "secondary"`: nur die eine Zeile rendert ihren Hauptknopf als `btn-primary`. Die Reset-Einstiege (`Need a reset?` / `Continue the reset plan`) behalten den Akzent – bewusste Abweichung von der Review, siehe Plan.

## 2 · Textvertrag (D61)

Angewendet (Datei → alt → neu):

- Today: „Nothing planned for today" → „No blocks planned yet" + „Choose one thing to focus on, then add time if it helps."; „Nothing scheduled today" → „No habits are due today."; „Everything scheduled today has a check-in." → „All habits due today have a check-in."; „Close the day" → „Still open"; „Reminders never fill anything in …" / „… nothing is filled in for you." → „Nothing is recorded until you check in."; „Reset plan active · {Label}" → „A reset plan is open · {Label}".
- Habits: „Edit rule" → „Change rule"; „current streak · verified" → „days/weeks in a row · verified"; „No entries in this range." → „No check-ins in this range."; „Why this matters to me" → „Why I chose this rule" (Detail-Editor, Reset-Plan, privates Preset); Knopf bei laufendem Plan „Reset plan active – open it" → „Continue the reset plan" (keine zwei Zustandswörter für dieselbe Sache).
- New habit: „Make the rule readable in one sentence" → „Write one clear rule."; Reduce-Beschreibung → „Counts as met only after you confirm a total at or below the limit." (auch der Hinweis im Check-in).
- Plan: Placeholder „The one thing that makes today a success" → „One thing I want to move forward today"; „No open tasks yet – add one below or write a line." → „No open tasks. Add a task below or write a Main Commitment."
- Notebook: Leerzustand → „Start with a note – Write what is on your mind. Link it to a habit or task when useful."; Nicht-synchron-Hinweis → „Not synced (…). This draft is in memory only and will be lost if you close or refresh. Copy it or retry."
- Review: offene Woche → „Week still open. Pending periods are not included as met or missed."
- Onboarding: Lead → „Set a rule. Make room for it. Record what happened."

Unverändert: `LAPSE_COPY`/`LAPSE_QUESTION`, alle Nenner im Rückblick, die Wörter des Spezifikations-Vokabulars (not logged, verified, late entry).

## 3 · Tokens und Komponentenfamilien (D62)

| Punkt | Inhalt |
|---|---|
| Typo | `--fs-12/14/16/20/28/40`; alle 69 literalen Schriftgrößen (9,5–26 px, 17 Werte) auf die Skala abgebildet; **nichts unter 12 px**, Knöpfe nie unter 14 px; Grundschrift 16 px |
| Abstände / Radien | `--sp-1…8` (4–32), `--radius-sm` 8 px (Knöpfe, Felder, Dock-Kacheln, Segmente), `--radius` 14 px (Karten, Sheets, Dock), `--radius-pill`; nur dekorative Mini-Radien (2–6 px: Balken, Kalenderquadrate, kbd) bleiben literal |
| Touch | `.btn` ≥ 44 px, `.btn-sm` 40 px, Banner-Knöpfe 40 px |
| Komponenten | `Button`-Absichten primary / secondary / quiet / destructive (+ accent), alte Namen als Aliasse; `StateBadge` als einzige Quelle für Periodenzustände (Habits-Liste, Check-in-Kopf) |
| Zeilenfamilien | Aktionszeilen `.habit-row` + `.rem` teilen Rhythmus und Trennlinien; Aufzeichnungszeilen `.slot` / `.earlier-block` ohne Glow und Blur; Klassennamen für Tests unverändert |

## Prüfprotokoll

| Prüfung | Ergebnis |
|---|---|
| `npm run typecheck` / `npm run lint` | grün |
| `npm test` | 497 / 497 (TodayPage: 7 Tests – Reihenfolge, genau ein `.btn-primary` ohne und mit laufendem Block, stiller Commitment-Link, „all clear", Tomorrow-Zeile in Still open, kein Backup-Hinweis, Welcome-Karte) |
| `npm run smoke` | 46 / 46 |
| `npm run test:live` | 11 / 11 (Today prüft jetzt `still-open` und höchstens ein primäres Element) |
| `npm run build` | grün; Web-Bundle unverändert groß |

Befund am Rande: Läuft `npm run build` gleichzeitig mit `npm run smoke`, startet der API-Watcher wegen der Build-Ausgabe neu und der Smoke bricht mit `ECONNRESET` ab. Nacheinander ausgeführt ist alles grün. In `setup.md` vermerkt.

## Was nur du prüfen kannst

- Die neue Skala auf dem Gerät: 16-px-Grundschrift, 44-px-Knöpfe, Radien 14/8 – ob der Dock und die Wochenleiste auf 360 px breit noch ohne Umbruch sitzen.
- Ein echter Abend: Still open mit der Tomorrow-Zeile, ob „Plan tomorrow" den Abschluss so trägt wie gedacht.
- Ob der Akzent auf „Need a reset?" neben dem einen primären Check-in richtig gewichtet wirkt oder zu laut ist.

Nächster Schritt: Release 2 (Habit-Detail mit „History & connections", Plan-Zeilenmenüs, Main Commitment ohne Doppelung, Notebook „Turn this note into…", Onboarding-Reduktion).
