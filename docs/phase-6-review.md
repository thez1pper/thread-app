# Phase 6 – Review (abgeschlossen 2026-11-26)

## Ergebnis in einem Satz

Die App ist betriebsreif im Rahmen dessen, was ohne echte Dienste prüfbar ist: versioniertes JSON-Backup mit validiertem, atomarem Import (Merge/Replace, Probelauf), Markdown-Export mit Warnhinweis, Kontolöschung mit klarer Beschreibung, installierbare Hülle mit Service Worker, der nie API-Antworten cached, Header-Vorgaben und vollständige Setup-/Betriebsdoku. **402 von 402 Tests grün** (Phase 5: 384), Lint, Typecheck, Builds (Web ≈ 607 kB / 178 kB gzip, API-Bundle 173 kB) grün; HTTP-Smoke gegen den laufenden Dev-Stack bestanden.

## Lieferumfang

| Bereich | Inhalt | Commit |
|---|---|---|
| Import | `POST /api/import`: Schema-Validierung (geteiltes zod-Schema `ImportDocumentSchema`, Versionen 1 und 2), Referenz-Vorprüfung (`documentProblems`), atomare Übernahme in einer Transaktion, `merge`/`replace`, `dryRun`; Zeitstempel bleiben erhalten; Settings-Revision wird erhöht, damit andere Geräte alles neu laden | `1e3eb5d` |
| Export | `GET /api/export` (Schema v2, alle Tabellen des Owners inkl. Rückblicke), `GET /api/export/notes.md` mit Warnkopf „enthält private Texte" | `1e3eb5d` |
| Löschung | `DELETE /api/account`: alle Daten + Owner-Zeile (`delete_my_owner()`, SECURITY DEFINER) + Clerk-Identität, wenn `CLERK_SECRET_KEY` gesetzt; Ergebnis wird explizit zurückgemeldet | `1e3eb5d` + Migration 0017 |
| Web | Settings → „Your data": Export, Import mit Probelauf, Daten/Konto löschen, Datenaussage in Klartext; Manifest, Icons, Service Worker (nur Shell, nie `/api`), `_headers` mit CSP | `1e3eb5d` |
| Doku | `setup.md`: Backup/Wiederherstellung, Löschsemantik, PWA, Header, Fehlersuche (u. a. PGlite-Verzeichnisreparatur) | `1e3eb5d` |

## Abnahmekriterien (aus `00-phasenplan.md`, Phase 6)

| # | Kriterium | Status |
|---|---|---|
| 1 | Import mit ungültiger Datei verändert nichts; gültiger Import ist atomar | erfüllt – `ops.test`: Schemafehler und verwaiste Referenzen ⇒ 400 ohne Schreibzugriff; Rundreise Export → Replace → Export ist identisch |
| 2 | Export enthält alle Tabellen des Owners und nichts anderes | erfüllt – Meta-Test über `ownedTables` gegen das Export-Schema; Cross-Owner-Test liefert nur eigene Zeilen |
| 3 | Service-Worker-Cache enthält keine API-Antwort | erfüllt – `sw.js` cached ausschließlich die Shell-Liste, `fetch`-Handler ignoriert `/api/*`; Registrierung nur im Produktions-Build |
| 4 | Kontolöschung mit klarer Beschreibung, was sofort weg ist und was in Backups verbleibt | erfüllt – Datenaussage in Settings, Abschnitt in `setup.md`; Löschung ist eine Transaktion |
| 5 | Abgelaufene Anmeldung, Netzverlust, fehlgeschlagenes Speichern, Logout, Löschung getestet | erfüllt – 401 ⇒ erneute Anmeldung (`OwnerGate`/Shell-Tests), Offline-Banner, Nicht-synchronisiert-Pfad mit Retry (Notiz, Check-in), Logout leert In-Memory-Zustand, Löschung per API-Test |
| 6 | Doku: Auth-Provider, Migrationen, Owner-Provisionierung, Umgebungsvariablen, Backup, Datenzugriff; keine E2E-Behauptung | erfüllt – `setup.md` + Datenaussage „not end-to-end encrypted" |

## Nicht in der Sandbox prüfbar (ehrlich offen)

- Clerk live (echte Session-Tokens, `authorizedParties`), Neon (Rollen `thread_app`/`thread_api`, RLS unter echtem Postgres 15+), Docker-Build des API-Images.
- Visuelle Abnahme und PWA-Installation auf einem echten Gerät.

Diese Punkte sind in `setup.md` als erste Schritte nach dem Deployment beschrieben; der HTTP-Smoke `scripts/e2e-smoke.mjs` läuft mit `TOKEN=<Clerk-Session-Token>` auch gegen eine echte Instanz.
