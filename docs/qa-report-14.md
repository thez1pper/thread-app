# Runde 15 – Update-Release 2: Beziehungen werden selbstverständlich (2026-11-27)

Auftrag: Release 2 aus `docs/update-plan.md` – fünf Punkte, die Beziehungen zwischen Habit, Aufgabe, Block, Main Commitment und Notiz am Ort der Benutzung sichtbar machen.

## 1 · Habit-Seite in Leserichtung (D63)

| Vorher | Nachher |
|---|---|
| Regelkarte mit Change rule · Edit details · Archive · Delete permanently | Regelkarte mit **Change rule** (sekundär) und **Edit details** (still) |
| Serien-Kacheln, Reset, Connections, Today, Pauses, History, Entries, Kalender, Versionen – alles offen untereinander | **Check-in** (Kopfzeile: „open" / „Checked in for this period" / „Starts Nov 30" / „not scheduled") → Reset-Plan → **History & connections** (zugeklappt; Serien und Zähler, Connections, Pauses, History, Entries, Kalender, Regelversionen) → **Danger zone** |
| „Starts on …"-Banner oben | Satz in der Check-in-Karte: „Starts Monday, November 30. Nothing is scheduled or logged before that day." – keine Bedienelemente vor dem Start |
| Löschen neben der Regel | Archive (sekundär) und Delete permanently (destruktiv) zuletzt, mit dem Unterschied in einem Satz |

Archivierte Habits öffnen „History & connections" von selbst – dort ist dann alles, was die Seite noch zu sagen hat.

## 2 · Plan mit Zeilenmenüs (D64)

- `RowMenu` (in `components.tsx`): ein „⋯" je Zeile mit `aria-label` („More for task: …", „More for block: …", „More for project: …"); schließt nach jeder Aktion, bei Escape und wenn der Fokus die Zeile verlässt.
- Aufgaben: Haken · Fälligkeit · Plan · Drop sichtbar; Edit und Delete im Menü. Blöcke: Start (sekundär) · Done · Skip bzw. Reopen sichtbar; Edit und Delete im Menü. Projekte: Zahlen sichtbar; Rename und Archive im Menü.
- „Done today (N)" ist ein zugeklappter Abschnitt; „Copy day…" steht im Add-block-Panel, die Abschnittszeile trägt nur noch „+ Add block".
- Primär ist auf Plan ausschließlich der Absenden-Knopf eines offenen Formulars (Commitment setzen, Block anlegen, Bearbeiten-Formulare). „Done" am Main Commitment, „Start" an Blöcken und „Copy N blocks" sind sekundär.
- Überfällige Fälligkeiten bernsteinfarben statt rot (wie auf Today seit D60).

## 3 · Main Commitment als eine Identität (D65)

- API: `GET /api/today` lässt die Aufgabe des Main Commitment aus `dueTasks` weg; `POST /api/plan/:date/main/reopen` öffnet eine erledigte Aufgabe wieder (das Erledigen tat das Gegenstück schon).
- Plan markiert die Aufgabe in ihrer Liste mit „main commitment".
- Test `today.test.ts`: Aufgabe fällig heute → in `dueTasks`; als Commitment gesetzt → nur noch oben; `complete` → Aufgabe erledigt; `reopen` → Aufgabe offen und weiterhin nicht doppelt.

## 4 · Notebook: „Turn this note into…" (D66)

Unter dem Editor eine Karte: Zugehörigkeiten (Journal, „belongs to habit") als Badges, darunter **ein** zugeklappter Abschnitt mit „Make this a habit", „Add as task", „Plan a block" (alle sekundär, mit Tooltip, was passiert) und „Belongs to". Kein primärer Knopf auf der Notizseite; „Delete" ist still.

## 5 · Onboarding reduziert (D67)

Schritt 1: eine Karte „How one thing moves through Thread" – Notebook → Habits → Plan → Today → Review mit demselben Beispiel (der dunkle Morgen, der Spaziergang), inklusive „The block records nothing by itself" und „never counts as done". Schritt 4: eine Karte mit drei Zeilen (not logged ≠ done · private, not encrypted · one change a week). Je Schritt ein primärer Knopf; Zurück und Überspringen still.

## Prüfprotokoll

| Prüfung | Ergebnis |
|---|---|
| `npm run typecheck` / `npm run lint` | grün |
| `npm test` | 498 / 498 (neu: D65-API-Test; `PlanPage.test` prüft Menüs, eingeklappte Erledigte, Commitment-Badge, 0 → 1 primäre Knöpfe) |
| `npm run smoke` | 46 / 46 |
| `npm run test:live` | 11 / 11 nach zwei Testkorrekturen: Plan zählt primäre Knöpfe je offenem Formular (das Commitment-Formular ist eines), Notebook wartet nach dem Löschen auf den Platzhalter statt ihn sofort zu erwarten (Router-Zustand vor React-Commit) |
| `npm run build` | grün |

## Was nur du prüfen kannst

- Ob „History & connections" zugeklappt richtig ist, wenn du eine Pause eintragen willst – der Weg ist jetzt ein Tipp länger.
- Das „⋯"-Menü auf dem Telefon: Trefferfläche 40 px, schließt beim Tippen daneben (Fokusverlust); auf iOS ohne Fokuswechsel bleibt es offen, bis du eine Aktion oder erneut „⋯" tippst.
- Der Onboarding-Faden auf 360 px Breite (die Ortsbezeichnungen rutschen dort über den Text).

Nächster Schritt: Release 3 (Glass-Charakter mit einer Kante auf der aktuellen Handlungsfläche, Bewegungs- und Fokus-Audit, Gerätedurchgang durch dich).
