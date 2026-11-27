# Runde 13 – Tageswechsel und Erinnerungen (2026-11-27)

Auftrag: „Do everything" – die beiden zuletzt zurückgestellten Punkte.

## Konfigurierbarer Tageswechsel (D58)

| Bereich | Inhalt |
|---|---|
| Datenmodell | `settings.day_start_minute` (0–359, Migration 0020); Teil von Settings-DTO, Update, Export/Import |
| Kern | `planningDateOf(instant, settings)` = lokales Datum von (Zeitpunkt − Tagesstart); `planningMinuteOf` (nach Mitternacht über 1439). Engine (`today`, `isLateEntry`) rechnet damit |
| API | Jede „heute"-Berechnung läuft über den Planungstag: Today (Datum, `nowMinute`), Rückblick, Habits (Startdatum, Regelversionen), Notizen (Tagesnotiz), Check-ins (Zukunft, „late"), Planer (Tag, Woche, Kopie, „done today"), Urges, Resets, Archivdatum. Kalenderdaten in Plan bleiben Kalenderdaten |
| Web | Settings → „Day starts at" (00:00 bis 05:30 in halben Stunden) mit ehrlichem Hinweis |
| Tests | `day-start.test.ts` (Validierung; 01:30 nachts ist noch der Vortag mit Minute 25:30; Check-in dafür nicht „late"; Folgetag noch Zukunft; nach 04:00 kippt der Tag, der Eintrag für den Vortag wird „late"; zurück auf Mitternacht), Engine-Tests für `planningDateOf`/`planningMinuteOf`/`isLateEntry` |

## Tägliche Erinnerung per Web Push (D59)

| Bereich | Inhalt |
|---|---|
| Datenmodell | `push_subscriptions` (Endpoint + Schlüssel je Gerät, owner-gebunden, eindeutig je Endpoint), `reminders` (Besitzer-ID, Minute, letztes Datum) – Migration 0021 |
| Sicherheitsmodell | `reminders` ist als einzige Tabelle ohne Owner-Kontext lesbar (Policy `FOR SELECT USING (true)`), weil sie keinen Inhalt trägt; Schreiben bleibt owner-gebunden. Der Meta-Test `rls-meta` prüft jetzt: keine andere Tabelle hat eine offene Policy, und `reminders` hat genau diese vier Spalten. Der Planer liest die Liste und öffnet pro Besitzer eine normale Owner-Transaktion |
| Dienst | `services/reminders.ts`: Zustandsautomat (waiting / due / missed / done, Fenster 2 h, Uhrzeiten vor dem Tagesstart gehören zur späten Nacht des Planungstags), Zähler (offene Check-ins, Blöcke, fällige Aufgaben), Text nur aus Zahlen, keine Meldung bei nichts Offenem, ein Versand pro Planungstag, tote Subscriptions (404/410, fünf Fehlschläge) werden entfernt, Minutenplaner ohne Überlappung, `web-push` mit VAPID aus der Umgebung |
| API | `GET /api/push/status`, `PUT /api/push/reminder`, `POST/DELETE /api/push/subscriptions`, `POST /api/push/test`; ohne VAPID: `configured: false`, Subscriptions und Test ⇒ 400; Matrix um fünf Routen erweitert; Datenlöschung und Replace-Import räumen Subscriptions und Erinnerung ab |
| Web | Settings → „Daily reminder": Zeit, Ein/Aus, Geräte (Label + Push-Host, letzter Versand, Fehler), „Enable on this device" (Berechtigung, Subscription, Registrierung), „Send a test now"; klarer Text, wenn der Server keine Schlüssel hat oder der Browser kein Push kann; Service Worker zeigt die Meldung und öffnet Today |
| Tests | `reminders.test.ts` (Zustandsautomat inkl. Tagesstart, Text, Registrierung/Upsert, Versand mit Zählern und ohne Namen, einmal pro Tag, verpasst ⇒ still, nächster Tag erneut, Test-Versand, tote Subscription entfernt, Aus leert die Liste, Trennung nach Besitzer, ungültige Eingaben, ohne VAPID), `RemindersCard.test.tsx` |
| Doku | `setup.md` → „Erinnerungen (Web Push, optional)", `.env.example`, README |

## Prüfprotokoll

| Prüfung | Ergebnis |
|---|---|
| `npm run typecheck` / `npm run lint` | grün |
| `npm test` | 495 / 495, 0 Warnungen |
| `npm run smoke` | 46 / 46 (neu: Push-Status, Erinnerungszeit setzen und löschen) |
| `npm run test:live` | 11 / 11 |
| `npm run build` | grün; API-Bundle 206 kB (web-push), Web unverändert |

## Was nur du prüfen kannst

- Push-Zustellung auf einem echten Gerät mit echten VAPID-Schlüsseln (die Sandbox hat keinen Browser und keine erreichbaren Push-Dienste); der Code-Pfad ist bis zum `web-push`-Aufruf getestet, die Antwort des Push-Dienstes nicht.
- Ob 04:00 als Tagesstart für dich richtig „anfühlt": Today zeigt nachts weiter den Vortag, Plan bleibt beim Kalenderdatum.
