# Phase 3 – Plan: Private Vorlage & Reset-Flow

Status: **zur Freigabe** (nach Abnahme von Phase 2).

## Ziel

Ein optionales, standardmäßig deaktiviertes privates Preset als **anpassbare persönliche Verpflichtung** – keine medizinische oder moralische Rahmung. Diskrete Darstellung überall außerhalb der eigenen Detailseite, ein prominenter „Need a reset?"-Flow mit vorab gewählter Handlung, ein separates Urge-Log, und nach einem Bruch genau eine nützliche Frage. Dieselben ehrlichen Streak-Regeln wie bei jedem Quit-Habit.

## Leitplanken für alle Texte (werden im Review geprüft)

- Direkt, ohne Scham: „Rule broken. Streak reset. Your record stays. Pick your next move."
- Keine Reinheits-/Score-Metaphern, keine Hormon-/Dopamin-/Gesundheitsversprechen, keine „Tage clean"-Rhetorik.
- Keine Behauptung, Websites zu blockieren oder Nutzung zu erkennen; kein Zugriff auf Browserverlauf.
- „NoFap"/Porno-frei/keine Masturbation werden nicht gleichgesetzt; jede Regel ist eigenständig.
- Ein diskreter Anzeigename ist keine Verschlüsselung – steht so in der UI (Preset-Setup) und in der Doku.

## Datenmodell (Migrationen 0009–0011)

```
habits (erweitert)
  reason text null              -- „Why this matters to me" (max 300)
  alternatives jsonb not null default '[]'   -- bis zu 3 vorab gewählte Handlungen (Strings ≤ 120)

urge_logs
  id · owner_id · habit_id · client_entry_id uuid · local_date date · logged_at timestamptz
  note text null (≤ 300) · via_reset boolean · deleted_at null
  unique (owner_id, client_entry_id) · composite FK (owner_id, habit_id) → habits

reset_sessions
  id · owner_id · habit_id · started_at · local_date · chosen_action text null
  ended_at timestamptz null · outcome text null check in ('urge_passed','lapse','dismissed')
  composite FK (owner_id, habit_id) → habits · index (owner_id, ended_at)

settings (erweitert)
  show_private_names boolean not null default false
```

Alle Tabellen mit RLS + `FORCE`, Grants, zusammengesetzten Fremdschlüsseln – die Meta-Tests aus Phase 1/2 erzwingen das automatisch. `reason`/`alternatives` liegen am Habit (ohne Regelversion), weil ihre Änderung keine Regeländerung ist; die optionalen Felder gleichen Namens im `QuitRule`-Schema werden entfernt (noch nirgends genutzt).

## API

| Methode | Pfad | Verhalten |
|---|---|---|
| PUT | `/api/habits/:id` | zusätzlich `reason`, `alternatives` |
| PUT | `/api/urges/:clientEntryId` | Urge loggen (idempotent); Body `habitId`, `localDate`, `note?`, `viaReset?`; nur für Quit-Habits |
| DELETE | `/api/urges/:id` | Soft-Delete |
| POST | `/api/habits/:id/reset` | Reset-Session starten (höchstens eine aktive je Habit – bestehende wird zurückgegeben); Body `chosenAction?` |
| POST | `/api/resets/:id/end` | Body `outcome: urge_passed \| lapse \| dismissed`; `urge_passed` legt zusätzlich einen Urge-Eintrag an (`viaReset`); `lapse` legt **keinen** Check-in an – der Bruch wird separat und bewusst über den normalen Check-in gebucht |
| GET | `/api/today` | zusätzlich `activeResets[]` (maskierter Name, gewählte Handlung, Alternativen, `startedAt`) – nur aktive Sessions |
| GET | `/api/habits/:id` | zusätzlich `urges[]` im Bereich, `urgeCounts` (7/30 Tage), `activeReset`, `reason`, `alternatives` |
| GET/PUT | `/api/settings` | zusätzlich `showPrivateNames` – `true` hebt die Maskierung in Liste und Today auf (Detail ist immer unmaskiert) |

Unverändert gilt: Urge-Logs und Reset-Sessions gehen **nicht** in die Engine ein – Zustände und Streaks hängen ausschließlich von Check-ins ab (Test).

## Web

- **Wizard, Schritt 1**: vierte Option „Private commitment" → Unterauswahl *porn-free* / *no masturbation* / *custom rule*; Option „track as two separate rules" erzeugt zwei Habits mit eigenem Log und Streak. Vorbelegt: Quit-Regel mit Satz und Bruch-Definition zum Anpassen, `isPrivate = true`, Vorschlag für den diskreten Namen (frei wählbar), Felder „Why this matters to me" und bis zu drei Alternativen (Vorschläge: „Put the phone down and leave the room", „Go for a walk", „Open my linked task and work on it for five minutes" – Verknüpfung folgt in Phase 4, bis dahin Freitext). Hinweis im Setup: „A discreet label hides the name in lists; it is not encryption."
- **Detail (Quit)**: Button **„Need a reset?"** als Akzent (Verlauf + Glow aus dem Design), darunter „Urge passed – log it" und die Zeile „An urge is not a lapse. The reset flow earns no streak credit." Abschnitt „Urges": Zähler 7/30 Tage, Markierungen in der Eintragsliste.
- **Reset-Sheet**: Grund → vorab gewählte Handlung mit „Do it now" (10-Minuten-Countdown im Speicher, optional) → weitere Alternativen → Ausgänge „Urge passed" (beendet Session + Urge-Log) und „Log a lapse" (beendet Session mit `lapse` und öffnet den Bruch-Dialog). Schließen ohne Entscheidung = `dismissed`.
- **Bruch-Dialog** (alle Quit-Habits): fester Text „Rule broken. Streak reset. Your record stays. Pick your next move." + genau eine Frage „What will you change before the next high-risk moment?" (= `nextAction`, optional) + Alternativen als Schnellauswahl für den nächsten Schritt.
- **Today**: aktive Reset-Session als Banner **über** den Check-ins (nur maskierter Name, gewählte Handlung, Buttons „Urge passed" / „Log a lapse" / „Dismiss"); private Karten weiterhin maskiert, sofern `showPrivateNames` aus ist.
- **Settings**: Schalter „Show private habit names in lists and on Today" (Standard aus) mit Hinweis.
- `document.title` bleibt „Thread"; keine Namen in URLs (UUIDs); keine Benachrichtigungen in dieser Version (dokumentiert).

## Tests

### db
- Meta-Tests decken `urge_logs`/`reset_sessions` automatisch ab (RLS, Grants, owner-gebundene FKs); Paritätstest erweitert.

### api
- **Urge ≠ Check-in**: Urge-Log an einem Tag ohne Check-in → Periode bleibt `pending`/`not_logged`, Streak unverändert; Urge am Tag eines Bruchs ändert nichts am `missed`.
- **Reset ohne Credit**: Start und Ende einer Session (alle drei Ausgänge) verändern keine Periode und keinen Streak; `lapse` erzeugt keinen Check-in.
- **Maskierung**: privater Name erscheint nicht in `/api/habits`, `/api/today`, `activeResets`; erscheint im Detail; `showPrivateNames = true` hebt die Maskierung in Liste/Today auf.
- **Log-Scan**: Habit mit auffälligem privaten Namen und Grund anlegen, alle Routen inklusive Fehlerpfaden (404, 400, 409) aufrufen → weder Name noch Grund noch Alternativen in den API-Logs.
- Höchstens eine aktive Reset-Session je Habit; Ende einer fremden Session → 404.
- Sicherheitsmatrix um die neuen Routen erweitert (beide RLS-Modi).

### web
- Today rendert einen aktiven Reset **oberhalb** der Check-in-Liste und zeigt nur den diskreten Namen.
- Reset-Sheet zeigt Grund, vorab gewählte Handlung und beide Ausgänge.
- Bruch-Dialog enthält den festgelegten Text und genau eine Frage; die Frage ist optional (Senden ohne Antwort möglich).
- Private Karte in der Liste zeigt weder Regelsatz noch Namen.

## Arbeitsschritte mit Checkpoints

| # | Schritt | Checkpoint |
|---|---|---|
| 1 | `db`: Migrationen 0009–0011, Schema, Paritätstest | db-Tests grün |
| 2 | `api`: Urges, Resets, Settings-Schalter, Today/Detail-Erweiterungen, Log-Scan, Matrix | api-Tests grün |
| 3 | `web`: Preset im Wizard, Reset-Sheet, Bruch-Dialog, Today-Banner, Settings-Schalter, Texte nach Leitplanken | Preview: Preset anlegen → Reset starten → auf Today sichtbar → Urge loggen → Bruch loggen |
| 4 | Review `phase-3-review.md` (inkl. Text-Check gegen die Leitplanken) + Plan `phase-4-plan.md` | Freigabe |

## Abnahmekriterien Phase 3

1. Urge-Log zählt weder als Bruch noch als erfolgreicher Tages-Check-in; der Reset-Flow bringt keinen Streak-Credit (Tests).
2. Bestätigter Bruch setzt den Streak zurück, der Verlauf bleibt vollständig, danach genau eine Frage (Test + UI).
3. Private Namen/Details fehlen standardmäßig in Today, Liste, URLs, `document.title` und API-Logs (Tests + Log-Scan); Detailseite zeigt alles.
4. Zwei getrennt gewählte Regeln ergeben zwei Habits mit eigenem Log und Streak.
5. Aktiver Reset erscheint über den Check-ins auf Today, auf beiden Geräten.
6. Alle Texte des Flows halten die Leitplanken ein (Checkliste im Review); `npm test`, `lint`, `typecheck`, `build` grün.
