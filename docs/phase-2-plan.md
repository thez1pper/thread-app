# Phase 2 – Plan: Gewohnheiten – Regel, Check-in, Streak-Engine, Today

Status: **zur Freigabe** (nach Abnahme von Phase 1).

## Ziel

Die komplette Schleife des ersten Releases läuft in der Preview: **anmelden → Gewohnheit anlegen → auf Gerät A einchecken → auf Gerät B denselben Eintrag sehen → Verlauf hinter dem Streak öffnen.** Alle Streak-Regeln der Spezifikation sind als reine Funktionen implementiert und mit Grenzfällen getestet.

Nicht in Phase 2: privates Preset und Reset-Flow (3), Notiz-Verknüpfungen, Plan, Main Commitment (4), Review und Diagramme (5). Die Felder `is_private`/`display_label` werden bereits angelegt (Phase 3 füllt sie), damit später keine Umstrukturierung nötig ist.

## Fachliche Definitionen (bindend für Engine und UI)

Grundlage ist der Abschnitt „Definitionen" in `00-phasenplan.md`. Konkretisierungen:

| Thema | Regel |
|---|---|
| Planungstag | Kalenderdatum in der Planungszeitzone des Owners (`settings.timezone`); Tageswechsel 00:00 Ortszeit; DST-Tage haben 23/25 Stunden und bleiben ein Tag. |
| Planungswoche | Beginnt am `settings.week_start`; endet mit dem Tageswechsel nach dem siebten Tag. |
| Build – Zeitplan | `daily` · `weekdays` (Menge aus 0–6) · `weekly` (Zielzahl distinkter Tage pro Woche). |
| Build – Messung | `boolean` · `duration` (Minuten) · `quantity` (Einheit frei). Bei Messung: `minimum` (Teilnahme) und `target` (Vollziel); fehlt `minimum`, gilt `minimum = target`. |
| Build – Tagesergebnis | Summe der Einträge des Tages ≥ `minimum` → `met`; ≥ `target` → zusätzlich `met_full`; expliziter „Nicht gemacht"-Eintrag (`build_skip`) ohne positiven Eintrag → `missed`; nichts → `not_logged` (nach Tagesschluss) bzw. `pending`. |
| Build – Wochenziel | Periode = Woche. Distinkte Tage mit `met` ≥ Ziel → `met` (sofort definitiv); distinkte Tage mit `met_full` ≥ Ziel → `met_full`. Nach Wochenschluss unter Ziel: `missed`, wenn mindestens ein Eintrag existierte, sonst `not_logged`. |
| Reduce | Ereignisse (`reduce_event`, Menge) werden je Periode (Tag/Woche) summiert. `reduce_close` bestätigt das tatsächliche Gesamt (`value`, darf von der Summe abweichen – es zählt der bestätigte Wert, nie weniger als die Ereignissumme). Bestätigt ≤ Limit → `met`; Ereignissumme oder bestätigtes Gesamt > Limit → `missed` (sofort definitiv); Periode geschlossen ohne Bestätigung → `not_logged`. |
| Quit | `quit_kept` → `met`, `quit_broke` → `missed` (sofort definitiv); beides am selben Tag → `missed`. Ohne Eintrag: `pending` (heute) / `not_logged` (geschlossen). Ein Tag hat höchstens einen Ergebnis-Eintrag; Änderung = Korrektur des bestehenden Eintrags. |
| Streaks | Verifizierter Streak = aufeinanderfolgende geplante Perioden mit `met` (Teilnahme) bzw. `met_full` (Vollziel), rückwärts ab der jüngsten Periode, die `met` ist oder – wenn die laufende Periode `pending` ist – ab der letzten geschlossenen. `missed` und `not_logged` beenden die Zählung; eine `pending`-Periode wird übersprungen. Bestwert = längster Streak im gesamten Verlauf. |
| Regelversionen | Jede Änderung erzeugt eine Version mit `effective_from` (Planungsdatum ≥ heute). Jede Periode wird mit der am Periodenbeginn gültigen Version bewertet; der Zeitplan einer Version bestimmt, welche Tage überhaupt geplant sind. Historie bleibt unverändert. |
| Nachträge & Korrekturen | `is_late = true`, wenn der Eintrag nach Schluss seiner Periode erfasst wurde (Serverzeit → Planungsdatum). Korrekturen ersetzen den Eintrag und sichern die Vorversion in `checkin_revisions`; Löschen ist ein Soft-Delete mit Vorversion. Die Statistik wird bei jedem Lesen aus den Einträgen berechnet – es gibt keine gespeicherten Zähler, die veralten könnten. |
| Raten | Werden in Phase 2 nicht angezeigt; die Engine liefert nur Zählungen `met / met_full / missed / not_logged / pending` pro Bereich mit Nenner = Anzahl geplanter Perioden. |

## Datenbank (Migrationen 0005–0007)

```
habits
  id uuid pk · owner_id · kind ('build'|'reduce'|'quit') · name text · is_private bool default false
  display_label text null · sort_order int · created_at · archived_at null

habit_rule_versions
  id uuid pk · owner_id · habit_id → habits (cascade) · version int · effective_from date
  rule jsonb (validiert per zod je kind) · created_at
  unique (habit_id, version) · index (owner_id, habit_id, effective_from)

checkins
  id uuid pk · owner_id · habit_id → habits (cascade) · client_entry_id uuid
  entry_type ('build_done'|'build_skip'|'reduce_event'|'reduce_close'|'quit_kept'|'quit_broke')
  local_date date · value numeric null · note text null · next_action text null
  recorded_at timestamptz · is_late bool · edited_at null · deleted_at null · updated_at
  unique (owner_id, client_entry_id) · index (owner_id, habit_id, local_date)
  check: entry_type passt zur kind des Habits (Trigger oder API-Validierung + Test)

checkin_revisions
  id uuid pk · owner_id · checkin_id → checkins (cascade) · entry_type · local_date · value · note · next_action
  replaced_at timestamptz · reason text null
```

Alle Tabellen mit `owner_id`, RLS + `FORCE`, Policy-Muster aus Phase 1, Grants an `thread_app`. Der Meta-Test aus Phase 1 erzwingt das automatisch; der Schema-Paritätstest wird um die neuen Tabellen erweitert.

## `packages/core` – Streak-Engine

Reine Funktionen, keine Abhängigkeit von DB oder HTTP; gemeinsam für API und Web.

- `calendar.ts`: `localDate(instant, tz)`, `addDays`, `weekdayOf`, `weekStartOf(date, weekStart)`, `periodOf(date, rule)`, `isClosed(period, now, tz)`. Umsetzung mit `Intl.DateTimeFormat` (keine Zusatzbibliothek); Fallback auf `@date-fns/tz`, falls die Intl-Variante in Tests zu fragil ist – Entscheidung in Schritt 1, wird protokolliert.
- `rules.ts`: zod-Schemas `BuildRule`, `ReduceRule`, `QuitRule`, `HabitRule`; `ruleSentence(rule)` erzeugt den lesbaren Satz; `ruleExample(rule)` das Beispiel „Das zählt als erfüllt".
- `engine.ts`: `evaluate({ habit, ruleVersions, checkins, settings, now, range }) → { periods[], streaks: { participation, full, best }, counts, today }`.
- `fixtures/`: tabellengetriebene Szenarien (siehe Tests).

## API

| Methode | Pfad | Zweck |
|---|---|---|
| GET | `/api/habits` | Liste mit aktueller Regel, Satz, Kurzstreaks |
| POST | `/api/habits` | Anlegen inkl. erster Regelversion (`effective_from` = heute) |
| GET | `/api/habits/:id?from=&to=` | Detail: Regelversionen, Einträge, Perioden mit Zuständen, Streaks, Zählungen |
| PUT | `/api/habits/:id` | Name, Sortierung, Archivieren (nicht die Regel) |
| POST | `/api/habits/:id/rules` | Neue Regelversion, `effective_from` ≥ heute (prospektiv) |
| PUT | `/api/checkins/:clientEntryId` | Idempotentes Anlegen eines Eintrags; Wiederholung liefert den bestehenden Eintrag |
| POST | `/api/checkins/:id/correction` | Wert/Datum/Notiz ändern; Vorversion wird gesichert; `edited_at` gesetzt |
| DELETE | `/api/checkins/:id` | Soft-Delete mit Vorversion |
| GET | `/api/today?date=` | Heute geplante Gewohnheiten mit Periodenzustand, Fortschritt und Streaks; Main Commitment / Next block kommen in Phase 4 dazu |

Validierung: Eintragstyp muss zur Gewohnheitsart passen; `local_date` darf nicht in der Zukunft liegen (Planungszeitzone); `value` ≥ 0; Notizen ≤ 2.000 Zeichen. Alle neuen Routen werden in die Sicherheitsmatrix aus Phase 1 aufgenommen (fremder Owner → 404, Nicht-Owner → 403, ohne Token → 401), die automatisch in beiden Modi läuft.

Geräteübergreifende Aktualität in Phase 2: Refetch bei Fokuswechsel + Intervall (30 s) über TanStack Query; ein Änderungsfeed (`/api/sync`) folgt in Phase 4 mit den Notiz-Konflikten.

## Web

- **Habits**: Liste gruppiert nach Build / Reduce / Quit mit Badge, Satz, Streak; Archivierte ausgeblendet.
- **Anlegen** (Bottom-Sheet, drei Schritte): 1) Art wählen, 2) Regel bauen – Zeitplan/Messung bzw. Limit bzw. Bruch-Definition; der Satz wird live angezeigt („After coffee on Mon, Wed, Fri, write for 20 minutes. Five minutes is my minimum."), 3) „What counts" – generiertes Beispiel bestätigen → speichern.
- **Detail**: Regelkarte (aktuelle Version, „edit rule → applies from today"), Stats (Teilnahme-/Vollziel-Streak bzw. aktueller Streak/Bestwert), 14-Tage-Streifen mit vier Zuständen (met / missed / not logged / pending – mit Legende und Text), Periodenliste, Einträge mit Tags `late`, `edited`, Korrektur-Dialog (Wert, Datum, optionaler Grund), Löschen.
- **Today**: Datum, Check-ins zuerst – Build: Schnellwerte (Minimum, Ziel, eigener Wert) oder Done/Not today; Reduce: „+ Event" mit Menge, Fortschritt gegen Limit, „Close the day/week" mit Gesamtbestätigung; Quit: „Kept my rule" / „Broke my rule" (+ optionales Notizfeld und „next action", nie Pflicht). Zustände: pending / met / missed sichtbar, nie „missed" für einen offenen Tag. Keine Diagramme.
- Idempotenz: jeder Check-in bekommt clientseitig eine UUID; Retry nutzt dieselbe.

## Tests

### core (Vitest, tabellengetrieben)
- Kalender: Europe/Berlin 2026-03-29 (23 h) und 2026-10-25 (25 h) bleiben je ein Planungstag; 23:59:59 vs. 00:00:00; Wochenwechsel So→Mo bei Wochenstart Montag und Sa→So bei Wochenstart Sonntag; Owner in `America/Los_Angeles` sieht einen anderen Planungstag als UTC.
- Build: 12 min bei min 5 / Ziel 20 → `met`, nicht `met_full`; Teilnahme-Streak +1, Vollziel-Streak bricht. Mo/Mi/Fr-Plan: Dienstag ohne Eintrag bricht nichts. Wochenziel 3: zwei Einträge am selben Tag zählen einmal; drei distinkte Tage → `met`.
- Reduce: Woche über Limit bleibt `missed`, auch wenn die Folgewoche `met` ist; Ereignisse ohne `reduce_close` → `not_logged` nach Schluss; bestätigtes Gesamt > Summe zählt.
- Quit: ungeloggter geschlossener Tag → `not_logged`, nicht `met`; `quit_broke` → Streak 0, Bestwert bleibt; heutiger Tag ohne Eintrag → `pending`.
- Regelversionen: Ziel von 20 auf 30 min ab heute lässt die Bewertung der Vorwoche unverändert.
- Korrekturen: Nachtrag für gestern verlängert den Streak und ist als `late` markiert; Korrektur eines Werts ändert die Zustände konsistent.

### db / api
- Meta-Test deckt die neuen Tabellen automatisch ab; Paritätstest erweitert.
- Sicherheitsmatrix mit allen neuen Routen in beiden Modi.
- `PUT /api/checkins/:clientEntryId` zweimal → ein Eintrag; parallel abgesetzt (Promise.all) → ein Eintrag.
- Zwei Sitzungen desselben Owners: Check-in aus „phone" erscheint in `GET /api/today` von „laptop".
- Eintragstyp passt nicht zur Art → 400; Datum in der Zukunft → 400.
- Regelversion mit `effective_from` in der Vergangenheit → 400.

### web
- Satzvorschau im Wizard für je ein Beispiel pro Art.
- Today rendert `pending` nie als Fehlschlag; Detail unterscheidet `not logged` von `missed` textlich.
- Check-in-Button sendet dieselbe Client-ID beim Retry.

## Arbeitsschritte mit Checkpoints

| # | Schritt | Checkpoint |
|---|---|---|
| 1 | `core`: Kalender, Regelschemas, Satz/Beispiel-Generator, Engine + Fixtures | core-Tests grün (inkl. DST/Wochen) |
| 2 | `db`: Migrationen 0005–0007, Drizzle-Schema, Paritätstest | db-Tests grün |
| 3 | `api`: Routen, Validierung, Matrix-Erweiterung, Idempotenz- und Zwei-Sitzungen-Tests | api-Tests grün |
| 4 | `web`: Habits, Wizard, Detail, Today-Check-ins, Korrekturen | Preview: kompletter Loop mit Dev-Login |
| 5 | Review `phase-2-review.md` + Plan `phase-3-plan.md` | Freigabe |

## Abnahmekriterien Phase 2

1. Der Loop „Gewohnheit anlegen → einchecken → in zweiter Sitzung sehen → Verlauf öffnen" funktioniert in der Preview für Build, Reduce und Quit.
2. Engine-Tests decken jede Regel aus „Rules for All Streaks" ab; Fehlerfälle sind als benannte Fixtures lesbar.
3. Idempotente Check-ins (sequenziell und parallel) erzeugen genau einen Eintrag.
4. Regeländerungen wirken prospektiv; Historie bleibt (Test + sichtbare Regelversionen im Detail).
5. Sicherheitsmatrix grün in beiden Modi inklusive aller neuen Routen.
6. `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` grün.
