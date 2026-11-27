# Runde 8 – Onboarding und Lücken aus dem Durchgehen (2026-11-27)

Auftrag: „Arbeite so lange wie möglich weiter, verbessere perfekt, füge ein Onboarding hinzu." Diese Runde: die Einführung, dazu vier Lücken, die beim erneuten Durchgehen der Oberfläche aufgefallen sind.

## Was gebaut wurde

| Bereich | Inhalt | Entscheidung |
|---|---|---|
| Onboarding | `/welcome` in vier Schritten: **Thread in one minute** (die Schleife, die vier Orte mit Zweck), **Your first rule** (Beispiel-Vorlagen legen direkt an; „Write my own rule" öffnet den Assistenten und kehrt zurück; privates Preset wird genannt, nicht aufgedrängt), **Your planning day** (Zeitzone mit Gerätevorschlag, Wochenstart; Speichern nur bei Änderung), **Honest by design** (nicht geloggt ≠ erledigt, privat ≠ verschlüsselt, eine Änderung pro Woche). Abschluss oder Überspringen setzt `settings.onboarding_done_at` (Migration 0019, App-Uhr). `OnboardingGate` schickt einen frischen Arbeitsbereich (keine Habits, Flag leer) von Today dorthin; Settings → „Show the introduction again" | D45 |
| Plan | **Copy day…** in der Blocks-Zeile: Blöcke eines Tages (Standard gestern, Schnellwahl „Same weekday last week") als geplante Blöcke übernehmen; Vorschau der Quelle, Server lässt übersprungene und exakte Duplikate weg, Aufgaben-Links nur bei offener Aufgabe, Habit-Links nur bei aktivem Habit | D46 |
| Hülle | Abmelden fragt nach, wenn ein Notiz-Entwurf noch nicht gespeichert ist oder Speicherungen fehlgeschlagen sind; Sprungmarke „Skip to content" | D47, D48 |
| Habit-Seite | „Edit details": Name, privat, diskretes Label – ohne neue Regelversion | D48 |
| Settings | Zeitzonen-/Wochentags-Listen in ein Modul ausgelagert (geteilt mit dem Onboarding) | – |

## Prüfprotokoll

| Prüfung | Ergebnis |
|---|---|
| `npm run typecheck` / `npm run lint` | grün |
| `npm test` | 454 / 454 (neu: `onboarding.test.ts` inkl. Export/Import-Rundreise des Flags, `WelcomePage.test.tsx` – vier Schritte, Anlage aus Beispiel, Abschluss stempelt die Settings, Überspringen; Kopier-Test in `planner-week.test.ts` – Status, Duplikate, Links, 400 bei gleichem Tag; Matrix um `/api/plan/blocks/copy` erweitert; Abmelde-Test fragt nach), 0 Warnungen |
| `npm run smoke` | 44 / 44 |
| `npm run test:live` | 11 / 11 (neu: `/welcome` mit Schrittwechsel; Plan: „Copy day…" öffnen/schließen) |
| `npm run build` | grün; Hauptchunk 371 kB (107 kB gzip), Welcome als eigener Chunk |

## Offen für deine Sichtprüfung

- Die Einführung erscheint nur in einem leeren Arbeitsbereich. Zum Ansehen: Settings → „Show the introduction again".
- „Copy day…" zeigt die Quelle als Textzeile; bei vielen Blöcken wird sie lang – bewusst, damit man sieht, was kommt.
