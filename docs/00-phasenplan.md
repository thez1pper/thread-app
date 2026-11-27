# Thread – Phasenplan (Stand: Phase 0)

Thread ist eine private Einzelnutzer-App: Gewohnheiten zuerst, dazu Notizbuch und Planer.
Kernschleife: **Regel setzen → Handlung für den Moment festlegen → ehrlich einchecken → Plan anpassen.**

## Arbeitsweise

Jede Phase endet mit drei Artefakten, bevor die nächste beginnt:

1. **Test** – automatisierte Tests der Phase laufen grün; Ergebnis wird unverändert dokumentiert (auch Fehlschläge).
2. **Review** – `docs/phase-N-review.md`: Was ist fertig, was ist offen, welche Entscheidungen wurden getroffen, bekannte Risiken.
3. **Exakter Plan** – `docs/phase-(N+1)-plan.md`: Aufgabenliste, Schnittstellen, Tests, Abnahmekriterien der Folgephase. Du gibst ihn frei, dann geht es weiter.

Keine Phase baut UI oder Daten, die eine offene Entscheidung voraussetzen.

---

## Phase 0 – Entscheidungen & Entwürfe (jetzt)

**Ziel:** Richtung festlegen, bevor Code entsteht.

Lieferungen:
- `drafts/entwuerfe.html` – drei Design-Entwürfe (Heute, privates Quit-Habit mit Reset-Flow, Wochenrückblick, Desktop-Schema, Bausteine).
- `docs/01-architektur-optionen.md` – zwei tragfähige Architekturen mit Empfehlung.
- Dieser Phasenplan.

Entscheidungen (vollständig in `docs/02-entscheidungen.md`):
1. ~~Design-Richtung~~ → Karten-Aufbau aus Entwurf 3, dunkel, **Variante B „Glass"** mit farbigem Hintergrund (`drafts/entwuerfe-runde-2.html`).
2. ~~Architektur~~ → **Option B**: eigener API-Server (Hono) + Clerk + Neon + Drizzle.
3. ~~UI-Sprache~~ → **Englisch**.

Vorgaben, die ich ohne Rückfrage als Standard setze (später in den Einstellungen änderbar):
- Planungszeitzone `Europe/Berlin`, Wochenstart **Montag**, Tageswechsel **00:00** Ortszeit.
- Alle IDs sind UUIDs; URLs enthalten nie Namen oder Regeltexte.

**Status: abgeschlossen (2026-11-26).** Review: `docs/phase-0-review.md` · Nächster Plan: `docs/phase-1-plan.md` (zur Freigabe).

---

## Phase 1 – Fundament: Konto, Datenbank, Rechte, App-Hülle

**Status: abgeschlossen (2026-11-26).** 114/114 Tests grün. Review: `docs/phase-1-review.md` · Plan: `docs/phase-1-plan.md` · Nächster Plan: `docs/phase-2-plan.md` (zur Freigabe). Offen bis zur Anbindung echter Dienste: Clerk live, Neon, Docker-Build, visuelle Abnahme im Browser.

**Ziel:** Anmelden auf zwei Geräten, leere App mit vier Zielen, jede Zeile in der Datenbank gehört nachweislich dem Owner.

Lieferumfang:
- Projektgerüst (TypeScript, Lint, Tests, CI-Skript), `.env.example`, Setup-Doku.
- Datenbankschema + Migrationen: `owners` (Allowlist), `habits`, `habit_rule_versions`, `checkins`, `urge_logs`, `notes`, `note_conflicts`, `projects`, `tasks`, `plan_blocks`, `reviews`, `settings`.
- Ownership-Durchsetzung **in der Datenbank** (Row Level Security) auf jeder Tabelle; `owner_id` wird serverseitig aus der Identität gesetzt, nie vom Client angenommen.
- Managed Auth, Registrierung deaktiviert, Owner per Einladung; zusätzliche Allowlist-Prüfung, damit eine zweite gültige Identität ausgesperrt bleibt.
- App-Hülle: Anmeldung, abgelaufene Sitzung, Abmelden (löscht In-Memory-Zustand), Navigation Heute / Gewohnheiten / Notizbuch / Plan, Sync-Anzeige (Speichern · Synchronisiert · Nicht synchronisiert · Konflikt).

Tests:
- Ohne Anmeldung: Lesen/Schreiben/Export/Löschen auf jede Tabelle verweigert – auch mit bekannten Record-IDs.
- Zweite, gültig angemeldete Identität: sieht 0 Zeilen, kann nichts einfügen, ändern oder löschen; auch kein Zugriff auf Export/Löschfunktionen.
- Client-gelieferte `owner_id` wird ignoriert bzw. abgelehnt.
- Migrationen laufen idempotent von null.

---

## Phase 2 – Gewohnheiten: Regel, Check-in, Streak-Engine, Heute

**Status: abgeschlossen (2026-11-26).** 215/215 Tests grün. Review: `docs/phase-2-review.md` · Plan: `docs/phase-2-plan.md` · Nächster Plan: `docs/phase-3-plan.md` (zur Freigabe).

**Ziel:** Die komplette Schleife „Anmelden → Gewohnheit anlegen → auf Gerät A einchecken → auf Gerät B denselben Eintrag sehen → Verlauf hinter dem Streak öffnen".

Lieferumfang:
- Anlegen-Dialog: Aufbauen / Reduzieren / Aufhören → Regel als ein lesbarer Satz → konkretes Beispiel „Das zählt als erfüllt" vor dem Speichern.
- Build: täglich, feste Wochentage, flexibles Wochenziel (distinkte Tage); Ja/Nein, Dauer, Menge; Minimum- und Vollziel getrennt.
- Reduce: Limit nach Anzahl oder Dauer pro Tag oder Woche; Ereignis-Log + Abschluss mit Gesamtbestätigung.
- Quit: eigene Definition „Regel gebrochen"; Check-ins „Regel gehalten" / „Regel gebrochen"; optionales Notizfeld + nächste Aktion, nie Pflicht.
- Streak-Engine als reine Funktionen (keine DB-Abhängigkeit) nach den Definitionen unten.
- Regelversionen: Änderungen gelten ab heute/nächster Periode; Historie bleibt mit alter Regel bewertet.
- Korrekturen: Einträge editierbar, als „bearbeitet"/„nachgetragen" markiert, Statistik wird neu berechnet.
- Idempotente Check-ins über clientseitige Eintrags-ID (Wiederholung erzeugt kein Duplikat).
- Heute-Ansicht: Check-ins zuerst, dann eine Hauptverpflichtung, dann nächster Block. Keine Diagramme.
- Gewohnheitsdetail mit Verlauf (Kalenderstreifen + Liste aller Einträge).

Tests (Auszug):
- Periodengrenzen: 23:59 vs. 00:00 in `Europe/Berlin`, Sommer-/Winterzeit-Tage (23 h / 25 h), Wochenwechsel So→Mo, Wochenstart konfigurierbar.
- Build: 12 Min erfüllt Minimum 5, nicht Ziel 20 → Teilnahme-Streak +1, Vollziel-Streak bricht. Unplanmäßige Tage brechen nichts. 3-Tage-Wochenziel verlangt drei distinkte Daten.
- Reduce: Woche über dem Limit bleibt verfehlt, auch wenn die Folgewoche besser ist. Ohne Gesamtbestätigung kein Credit.
- Quit: ungeloggter Tag ≠ Erfolg; bestätigter Bruch setzt Streak zurück, Verlauf bleibt.
- Heutiger Tag ohne Check-in = „ausstehend", nicht „verfehlt".
- Regeländerung heute verändert die Bewertung der Vorwoche nicht.
- Zweimal gesendeter Check-in (Retry) → genau ein Eintrag.
- Zwei Sitzungen: Eintrag aus Sitzung A erscheint in Sitzung B.

---

## Phase 3 – Private Vorlage & Reset-Flow

**Status: abgeschlossen (2026-11-26).** 260/260 Tests grün. Review: `docs/phase-3-review.md` · Plan: `docs/phase-3-plan.md` · Nächster Plan: `docs/phase-4-plan.md` (zur Freigabe).

**Ziel:** Optionales, standardmäßig deaktiviertes privates Preset mit ehrlichen Streak-Regeln und diskreter Darstellung.

Lieferumfang:
- Setup: Porno-frei / keine Masturbation / eigene Regel – getrennt wählbar; bei zwei Regeln zwei Habits mit eigenem Log und Streak.
- Diskreter Anzeigename; privat-Flag blendet Name/Details aus Heute, allgemeinem Rückblick, Seitentitel, URLs, Benachrichtigungen und Logs aus (Standard).
- „Reset nötig?" prominent im Detail: Grund anzeigen, eine vorab gewählte Aktion anbieten, nächsten Schritt wählen lassen (Handy weglegen & Raum verlassen, Spaziergang, verknüpfte Aufgabe 5 Min).
- Aktiver Reset-Plan erscheint über den regulären Check-ins auf Heute, solange er explizit gestartet ist.
- „Drang vorbei"-Log, getrennt vom Tagesergebnis; kein Streak-Credit durch den Reset-Flow.
- Nach Bruch: „Regel gebrochen. Streak zurückgesetzt. Dein Verlauf bleibt. Wähle deinen nächsten Schritt." + eine Frage: „Was änderst du vor dem nächsten Risikomoment?"
- Keine Scham-Texte, keine Reinheits-Scores, keine Hormon-/Dopamin-/Gesundheitsversprechen. Kein Lesen des Browserverlaufs, keine Erkennung, keine Blockier-Behauptung.

Tests:
- Urge-Log zählt weder als Bruch noch als erfolgreicher Tages-Check-in.
- Privater Name taucht nicht in Heute-Standardansicht, Rückblick, URL, `document.title`, Server-Logs, Fehlermeldungen auf (Snapshot-Tests + Log-Scan).
- Start des Reset-Flows ändert den Streak nicht.

---

## Phase 4 – Notizbuch & Plan

**Status: abgeschlossen (2026-11-26).** 361/361 Tests grün. Review: `docs/phase-4-review.md` · Plan: `docs/phase-4-plan.md`.

**Ziel:** Ein System: Notiz → Gewohnheit; Gewohnheit ↔ Cue, Alternativhandlung, verknüpfter Arbeitsblock.

Lieferumfang:
- Notizen mit serverseitiger Revisionsprüfung; veralteter Stand → sichtbarer Konflikt, beide Versionen bleiben erhalten, Auflösung durch dich.
- „Aus Notiz Gewohnheit machen" und Verknüpfungen Notiz ↔ Habit ↔ Aufgabe/Block.
- Projekte, Aufgaben, Planblöcke; eine Hauptverpflichtung pro Tag; nächster Block auf Heute.
- Entwurf bei Verbindungsabbruch im Speicher halten, Retry oder expliziter Kopieren-Button, Warnung vor Reload/Schließen.

Tests:
- Veralteter Notiz-Edit erzeugt Konflikt statt Überschreiben; beide Versionen abrufbar.
- Verknüpfter Block zeigt auf Heute auf die richtige Gewohnheit.
- Verbindungsabbruch während des Speicherns: Status „Nicht synchronisiert", Retry speichert genau einmal.

---

## Phase 5 – Wochenrückblick & Diagramme

**Status: abgeschlossen (2026-11-26).** 384/384 Tests grün. Review: `docs/phase-5-review.md`.

**Ziel:** Ehrliche Auswertung mit benannten Nennern; eine konkrete Änderung pro Woche.

Lieferumfang:
- Rückblick: erfüllt / verfehlt / nicht geloggt als Zahlen; jede Rate mit Nenner („2 von 3 geplanten Tagen").
- Diagramme nur in Gewohnheiten und Rückblick.
- Quit: aktueller verifizierter Streak, Bestwert, Einhaltung über sichtbaren Datumsbereich.
- Hindernis → eine Änderung für nächste Woche → direkt in Plan/Regel übernehmen (prospektiv).
- Private Habits standardmäßig ausgeblendet, explizit einblendbar.

Tests:
- Nenner stimmen bei Wochentags-, Wochenziel- und Limit-Habits.
- Fehlende Daten werden gezählt, nie stillschweigend ausgeschlossen.
- Reduce-Woche über Limit kann nicht als bestanden erscheinen.

---

## Phase 6 – Backup, Export, Kontolebenszyklus, PWA, Deployment

**Status: abgeschlossen (2026-11-26).** 402/402 Tests grün. Review: `docs/phase-6-review.md`. Offen bleibt, was ohne echte Dienste nicht prüfbar ist: Clerk live, Neon, Docker-Build, Gerätetest.

**Ziel:** Betriebsreife.

Lieferumfang:
- Versioniertes JSON-Backup und -Restore (Validierung vor dem Schreiben, atomare Übernahme), Markdown-Export der Notizen, Warnhinweis „enthält private Texte, ggf. sensible Gewohnheiten".
- Kontolöschung mit klarer Beschreibung, was sofort weg ist und was in Backups verbleibt.
- Verhalten bei abgelaufener Anmeldung, Netzverlust, fehlgeschlagenem Speichern, Logout, Datenlöschung – alles getestet.
- Installierbare App-Hülle; Service Worker cached nur statische Assets, nie API-Antworten oder private Notizen.
- Doku: Auth-Provider-Setup, Migrationen, Owner-Provisionierung, Umgebungsvariablen, Backup-Wiederherstellung, wer unter dem gewählten Hosting Daten lesen kann; keine E2E-Verschlüsselungs-Behauptung.

Tests:
- Import mit ungültiger Datei verändert nichts; gültiger Import ist atomar.
- Export enthält alle Tabellen des Owners und nichts anderes.
- Service-Worker-Cache enthält keine API-Antwort.

---

## Phase 7 – QA-Schleife (läuft)

**Ziel:** Die ganze App testen – nicht nur „funktioniert es", sondern „ergibt es Sinn, ist es nützlich, greifen die Teile ineinander" – bewerten, Befunde beheben, erneut bewerten. Jede Runde: `docs/qa-report-N.md` mit Rubrik, Punktzahl, Befundliste, Fixes, verbleibenden Lücken (ehrlich, inkl. dessen, was in der Sandbox nicht prüfbar ist).

- Runde 1: `docs/qa-report-1.md` (83/100).
- Runde 2: `docs/qa-report-2.md` (86/100).
- Runde 3: `docs/qa-report-3.md` (88/100).
- Runde 4: `docs/qa-report-4.md` (89/100).
- Runde 5: `docs/qa-report-5.md` (90/100).
- Runde 6: `docs/qa-report-6.md` (Vollscan mit interaktiver Live-UI-Prüfung und Console-Capture; 90/100).
- Runde 7: `docs/qa-report-7.md` (Today v2 – Agenda zuerst, Zweck je Ziel; D41–D44).
- Runde 8: `docs/qa-report-8.md` (Onboarding, Tag kopieren, Abmelde-Schutz, Habit-Details, Sprungmarke; D45–D48).
- Runde 9: `docs/qa-report-9.md` (Vorwoche im Rückblick, Kalenderraster, Update-Hinweis, Fokus, Backup-Hinweis; D49–D52).
- Runde 10: `docs/qa-report-10.md` („Why this matters" für alle Arten, Tomorrow-Karte, Rückblick als Text, Tagesnotiz-Platzhalter, Error-Boundary-Tests; D53–D54; Nachtrag Runde 11: D55).
- Runde 12: `docs/qa-report-11.md` (Startdatum für neue Regeln, Backup-Erinnerung; D56–D57).
- Runde 13: `docs/qa-report-12.md` (konfigurierbarer Tageswechsel D58; tägliche Erinnerungen per Web Push D59).
- Runde 14: `docs/qa-report-13.md` (Update-Release 1 nach der externen Review: Today mit einem primären Element D60, Textvertrag D61, Tokens und Komponentenfamilien D62).
- Runde 15: `docs/qa-report-14.md` (Update-Release 2: Habit-Seite in Leserichtung D63, Plan-Zeilenmenüs D64, Main Commitment als eine Identität D65, Notebook-Disclosure D66, Onboarding-Faden D67).
- Runde 16: `docs/qa-report-15.md` (Update-Release 3: Glass-Charakter D68, Bewegungs- und Fokus-Audit D69, Geräte-Checkliste für den Besitzer).

---

## Definitionen (gelten in allen Phasen)

### Perioden
- **Tag**: Kalendertag in der Planungszeitzone, schließt um 00:00 Ortszeit (datumsbasiert, nicht 24-h-Arithmetik – DST-sicher).
- **Woche**: beginnt am konfigurierten Wochenstart, schließt mit dem Tageswechsel nach dem letzten Wochentag.
- **Geplante Periode**: eine Periode, in der die Regel gilt (Wochentags-Habits haben keine geplanten Perioden an anderen Tagen).

### Zustände einer Periode
| Zustand | Bedeutung |
|---|---|
| `pending` | Periode läuft noch, Ergebnis nicht definitiv. Nie als Fehlschlag anzeigen. |
| `met` | Regel erfüllt: Build ≥ Minimum · Reduce bestätigtes Gesamt ≤ Limit · Quit „gehalten". |
| `met_full` | Nur Build: Vollziel erreicht (impliziert `met`). |
| `missed` | Bestätigter Fehlschlag: expliziter Miss-Eintrag · Build-Einträge unter Minimum bzw. Wochenziel nach Wochenschluss nicht erreicht · Reduce-Gesamt > Limit (gilt sofort als definitiv) · Quit „gebrochen". |
| `not_logged` | Periode geschlossen ohne verwertbare Daten: kein Eintrag, oder Reduce ohne Gesamtbestätigung. **Zählt nie als Erfolg.** |

### Streaks
- **Verifizierter Streak** = Anzahl aufeinanderfolgender geplanter Perioden mit `met` (bzw. `met_full` für den Vollziel-Streak), rückwärts ab der letzten geschlossenen Periode; eine laufende `pending`-Periode verlängert nicht und bricht nicht.
- `missed` bricht. `not_logged` verlängert nicht – der verifizierte Streak beginnt danach neu. Nachträge sind erlaubt und als „nachgetragen" markiert; danach wird neu berechnet.
- Nicht geplante Tage werden übersprungen.
- Reduce auf Wochenbasis: Streak zählt Wochen.

### Regelversionen & Korrekturen
- Jede Regeländerung erzeugt eine neue Version mit `gültig ab`. Jede Periode wird mit der zu ihrem Beginn gültigen Version bewertet.
- Edits an Einträgen behalten die Vorversion, zeigen „bearbeitet" und lösen Neuberechnung aus.

### Privatsphäre
- Diskreter Anzeigename ist **keine** Verschlüsselung; das wird in der App und in der Doku so benannt.
- Private Habits: nur Anzeigename auf Heute; keine Details in Rückblick, Titeln, URLs, Benachrichtigungen, Logs. Serverseitiges Logging arbeitet mit einer Feld-Allowlist (IDs, Zeitstempel, Statuscodes), nie mit Inhalten.

---

## Abnahmekriterien des ersten Releases → Phase

| Kriterium | Phase |
|---|---|
| Fremde/abgemeldete Anfragen scheitern auch mit bekannten IDs | 1 |
| Sync über zwei Sitzungen; veralteter Edit → Konflikt; Retry → kein Duplikat | 2, 4 |
| Ungeloggter Tag ≠ Abstinenz; Bruch setzt zurück, Verlauf bleibt | 2, 3 |
| Urge-Log ≠ Bruch, ≠ Tages-Check-in | 3 |
| Reduce über Wochenlimit kann nicht bestehen; Regeländerung heute lässt Vorwoche unverändert | 2, 5 |
| Sensible Namen nicht in Heute-Standard, Rückblick, URLs, Benachrichtigungen, Logs | 3, 5 |
| Abgelaufene Anmeldung, Netzverlust, fehlgeschlagene Saves, Logout, Löschung explizit getestet | 1, 4, 6 |
