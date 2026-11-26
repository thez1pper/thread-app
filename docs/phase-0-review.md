# Phase 0 – Review (abgeschlossen 2026-11-26)

## Ergebnis

Phase 0 ist abgeschlossen. Alle drei offenen Entscheidungen sind getroffen, die technischen Annahmen für Phase 1 sind geprüft.

| Lieferung | Datei | Status |
|---|---|---|
| Phasenplan | `docs/00-phasenplan.md` | fertig, auf Entscheidungen aktualisiert |
| Architektur-Optionen + gewählte Umsetzung | `docs/01-architektur-optionen.md` | fertig |
| Entscheidungslog | `docs/02-entscheidungen.md` | fertig, D1–D11 |
| Design Runde 1 (3 Richtungen, deutsche UI) | `drafts/entwuerfe.html` | fertig; Aufbau-Abschnitt bleibt gültig |
| Design Runde 2 (3 dunkle Varianten, englische UI) | `drafts/entwuerfe-runde-2.html` | fertig; **Variante B „Glass" gewählt** |
| Machbarkeits-Spike Teststrategie | `spikes/pglite-rls-spike.mjs` | 12/12 bestanden |

## Entscheidungen

- Architektur **Option B**: Hono-API auf Node 22, Clerk (Auth), Neon (Postgres), Drizzle; React/Vite-Frontend statisch gehostet.
- UI-Sprache **Englisch**; Doku und Pläne Deutsch.
- Design **Variante B „Glass"** mit farbigem Hintergrund (Violett/Cyan/Bernstein), Karten-Aufbau aus Entwurf 3, Tabs unten als schwebende Glas-Leiste, Desktop mit Glas-Seitenleiste.

## Durchgeführte Prüfungen („Test" der Phase 0)

### 1. Abdeckung der Spezifikation durch die Entwürfe
Geprüft gegen den Text der Spezifikation; jede Anforderung mit sichtbarem UI-Anteil ist in den Mockups der gewählten Variante dargestellt:

| Anforderung | Sichtbar in Mockup |
|---|---|
| Today: Check-ins zuerst, eine Main Commitment, nächster Block, keine Diagramme | Today-Screen |
| Minimum vs. Vollziel getrennt (12 min erfüllt 5, nicht 20) | Today „Writing" |
| Flexibles Wochenziel in distinkten Tagen | Today „Reading" 2 of 3 |
| Reduce: Ereignis-Log + Abschluss mit Gesamtbestätigung, kein Credit vorher | Today „Scrolling" |
| Quit: „Kept my rule" / „Broke my rule", „Not logged" abgeleitet | Today „Focus", Detail-Verlauf |
| Private Habit: diskreter Name auf Today, Regel nur im Detail | Today vs. Detail |
| „Need a reset?" prominent; Grund, vorab gewählte Aktion, nächste Schritte | Detail + Sheet |
| „Urge passed" getrennt vom Tagesergebnis, kein Streak-Credit | Detail |
| Streak verifiziert, Bestwert, Einhaltung über Zeitraum mit Zahlen | Detail-Stats |
| Nachgetragene/bearbeitete Einträge markiert | Entries, Bausteine |
| Review: met / missed / not logged mit Nenner; private Habits ausgeblendet | Review |
| Reduce-Überschreitung bleibt im Verlauf | Review „Scrolling" |
| Hindernis → eine Änderung, prospektiv | Review-Karte |
| Sync-Zustände Saving / Synced / Not synced / Conflict | Bausteine, Header |
| Bruch-Meldung im vorgegebenen Ton | Bausteine |

Nicht in Mockups (bewusst, UI-Anteil gering oder Phase ≥ 4): Notiz-Konfliktansicht, Anlegen-Dialog, Export/Import-Dialoge, Einstellungen. Werden in der jeweiligen Phase entworfen.

### 2. HTML-Struktur der Entwürfe
Tag-Balance beider Dateien maschinell geprüft (`div` 470/470 bzw. 482/482, je Abschnitt ausgeglichen). Kein Headless-Browser in der Sandbox – visuelle Abnahme erfolgte durch dich im Viewer.

### 3. Machbarkeit der Teststrategie ohne Docker (PGlite)
`spikes/pglite-rls-spike.mjs`, PostgreSQL 17.5 als WASM:

```
PASS  SET ROLE thread_app works
PASS  no app.owner_id → 0 rows visible
PASS  owner A sees only own note
PASS  owner A cannot read B's note by known id
PASS  owner A cannot update B's note by known id
PASS  owner A cannot delete B's note by known id
PASS  insert with foreign owner_id rejected by WITH CHECK
PASS  owner context cleared after COMMIT (SET LOCAL semantics)
PASS  owner B sees only own note
PASS  revision check: first save applies, stale save affects 0 rows
PASS  retry of same client_entry_id creates no duplicate
PASS  timezone database available (Europe/Berlin)
```

Zwei Befunde, die in den Phase-1-Plan übernommen wurden:
- `current_setting('app.owner_id', true)` liefert bei nicht gesetztem Wert `''` statt `NULL`; `''::uuid` wirft einen Fehler. Policies verwenden deshalb eine Hilfsfunktion `app_owner_id()` mit `NULLIF(…, '')`.
- PGlite `query()` akzeptiert nur ein Statement pro Aufruf (Extended Protocol). Migrationen laufen über `exec()`.

### 4. Clerk-Fakten (Quellen in `02-entscheidungen.md`)
- Zugriffsmodus **Invite-only** verfügbar; Allowlist wäre in Produktion kostenpflichtig und ist im Invite-only-Modus ohnehin nicht nötig. Unsere `owners`-Tabelle ist die zweite, eigene Schranke.
- `verifyToken` aus `@clerk/backend` prüft mit `jwtKey` netzwerklos; `authorizedParties` bindet Tokens an die Web-Origin.
- Development-Instanzen arbeiten cross-origin auf beliebigen Domains (auch Preview-URLs) → Sandbox-Preview mit echtem Clerk-Login möglich.

## Risiken, die in Phase 1 beobachtet werden

| Risiko | Gegenmaßnahme |
|---|---|
| `backdrop-filter` auf schwachen Android-Geräten | Blur nur auf Karten im Viewport, `@supports`-Fallback (deckende Karten), Respektieren von `prefers-reduced-transparency`/`prefers-reduced-motion` |
| Kontrast auf farbigen Hintergrundflecken | Text nur auf Kartenflächen (7 % Weiß + Blur) oder mit Mindestkontrast 4.5:1 geprüft; Farbzustände immer mit Textlabel |
| Neue Major-Versionen (TypeScript 7, React Router 8, Vite 8) | Beim Bootstrap kurz prüfen; bei Reibung auf die letzte bekannte Major-Version pinnen und im Entscheidungslog notieren |
| Neon Free-Tier: Autosuspend → Kaltstart ~1 s | Akzeptiert für Einzelnutzer; Sync-Zustand „Saving" überbrückt; später ggf. Plan-Upgrade |
| PGlite (PG 17) vs. Neon | Neon-Projekt mit PostgreSQL 17 anlegen |

## Nächster Schritt

`docs/phase-1-plan.md` – exakter Plan für Phase 1 zur Freigabe.
