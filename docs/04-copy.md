# Copy-Guide (Phase F)

Die Oberfläche ist Englisch (D2). Dieser Leitfaden legt Ton, Vokabular und verbotene Wörter fest. Der Test `apps/web/src/design/copy-forbidden.test.ts` durchsucht jede UI-Datei nach den verbotenen Wörtern und hält den Lapse-Text wörtlich fest.

## Ton

- **Direkt, ruhig, konkret, ohne Urteil.** Sagen, was der Datensatz sagt; die nächste Handlung nennen; Konsequenzen nur im Moment der Entscheidung erklären.
- **Satzschreibung** (sentence case), Verben, einfaches Englisch, „you" sparsam.
- **Erst der Zustand, dann der Weg.** „Not checked in yet · Streak 0" vor den Knöpfen, nie umgekehrt.
- **Keine Erklärung zweimal.** Der eine Ehrlichkeitssatz steht in „Still open" („Nothing is recorded until you check in."); Karten wiederholen ihn nicht.
- **Keine Ausrufezeichen, kein Lob, keine Emojis.** Ein Häkchen (✓) markiert einen aufgezeichneten Zustand, nicht einen Erfolg.
- **Jede Quote nennt ihren Nenner.** „6 of 10 closed scheduled periods met", nie „60 %" allein.

## Vokabular für Objekte

| Begriff | Bedeutung | Nicht |
|---|---|---|
| habit, rule | die selbst geschriebene Regel und ihr eigener Datensatz | goal, commitment, streak as object |
| check-in | der Eintrag für eine Periode (kept / broke, done / not today, event / confirmed total) | log in, complete the habit |
| task | Arbeit, die abgeschlossen wird; kann an Habit oder Notiz hängen | to-do, item |
| block | reservierte Zeit, optional an Aufgabe und Habit gebunden; zeichnet nichts auf | session, event, slot |
| Main Commitment | genau ein Tagesfokus (Aufgabe oder eine Zeile) | goal of the day, priority |
| note, journal | Text zum Denken; die Tagesnotiz ist „journal" | entry, post |
| weekly review | die Wochensession: Zahlen → Änderung der Vorwoche → ein Hindernis → eine Änderung → nächste Woche | report, score |
| reset plan | die vorab geschriebene Hilfe im Moment: Grund, eine Handlung, zehn Minuten | relapse plan, emergency, panic button |
| urge | ein Moment, der vorbeiging; ein Datenpunkt, nie ein Lapse | craving, failure, slip |

## Vokabular für Zustände

| Zustand | Wort in der UI | Farbe (D71) |
|---|---|---|
| `pending` | open · Not checked in yet | teal, Umriss |
| `met` | Met (minimum) · Kept my rule ✓ | grün, Umriss |
| `met_full` | Full target | grün, gefüllt |
| `missed` | Missed · Broke my rule | rot |
| `not_logged` | Not logged | grau, gestrichelt |
| pausiert | Paused until … | neutral |
| noch nicht gestartet | Starts … | neutral |
| Block | planned · now · next · time is up · done · skipped | teal für now/started, grün für done |
| Aufgabe | due today · overdue (bernstein) · done · dropped | Bernstein ist Hinweis, kein Periodenzustand |
| Tag | Still open · Day closed. | – |
| Woche | still open · closed, not reviewed yet · week closed | – |

Regeln: „not logged" ist nie „missed" und nie „done". „pending" ist nie ein Fehlschlag. Ein Block, der endet, loggt kein Habit – die Zeile sagt „check in separately".

## Vokabular für Aktionen

| Aktion | Knopf | Hinweis |
|---|---|---|
| Quit-Check-in | Kept my rule · Broke my rule | zwei ehrliche Ausgänge, kein dritter |
| Build-Check-in | Done today · Not today · +10 min · Log | „Not today" ist ein aufgezeichneter Miss |
| Reduce | + Event · +1 · Close the day · Confirm total | Credit erst nach Bestätigung |
| Block | Start · Done · Skip · Reopen | „Done?" nach Ablauf – nur der Tipp loggt |
| Aufgabe | Done (Haken) · Plan · Drop · Tomorrow | Drop bleibt im Datensatz |
| Main Commitment | Set as today's commitment · Done · Reopen · Clear | – |
| Reset | Need a reset? · Continue the reset plan · Urge passed · Log a lapse | Reset bringt keinen Credit |
| Urge | Urge already passed? · Urge passed – log it | nie ein Check-in |
| Tag | Close the day · Leave the rest not logged · Keep the rest as they are · Close without a note · Reopen the day | „leave not logged" schreibt nichts |
| Woche | Next: … · Save as a task / block · Close the week · Edit this review | – |
| Rückgängig | Undo | im Toast, 5 Sekunden |
| Gefährlich | Delete permanently · Delete all data · Delete account | immer mit Grund im `disabledReason`, bestätigt |

Deaktivierte Knöpfe tragen ihren Grund als Text darunter („Pick a task first – or write a line instead."). Ein ausgegrauter Primärknopf ohne Grund ist ein Fehler.

## Der Lapse-Text

Wörtlich und unverändert (`apps/web/src/features/habits/copy.ts`):

> Rule broken. Streak reset. Your record stays. Pick your next move.

Danach genau eine optionale Frage: „What will you change before the next high-risk moment?" Nichts sonst fragt in diesem Moment.

## Verbotene Wörter und Aussagen

shame · purity · clean streak · dopamine · hormone · detox · relapse · willpower · guilt · streak freeze · confetti · cheat day · Aussagen über Gesundheit oder Hormone · Behauptungen, dass Thread etwas erkennt oder blockiert · jede Form von „encrypted" als Zusage (erlaubt ist nur das Dementi „not end-to-end encrypted") · Namen oder Inhalte in Benachrichtigungen.

## Privatsphäre im Text

- Außerhalb der eigenen Habit-Seite erscheint ein privates Habit nur mit seinem diskreten Label: Today, Listen, Suche, Palette, Rückblick, Toasts, Titel, URLs, Benachrichtigungen, Logs.
- Der Satz zum Label steht neben jedem Schalter: „This is a display setting, not encryption – the server stores the full record."
- Toasts nennen die Handlung, nie das Objekt: „Checked in.", „Task added.", „Block added.", „Note created."
