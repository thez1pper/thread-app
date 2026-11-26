# Phase 5 – Review (abgeschlossen 2026-11-26)

## Ergebnis in einem Satz

Der Wochenrückblick zeigt erfüllt / verfehlt / nicht geloggt als Zahlen mit immer benanntem Nenner, blendet private Habits standardmäßig aus, fasst den Plan zusammen und mündet in genau eine Änderung für die nächste Woche – die direkt als Aufgabe, Block oder Regeländerung landet. **384 von 384 Tests grün** (Phase 4: 361), Lint, Typecheck und Builds grün.

## Lieferumfang nach Schritten

| Schritt | Inhalt | Tests | Commit |
|---|---|---|---|
| 1–2 `core` + `db` + `api` | `core/review.ts`: Wochenreihe, Wochentagsverteilung, Stundenhistogramm + Risikofenster, `countsSentence` (nennt stets den Nenner), `rateText` („not logged counts as not met"); Migration 0016 `reviews` (Hindernis, eine Änderung, Art + Referenz); `GET /api/review`, `PUT /api/review/:weekStart`, `GET /api/habits/:id/stats`; Planer-Zeitstempel folgen der App-Uhr | 362 | `5411b30` |
| 3 `apps/web` | Rückblick-Seite (Wochennavigation, Summen, Nenner-Zeile, private Habits standardmäßig ausgeblendet mit maskiertem Einblenden, Plan-Zusammenfassung, „Last week's change", Formular Hindernis → eine Änderung → Aufgabe / Block nächste Woche / Regeländerung); Habit-Detail: 12-Wochen-Balken, Wochentagsmuster, Risikostunden (SVG, Zahlen als Text) | 384 | `336cca9` |

## Abnahmekriterien (aus `00-phasenplan.md`, Phase 5)

| # | Kriterium | Status |
|---|---|---|
| 1 | Erfüllt / verfehlt / nicht geloggt als Zahlen; jede Rate mit Nenner | erfüllt – `countsSentence`-Tests für Wochentags-, Wochenziel- und Limit-Habits; UI-Zeile „of N closed scheduled periods" |
| 2 | Diagramme nur in Gewohnheiten und Rückblick | erfüllt – Today bleibt diagrammfrei (Test prüft nur Karten) |
| 3 | Quit: verifizierter Streak, Bestwert, Einhaltung über sichtbaren Datumsbereich | erfüllt – `streaks` + `bestParticipation`, 12-Wochen-Reihe, Zähler je Bereich |
| 4 | Hindernis → eine Änderung → prospektiv in Plan/Regel | erfüllt – Aufgabe/Block werden mit `changeRefId` verknüpft; Regeländerung öffnet den Editor (`?editRule=1`), gilt ab heute |
| 5 | Private Habits standardmäßig ausgeblendet, explizit einblendbar | erfüllt – `privateHidden`-Zähler, `includePrivate=1` liefert maskierte Einträge; Test „review hides private habits by default" |
| 6 | Fehlende Daten werden gezählt, nie ausgeschlossen; Reduce-Woche über Limit kann nicht bestehen | erfüllt – `not_logged` ist eigene Spalte in jeder Summe; Reduce `over` ⇒ `missed` sofort definitiv |

## Entscheidungen dieser Phase

D23 (App-Uhr), D25 (Rückblick ist kein fünftes Ziel: erreichbar über Seitenleiste, Topbar-Symbol und Today-Link) – siehe `02-entscheidungen.md`.

## Bekannte Risiken / offen

- Die Diagramme sind absichtlich schlicht (Balken, Zahlen als Text); Feinschliff der Lesbarkeit nur über die Preview.
- „Hat die Änderung geholfen?" wird nicht automatisch bewertet – der Rückblick stellt die Vorwoche neben die Zahlen und überlässt dir das Urteil (bewusst, siehe Ehrlichkeitsregeln).
