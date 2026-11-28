# QA-Bericht Phase C – Geschwindigkeit wie ein Profi-Werkzeug (2026-11-28)

Auftrag: `docs/03-umsetzungsplan.md`, Phase C. Entscheidungen D76, D77, D80. Commit `b85314a`.

## Gebaut

| Punkt | Umsetzung | Dateien |
|---|---|---|
| C1 Befehlspalette | ⌘K / Ctrl+K (und „/" außerhalb von Eingaben) öffnen einen Dialog über jeder Seite; Knopf „Search or command" in Seitenleiste und Topbar. Grammatik (`parseCommand`): `task <Titel> [today\|tomorrow\|mon…sun] [HH:MM] [#Projekt]`, `check in <Label>`, `block 9-11 <Titel>` (auch `block 21-1` = bis nach Mitternacht), `note <Text>`, `go today\|habits\|plan\|review\|notebook\|settings`, sonst Suche (`/api/search`, entprellt). Wochentage werden strikt nach `today` aufgelöst, Datum und Wochenstart kommen vom Server (`/api/today`, `/api/settings`), nie von der Geräteuhr. Vorschau der geparsten Aktion unter der Eingabe („Add task “Report” due 2026-11-29 with a block at 14:00 in #Work"); Projekte per `#Name` werden gefunden oder angelegt. Check-in-Befehle treffen Habits nur über das Label; Quit → „kept", Build (boolean) → „done", alles andere öffnet die Habit-Seite. `/search` leitet auf Today mit offener Palette; `SearchPage` entfernt | `packages/core/src/commands.ts`, `apps/web/src/app/CommandPalette.tsx`, `palette-store.ts`, `useShortcuts.ts`, `router.tsx` |
| C2 Optimistische Aktionen + Undo | `applyEntryOptimistically` / `removeEntryOptimistically` spiegeln die Engine für die laufende Periode (`evaluatePeriodWith`). Mutationen mit `onMutate` und Rollback: Check-in („Checked in." → Undo löscht den Eintrag mit Grund `undo`), Aufgabe done/dropped/verschoben, Block start/done/skip (Undo = vorheriger Status), Main Commitment done (Undo = wieder öffnen), Tag schließen (Undo = `reopen`), Notiz löschen (Undo = `POST /api/notes/:id/restore`), Habit archivieren (Undo = entarchivieren). Toast 5 s, `role="status"`, genau ein „Undo"-Knopf. Bestätigungsdialoge nur noch: Habit endgültig löschen, Aufgabe/Block löschen, Abmelden mit Entwürfen | `packages/core/src/optimistic.ts`, `apps/web/src/api/habits.ts`, `planner.ts`, `hooks.ts`, `design/components.tsx` (`ToastProvider`), `apps/api/src/routes/notes.ts` (`restore`) |
| C3 Erreichbarkeit | Tabelle unten; Web-Test prüft jede Zeile | `apps/web/src/features/today/reachability.test.tsx` |
| C4 Performance | `@thread/core` nebenwirkungsfrei (`sideEffects: false`): der eager Chunk mit den Hooks fiel von 252 kB (77 kB gzip) auf 127 kB (37 kB gzip), weil die Zod-Schemata nur noch in den Formular-Chunks landen. Today wird in `OwnerGate` parallel zu `/api/me` vorgeladen statt eine Netzrunde später. Keine Webfonts (Systemschrift), SW cached nur die Hülle, nie `/api/*`. Messskript `scripts/perf-lighthouse.mjs` (Lighthouse 13, Puppeteer, Playwright-Chromium) | `packages/core/package.json`, `apps/web/src/app/OwnerGate.tsx`, `apps/web/src/api/habits.ts` (`todayQuery`), `apps/web/src/main.tsx` (Flag), `scripts/perf-lighthouse.mjs` |
| Offline | Banner wörtlich „Offline. Changes wait." + „Drafts stay in memory on this device – don't refresh."; die Hülle kommt aus dem Service-Worker-Cache, Daten nie | `AppShell.tsx`, `apps/web/public/sw.js` |

## Erreichbarkeit – jede Kernaktion in höchstens einem Tipp von Today

| Kernaktion | Von Today aus | Taps | Test |
|---|---|---|---|
| Check-in (Build boolean, Quit) | Habit-Zeile in „Anytime today" → Knopf | 1 | `reachability.test.tsx` |
| Check-in (Build mit Menge, Reduce) | Zeile → Schnellwert-Chip / „+1" | 1 (freier Wert: 2) | `reachability.test.tsx`, `CheckinControls`-Tests |
| Aufgabe erledigen | Haken an der Aufgabenzeile | 1 | `reachability.test.tsx` |
| Block starten / beenden | „Start" / „Done" an der Blockzeile | 1 | `reachability.test.tsx` |
| Notiz anlegen | „Write one" in Still open, oder ⌘K `note …` | 1 | `reachability.test.tsx`, Palette-Test |
| Reset-Plan öffnen | „Need a reset?" an der Quit-Zeile | 1 | `reachability.test.tsx` |
| Main Commitment erledigen | „Done" an der angehefteten Karte | 1 | `reachability.test.tsx` |
| Tag schließen | „Close the day" in Still open | 1 (Ablauf: 4 Schritte, jeder überspringbar) | `TodayPage.test.tsx` |

## Performance – Messprotokoll

Methode: Produktions-Build (`VITE_AUTH_MODE=dev VITE_ALLOW_DEV_AUTH_IN_BUILD=1 npm run build -w apps/web`), `vite preview` auf 4173 mit Proxy auf die lokale API (PGlite, Dev-Datenbank), Lighthouse 13.6 im Flow-Modus, Mobile-Voreinstellung (Moto-G-Klasse, simuliertes langsames 4G, 4× CPU-Drosselung), angemeldet über das gerätelokale Flag `thread.dev.autoSignIn`. „Kalt": Lighthouse leert Service Worker und Caches; „warm": nichts geleert, der im kalten Lauf registrierte Service Worker liefert die Hülle. Median aus drei Läufen; Rohdaten `docs/perf/lighthouse-today.json`, Bericht `docs/perf/lighthouse-today.html`.

| Lauf | Score | FCP | LCP | TTI | TBT | Speed Index | CLS | Transfer |
|---|---|---|---|---|---|---|---|---|
| Today kalt, vor dem Prefetch | 95 | 0,78 s | 2,89 s | 2,89 s | 70 ms | 1,00 s | 0 | 230 kB |
| Today warm, vor dem Prefetch | 100 | 0,76 s | 1,29 s | 1,29 s | 30 ms | 0,76 s | 0 | 24 kB |
| Today kalt, mit Prefetch (Stand Abschluss) | 96 | 0,77 s | 2,71 s | 2,72 s | 67 ms | 0,97 s | 0 | 230 kB |
| Today warm, mit Prefetch (Stand Abschluss) | 100 | 0,76 s | 1,56 s | 1,56 s | 53 ms | 0,76 s | 0 | 24 kB |

Netzkette im kalten Lauf (beobachtet, ungedrosselt): HTML → `index.js` 110 kB + `hooks.js` 36 kB + `AuthContext.js` 36 kB parallel → Dev-Token → `/api/me` **und** `/api/today` parallel (vorher nacheinander) → `/api/habits`, `/api/sync`, `/api/tasks`. Die zwei seriellen Netzrunden nach dem Skript (Token, dann Daten) kosten unter simuliertem 4G den Großteil des LCP. Die warmen Läufe streuen zwischen 1,3 und 1,6 s (drei Läufe je Messung, Median); der Unterschied zwischen den beiden warmen Medianen liegt innerhalb dieser Streuung, der kalte Lauf wurde durch den Prefetch um rund 0,2 s kürzer.

**Ergebnis gegen die Zielmarke „Today interaktiv < 1 s (Lighthouse Mobile)": nicht erreicht.** FCP liegt unter einer Sekunde, TTI/LCP nicht (kalt 2,7 s, warm 1,3–1,6 s). Was noch helfen würde, liegt außerhalb dieses Auftrags: Token und Daten in einer Runde (Session-Cookie oder serverseitig gerenderte Hülle) und ein kleinerer Startpfad ohne Clerk-SDK im ersten Chunk (in Produktion nötig für die Anmeldung).

## Geprüft

| Prüfung | Ergebnis |
|---|---|
| `packages/core/test/commands.test.ts` | Grammatik, Grenzen (24:00, Wochenenden, „fri" am Freitag = nächster Freitag, Bereich über Mitternacht), `describeCommand` |
| `packages/core/test/optimistic.test.ts` | optimistische Periode = Engine-Ergebnis für Build/Reduce/Quit, Entfernen stellt den Vorzustand her, Überschreitung bleibt endgültig |
| `apps/web/src/app/privacy.test.tsx` | Today, Toast und Palette zeigen nie den privaten Namen – auch nicht in Vorschlägen |
| `apps/web/src/app/live-ui.test.tsx` | Palette öffnet mit Ctrl+K, sucht, parst „task Write the report tomorrow 14:00 #Work", schließt mit Escape; axe ohne Verstöße |
| `TodayPage.test.tsx`, `PlanPage.test.tsx`, `HabitDetailPage`-Tests | Toasts „Checked in.", „Task done.", „Block started.", „Day closed.", „Habit archived." mit Undo-Request; Rollback bei Fehler |
| `apps/api/test/notes.test.ts` | `restore` stellt eine gelöschte Notiz wieder her; eine Tagesnotiz, deren Tag inzwischen eine neue Notiz hat, kommt ohne `dayDate` zurück |
| Lighthouse | Tabelle oben |

## Prinzipien

- Optimismus endet an der Aufzeichnung: Jede Undo-Aktion ist ein Server-Request mit Spur; nichts wird nur lokal zurückgenommen.
- Zeit kommt vom Server: Der Parser bekommt `today` und `weekStart` aus `/api/today` und `/api/settings`.
- Privat: Palette, Vorschläge und Toasts nennen nur das Label (Test).

## Offen

- TTI < 1 s unter Lighthouse-Mobile-Drosselung (siehe oben).
- Die Palette hat keine Verlaufsliste („zuletzt benutzt"); bewusst weggelassen, bis sie fehlt.
