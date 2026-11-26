# Thread – Entscheidungslog

Jede Entscheidung mit Datum, Begründung und Konsequenz. Änderungen werden als neue Zeile ergänzt, nicht überschrieben.

| # | Datum | Entscheidung | Begründung / Konsequenz |
|---|---|---|---|
| D1 | 2026-11-26 | **Architektur Option B**: eigener API-Server (Hono auf Node 22) + Clerk (Auth) + Neon (Postgres) + Drizzle; Frontend React/Vite, statisch gehostet | Volle Kontrolle über Konflikt-, Idempotenz- und Streak-Logik in TypeScript; Provider einzeln austauschbar; lokale Tests vollständig mit PGlite möglich. Konsequenz: drei Dienste (Clerk, API-Hosting, Neon), eigene Auth-Middleware und RLS-Aufbau. Details: `01-architektur-optionen.md`, Abschnitt „Gewählte Umsetzung". |
| D2 | 2026-11-26 | **UI-Sprache Englisch** | Deckungsgleich mit den Begriffen der Spezifikation (Today / Habits / Notebook / Plan, „Kept my rule" / „Broke my rule", „Need a reset?"). Doku, Pläne und Kommunikation bleiben Deutsch. |
| D3 | 2026-11-26 | **Design: Karten-Aufbau aus Entwurf 3, dunkel**; Aufbau (vier Ziele, Tabs unten, Desktop-Seitenleiste) wie in Runde 1 | Wunsch nach dunklem Thema und modernerer Anmutung mit transparenten Elementen → Runde 2 (`drafts/entwuerfe-runde-2.html`). |
| D3b | 2026-11-26 | **Variante B „Glass" mit farbigem Hintergrund** (Violett/Cyan/Bernstein-Flecken auf #070A14; Karten 7 % Weiß + Blur; schwebende Glas-Tableiste; Reset-Button mit Verlauf) | Deine Wahl in Runde 2. Konsequenz: `@supports`-Fallback ohne Blur, `prefers-reduced-transparency`, Kontrastprüfung pro Fläche; Blur nur auf Karten/Sheet/Tableiste. |
| D4 | 2026-11-26 | Standardwerte: Planungszeitzone `Europe/Berlin`, Wochenstart Montag, Tageswechsel 00:00 Ortszeit – in den Einstellungen änderbar | Spezifikation verlangt explizite Planungszeitzone und Wochenstart; Perioden werden datumsbasiert berechnet (DST-sicher). |
| D5 | 2026-11-26 | IDs sind UUIDs; URLs, Seitentitel, Benachrichtigungen und Logs enthalten nie Namen oder Regeltexte; `document.title` konstant „Thread" | Privatsphäre-Anforderung; gilt für alle Habits, nicht nur private. |
| D6 | 2026-11-26 | API akzeptiert ausschließlich Bearer-Tokens (keine Cookie-Authentifizierung); CORS nur für `WEB_ORIGIN`; `authorizedParties` = `WEB_ORIGIN` | Klassisches CSRF entfällt; strikte CSP im Web gegen XSS. |
| D7 | 2026-11-26 | Sitzungsverwaltung bleibt beim Clerk-Standard (kurzlebige Session-Tokens, stille Erneuerung) | Kein eigener Token-Speicher; Ablaufverhalten wird im Web explizit behandelt und getestet. |
| D8 | offen | Hosting des API-Servers: Fly.io oder Railway | Entscheidung in Phase 6; bis dahin Dockerfile, das auf beiden läuft. |
| D9 | 2026-11-26 | RLS-Policies über Hilfsfunktion `app_owner_id()` = `NULLIF(current_setting('app.owner_id', true), '')::uuid`; `ENABLE` **und** `FORCE ROW LEVEL SECURITY` auf jeder Tabelle; Owner-Kontext per `set_config(…, true)` je Transaktion | Spike-Befund: ungesetzter GUC liefert `''`, nicht `NULL`; `FORCE` bindet auch die Tabellen-Besitzerrolle. Ein Meta-Test erzwingt das Muster für alle Tabellen. |
| D10 | 2026-11-26 | Zwei-Rollen-Modell: Admin-Rolle für Migrationen (Tabellenbesitzer); `thread_app` (`NOLOGIN NOBYPASSRLS`) trägt die Rechte; API verbindet sich als `thread_api` (`LOGIN`, Mitglied von `thread_app`) | Die API kann RLS technisch nicht umgehen. Passwort der Login-Rolle gehört nicht in Migrationen → dokumentierter Setup-Schritt. |
| D11 | 2026-11-26 | Zwei Auth-Modi in der API: `clerk` (Produktion, netzwerklos mit `CLERK_JWT_KEY`) und `test-jwks` (nur non-production, Startverweigerung in Produktion) | Ermöglicht vollständige Sicherheitsmatrix (Nutzer A, Nutzer B, abgelaufen, falsche Partei) ohne externe Dienste. Clerk-Dev-Instanzen laufen cross-origin, daher echte Anmeldung in der Sandbox-Preview möglich, sobald Keys vorliegen. |
| D12 | 2026-11-26 | Isolationstests laufen zweimal: mit RLS (als `thread_app`) und ohne RLS (Superuser) | Beweist, dass Repository-Filter und RLS jeweils allein tragen („nie auf eine Schranke verlassen"). |
| D13 | 2026-11-26 | Versionen: TypeScript **5.9** und React Router **7** statt der frischen Majors 7/8; Vite 8, Vitest 5, PGlite 0.6, Drizzle 0.45, Hono 4.13 | Risikominimierung beim Bootstrap; Vite 8/Vitest 5 liefen ohne Reibung. Upgrade der Majors später als eigener Schritt. |
| D14 | 2026-11-26 | Alle owner-bezogenen Routen liegen unter **`/api/*`**; `/health` und (nur dev) `/dev/token` daneben | Unbekannte Pfade außerhalb von `/api` sind echte 404; der Vite-Dev-Proxy leitet `/api` weiter, in Produktion funktioniert Same-Origin per Reverse-Proxy ebenso wie Cross-Origin mit `VITE_API_URL`. |
| D15 | 2026-11-26 | Web nutzt `@clerk/react` (Clerk Core 3); `@clerk/clerk-react` ist abgekündigt | npm-Deprecation-Hinweis beim Bootstrap. Clerk-Pfad bleibt bis zum Vorliegen echter Keys ungetestet (Tests laufen über den Dev-Provider). |
| D16 | 2026-11-26 | Dev-Identitätsanbieter: API `AUTH_MODE=test-jwks` + Route `POST /dev/token` (owner/guest); Web `VITE_AUTH_MODE=dev`, Provider per `import.meta.env.DEV` aus Produktions-Bundles eliminiert (geprüft) | Ermöglicht die Preview ohne Clerk inkl. Demonstration der Sperrseite für Nicht-Owner; doppelte Absicherung (Server-Guard + Build-Eliminierung). |
| D17 | 2026-11-26 | Token-Träger: Web sendet den Session-Token als `Authorization: Bearer` **und** als `X-Auth-Token`; die API verifiziert zuerst den Bearer, bei Fehlen/Fehlschlag den Alternativ-Header – identische Prüfung. 401-Logs tragen `authReason`. | Befund in der Preview: Der Sandbox-/Preview-Proxy schreibt `Authorization` um, sodass `/dev/token` funktionierte, `/api/me` aber stets 401 lieferte. Mit dem zweiten Träger klappt die Anmeldung. Gilt auch für Reverse-Proxys in Produktion; sicherheitsneutral (gleicher Token, gleiche Verifikation, CORS-Allowlist erweitert). |

## Quellen zu Clerk (abgerufen 2026-11-26)
- Zugriffsmodi Open / Invite-only / Waitlist; Allowlist in Produktion kostenpflichtig und im Invite-only-Modus nicht anwendbar: https://clerk.com/docs/guides/secure/restricting-access
- `verifyToken` mit `jwtKey` (netzwerklos), `authorizedParties`, `issuer`: https://clerk.com/docs/reference/backend/verify-token
- Development-Instanzen arbeiten cross-origin auf beliebigen Domains inkl. Preview-URLs: https://clerk.com/blog/how-we-roll-infrastructure

## Offen
- D8 (API-Hosting) → Phase 6.
