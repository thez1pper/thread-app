# Phase 2 – Review (abgeschlossen 2026-11-26)

## Ergebnis in einem Satz

Die Schleife des ersten Releases funktioniert: **anmelden → Gewohnheit anlegen → auf Gerät A einchecken → auf Gerät B denselben Eintrag sehen → Verlauf hinter dem Streak öffnen** – für Build, Reduce und Quit, mit einer reinen Streak-Engine, die jede Regel der Spezifikation als Test trägt. **215 von 215 Tests grün** (Phase 1: 114), Lint und Typecheck grün, Builds OK, Live-Smoke über den laufenden Stack bestanden.

## Lieferumfang nach Schritten

| Schritt | Inhalt | Tests | Commit |
|---|---|---|---|
| 1 `packages/core` | Zeitzonensicherer Planungskalender (Intl-basiert, datumsbasierte Arithmetik, Wochenstart), Regelschemas Build/Reduce/Quit, `ruleSentence()`/`ruleExample()`, Streak-Engine `evaluateHabit()` (Perioden, Zustände, Teilnahme- vs. Vollziel-Streak, Bestwert, Zählungen mit Nenner, prospektive Regelversionen, Nachträge), `isLateEntry()` | 40 (neu) | `219b6cd` |
| 2 `packages/db` | Migrationen 0005–0008: `habits`, `habit_rule_versions`, `checkins`, `checkin_revisions`, zusammengesetzte Fremdschlüssel `(owner_id, parent_id)`; DATE-Werte als Strings auf beiden Treibern; Meta-Test für owner-gebundene Referenzen; Paritätstest über alle Tabellen | 25 (18 → 25) | `ab537c6` |
| 3 `apps/api` | Routen `/api/habits` (Liste, Anlegen, Detail mit Perioden/Einträgen/Zählungen, Update, Regelversionen), `/api/checkins` (idempotentes `PUT` je Client-ID, Korrektur mit Revision, Soft-Delete), `/api/today`; private Habits außerhalb der Detailseite maskiert; Export v2; Löschung kaskadiert | 134 (83 → 134) | `2c9c67b` |
| 4 `apps/web` | Wizard (3 Schritte, Live-Satz, „What counts"), Habit-Liste, Detailseite (Regel bearbeiten ab heute, Stats, Perioden-Streifen mit Legende, Einträge mit Korrektur/Löschung, Regelversionen), Check-in-Steuerung je Art, echte Today-Seite | 16 (10 → 16) | `7900e63` |

## Abnahmekriterien (aus `phase-2-plan.md`)

| # | Kriterium | Status |
|---|---|---|
| 1 | Loop „anlegen → einchecken → in zweiter Sitzung sehen → Verlauf öffnen" für Build, Reduce, Quit | erfüllt – API-Tests für alle drei Arten + Live-Smoke; UI in der Preview nutzbar (deine visuelle Abnahme steht aus) |
| 2 | Engine-Tests decken jede Regel aus „Rules for All Streaks" ab, als benannte Fixtures | erfüllt – `packages/core/test/engine.test.ts`: Minimum vs. Vollziel (12 min), unplanmäßige Tage, drei distinkte Tage, Reduce über Limit bleibt verfehlt, ungeloggt ≠ gehalten, pending ≠ verfehlt, Regeländerung prospektiv, Nachträge, DST-/Wochengrenzen, Zeitzonen |
| 3 | Idempotente Check-ins sequenziell und parallel → genau ein Eintrag | erfüllt – 5 parallele `PUT`s mit derselben Client-ID ergeben eine Zeile |
| 4 | Regeländerungen prospektiv, Historie bleibt, Versionen sichtbar | erfüllt – Test „keeps yesterday's evaluation when the target changes today", Versionen im Detail |
| 5 | Sicherheitsmatrix grün in beiden Modi inkl. aller neuen Routen | erfüllt – 20 Routen × (ohne Token, 5 ungültige Tokens, Nicht-Owner, fremder Owner mit bekannten IDs) × RLS an/aus |
| 6 | `npm test`, `lint`, `typecheck`, `build` grün | erfüllt |

## Befunde und Entscheidungen

- **D18 – Fremdschlüssel umgehen RLS.** Ein Test zeigte, dass Owner B eine Kindzeile auf As Gewohnheit anlegen konnte (für A unsichtbar, aber eine Integritätslücke; betraf auch `note_conflicts → notes` aus Phase 1). Behoben mit zusammengesetzten Fremdschlüsseln `(owner_id, parent_id)` in Migration 0008; ein Meta-Test verlangt das Muster für jede künftige Eltern-Referenz.
- DATE-Spalten liefern auf beiden Treibern Strings (`YYYY-MM-DD`), nie zeitzonenabhängige `Date`-Objekte – Parser in `openPg`/`openPglite` gesetzt und per Test abgesichert.
- Maskierung privater Habits ist bereits aktiv (Liste, Today: nur `display_label`, keine Regel); Phase 3 baut darauf auf.
- Bei einem Versionswechsel von täglich auf wöchentlich innerhalb einer Woche wird die Woche am Wechseldatum geteilt (deterministisch, getestet).

## Live-Smoke (laufender Dev-Stack über den Vite-Proxy)

```
create habit  → sentence: After coffee every day, write for 20 minutes. 5 minutes is my minimum.
check in 12 min (device A)  → first: 201, retry: 200
today from a second session (device B) → state: met | progress: 12 / 20 | entries: 1 | streak: participation 1, full 0
history → periods: [(2026-11-26, met)] · counts: scheduled 1, met 1, metFull 0
```

## Preview ausprobieren

Website (5173) und API (8787) laufen mit dem aktuellen Stand. Ablauf: **Habits → + New habit** → Art wählen → Regel bauen (der Satz entsteht live) → „What counts" bestätigen → auf der Detailseite oder unter **Today** einchecken → zweiten Tab öffnen: derselbe Stand erscheint (spätestens nach 30 s oder beim Fokuswechsel) → Detailseite: Perioden-Streifen, Einträge mit „Correct"/„Delete", „Edit rule" (gilt ab heute).

## Nicht verifiziert / offen

| Punkt | Status |
|---|---|
| Visuelle Abnahme von Wizard, Detail und Today im Browser (mobil + Desktop) | durch dich; kein Browser in der Sandbox |
| Clerk live, Neon, Docker-Build | unverändert offen seit Phase 1 |
| Web-Bundle 590 kB (174 kB gzip), davon der Großteil Clerk-SDK | akzeptabel; Code-Splitting des Sign-in-Pfads als Verbesserung notiert |

## Bekannte Grenzen (bewusst verschoben)

- `GET /api/today` nur für den heutigen Planungstag (kein Datumsparameter).
- Detail-Standardbereich 90 Tage; Streaks und Bestwert nutzen die gesamte Historie.
- Keine Sortier-UI für Gewohnheiten (`sort_order` existiert).
- Korrekturen sichern Vorversionen, bieten aber noch kein „Wiederherstellen".
- Aktualität zwischen Geräten über Refetch (Fokus + 30 s); Änderungsfeed folgt mit den Notiz-Konflikten in Phase 4.

## Nächster Schritt

`docs/phase-3-plan.md` – private Vorlage und Reset-Flow – zur Freigabe.
