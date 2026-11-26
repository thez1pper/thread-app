# Phase 1 – Plan: Fundament (Konto, Datenbank, Rechte, App-Hülle)

Status: **zur Freigabe**. Nach Freigabe beginne ich mit Schritt 1 und melde jeden Checkpoint.

## Ziel

Nach Phase 1 kannst du dich auf Handy und Laptop anmelden, siehst die leere App im Glass-Design mit den vier Zielen, kannst Einstellungen und einfache Notizen speichern und auf dem zweiten Gerät sehen – und es ist automatisiert bewiesen, dass abgemeldete und fremde Identitäten nichts lesen, schreiben, exportieren oder löschen können, auch nicht mit bekannten IDs.

Nicht in Phase 1: Habit-Logik, Streaks, Reset-Flow, Planung, Review, PWA, Backup-Import (Phasen 2–6). Notizen bekommen nur die Minimalform (Text, Autosave, Revisionsprüfung); die Konfliktansicht folgt in Phase 4.

## Repository-Struktur

```
thread/
  package.json                npm workspaces; scripts: dev, build, test, typecheck, lint, db:migrate, db:add-owner
  tsconfig.base.json
  .env.example
  apps/
    web/                      React 19 + TypeScript + Vite · Clerk React · React Router · TanStack Query
      src/design/             tokens.css (Glass), Primitives: Card, Button, Badge, SyncPill, Sheet, TabBar, Sidebar
      src/app/                Shell, Routen (/today /habits /notebook /plan /settings), AuthGate, OwnerGate
      src/api/                typisierter Client (fetch + Bearer), Sync-State-Hooks
      src/features/settings/  Zeitzone, Wochenstart
      src/features/notes/     Liste + Editor (Minimal)
    api/                      Hono auf Node 22
      src/app.ts              App-Factory (für Tests ohne Netzwerk)
      src/index.ts            Server-Start, Env-Validierung, Produktions-Guards
      src/auth/               verifyClerkToken · verifyTestJwksToken (nur non-production) · ownerGate
      src/db/                 Pool/Client, withOwnerTx(ownerId, fn)
      src/routes/             health, me, settings, notes, export, account
      src/log/                pino mit Feld-Allowlist, Redaction
      test/                   Integrationstests (PGlite + Test-JWKS)
      Dockerfile
  packages/
    core/                     geteilte zod-Schemas und Typen (Perioden-/Streak-Logik folgt in Phase 2)
    db/                       Drizzle-Schema, migrations/*.sql, Migrator (pg + PGlite), Meta-Tests, CLI add-owner
  spikes/                     Referenz-Skripte (nicht Teil des Builds)
  docs/
```

Pakete (Stand 2026-11-26): hono 4.13, @hono/node-server 2.1, @clerk/backend 3.33, @clerk/clerk-react 5.61, drizzle-orm 0.45, drizzle-kit 0.31, pg 8.23, @electric-sql/pglite 0.3, react 19.3, @tanstack/react-query 5.108, zod 4.6, pino 10, jose 6, vitest 5, vite 8, TypeScript 7 (Fallback 5.9 bei Reibung), react-router 8 (Fallback 7 bei Reibung).

## Datenbank

### Rollenmodell
- Migrationen laufen mit dem Admin-Connection-String (`DATABASE_URL_ADMIN`), die Rolle besitzt die Tabellen.
- Migration `0001` legt `thread_app` an (`NOLOGIN NOBYPASSRLS`) und vergibt an sie alle Tabellenrechte.
- Die API verbindet sich als `thread_api` (`LOGIN`, Mitglied von `thread_app`, kein Besitzer, kein `BYPASSRLS`). Anlage von `thread_api` ist ein dokumentierter Setup-Schritt (Passwort gehört nicht in Migrationen).
- Jede Tabelle: `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY`.
- Tests (PGlite) simulieren die API-Rolle mit `SET ROLE thread_app`.

### Hilfsfunktion und Policy-Muster
```sql
CREATE FUNCTION app_owner_id() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT NULLIF(current_setting('app.owner_id', true), '')::uuid $$;

CREATE POLICY <table>_owner ON <table>
  USING (owner_id = app_owner_id())
  WITH CHECK (owner_id = app_owner_id());
```
Die API setzt den Kontext pro Transaktion: `SELECT set_config('app.owner_id', $1, true)` (entspricht `SET LOCAL`; nach `COMMIT`/`ROLLBACK` ist der Kontext weg – im Spike bestätigt).

### Migrationen der Phase 1
| Nr. | Inhalt |
|---|---|
| 0001_roles | Rolle `thread_app`, Funktion `app_owner_id()` |
| 0002_owners | `owners(id uuid pk default gen_random_uuid(), clerk_user_id text unique, email text null, created_at)`; RLS: Owner sieht nur die eigene Zeile |
| 0003_settings | `settings(owner_id uuid pk → owners on delete cascade, timezone text default 'Europe/Berlin', week_start smallint 0–6 default 1, revision int default 1, updated_at)`; RLS |
| 0004_notes | `notes(id uuid pk, owner_id → owners, body text, revision int, created_at, updated_at, deleted_at null)`; Index `(owner_id, updated_at)`; RLS. `note_conflicts(id, owner_id, note_id, base_revision, body, created_at, resolved_at null)`; RLS |

Jede Migration endet mit expliziten `GRANT`s an `thread_app`. Ein Meta-Test erzwingt das Muster für alle künftigen Tabellen (siehe Tests).

## API

### Middleware-Kette
1. Request-ID
2. Logger (pino): nur `requestId, method, routeTemplate, status, durationMs`; keine Query-Strings, keine Header, keine Bodies, keine Owner-IDs im Klartext (gehasht, gekürzt)
3. CORS: `Access-Control-Allow-Origin = WEB_ORIGIN`, Methoden `GET POST PUT DELETE`, Header `Authorization, Content-Type, If-Match`; keine Credentials
4. Sicherheits-Header (`X-Content-Type-Options`, `Referrer-Policy`, `Cache-Control: no-store` auf allen API-Antworten)
5. Auth: `Authorization: Bearer <jwt>` → Verifikation → `clerkUserId`; fehlend/ungültig/abgelaufen/falsche `azp`/falscher Issuer → `401`
6. Owner-Gate: `owners.clerk_user_id = clerkUserId` (In-Memory-Cache 60 s) → `ownerId`; kein Treffer → `403 not_an_owner` ohne weiteren Datenzugriff
7. Handler in `withOwnerTx(ownerId, …)`
8. Fehler-Handler: zod → `400`; fremde oder fehlende Zeile → `404` (nicht unterscheidbar); unerwartet → `500 { requestId }` ohne Stack

### Auth-Modi
- `AUTH_MODE=clerk` (Standard): `verifyToken(token, { jwtKey: CLERK_JWT_KEY, authorizedParties: [WEB_ORIGIN], issuer: CLERK_ISSUER })` – netzwerklos.
- `AUTH_MODE=test-jwks`: RS256-Prüfung gegen `TEST_JWT_PUBLIC_KEY`; nur wenn `NODE_ENV !== 'production'`. Der Server **verweigert den Start** in Produktion mit diesem Modus (Test dafür vorhanden).

### Endpunkte
| Methode | Pfad | Verhalten |
|---|---|---|
| GET | `/health` | ohne Auth, `{ ok: true }` |
| GET | `/me` | Owner-Infos + Settings; legt Settings beim ersten Aufruf an |
| GET / PUT | `/settings` | `timezone` (gegen `Intl.supportedValuesOf('timeZone')` validiert), `weekStart` 0–6; `If-Match` optional → `409` bei Abweichung |
| GET | `/notes?since=` | eigene Notizen, ohne gelöschte (optional `includeDeleted=1`) |
| POST | `/notes` | Client darf `id` (uuid) mitgeben → idempotente Anlage (gleiche ID zweimal = eine Zeile); `owner_id` im Body wird verworfen |
| GET | `/notes/:id` | `404` für fremde/unbekannte IDs |
| PUT | `/notes/:id` | `If-Match: <revision>` Pflicht; Abweichung → `409`, eingehender Text wird in `note_conflicts` gespeichert, Original bleibt |
| DELETE | `/notes/:id` | Soft-Delete (`deleted_at`) |
| GET | `/export` | JSON `{ schemaVersion: 1, exportedAt, settings, notes, noteConflicts }` – nur eigene Daten |
| DELETE | `/account/data` | löscht alle eigenen Zeilen (Clerk-Nutzer bleibt; Kontolöschung in Phase 6) |

Rate-Limit: einfacher In-Memory-Token-Bucket pro Owner und pro IP (Grundschutz; Feinschliff Phase 6).

## Web

- `ClerkProvider` (Publishable Key), Sign-in über Clerks `<SignIn />` mit dunkler Appearance passend zu Glass; Sign-up-Route existiert nicht.
- `AuthGate`: abgemeldet → Sign-in; `OwnerGate`: `/me` → `403` zeigt „This account isn't the owner of this workspace." mit Abmelden-Button.
- Abgelaufene Sitzung: Clerk erneuert Tokens still; schlägt das fehl → Weiterleitung zur Anmeldung mit Hinweis „Session expired".
- Abmelden: Clerk `signOut()` → TanStack-Query-Cache und In-Memory-Stores geleert → Sign-in-Seite (getestet).
- Shell: Glass-Tokens, Mesh-Hintergrund, schwebende Glas-Tableiste (mobil), Glas-Seitenleiste (ab 900 px), Header mit SyncPill. `document.title` ist konstant „Thread". Today/Habits/Plan zeigen in Phase 1 leere Zustände.
- Settings: Zeitzone (IANA-Liste), Wochenstart; Speichern zeigt Saving → Synced; Fehler → „Not synced · Retry".
- Notebook (Minimal): Liste, Textfeld, Autosave (800 ms Debounce, `If-Match`); `409` → Zustand „Conflict · Reload latest" (volle Konfliktansicht Phase 4); Netzfehler → „Not synced · Retry · Copy text".
- Barrierefreiheit/Performance: alle Farbzustände mit Text; Fokusringe; `@supports (backdrop-filter)`-Fallback; `prefers-reduced-motion` und `prefers-reduced-transparency` respektiert.
- Kein Service Worker in Phase 1; `Cache-Control: no-store` der API verhindert Browser-Caching privater Antworten.

## Tests

### packages/db (PGlite)
- Migrationen laufen von null; zweiter Lauf ist ein No-op.
- Meta-Test über `pg_catalog`: jede Tabelle mit `owner_id` (und `owners`) hat RLS aktiviert **und** forciert, mindestens eine Policy mit `USING` und `WITH CHECK`, Grants an `thread_app`, keine Grants an `PUBLIC`.
- `app_owner_id()` liefert `NULL` ohne Kontext; Lesen ohne Kontext ergibt 0 Zeilen.

### apps/api (Integration: `app.request()` + PGlite + Test-JWKS)
Tabellengetrieben über die Routenliste:
- kein Token → `401` auf jeder geschützten Route
- ungültige Signatur / abgelaufen / falsche `azp` / falscher Issuer → `401`
- gültiges Token, nicht in `owners` → `403` auf jeder geschützten Route, inklusive `/export` und `/account/data`
- Owner A legt Notiz an; Owner B: `GET/PUT/DELETE /notes/:idA` → `404`, `GET /notes` ohne A, `GET /export` nur B, `DELETE /account/data` von B lässt A unverändert (Zählung vorher/nachher)
- `POST /notes { owner_id: B }` als A → Zeile gehört A
- `PUT /notes/:id` mit veraltetem `If-Match` → `409`, Konfliktzeile gespeichert, Original unverändert
- `POST /notes` zweimal mit derselben Client-ID → eine Zeile
- Beide Schranken einzeln: Isolationstests laufen zweimal – als `thread_app` (RLS aktiv) und als Superuser (RLS umgangen, nur Repository-Filter). Beide Läufe müssen bestehen.
- Log-Scan: während der Tests mitgeschnittene pino-Ausgabe enthält weder Notiztexte noch `Authorization`-Werte noch E-Mail-Adressen.
- Produktions-Guard: Start mit `NODE_ENV=production` und `AUTH_MODE=test-jwks` schlägt fehl.

### apps/web (Vitest + Testing Library)
- SyncPill rendert alle vier Zustände mit Text.
- OwnerGate zeigt bei `403` die Sperrseite und bietet Abmelden.
- `document.title` bleibt „Thread" auf allen Routen.
- Abmelden leert den Query-Cache.

### Echte Dienste (Smoke, manuell nach Checkliste – automatisiert nur, soweit Clerk Test-Tokens ohne Browser erlaubt)
- Anmeldung mit deinem Clerk-Nutzer auf zwei Geräten; Einstellung ändern → auf dem anderen Gerät nach Refetch sichtbar.
- Zweiten Nutzer in Clerk einladen, anmelden → Sperrseite; API-Aufrufe mit dessen Token → `403`.
- Neon: Migrationen mit Admin-String, API mit `thread_api`; `SELECT rolbypassrls FROM pg_roles WHERE rolname='thread_api'` ist `false`.

## Umgebungsvariablen (`.env.example`)
| Variable | Wo | Bedeutung |
|---|---|---|
| `DATABASE_URL_ADMIN` | Migrationen, CLI | Admin-Rolle (Neon) |
| `DATABASE_URL` | API | Rolle `thread_api` |
| `WEB_ORIGIN` | API | z. B. `https://thread.example.com`; CORS + `authorizedParties` |
| `AUTH_MODE` | API | `clerk` (Standard) oder `test-jwks` (nie in Produktion) |
| `CLERK_JWT_KEY` | API | PEM-Public-Key aus dem Clerk-Dashboard (netzwerklose Prüfung) |
| `CLERK_ISSUER` | API | z. B. `https://<slug>.clerk.accounts.dev` |
| `CLERK_SECRET_KEY` | API (später) | Backend-API für Kontolöschung in Phase 6 |
| `TEST_JWT_PUBLIC_KEY` | API (Test) | nur für `test-jwks` |
| `PORT`, `LOG_LEVEL`, `NODE_ENV` | API | Betrieb |
| `VITE_CLERK_PUBLISHABLE_KEY` | Web | Clerk Frontend |
| `VITE_API_URL` | Web | Basis-URL der API |

## Arbeitsschritte mit Checkpoints

| # | Schritt | Checkpoint (melde ich) |
|---|---|---|
| 1 | Repo-Bootstrap: Workspaces, TS-Konfiguration, Vitest, Lint, Scripts; Versionsprüfung TS 7 / RR 8 | `npm run typecheck && npm test` grün (leer); Versionsentscheidungen im Log |
| 2 | `packages/db`: Migrator (pg + PGlite), Migrationen 0001–0004, Meta-Tests, CLI `add-owner` | db-Tests grün |
| 3 | `apps/api`: App-Factory, Auth (clerk + test-jwks), Owner-Gate, `withOwnerTx`, Routen, Logging, Fehler-Handler | Sicherheitsmatrix grün, Log-Scan grün |
| 4 | `apps/web`: Glass-Tokens + Primitives, Shell, Sign-in, OwnerGate, Settings, Notebook-Minimal, Sync-Zustände | Preview in der Sandbox (Web + API + PGlite-Dev-DB) |
| 5 | Doku: `docs/setup.md` (Clerk, Neon, Rollen, Migrationen, Owner-Provisionierung, Env), Dockerfile, `.env.example` | Doku-Review durch dich |
| 6 | Phase-1-Review + exakter Phase-2-Plan | Freigabe |

Lokale Entwicklung in der Sandbox: API gegen eine persistente PGlite-Datei (`.data/dev`), damit die Preview ohne Neon läuft; Umschalten auf Neon ist nur ein Connection-String.

## Was ich von dir brauche

1. **Clerk** (kostenlos, ca. 5 Minuten): Anwendung anlegen → Development-Instanz. Zugriffsmodus **Invite-only** (Dashboard → Restrictions/Access mode) · dich einladen · mir **Publishable Key**, **Issuer-URL** und **JWKS Public Key (PEM)** geben (Dashboard → API Keys). Den **Secret Key** erst in Phase 6.
   Ohne diese Werte baue ich alles mit dem Test-JWKS; die Preview hätte dann einen klar als solchen markierten Dev-Login, der aus Produktions-Builds ausgeschlossen ist.
2. **Neon** (kostenlos): Projekt mit PostgreSQL 17, Region EU → **Admin-Connection-String**. Ohne Neon laufen Entwicklung und Tests vollständig auf PGlite; die Neon-Anbindung hole ich in Schritt 5 nach.

## Abnahmekriterien Phase 1

1. `npm test` grün: db-Meta-Tests, API-Sicherheitsmatrix (beide Schranken), Log-Scan, Web-Unit-Tests.
2. Abgemeldete und fremde Identitäten scheitern auf allen Routen – auch mit bekannten IDs, auch bei Export und Löschung (automatisiert).
3. Zwei Sitzungen sehen dieselben Einstellungen und Notizen (automatisiert mit zwei API-Clients; manuell mit zwei Geräten, sobald Clerk/Neon stehen).
4. App-Hülle im Glass-Design mit vier Zielen; Anmeldung, Abmeldung (Zustand geleert), abgelaufene Sitzung, Sperrseite für Nicht-Owner – jeweils getestet.
5. `docs/setup.md`, `.env.example`, Dockerfile vorhanden; Produktions-Guard gegen Test-Auth getestet.
6. `docs/phase-1-review.md` und `docs/phase-2-plan.md` liegen vor.
