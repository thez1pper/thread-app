# Runde 12 – Startdatum und Backup-Erinnerung (2026-11-27)

## Was gebaut wurde

| Bereich | Inhalt | Entscheidung |
|---|---|---|
| Neue Regel | Schritt 3 des Assistenten: **Starts** – Today / Tomorrow / Next week (mit Datum, Wochenstart aus den Settings); die Regel gilt ab diesem Tag, davor ist nichts geplant und nichts loggbar; API prüft „nicht in der Vergangenheit, höchstens 60 Tage voraus" | D56 |
| Liste und Detail | „Starts Sat, Nov 28" statt „Not scheduled today"; Hinweisbanner auf der Habit-Seite | D56 |
| Today → Reminders | „No backup from this device in a while" mit Link zu Your data – nur bei einem mindestens zwei Wochen alten Arbeitsbereich und ohne Export in 30 Tagen von diesem Gerät | D57 |
| Settings | Export-Vermerk aus einem kleinen Modul (`backup-note.ts`), geteilt mit Today | – |

## Prüfprotokoll

| Prüfung | Ergebnis |
|---|---|
| `npm run typecheck` / `npm run lint` | grün |
| `npm test` | 463 / 463 (neu: `habit-start.test.ts` – morgen akzeptiert, Vergangenheit und ferne Zukunft 400, Today ohne das Habit, Check-in vor Start abgelehnt, sauberer Verlauf am Starttag; `backup-note.test.ts`; Today-Test für die Erinnerung), 0 Warnungen |
| `npm run smoke` | 44 / 44 |
| `npm run test:live` | 11 / 11 |
| `npm run build` | grün |
