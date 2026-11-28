# Thread – Setup und Betrieb

Stand Phase 1. Abschnitte für Backup-Wiederherstellung, Kontolöschung und PWA folgen in Phase 6.

## Bausteine

| Baustein | Dienst | Zweck |
|---|---|---|
| Web (`apps/web`) | statisches Hosting (Cloudflare Pages, Vercel, Netlify …) | React-App, spricht nur mit der API |
| API (`apps/api`) | Container (Fly.io, Railway …) | Hono-Server, prüft Tokens, erzwingt Ownership |
| Datenbank | Neon (PostgreSQL 17) | Quelle der Wahrheit, Row Level Security |
| Identität | Clerk (Invite-only) | Anmeldung, Sitzungen, Tokens – kein eigenes Passwort-Handling |

Lokal läuft alles ohne externe Dienste: eingebettetes Postgres (PGlite) und ein Entwicklungs-Identitätsanbieter.

## Lokale Entwicklung

Voraussetzungen: Node ≥ 22, npm.

```bash
npm install
# Terminal 1 – API mit eingebetteter Datenbank und Dev-Login
cd apps/api && cp .env.example .env && npm run dev
# Terminal 2 – Web mit Dev-Proxy auf die API
cd apps/web && cp .env.example .env.local && npm run dev
```

Öffne http://localhost:5173. Der Dev-Login bietet zwei Identitäten: **owner** (auf der Allowlist) und **guest** (gültig angemeldet, aber kein Owner → Sperrseite). Die Datenbank liegt in `apps/api/.data/dev`; löschen setzt alles zurück.

Der Dev-Login ist zweifach abgesichert: Die API verweigert den Start mit `AUTH_MODE=test-jwks` unter `NODE_ENV=production`, und die Web-App enthält den Dev-Provider nur in Development-Builds (`import.meta.env.DEV`).

### Tests und Prüfungen

```bash
npm test            # alle Workspaces (PGlite-Migrationen, RLS, API-Sicherheitsmatrix, Web) – hermetisch
npm run typecheck
npm run lint
npm run build       # Web-Bundle + API-Bundle (apps/api/dist/index.mjs)
npm run smoke       # HTTP-Smoke der ganzen Schleife gegen den laufenden Stack (BASE=…, optional TOKEN=<Clerk-Session-Token>)
npm run test:live   # rendert jede Route der echten App in jsdom gegen die laufende API, mit Interaktionen, Console-Capture und axe
npm run e2e         # Playwright: eigene API (8788) + eigenes Vite (5174), 11 Breiten × 5 Zustände; schlägt bei Overflow, abgeschnittenen Knöpfen, Touch-Zielen < 44 px und Kontrast unter AA fehl
npm run e2e:quick   # dasselbe nur bei 375 / 1024 / 1440
```

Lighthouse Mobile gegen den Produktions-Build (Methode und Zahlen in `docs/qa-report-phase-c.md`):

```bash
VITE_AUTH_MODE=dev VITE_ALLOW_DEV_AUTH_IN_BUILD=1 npm run build -w apps/web   # Messbündel mit Dev-Login (sichtbares DEV-Banner, nur gegen eine API im Testmodus)
npm run dev:api                                                              # Terminal 1
npx vite preview --host 0.0.0.0 --port 4173                                  # Terminal 2, in apps/web
node scripts/perf-lighthouse.mjs                                             # schreibt docs/perf/lighthouse-today.{html,json}
```

Ein normales `npm run build` enthält den Dev-Anbieter nicht; das Flag ist ausschließlich für diese Messung gedacht (D80). In einer frischen Sandbox stellt `scripts/sandbox-setup.sh` Abhängigkeiten, Browser und Systembibliotheken wieder her; `npm run e2e` darf nicht parallel zu Änderungen an `apps/web` oder `packages/core` laufen (Vite lädt dann neu und die Aufnahmen werden unbrauchbar).

Die beiden Live-Prüfungen brauchen `npm run dev:api` (und für `smoke` auch `dev:web`); sie legen Testdaten mit dem Präfix „E2E" an und räumen sie wieder ab. Nacheinander ausführen, nicht parallel zu `npm run build`: die Build-Ausgabe der API lässt den `tsx watch`-Prozess neu starten, und ein laufender Smoke bricht dann mit `ECONNRESET` ab. Gegen eine echte Instanz: `BASE=https://app.example.com TOKEN=<Session-Token> node scripts/e2e-smoke.mjs`.

## Clerk einrichten

1. Anwendung in Clerk anlegen (Development-Instanz reicht zum Start).
2. **Configure → Restrictions → Access mode: Invite-only.** Damit kann sich niemand selbst registrieren.
3. **Users → Invite** mit deiner E-Mail-Adresse; Einladung annehmen.
4. Werte notieren:
   - **Publishable Key** (`pk_…`) → `VITE_CLERK_PUBLISHABLE_KEY` (Web).
   - **JWKS Public Key** (PEM, unter *API Keys → Show JWT public key*) → `CLERK_JWT_KEY` (API). Mehrzeilig in einer Env-Variable als `\n`-getrennt eintragen.
   - **Issuer**: `https://<slug>.clerk.accounts.dev` (Development) bzw. `https://clerk.<deine-domain>` (Production) → `CLERK_ISSUER`.
   - Deine **Clerk User-ID** (`user_…`, unter *Users → dein Eintrag*) für die Owner-Provisionierung.
5. Optional (Production): eigene Domain in Clerk hinterlegen; der Publishable Key wechselt dann zu `pk_live_…`.

Die Allowlist-Funktion von Clerk wird nicht benötigt: Invite-only verhindert fremde Registrierungen, und die Tabelle `owners` entscheidet serverseitig, wer den Workspace benutzen darf.

## Neon einrichten

1. Projekt anlegen: PostgreSQL **17**, Region EU (Mindestversion 15: die Verknüpfungen nutzen `ON DELETE SET NULL (spalte)`).
2. Admin-Connection-String kopieren → `DATABASE_URL_ADMIN` (nur für Migrationen und CLI, nie für die API).
3. Migrationen ausführen:
   ```bash
   DATABASE_URL_ADMIN='postgres://…' npm run db:migrate
   ```
   Legt Tabellen, Policies, die Rolle `thread_app` (NOLOGIN, NOBYPASSRLS) und die Hilfsfunktionen an. Wiederholte Läufe sind No-ops.
4. Login-Rolle für die API anlegen (einmalig, als Admin im SQL-Editor):
   ```sql
   CREATE ROLE thread_api LOGIN PASSWORD '<starkes Passwort>' IN ROLE thread_app;
   ```
   `thread_api` besitzt keine Tabellen und kann RLS nicht umgehen. Prüfung:
   ```sql
   SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname IN ('thread_app','thread_api');
   ```
   Beide müssen `false, false` zeigen.
5. API-Connection-String bilden: `postgres://thread_api:<passwort>@<host>/<db>?sslmode=require` → `DATABASE_URL`.

### Owner provisionieren

```bash
DATABASE_URL_ADMIN='postgres://…' npm run db:add-owner -- --clerk-user-id user_xxx --email du@example.com
```

Nur Identitäten in `owners` kommen durch das Owner-Gate; jede andere gültige Clerk-Anmeldung erhält `403 not_an_owner` und sieht in der App die Sperrseite. Ein zweiter Aufruf aktualisiert nur die E-Mail. Das Owner-Gate cached Treffer 60 Sekunden.

### Erster Start

Beim ersten Besuch von Today ohne Habits erscheint die Einführung (`/welcome`): die Schleife und die vier Orte, die erste Regel (aus einem Beispiel oder über den Assistenten), Planungszeitzone und Wochenstart (die Gerätezone wird vorgeschlagen, nie stillschweigend übernommen), und die drei Grundsätze (nicht geloggt ist nicht erledigt; privat heißt diskretes Label, nicht Verschlüsselung; eine Änderung pro Woche). Abschluss oder Überspringen wird in `settings.onboarding_done_at` gespeichert – die Einführung kommt also auf jedem Gerät nur einmal und lässt sich unter Settings → „Show the introduction again" erneut öffnen.

## API deployen

Image bauen (Kontext = Repo-Wurzel):

```bash
docker build -f apps/api/Dockerfile -t thread-api .
```

Umgebungsvariablen (siehe `apps/api/.env.example`):

| Variable | Pflicht | Beschreibung |
|---|---|---|
| `NODE_ENV` | ja | `production` |
| `PORT` | nein | Standard 8787 |
| `WEB_ORIGIN` | ja | exakte Origin der Web-App, z. B. `https://thread.example.com` (CORS + Token-Audience) |
| `DB_DRIVER` | ja | `pg` |
| `DATABASE_URL` | ja | Rolle `thread_api` |
| `AUTH_MODE` | ja | `clerk` |
| `CLERK_ISSUER`, `CLERK_JWT_KEY` | ja | siehe oben |
| `CLERK_SECRET_KEY` | nein | nur für die Kontolöschung (entfernt den Clerk-Nutzer); ohne ihn bleibt die Identität bestehen und die Antwort weist darauf hin |
| `LOG_LEVEL` | nein | `info` |
| `AUTO_MIGRATE` | nein | `true`, wenn der Container beim Start migrieren soll (braucht dann `DATABASE_URL` mit Admin-Rechten – nicht empfohlen; Standard: Migration aus CI/lokal) |

Die API akzeptiert den Clerk-Session-Token als `Authorization: Bearer <token>`; die Web-App sendet denselben Token zusätzlich als `X-Auth-Token`, weil manche Preview- und Reverse-Proxys den `Authorization`-Header umschreiben oder entfernen. Beide Träger durchlaufen dieselbe Verifikation. Es gibt keine Cookies, daher kein klassisches CSRF; CORS ist auf `WEB_ORIGIN` begrenzt. Jede Antwort trägt `Cache-Control: no-store`. Bei `401` steht im Request-Log ein `authReason` (`missing_token`, `jwt_invalid`, `azp_mismatch`, …) – nie der Token.

## Web deployen

```bash
cd apps/web && VITE_CLERK_PUBLISHABLE_KEY=pk_… VITE_API_URL=https://api.example.com npm run build
# → apps/web/dist (statisch)
```

- `VITE_API_URL` leer lassen, wenn ein Reverse-Proxy `/api/*` an die API weiterleitet (Same-Origin). Sonst die API-Origin eintragen; die API braucht dann die Web-Origin in `WEB_ORIGIN`.
- SPA-Fallback aktivieren (alle Pfade → `index.html`).
- Empfohlene Header am statischen Host: `Content-Security-Policy` mit `connect-src 'self' https://api.example.com https://*.clerk.accounts.dev` (Development) bzw. der Clerk-Domain (Production), `frame-ancestors 'none'`, `Referrer-Policy: no-referrer`.

## Erinnerungen (Web Push, optional)

Eine Benachrichtigung pro Tag zur gewählten Uhrzeit (Planungszeitzone, auch mit späterem Tagesstart), nur mit Zahlen: „2 check-ins open · 1 block left · 1 task due". Keine Habit-Namen, keine Notizen, keine Aufgabentitel. Ist nichts offen, wird nichts gesendet. Wird die Zeit um mehr als zwei Stunden verpasst (Server war aus), entfällt der Tag stillschweigend.

Einrichtung:

```bash
npx web-push generate-vapid-keys
# → VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY in die API-Umgebung, dazu VAPID_SUBJECT=mailto:du@example.com
```

Ohne die drei Variablen meldet `GET /api/push/status` `configured: false`, und Settings → „Daily reminder" erklärt das; alles andere läuft unverändert. Mit Variablen prüft die API beim Start, dass alle drei gesetzt sind, und startet den Minutenplaner (`services/reminders.ts`).

Was gespeichert wird: je Gerät Endpoint und zwei Schlüssel der Browser-Subscription (`push_subscriptions`, owner-gebunden) sowie pro Besitzer Uhrzeit und letztes Sendedatum (`reminders`). Die Tabelle `reminders` ist die einzige, die ohne Owner-Kontext lesbar ist – sie enthält keinen Inhalt, nur Besitzer-ID und Minute; der Planer liest sie und öffnet dann pro Besitzer eine normale Owner-Transaktion (Meta-Test `rls-meta` erzwingt, dass das so bleibt). Tote Subscriptions (404/410 vom Push-Dienst oder fünf Fehlschläge in Folge) werden entfernt. Subscriptions und Erinnerungszeit sind nicht Teil des Backups; „Replace"-Import und Datenlöschung entfernen sie.

Browser: Chrome, Edge, Firefox und Safari ab 16.4 (iPhone: erst „Zum Home-Bildschirm" installieren). Die Berechtigung wird erst beim Klick auf „Enable on this device" abgefragt; „Send a test now" schickt sofort eine feste Testmeldung.

## Backup, Wiederherstellung, Löschung

### Export
- **Settings → Your data → Download JSON backup**: ein versioniertes Dokument (`schemaVersion: 2`) mit allen Tabellen des Owners (Habits, Regelversionen, Check-ins inkl. Revisionen, Urges, Reset-Sessions, Notizen inkl. Konfliktfassungen, Projekte, Aufgaben, Blöcke, Tagespläne, Reviews, Einstellungen). API: `GET /api/export`.
- **Download notes as Markdown**: `GET /api/export/notes.md` – eine Datei, eine Überschrift je Notiz, Warnhinweis im Kopf.
- Beide Dateien enthalten private Texte und ggf. sensible Gewohnheiten. Behandle sie wie ein Tagebuch.

### Import / Wiederherstellung
- **Settings → Your data → Import a backup**: Datei wählen → sie wird **im Browser validiert** (Schema) → „Check (dry run)" prüft serverseitig alle Verweise (unbekannte IDs, Regelart ≠ Habit-Art) → erst dann „Import".
- Modi: **Merge** (Upsert nach ID; nicht erwähnte Datensätze bleiben) oder **Replace** (löscht zuerst alle eigenen Datensätze). Die Anwendung erfolgt in **einer Transaktion**: entweder alles oder nichts.
- Zeitstempel aus dem Dokument bleiben erhalten (treue Wiederherstellung). Andere Geräte erfahren vom Import über den Änderungsfeed (Settings-Bump) und laden neu.
- API: `POST /api/import` mit `{ mode, dryRun, document }`; Antworten `200` (Dry-Run, mit `problems[]`) bzw. `201`.

### Löschung – was sofort weg ist und was nicht
| Aktion | Sofort entfernt | Bleibt |
|---|---|---|
| **Delete all data** (`DELETE /api/account/data`) | alle Datensätze des Owners in der Live-Datenbank | Owner-Eintrag (Allowlist), Clerk-Identität; Provider-Backups bis zu deren Ablauf |
| **Delete account** (`DELETE /api/account`, Bestätigung `DELETE`) | alle Datensätze **und** der Owner-Eintrag (per `delete_my_owner()`, SECURITY DEFINER); mit `CLERK_SECRET_KEY` auch der Clerk-Nutzer | Provider-Backups bis zu deren Ablauf (Neon: je nach Plan Tage bis Wochen); ohne `CLERK_SECRET_KEY` muss der Nutzer im Clerk-Dashboard entfernt werden – die Antwort nennt das ausdrücklich (`identityDeleted`, `identityWarning`) |

Wiederherstellung nach versehentlicher Löschung: nur aus eigenen Exporten (Import, Modus Replace) oder über die Backup-Funktion des Datenbank-Anbieters (Point-in-time-Restore je nach Plan).

## Installierbare App (PWA)

`apps/web/public/manifest.webmanifest` und `sw.js` werden statisch ausgeliefert. Der Service Worker cached **nur** die App-Hülle (`/assets/*`, Startseite, Icons); `/api/*`, `/dev/*` und `/health` werden nie gecacht, jede API-Antwort trägt ohnehin `Cache-Control: no-store`. Registrierung nur in Produktions-Builds. Bei Verbindungsverlust zeigt die Shell einen Hinweis; offene Entwürfe bleiben im Speicher, bis die Verbindung zurück ist.

## Header am statischen Host

`apps/web/public/_headers` (Cloudflare Pages / Netlify) enthält CSP, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` und `no-cache` für `sw.js`/Manifest. Ersetze `YOUR-DOMAIN` durch deine Clerk- und API-Domains. Für andere Hoster die Werte in deren Header-Konfiguration übernehmen.

## Sicherheitsmodell (Kurzfassung)

1. Clerk verifiziert die Identität; die API prüft das Token netzwerklos (`CLERK_JWT_KEY`) inklusive Issuer und `authorizedParties`.
2. Owner-Gate: nur Identitäten in `owners` dürfen weiter.
3. Jede Datenbanktransaktion setzt `app.owner_id`; **Row Level Security** mit `FORCE` auf allen Tabellen filtert und prüft Schreibzugriffe (`WITH CHECK`).
4. Die Repository-Schicht filtert zusätzlich explizit nach Owner. Beide Schranken werden in den Tests einzeln bewiesen (Testlauf mit und ohne RLS).
5. Logs enthalten nur Request-ID, Methode, Routen-Template, Status, Dauer und einen gekürzten Hash der Owner-ID – nie Inhalte, Header oder Query-Strings.
6. Der Datenbankzugriff der API läuft über eine Rolle ohne Tabellenbesitz und ohne `BYPASSRLS`.

Was das **nicht** ist: Ende-zu-Ende-Verschlüsselung. Wer die Datenbank lesen kann: du (Admin-Zugang), der Betrieb von Neon, der Betrieb des API-Hostings (Prozessspeicher). Clerk sieht Identitätsdaten, keine Inhalte.

## Fehlersuche

| Symptom | Ursache / Lösung |
|---|---|
| API startet nicht: `AUTH_MODE=test-jwks is not allowed in production` | Gewollt. In Produktion `AUTH_MODE=clerk` setzen. |
| `401` trotz Anmeldung | `CLERK_ISSUER`/`CLERK_JWT_KEY` passen nicht zur Instanz, oder `WEB_ORIGIN` stimmt nicht mit der Origin der Web-App überein (`azp`-Prüfung). |
| `403 not_an_owner` | Identität nicht provisioniert → `npm run db:add-owner`. Bis zu 60 s Cache. |
| Web zeigt „Can't reach the server" | `VITE_API_URL`/Reverse-Proxy prüfen; CORS-Preflight muss `WEB_ORIGIN` zurückgeben. |
| `permission denied for table …` | API läuft nicht als Mitglied von `thread_app`, oder Migrationen fehlen. |
| PGlite: `failed to initialize properly`, davor `could not open directory "pg_notify"` | Snapshot/Restore (z. B. Sandbox-Reset) hat leere Cluster-Verzeichnisse verworfen. `openPglite` legt sie seit Phase 1 selbst nach; bei anderen Schäden `.data/dev` löschen – die Dev-Datenbank wird beim Start neu migriert und der Dev-Owner neu angelegt. |
