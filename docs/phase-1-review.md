# Phase 1 – Review (abgeschlossen 2026-11-26)

## Ergebnis in einem Satz

Das Fundament steht: Monorepo, Datenbank mit erzwungener Row Level Security, API mit Owner-Gate und beiden Auth-Modi, Web-Hülle im Glass-Design mit Settings und Notizbuch – **114 von 114 Tests grün**, Lint und Typecheck grün, Produktions-Bundles gebaut, Preview läuft mit Dev-Login.

## Lieferumfang

| Bereich | Inhalt | Tests |
|---|---|---|
| Repo | npm-Workspaces, TypeScript 5.9, Vitest 5 (Projekte je Paket), ESLint 10 (flat), Vite 8, Scripts `test / typecheck / lint / build / db:migrate / db:add-owner` | – |
| `packages/core` | zod-Schemas: Settings, Notes, Export v1, API-Fehler; IANA-Zeitzonen-Validierung | 5 |
| `packages/db` | Migrationen 0001–0004 (Rollen, `app_owner_id()`, `resolve_owner()`, owners, settings, notes, note_conflicts), Migrator für pg und PGlite, `withOwnerTx`, CLI `add-owner`, Test-DB mit Rollenwechsel | 18 |
| `apps/api` | Konfiguration mit Produktions-Guards, Verifier für Clerk (netzwerklos) und Test-JWKS, Owner-Gate mit Cache, Routen `/health`, `/dev/token` (nur dev), `/api/me`, `/api/settings`, `/api/notes` (CRUD, `If-Match`, Konfliktspeicherung, idempotentes Anlegen, Soft-Delete, `since`), `/api/export`, `/api/account/data`; Logging-Allowlist, Rate-Limits, Fehlerbehandlung, CORS, `no-store` | 81 |
| `apps/web` | Glass-Tokens und Primitives, Shell (Sidebar ≥ 900 px, schwebendes Dock mobil), AuthGate, OwnerGate (403/401/Netzfehler), Clerk-Provider, Dev-Provider (nur Dev-Builds), Settings-Formular, Notizbuch mit Autosave, Revisionsprüfung, Konflikt-UI („Load theirs / Keep mine / Copy"), „Not synced"-Zustand mit Retry/Copy, Reload-Warnung bei ungespeichertem Text, Abmelden löscht Cache und Sync-Zustand, konstanter `document.title` | 10 |
| Betrieb | `docs/setup.md`, `.env.example` je Paket, `apps/api/Dockerfile`, `apps/api/build.mjs` (Bundle mit Workspace-Paketen), `README.md` | – |

Testlauf (`npm test`): 13 Dateien, 114 Tests, 33 s. Sicherheitsmatrix läuft zweimal – mit RLS (Rolle `thread_app`) und ohne RLS (Superuser, nur Repository-Filter) – und ist in beiden Durchgängen grün.

## Abnahmekriterien (aus `phase-1-plan.md`)

| # | Kriterium | Status |
|---|---|---|
| 1 | `npm test` grün: db-Meta-Tests, API-Sicherheitsmatrix (beide Schranken), Log-Scan, Web-Unit-Tests | erfüllt |
| 2 | Abgemeldete und fremde Identitäten scheitern auf allen Routen – auch mit bekannten IDs, bei Export und Löschung | erfüllt (automatisiert; zusätzlich per HTTP gegen den laufenden Server geprüft) |
| 3 | Zwei Sitzungen sehen dieselben Einstellungen und Notizen | erfüllt (automatisiert mit zwei Tokens „phone"/„laptop"); manuell mit zwei Geräten offen, bis Clerk/Neon angebunden sind |
| 4 | App-Hülle mit vier Zielen; Anmeldung, Abmeldung (Zustand geleert), abgelaufene Sitzung, Sperrseite für Nicht-Owner – getestet | erfüllt (Unit-Tests + Preview mit Dev-Login); Clerk-Anmeldemaske selbst noch nicht live gesehen |
| 5 | `docs/setup.md`, `.env.example`, Dockerfile; Produktions-Guard gegen Test-Auth getestet | erfüllt; Docker-Image nicht gebaut (kein Docker in der Sandbox), Startpfad des Bundles stattdessen lokal verifiziert |
| 6 | `phase-1-review.md` und `phase-2-plan.md` liegen vor | erfüllt |

## Was zusätzlich verifiziert wurde

- HTTP-Smoke gegen den laufenden Dev-Server: `/health` 200 · `/api/me` ohne Token 401 · Owner 200 · Gast 403 `not_an_owner` · idempotentes Anlegen 201 → 200 · veraltetes `If-Match` 409 mit gespeichertem Konflikt (Export zeigt 1 Notiz, 1 Konflikt) · Header `cache-control: no-store`, `x-request-id`, `x-content-type-options`.
- Produktions-Build der Web-App enthält den Dev-Identitätsanbieter nicht (String-Suche im Bundle negativ).
- Gebündelte API startet aus `apps/api` und aus der Repo-Wurzel; Produktions-Guard greift auch im Bundle.
- Vite-Dev-Proxy leitet `/api`, `/dev`, `/health` an die API weiter (Same-Origin in der Preview, kein CORS nötig).

## Preview ausprobieren

Prozesse „Website" (Port 5173) und „API server" (Port 8787) laufen. Ablauf: **Sign in as the owner** → Today/Habits/Plan zeigen leere Zustände, **Settings** speichern (Sync-Pill „Saving…" → „Synced"), **Notebook** → „+ New note", tippen (Autosave nach 0,8 s), zweiten Tab öffnen und dieselbe Notiz bearbeiten → im ersten Tab erscheint der Konflikt-Banner. **Sign in as a guest** zeigt die Sperrseite „Not your workspace".

## Abweichungen vom Plan (alle protokolliert)

- Geschützte Routen unter `/api/*` statt direkt unter `/` (D14).
- `@clerk/react` statt des abgekündigten `@clerk/clerk-react` (D15).
- TypeScript 5.9 / React Router 7 statt 7 / 8 (D13).
- Migrationspfad-Auflösung erweitert (Env → Quell-Layout → Repo-Layout), nachdem das Bundle außerhalb des Containers die SQL-Dateien nicht fand.

## Nicht verifiziert – offen bis zur Anbindung echter Dienste

| Punkt | Grund | Nächster Schritt |
|---|---|---|
| Clerk-Anmeldung live (`ClerkProvider`, `<SignIn routing="path">`, Token-Verifikation mit `CLERK_JWT_KEY`) | keine Keys | Development-Instanz anlegen, Keys eintragen, Smoke nach `docs/setup.md` |
| Neon (pg-Treiber, `sslmode=require`, Rolle `thread_api` ohne `BYPASSRLS`) | keine Datenbank; pg-Pfad des Migrators lief nicht | Projekt anlegen, `npm run db:migrate`, Rolle anlegen, Prüf-SQL ausführen |
| Docker-Build | kein Docker in der Sandbox | `docker build -f apps/api/Dockerfile .` beim Deployment; Startkommando entspricht dem lokal geprüften Bundle |
| Visuelle Abnahme des Glass-Designs im Browser (Blur-Performance, Kontraste auf Farbflecken) | kein Browser in der Sandbox | Preview öffnen – mobil und Desktop |
| Browser-E2E (Playwright) | nicht eingerichtet | Entscheidung in Phase 4/6; Zwei-Sitzungen-Test existiert auf API-Ebene |

## Nachtrag: Wiederanlauf nach Workspace-Reset

Nach einem Reset der Sandbox fehlten `node_modules` und die Dev-Prozesse; zusätzlich hatte der Snapshot die leeren Verzeichnisse des PGlite-Clusters (`pg_notify`, `pg_stat`, …) verworfen, sodass Postgres nicht startete. Behoben durch `npm ci`, Nachlegen der Verzeichnisse und eine Selbstheilung in `openPglite` (`repairClusterLayout`), die fehlende Standardverzeichnisse vor dem Öffnen eines bestehenden Clusters anlegt. Daten blieben erhalten (Dev-Owner, Smoke-Notiz). db-Tests danach 18/18 grün.

## Nachtrag: Anmeldung in der Preview

Erster Anmeldeversuch über die Preview scheiterte: `POST /dev/token` 200, direkt danach `GET /api/me` 401 – reproduzierbar nur aus dem Browser, nicht per curl über denselben Vite-Proxy. Ursache: Der Preview-Proxy schreibt den `Authorization`-Header um. Lösung (D17): Token zusätzlich als `X-Auth-Token`, API akzeptiert beide Träger mit identischer Verifikation; `authReason` im 401-Log. Vier neue Testfälle (nur Alternativ-Header, umgeschriebener Bearer + gültiger Alternativ-Header, beide ungültig → 401, Gast über Alternativ-Header → 403); API-Tests 83/83 grün. Anmeldung in der Preview danach bestätigt.

## Bekannte Grenzen

- Rate-Limiter ist prozesslokal (ausreichend für eine Instanz).
- Owner-Gate cached negative Treffer 60 s (Provisionierung wird mit kurzer Verzögerung wirksam).
- `GET /api/notes?since=` ist ein einfacher Zeitfilter; ein belastbarer Änderungsfeed kommt in Phase 4.
- `DELETE /api/account/data` löscht Inhalte, nicht die Owner-Zeile und nicht den Clerk-Nutzer (Phase 6).
- Notizen haben keine Titel; die erste Zeile dient als Vorschau.

## Nächster Schritt

`docs/phase-2-plan.md` – Gewohnheiten, Check-ins, Streak-Engine, Today – zur Freigabe.
