# QA-Runde 6 – Vollscan (2026-11-27)

Auftrag: das ganze Projekt erneut scannen, alles testen, keine Fehler. Grundlage `d76ab16` (Runde 5, 90/100). Umgebung nach zwei Sandbox-Resets neu aufgesetzt (Abhängigkeiten, Prozesse); Repository und Dev-Datenbank waren unversehrt.

## Was geprüft wurde

| Ebene | Prüfung | Ergebnis |
|---|---|---|
| Typen | `npm run typecheck` (core, db, api, web) | 0 Fehler |
| Stil | `npm run lint` (ESLint 10, typescript-eslint, react-hooks 7) | 0 Meldungen |
| Hermetische Tests | `npm test` – 37 Dateien | 444 / 444 grün, **0 Warnungen** in der Ausgabe (keine React-`act`-, Key- oder Nesting-Warnungen) |
| Build | `npm run build` (Vite + esbuild) | grün, `_headers`, `_redirects`, `sw.js`, Manifest und Icons im `dist` |
| HTTP-Smoke | `npm run smoke` gegen den laufenden Stack | 43 / 43 |
| Live-UI | `npm run test:live` – **erweitert**: alle Routen mit echten Daten **plus Interaktionen** (Kürzel-Dialog, Archiv-Umschalter, Reorder, Vorlage → Regelformular → Bestätigung, Notiz anlegen → tippen → „Saved" → löschen, Wochenleiste → Tageswechsel → Block-Formular, Rückblick-Navigation und Änderungsformular, Suche, Settings, Habit-Seite mit Nachtrag/Pause/Verbindungen, Notizseite, unbekannte Route) mit **Console-Capture**: jeder `console.error`/`console.warn` lässt den Test scheitern; axe serious/critical = 0 | 10 / 10 |
| API-Fehlerpfade | 33 absichtlich kaputte Anfragen (ungültige UUIDs, fremde IDs, kaputte Bodies, Datumsmüll, Überlappungen, falsche Enums, Nicht-JSON, unbekannte Pfade) | kein 500; alle Fehler im Format `{error, message, requestId}` (ein Fall nachgebessert, s. u.) |
| Server-Logs | API-Log während Smoke und Live-UI | nur `request`-Zeilen mit Status, Dauer, Owner-Hash; keine Fehler, keine Inhalte |
| Quellcode | Debug-Reste (`console.log`, `debugger`, `TODO`), Non-Null-Assertions in UI-Komponenten | keine Reste außer den CLI-Ausgaben der Migrations-Tools; eine bewachte Assertion in `HabitDetailPage` |
| Stylesheet | Klassennamen aus allen Komponenten gegen `app.css`; `:focus-visible`, `prefers-reduced-motion`, `prefers-reduced-transparency`, Breakpoints | drei unbenutzte, aber harmlose Klassen (`checkin`, `body`); `.time` war unstyled |
| Produktionsartefakte | `sw.js`, `_headers` (CSP), `index.html` (Viewport, Theme, Manifest) | ein Robustheitsproblem im Service Worker, s. u. |

## Befunde und Fixes

| # | Befund | Fix |
|---|---|---|
| F43 | Wochenleiste im Plan verschwand kurz, wenn man einen Tag antippte (neuer Query-Key ⇒ Strip unmontiert ⇒ Flackern) | `placeholderData: keepPreviousData` für die Wochenabfrage; der Live-Test prüft, dass derselbe DOM-Knoten gedrückt bleibt |
| F44 | Generischer 404 für unbekannte Pfade hatte kein `message` – einziger Fehler ohne einheitliche Form | `notFoundHandler` liefert `{error, message, requestId}` |
| F45 | Service Worker cachte die Shell mit `addAll`: ein Host, der `/today` nicht ausliefert, hätte den gesamten Shell-Cache verworfen | Einträge werden einzeln gecacht; Fehler je Eintrag ignoriert |
| F46 | Kein SPA-Fallback für Hosts, die ihn nicht automatisch setzen (Netlify) | `public/_redirects` (`/* /index.html 200`), landet im Build |
| F47 | `.page-head` ohne `flex-wrap`: Titel + mehrere Kopfaktionen (Habits: Reorder + New, Plan: Datumsnavigation) konnten auf schmalen Phones quetschen | `flex-wrap: wrap` |
| F48 | Lange Wörter (URLs in Notizen, eingefügte Titel) konnten Karten breiter als den Bildschirm machen | `overflow-wrap: anywhere` auf Inhalt und Sheets |
| F49 | `.time` (nächster Block auf Today) ohne Stil | Stil analog zu `.when` |
| F50 | Live-UI-Test selbst: falscher Typimport (`Router` statt `DataRouter`), Mehrfachtreffer bei „Search", fehlendes Warten nach Tageswechsel | behoben; der Test ist jetzt Teil des Protokolls |

Bewertete Nicht-Befunde: `GET /api/search?q=%00%ff` ⇒ 200 mit leeren Listen (korrekt), `GET /api/export/notes.md?x=…` ⇒ 200 Markdown (korrekt), unauthentifizierte unbekannte Pfade ⇒ 401 vor 404 (Absicht: keine Pfad-Enumeration ohne Token).

## Punktzahl

Unverändert **90 / 100**. Die Fixes dieser Runde sind Politur und Robustheit; die fehlenden zehn Punkte liegen weiterhin außerhalb der Sandbox (Sichtprüfung auf echten Geräten, Clerk live, Neon, Docker-Build, PWA-Installation) – siehe `qa-report-5.md`.

## Protokoll (Endstand)

| Prüfung | Ergebnis |
|---|---|
| `npm run typecheck` / `npm run lint` | grün |
| `npm test` | 444 / 444 (10 Live-Tests übersprungen) |
| `npm run build` | grün |
| `npm run smoke` | 43 / 43 |
| `npm run test:live` | 10 / 10, 0 Konsolenmeldungen, 0 axe-Verstöße serious/critical |
