# Phase 3 – Review (abgeschlossen 2026-11-26)

## Ergebnis in einem Satz

Das private Preset ist da – als anpassbare persönliche Verpflichtung mit diskretem Label, „Need a reset?"-Plan, getrenntem Urge-Log und einem Bruch-Dialog, der genau eine Frage stellt – und es gelten dieselben ehrlichen Streak-Regeln wie für jedes Quit-Habit. **260 von 260 Tests grün** (Phase 2: 215), Lint und Typecheck grün, Web-Build ohne Dev-Provider, Live-Smoke bestanden.

## Lieferumfang nach Schritten

| Schritt | Inhalt | Tests | Commit |
|---|---|---|---|
| 1 `packages/db` | Migrationen 0009–0012: `habits.reason/alternatives`, `urge_logs`, `reset_sessions` (höchstens eine aktive je Habit, `outcome`/`ended_at` gekoppelt), `settings.show_private_names`; owner-gebundene Fremdschlüssel; Tests | 30 (25 → 30) | `718ee8a` |
| 2 `apps/api` | `PUT /api/urges/:clientEntryId`, `DELETE /api/urges/:id`, `POST /api/habits/:id/reset`, `POST /api/resets/:id/end`, `GET /api/resets/:id`, `POST /api/checkins/:id/reflection`; Grund/Alternativen am Habit; `showPrivateNames`; Today mit `activeResets`; Detail mit Urges/Zählern/aktivem Reset; Export erweitert | 170 (134 → 170) | `1fb896d`, `0ad6ea3` |
| 3 `apps/web` | Preset-Setup im Wizard, ResetSheet (Grund → Handlung → Countdown → Optionen → zwei Ausgänge), AfterLapse (fester Satz + eine Frage), ResetPanel im Detail (Urge-Log, Reset-Plan-Setup), Today-Banner, Settings-Schalter, Texte | 20 (16 → 20) | `0ad6ea3` |

Dazwischen auf dein Feedback: Verlaufsstreifen mit fünf unterscheidbaren Farben (`f3ba55b`).

## Abnahmekriterien (aus `phase-3-plan.md`)

| # | Kriterium | Status |
|---|---|---|
| 1 | Urge-Log ≠ Bruch, ≠ Tages-Check-in; Reset-Flow bringt keinen Credit | erfüllt – Tests „urges are not check-ins", „reset sessions earn no credit" (alle drei Ausgänge), Live-Smoke |
| 2 | Bestätigter Bruch setzt zurück, Verlauf bleibt, danach genau eine Frage | erfüllt – Bruch per Ein-Tipp-Check-in, Reflection-Endpunkt ohne Revision; Web-Test prüft „genau ein Textfeld" und optionales Überspringen |
| 3 | Private Namen/Details fehlen standardmäßig in Today, Liste, URLs, `document.title`, API-Logs | erfüllt – Maskierungs-Tests (Liste, Today, aktive Resets inkl. gewählter Handlung), Log-Scan über Erfolgs- und Fehlerpfade mit auffälligen Markern; UUID-URLs und konstanter Titel seit Phase 1 |
| 4 | Zwei getrennt gewählte Regeln → zwei Habits mit eigenem Log und Streak | erfüllt – Preset-Setup legt je Auswahl ein eigenes Habit an („Create both"); Server kennt keine Kopplung |
| 5 | Aktiver Reset über den Check-ins auf Today, auf beiden Geräten | erfüllt – serverseitige Session, `activeResets` in `/api/today`, Web-Test prüft die Reihenfolge im DOM |
| 6 | Texte halten die Leitplanken ein; `npm test`, `lint`, `typecheck`, `build` grün | erfüllt – Checkliste unten |

## Text-Check gegen die Leitplanken

Alle Texte des Flows liegen in `apps/web/src/features/habits/copy.ts` und in den Komponenten `ResetSheet`, `AfterLapse`, `ResetPanel`, `PrivateCommitmentSetup`.

| Leitplanke | Befund |
|---|---|
| Direkt, ohne Scham | „Rule broken. Streak reset. Your record stays. Pick your next move." · „Logging one is a data point, not a judgement." |
| Keine Reinheits-/Score-Metaphern, kein „clean" | Web-Test prüft das Sheet auf `dopamine|hormone|purity|clean|shame` → nicht enthalten |
| Keine Hormon-/Dopamin-/Gesundheitsversprechen | keine solchen Aussagen; der Countdown-Text fragt nur „How do you feel now?" |
| Keine Erkennungs- oder Blockier-Behauptung | keine; die App liest keinen Verlauf und blockiert nichts |
| Verhalten werden nicht gleichgesetzt | Preset-Auswahl: „Each choice is a separate rule with its own log and streak – they are not the same thing." |
| Label ≠ Verschlüsselung | „A discreet label hides the name in lists and on Today. It is not encryption – the server stores the full record." (Wizard, Preset, Settings) |
| Genau eine Frage nach dem Bruch | „What will you change before the next high-risk moment?" – optional, „Skip for now" |

## Befunde und Entscheidungen

- **D19 – Reflection statt Korrektur.** Die Antwort auf die eine Frage ergänzt den frischen Bruch-Eintrag (≤ 24 h) ohne Revision und ohne „edited"-Markierung; Korrekturen bleiben für echte Änderungen reserviert.
- **D20 – Maskierung schließt die gewählte Handlung ein.** Ein erster Test zeigte die Handlung („leave the room") im Today-Payload eines maskierten Habits; jetzt zeigt Today bei maskierten Habits nur das Label und verweist auf die Habit-Seite.
- **D21 – Grund und Alternativen liegen am Habit**, nicht in der Regelversion: ihre Änderung ist keine Regeländerung und erzeugt keine Version.
- Der Bruch wird mit einem Tipp gebucht (kein Formular davor); die Reflexion folgt. Abbruch danach lässt den Bruch stehen – ehrlich und ohne Hürde.

## Live-Smoke (laufender Dev-Stack über den Vite-Proxy)

```
create private quit habit (reason + 2 alternatives)
list → name: Focus | masked: True | rule: None | reason: None
start reset → chosenAction: Put the phone down and leave the room
today.activeResets → habit: Focus | chosenAction: None        (maskiert)
end urge_passed → outcome: urge_passed | urge viaReset: True
detail → state: pending | streak: 0 | urges30: 1 | activeReset: None
```

## Preview ausprobieren

**Habits → + New habit → Private commitment** → Regel(n) wählen, Grund und drei Alternativen setzen → Namen/Labels prüfen → „Create". Auf der Detailseite: **Need a reset?** öffnet das Sheet (Grund, Handlung, „Do it now · 10 minutes", Optionen, „Urge passed" / „Log a lapse"); **Urge passed – log it** zählt unter „Urges"; **Broke my rule** bucht sofort und zeigt den festen Satz mit der einen Frage. Unter **Today** erscheint ein aktiver Reset als Banner über den Check-ins, nur mit dem Label. **Settings → Show private habit names** hebt die Maskierung auf.

## Nicht verifiziert / offen

| Punkt | Status |
|---|---|
| Visuelle Abnahme von Preset-Setup, Sheet und Banner (mobil + Desktop) | durch dich |
| Clerk live, Neon, Docker-Build | unverändert offen |
| Web-Bundle 607 kB (178 kB gzip) | Code-Splitting des Sign-in-Pfads weiterhin notiert |

## Bekannte Grenzen (bewusst)

- Der 10-Minuten-Countdown läuft nur im geöffneten Sheet (kein Hintergrund-Timer, keine Benachrichtigung – es gibt in dieser Version keine Benachrichtigungen).
- „Open my linked task" ist bis Phase 4 Freitext; die Verknüpfung zu einer Aufgabe kommt mit dem Plan.
- Urge-Einträge lassen sich löschen, nicht bearbeiten.
- `showPrivateNames` ist eine Server-Einstellung und gilt damit auf allen Geräten.

## Nächster Schritt

`docs/phase-4-plan.md` – Notizbuch & Plan – zur Freigabe.
