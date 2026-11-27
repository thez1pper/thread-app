# Runde 16 – Update-Release 3: Charakter und Politur (2026-11-27)

Auftrag: Release 3 aus `docs/update-plan.md` – Glass-Charakter, Bewegungs- und Fokus-Audit, und der Gerätedurchgang, den nur du machen kannst (hier als Checkliste, unbewertet).

## 1 · Glass-Charakter (D68)

| Element | Entscheidung |
|---|---|
| Die eine Kante | Violett→Teal (3 px, links) auf der aktuellen Handlungsfläche: der laufende Block (`.slot.now`) oder sonst die eine primäre Habit-Zeile (`.habit-row.primary`). Es ist dieselbe Fläche, die nach D60 den einzigen primären Knopf trägt – der Test prüft beides zusammen (eine Kante, ein Knopf, nie zwei) |
| Wortmarke | „Thread" mit einem kurzen Faden-Strich im selben Verlauf davor (Topbar und Seitenleiste, reines CSS) |
| Aktive Dock-Kachel | hellerer Grund, feiner violetter Ring, Glyphe im Verlauf; die Seitenleiste behält ihren gefüllten Eintrag |
| Blur | Karten und Seitenleiste 12 px statt 18, Dock 12 statt 20, Reset-Sheet 16 statt 28; die Regeln für `prefers-reduced-transparency` und fehlenden `backdrop-filter` bleiben |
| Nicht getan | keine zweite Akzentfarbe, keine Glows, kein Verlauf auf Knöpfen – der Reset-Akzent bleibt die einzige farbige Füllung |

## 2 · Bewegungs- und Fokus-Audit (D69)

Bestand an Bewegung nach dem Audit (alles unter `prefers-reduced-motion: reduce` abgeschaltet):

| Stelle | Dauer | Zweck |
|---|---|---|
| Knöpfe, Wochentags-Kacheln, Vorlagen, Notizzeilen, Dock-Tabs | 150 ms (Farbe, Rand, Schatten) | Zustandswechsel bestätigen |
| Zeilenmenü „⋯" | 140 ms Einblenden | Herkunft des Menüs zeigen |
| Wochenbalken im Rückblick | 180 ms Höhe | Wertwechsel ohne Sprung |
| Skip-Link | 150 ms | Erscheinen bei Fokus |
| „Saving…"-Punkt im Sync-Pill | 1 s Puls, nur während ein Speichern läuft | Status, keine Dekoration |

Fokus: globaler `:focus-visible`-Ring (3 px violett) auf allen Bedienelementen, Disclosure-Überschriften mit Outline statt Schatten (sie sind keine Flächen), Routenwechsel setzt den Fokus auf `main` ohne Ring, Skip-Link führt auf `#main`. Beides ist in `shell.test.tsx` geprüft; der Live-Test prüft axe (serious/critical = 0) auf jeder Route nach Interaktionen.

Keine Einstiegs- oder Layoutanimationen; Disclosures (`details`) öffnen ohne Übergang – ein animiertes Aufklappen bräuchte JS-Höhenmessung und wäre auf langen Listen (History & connections) spürbar.

## 3 · Gerätedurchgang – deine Checkliste

Die Sandbox hat keinen Browser und kein Gerät; das hier ist offen und nicht bewertet.

- [ ] **Kontrast an den Verlaufsextremen**: Today-Karte über dem violetten Fleck oben links und über dem Teal rechts – ist `--muted` (#9aa3b5) auf beiden lesbar? Falls nicht: `--muted` auf #a7b0c2 anheben.
- [ ] **Reduzierte Transparenz** (iOS: Bedienungshilfen → Transparenz reduzieren; Android: Einstellungen je Hersteller): Karten müssen deckend dunkel werden, Dock und Seitenleiste ebenso.
- [ ] **200 % Zoom** am Desktop: Today zweispaltig bis 900 px, darunter eine Spalte; Dock-Kacheln umschließen Icon und Text; nichts überlappt.
- [ ] **360 px Breite**: Onboarding-Faden (Ortsbezeichnungen über dem Text), Wochenleiste (Zahlen ausgeblendet), Zeilenmenü öffnet nach links innen.
- [ ] **Push-Zustellung** mit echten VAPID-Schlüsseln: „Enable on this device" → „Send a test now" → Meldung erscheint mit Zahlen, ohne Namen; Tippen öffnet Today.
- [ ] **Die eine Kante**: Morgens ohne laufenden Block liegt sie an der ersten offenen Habit-Zeile; während eines Blocks wandert sie zum Block. Wirkt das als Führung oder als Blinken?
- [ ] **Tastatur**: Tab durch Today – Skip-Link erscheint, Ring überall sichtbar, „⋯" öffnet mit Enter, Escape schließt.

## Prüfprotokoll

| Prüfung | Ergebnis |
|---|---|
| `npm run typecheck` / `npm run lint` | grün |
| `npm test` | 498 / 498 (TodayPage prüft jetzt: genau eine Kante, auf derselben Fläche wie der primäre Knopf) |
| `npm run smoke` | 46 / 46 |
| `npm run test:live` | 11 / 11 |
| `npm run build` | grün |

## Stand nach den drei Releases

Der Update-Plan aus der externen Review ist umgesetzt (D60–D69). Offen bleibt, was die Sandbox nicht kann: der Gerätedurchgang oben, Clerk und Neon gegen echte Instanzen (Phase 6, `setup.md`), Push-Zustellung mit echten Schlüsseln. Die ehrliche Selbsteinschätzung bleibt bei 90/100 – die restlichen Punkte liegen hinter dieser Checkliste, nicht im Code.
