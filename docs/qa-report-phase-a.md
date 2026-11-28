# QA-Bericht Phase A – GUI-Fundament und Responsive-Fix (2026-11-28)

Auftrag: `docs/03-umsetzungsplan.md`, Phase A. Entscheidungen D70–D72. Commits `d48ce6d` (Harness + Baseline), `ac6150a` (Phase A).

## Gebaut

| Punkt | Umsetzung | Dateien |
|---|---|---|
| A0 Harness und Baseline | Playwright mit eigener API (Port 8788, frische PGlite-Datenbank `.data/e2e`, `AUTH_MODE=test-jwks`) und eigenem Vite (5174). Drei Modi: `baseline` (prüft, schlägt nicht fehl), `check`, `after` (schlägt bei jedem Befund fehl). Je Breite: Phone-Ausschnitt „fold" und ganze Seite (Tab-Leiste ausgeblendet), Dev-Banner ausgeblendet. Automatische Prüfungen: horizontaler Overflow (Dokument und Elemente, scrollbare Container und Popover ausgenommen), abgeschnittener Knopftext, Touch-Ziele < 44 × 44 bei ≤ 414 px (Knöpfe, `.btn`-Links, Eingaben, Selects, Summaries, Kacheln; Fließtext-Links ausgenommen; Checkboxen über ihr Label gemessen), Kontrast: axe `color-contrast` plus eigene Prüfung der zusammengesetzten Flächen (rgba-Schichten über Grundfarbe und jedem Mesh-Glow, ≥ 4,5:1 bzw. 3:1 groß) | `playwright.config.ts`, `e2e/lib.ts`, `e2e/shots.spec.ts`, `scripts/sandbox-setup.sh` |
| A1 Tokens | Abstände 4/8/12/16/24/32/48, Typo 12/14/16/20/28 mit festen Zeilenhöhen 16/20/24/28/34, Radien 8/12/20 (+ Pill), Steuerhöhen 44 / 36 (dense nur ≥ 640 px), Zustandsfarben teal/grün/rot/grau gestrichelt/violett, Primärakzent teal | `apps/web/src/design/app.css` (neu geschrieben) |
| A2 Komponentenbibliothek | `Button` (primary/secondary/ghost/danger, `dense`, `icon`, `block`, `disabledReason` mit sichtbarem Grund und `aria-describedby`), `ButtonLink`, `SegmentedControl` (100 % Breite, gleich breite Segmente, `role="radiogroup"`, Pfeiltasten), `Card` (hero/default/quiet), `Row` (action/record/history), `Badge`, `StatePill`, `Chip`, `ChoiceCard`, `Disclosure`, `OverflowMenu`, `Menu`, `Toast`/`ToastProvider`/`useToast`, `EmptyState` (genau eine Aktion), `Banner`, `Field`, `PageHead`, `Actions`, `Stat`, `Checkbox`, `Tile` | `apps/web/src/design/components.tsx`, alle Features |
| A3 Layoutregeln | Aktionen unter 560 px Containerbreite gestapelt in voller Breite, darüber rechtsbündig; `flex-wrap` + `gap` auf Knopfreihen; keine festen Pixelbreiten auf Controls; Container-Queries auf Karten und Hauptinhalt; Lesebreite 720 px; Plan und Review zweispaltig ab 1100 px | `app.css`, `PlanPage.tsx`, `ReviewPage.tsx` |
| A5 Glass | Mesh nach Tageszeit (`html[data-daypart]` aus der Planungsminute von `/api/today`, kein Übergang während der Nutzung), Kartenopazität auf AA, ein Akzent, Bewegung 150–200 ms nur an Zustandswechseln, `prefers-reduced-motion` | `AppShell.tsx` (`useDaypart`), `app.css` |
| Main-Commitment-Bug | `SegmentedControl` statt `.seg` mit eigener Segmenthöhe; der Absenden-Knopf ist nicht mehr grau ohne Grund, sondern trägt „Nothing changed yet." / „Write something first." als sichtbaren Grund; Hinweistext ist vom Titel getrennt | `PlanPage.tsx`, `MorningPass.tsx`, `components.tsx` |

## Gemessen

Alle Hauptbildschirme (Today, Habits, Habit-Detail, New habit, Notebook, Plan, Review, Settings, Welcome) in den Zuständen first run / normal / everything done / offline / error, 11 Breiten (320, 360, 375, 414, 600, 768, 900, 1024, 1280, 1440, 1920).

| Lauf | Aufnahmen | Aufnahmen mit Befund | Touch-Ziele < 44 px | Overflow | Abgeschnittene Knöpfe | Kontrast |
|---|---|---|---|---|---|---|
| Baseline (vor Phase A, `docs/screenshots/before/report.json`) | 429 | 154 | 1 706 | 93 | 0 | 0 |
| Nach Phase A/B (`docs/screenshots/after/report.json`) | 462 | 0 | 0 | 0 | 0 | 0 |

Der Abschlusslauf nach allen Phasen steht in `docs/qa-report-final.md`.

### Beweis „keine Ad-hoc-Controls" (grep in `apps/web/src/features` und `apps/web/src/app`, Tests ausgenommen)

| Muster | Treffer |
|---|---|
| `className="btn` | 0 |
| `` className={`btn `` | 0 |
| `className="badge` | 0 |
| `"glass card` | 0 |
| `-row"` | 0 |
| `<button` | 0 |
| `className="seg"` | 0 |
| `className="chip` | 0 |

## Sichtprüfung

Durchgesehen wurden die Bilder bei 320, 375, 768, 1024 und 1920 in allen Zuständen. Behoben im Lauf der Phase:

- Segmente des Main Commitment („Task" / „Free text") unterschiedlich hoch und nicht über die volle Breite → `SegmentedControl`.
- Grauer Primärknopf ohne Grund (Main Commitment, Settings, Notiz → Objekt) → `disabledReason`.
- Knopfreihen bei 320 px abgeschnitten (Habit-Seite, Plan-Blockformular) → `flex-wrap`, gestapelte `Actions`.
- Touch-Ziele unter 44 px: Chips, Zeilenmenüs, Kalenderquadrate mit Link, Checkboxen, Tabs → Mindesthöhe über `--control`, Checkbox-Zelle 44 px.
- Kontrast des gedämpften Texts (`--muted`) auf Glas über den warmen Mesh-Glows → Grundfarbe angehoben (`#c0c7d4`), Kartenopazität erhöht.
- Dev-Banner und Tab-Leiste verdeckten Inhalt auf den Ganzseitenbildern → im Harness ausgeblendet (dokumentiert, keine Produktänderung).

## Geprüft

| Prüfung | Ergebnis |
|---|---|
| `npm run typecheck`, `npm run lint` | grün |
| `npm test` | grün (Stand Phase B: 507 Tests; Stand Abschluss: siehe `docs/qa-report-final.md`) |
| `npm run test:live` | 11 / 11 |
| `npm run e2e` (Modus `after`) | 462 Aufnahmen, 0 Befunde |

## Offen

- Nachtrag (D83): Die Kontrastprüfung setzte den Text bis zum 2026-11-28 nur über die Glows der gerade aktiven Tageszeit-Palette zusammen; alle Gate-Läufe liefen nachts. Seit D83 werden die Glows aller vier Paletten geprüft, und die Tages-, Morgen- und Abendglows sind auf die Leuchtdichte der Nachtpalette begrenzt.
- Die Sichtprüfung ersetzt kein echtes Gerät: Safari-Blur auf iOS und die Tastatur-Einblendung auf dem Phone sind in der Sandbox nicht prüfbar.
