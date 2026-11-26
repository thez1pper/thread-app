# Thread – Architektur-Optionen (Phase 0)

> **Entscheidung (2026-11-26): Option B – eigener API-Server.** Die ursprüngliche Empfehlung (A) bleibt zur Nachvollziehbarkeit stehen; die gewählte Umsetzung ist im letzten Abschnitt „Gewählte Umsetzung – Option B im Detail" beschrieben.

Anforderungen, die die Wahl bestimmen:
- Managed Auth, kein eigenes Passwort-Handling, Einladung statt Registrierung, zweite gültige Identität bleibt draußen.
- Autorisierung serverseitig **und** in der Datenbank-Policy; nie über versteckte UI oder Client-Owner-IDs.
- Managed relationale Datenbank als Quelle der Wahrheit; Sync-Zustände, Revisionsprüfung bei Notizen, idempotente Check-ins.
- Keine Secrets im Browser-Bundle; keine Inhalte in Telemetrie/Logs.
- Frontend darf statisch gehostet sein, Abhängigkeiten müssen dokumentiert sein.

Sandbox-Befund: Node 22, npm, Internet; **kein Docker, kein lokales Postgres**. Konsequenz für Tests siehe unten.

---

## Option A – „Supabase-first" (Empfehlung)

| Schicht | Wahl |
|---|---|
| Frontend | React 19 + TypeScript + Vite, SPA, statisch gehostet (Cloudflare Pages / Vercel / Netlify), PWA-Hülle |
| Auth | Supabase Auth: Sign-ups deaktiviert, Owner per „Invite user" (Magic Link oder Passwort – Passwort-Handling liegt beim Provider) |
| Datenbank | Supabase Postgres, Row Level Security auf jeder Tabelle, `owner_id DEFAULT auth.uid()` + Check `owner_id = auth.uid()` + Allowlist-Tabelle `owners` |
| Server-Logik | Postgres-Funktionen (RPC) für Notiz-Speichern mit Revisionsprüfung, Check-in-Upsert, Export, Löschung – alles läuft unter RLS. Eine Edge Function nur für Kontolöschung (Admin-API, Service-Key serverseitig) |
| Sync | supabase-js + TanStack Query; Sync-Zustände aus Mutationsstatus; optional Realtime-Channel für Live-Aktualisierung zwischen Geräten |

Wie die Anforderungen abgedeckt sind:
- **Zweite Identität**: Policies verlangen `auth.uid() = owner_id` **und** `exists(select 1 from owners where user_id = auth.uid())`. Selbst ein versehentlich eingeladener Nutzer sieht 0 Zeilen und kann nichts schreiben. Test: Service-Key legt Testnutzer B an, B meldet sich an, liest/schreibt mit bekannten IDs → leer/abgelehnt.
- **Idempotenz**: `checkins(owner_id, client_entry_id)` unique; Client generiert UUID vor dem Senden; Retry = Upsert auf denselben Schlüssel.
- **Notiz-Konflikte**: RPC `save_note(id, base_revision, body)`; bei `base_revision ≠ revision` wird der eingehende Text in `note_conflicts` gespeichert und `conflict` zurückgegeben – nichts geht verloren.
- **CSRF**: SPA nutzt Bearer-Token (kein Cookie-Auth) → klassisches CSRF entfällt. Gegenmaßnahme für XSS: strikte CSP, keine Inline-Skripte, minimale Abhängigkeiten, Session im `localStorage` (Standard) oder `sessionStorage` (strenger, verlangt häufigere Anmeldung) – Entscheidung in Phase 1.
- **Secrets**: Der `anon`-Key ist per Design öffentlich (RLS schützt). Service-Key nur in Edge Function/CI. Keine Secrets im Bundle.
- **Logs/Telemetrie**: keine Fehler-Tracker mit Request-Bodies; eigene Log-Allowlist (IDs, Zeit, Status).
- **Backups/Zugriff**: Supabase-Projektinhaber (du) und Supabase-Betrieb können Daten lesen; Backups tagesweise (Pro) bzw. nur eigene Exporte (Free). Kontolöschung entfernt Live-Daten sofort, Backups laufen nach Retention aus. Wird so in der Doku dokumentiert – keine E2E-Behauptung.

Lokale Entwicklung/Tests ohne Docker:
- **PGlite** (Postgres als WASM) führt dieselben Migrationen aus; `auth.uid()` wird in Tests per Shim auf einen Testnutzer gesetzt, Rolle `authenticated` simuliert → RLS-Tests laufen in Vitest.
- **Streak-Engine** ist reine TypeScript-Logik → Unit-Tests ohne DB.
- **Integration (Auth, Sync über zwei Sitzungen, Konflikte)** gegen ein echtes Supabase-Projekt (Free-Tier reicht). Du legst das Projekt an und gibst mir URL + anon-Key (und für Tests den Service-Key als Umgebungsvariable). Alternativ führe ich die Integrationstests als Skript mit, das du lokal gegen dein Projekt startest.

Vorteile: wenig Server-Code, Ownership nativ in der DB, kostenlos startbar, statisches Frontend.
Nachteile: Anbieterbindung (Auth + DB bei einem Anbieter), lokale Vollintegration braucht Docker oder ein Hosted-Projekt.

---

## Option B – Eigener API-Server

| Schicht | Wahl |
|---|---|
| Frontend | wie A |
| Auth | Clerk (oder Auth0): Sign-ups beschränkt, Owner-E-Mail in Allowlist, JWT-Prüfung im Server |
| API | Node + Hono auf Fly.io/Railway, Drizzle ORM; jede Query mit `owner_id` aus dem geprüften Token; zusätzlich Postgres-RLS via `SET LOCAL app.owner_id` |
| Datenbank | Neon (managed Postgres) |

Vorteile: volle Kontrolle über Konflikt-/Streak-Logik in TypeScript, lokale Tests komplett mit PGlite, Provider getrennt austauschbar.
Nachteile: drei Dienste (Auth, API-Hosting, DB), mehr Code (Routing, Validierung, Sessions, Rate-Limits), Betrieb eines Servers; geschätzt ~35 % Mehraufwand vor dem ersten nutzbaren Stand.

---

## Option C – Vollstack-Framework (nicht empfohlen)

Next.js/SvelteKit mit Cookie-Sessions (`@supabase/ssr` oder Auth.js nur mit OAuth-Provider). Bringt SSR und Server Actions, verlangt dafür CSRF-Schutz für Cookie-Mutationen und ein serverseitig gerendertes Deployment. Für eine private Einzelnutzer-App ohne SEO-Bedarf lohnt der Mehraufwand nicht.

---

## Empfehlung

**Option A.** Sie erfüllt die Vorgabe „Ownership in der Datenbank-Policy" direkt, hält das Frontend statisch und kommt mit der kleinsten Angriffsfläche aus. Die Streak-Engine, Konfliktregeln und Export-Formate werden so gebaut, dass sie unabhängig vom Anbieter sind (reine Funktionen + SQL-Migrationen in Standard-Postgres), damit ein späterer Wechsel zu B möglich bleibt.

Was ich für Option A gebraucht hätte (historisch): Supabase-Projekt, `SUPABASE_URL`/`SUPABASE_ANON_KEY`, Service-Key nur für Tests, Owner-E-Mail für die Allowlist.

---

## Gewählte Umsetzung – Option B im Detail

### Bausteine
| Schicht | Wahl | Anmerkung |
|---|---|---|
| Repo | npm-Workspaces-Monorepo: `apps/web`, `apps/api`, `packages/core`, `packages/db` | ein `npm test` für alles; Node 22 |
| Frontend | React 19 + TypeScript + Vite, React Router, TanStack Query, `@clerk/clerk-react`; CSS-Variablen + CSS-Module nach gewählter Design-Variante | statisch gehostet (Cloudflare Pages / Vercel / Netlify), PWA-Hülle ohne API-Caching |
| API | Hono auf Node 22 (`@hono/node-server`), zod-Validierung, pino-Logging mit Feld-Allowlist | Docker-Image → Fly.io oder Railway (D8 offen) |
| Auth | Clerk, Sign-up-Modus „Restricted", Owner per Einladung; API prüft Clerk-Session-JWT (JWKS) mit `@clerk/backend` | kein eigenes Passwort-Handling; nur Bearer-Tokens (D6) |
| DB | Neon Postgres, Drizzle ORM, SQL-Migrationen im Repo (drizzle-kit) | RLS-Policies sind Teil der Migrationen |
| Kernlogik | `packages/core`: Perioden (Zeitzone/Wochenstart), Streak-Engine, Zustandsableitung, geteilte Schemas/Typen | reine Funktionen, von API und Web genutzt |

### Request-Ablauf
1. Web holt über das Clerk-SDK ein kurzlebiges Session-Token und sendet `Authorization: Bearer …`. Keine Cookies zur API → kein klassisches CSRF; CORS ausschließlich für die Web-Origin.
2. API-Middleware: Token verifizieren → `clerk_user_id` → Lookup in `owners` (Allowlist). Kein Treffer → `403 not_an_owner`, ohne jeden Datenzugriff. Abgelaufenes/ungültiges Token → `401`.
3. Jede Anfrage läuft in einer DB-Transaktion mit `SET LOCAL app.owner_id = '<owners.id>'`. Alle Tabellen tragen `owner_id`; RLS `USING` und `WITH CHECK` auf `owner_id = current_setting('app.owner_id', true)::uuid`; `FORCE ROW LEVEL SECURITY`, damit auch die Tabellen-Besitzerrolle gebunden ist. Die API verbindet sich mit einer eigenen Rolle ohne `BYPASSRLS`.
4. Die Repository-Schicht filtert zusätzlich explizit nach `owner_id` – zweite, unabhängige Schranke. Tests prüfen beide Schranken einzeln (RLS ohne Filter, Filter ohne RLS).

### Sync-Mechanik
- **Notizen:** `revision`-Spalte; `PUT /notes/:id` mit `If-Match: <revision>`. Abweichung → `409`, die eingehende Fassung wird in `note_conflicts` gespeichert → UI-Zustand „Conflict" mit beiden Versionen; nichts geht verloren.
- **Check-ins:** `client_entry_id` (UUID vom Client) mit Unique-Index je Owner; `PUT /checkins/:client_entry_id` ist idempotent – ein Retry erzeugt kein Duplikat.
- **Geräteübergreifend:** `GET /sync?since=<cursor>` (Änderungsfeed über `updated_at`/Sequenz), Abruf bei Fokuswechsel und im Intervall; Server-Sent Events optional später.
- **Sync-Zustände** im Client aus dem Mutationsstatus: Saving · Synced · Not synced (Retry / Copy) · Conflict.

### Tests ohne Docker
- `packages/db`: Migrationen + RLS-Tests in **PGlite** (echtes Postgres als WASM): Rolle `thread_app` anlegen, zwei Owner einfügen, mit gesetztem `app.owner_id` prüfen, dass fremde Zeilen unsichtbar und unschreibbar sind – auch mit bekannten IDs.
- `apps/api`: Integrationstests mit Hono `app.request()` gegen PGlite. Die Auth-Middleware nimmt im Test ein lokales JWKS (eigenes Schlüsselpaar), damit Tokens für Nutzer A (Owner), Nutzer B (gültig, kein Owner) und abgelaufene Tokens erzeugt werden können. In Produktion ist ausschließlich Clerks JWKS zugelassen (Build-/Env-Guard).
- `packages/core`: Vitest-Unit-Tests der Streak-Engine inkl. DST- und Wochengrenzen.
- Echte Clerk-/Neon-Integration: Smoke-Test-Skript gegen deine Instanzen (vor dem Release und bei Auth-Änderungen), inkl. zweiter eingeladener Identität.

### Hosting & Betrieb (vollständige Doku in Phase 6)
- Web statisch; API als Container; Neon mit Backups/PITR je nach Plan; Clerk als Identity-Provider.
- Wer Daten lesen kann: du (DB-Zugang), Neon-Betrieb, Hosting-Betrieb des API-Servers (Prozessspeicher), Clerk nur Identitätsdaten (E-Mail, Sitzungen), keine Inhalte. Keine E2E-Verschlüsselung – wird so dokumentiert.

### Was ich von dir brauche (spätestens zu den Phase-1-Integrationstests)
1. Clerk-Anwendung (Development-Instanz reicht zunächst): Publishable Key + Secret Key; Sign-up-Modus „Restricted"; dich als Nutzer einladen.
2. Neon-Projekt (Region EU): Admin-Connection-String für Migrationen. Die eingeschränkte Rolle `thread_app` legt die Migration an.
3. Bis dahin entwickle und teste ich vollständig lokal mit PGlite und Test-JWKS – ohne externe Konten.
