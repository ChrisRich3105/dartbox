// Translations. English is the source language: t('English text {var}', {var}) and
// tr('string a game produced'). Game rules stay language-neutral (and testable);
// their texts are translated when they are shown.
let lang = 'en';

export const LANG_CHOICES = [['auto', 'Automatic'], ['de', 'Deutsch'], ['en', 'English']];

export function setLang(l) {
  lang = l === 'de' ? 'de' : 'en';
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
}
export const getLang = () => lang;

/** pick 'de' or 'en' from a setting ('auto' | 'de' | 'en'), a server default and the browser */
export function resolveLang(setting, serverDefault) {
  if (setting === 'de' || setting === 'en') return setting;
  if (serverDefault === 'de' || serverDefault === 'en') return serverDefault;
  const nav = (typeof navigator !== 'undefined' && (navigator.language || '')) || '';
  return nav.toLowerCase().startsWith('de') ? 'de' : 'en';
}

export function t(key, vars = {}) {
  const s = lang === 'de' && DE[key] !== undefined ? DE[key] : key;
  return s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : ''));
}

/** translate a string produced by the game engine (exact match, list or pattern) */
export function tr(s) {
  if (lang === 'en' || s === null || s === undefined || s === '') return s;
  s = String(s);
  if (DE[s] !== undefined) return DE[s];
  if (s.includes(' · ')) return s.split(' · ').map(tr).join(' · ');
  for (const [re, f] of RULES) {
    const m = s.match(re);
    if (m) return f(...m.slice(1));
  }
  return s;
}

// ------------------------------------------------------------------ patterns for engine strings
const RULES = [
  [/^Set (\d+) \(first to (\d+)\)$/, (a, b) => `Satz ${a} (auf ${b})`],
  [/^Leg (\d+) \(first to (\d+)\)$/, (a, b) => `Leg ${a} (auf ${b})`],
  [/^Round (\d+)\/(\d+)$/, (a, b) => `Runde ${a}/${b}`],
  [/^Round (\d+)$/, (a) => `Runde ${a}`],
  [/^Darts: (\d+)$/, (a) => `Darts: ${a}`],
  [/^Last: (.*)$/, (a) => `Zuletzt: ${a}`],
  [/^Target: (.*)$/, (a) => `Ziel: ${tr(a)}`],
  [/^(.*) – (.*) wins the leg$/, (a, b) => `${tr(a)} – ${b} gewinnt das Leg`],
  [/^(.*) wins the leg$/, (a) => `${a} gewinnt das Leg`],
  [/^(.*) wins!$/, (a) => `${a} gewinnt!`],
  [/^(.*) takes place (\d+)$/, (a, b) => `${a} wird ${b}.`],
  [/^(.*) – draw$/, (a) => `${tr(a)} – Unentschieden`],
  [/^Checkout (\d+)$/, (a) => `Checkout ${a}`],
  [/^(\d+)\/(\d+) done$/, (a, b) => `${a}/${b} geschafft`],
  [/^(.*) is out!$/, (a) => `${a} ist raus!`],
  [/^(.*) is a KILLER$/, (a) => `${a} ist ein KILLER`],
  [/^Become a killer: hit (.*)$/, (a) => `Werde Killer: triff ${a}`],
  [/^(\d+) lives$/, (a) => `${a} Leben`],
  [/^(.*): halved!$/, (a) => `${a}: halbiert!`],
  [/^(\d+) marks$/, (a) => `${a} Marks`],
  [/^Inning (\d+): hit (\d+)$/, (a, b) => `Inning ${a}: triff die ${b}`],
  [/^Needs (\d+)$/, (a) => `Braucht ${a}`],
  [/^needs (-?\d+)$/, (a) => `braucht ${a}`],
  [/^Gotcha! (.*) back to 0$/, (a) => `Gotcha! ${a} zurück auf 0`],
  [/^Hits (\d+)\/(\d+)$/, (a, b) => `Treffer ${a}/${b}`],
  [/^(.*) drops below zero – game over$/, (a) => `${a} fällt unter null – Spiel vorbei`],
  [/^until hit per double$/, () => 'bis zum Treffer pro Doppel'],
  [/^(\d+) darts per double$/, (a) => `${a} Darts pro Doppel`],
  [/^(\d+) darts each$/, (a) => `${a} Darts pro Finish`],
  [/^Finish (\d+)\/(\d+)$/, (a, b) => `Finish ${a}/${b}`],
  [/^Success (\d+)\/(\d+)$/, (a, b) => `Erfolg ${a}/${b}`],
  [/^Darts left (\d+)$/, (a) => `Noch ${a} Darts`],
  [/^(\d+) darts at (.*)$/, (a, b) => `${a} Darts auf ${b}`],
  [/^(\d+)\/(\d+) darts$/, (a, b) => `${a}/${b} Darts`],
  [/^⌀ ([\d.]+) \/ visit$/, (a) => `⌀ ${a} / Aufnahme`],
  // golf, scram, nine lives, 121 ladder, JDC
  [/^Hole (\d+)$/, (a) => `Loch ${a}`],
  [/^(\d+) holes$/, (a) => `${a} Löcher`],
  [/^counts (\d) – Next to keep it$/, (a) => `zählt ${a} – Weiter behält ihn`],
  [/^Inning (\d)\/2$/, (a) => `Durchgang ${a}/2`],
  [/^Open: (.*)$/, (a) => `Offen: ${a}`],
  [/^Stopper: close them – (\d+) open$/, (a) => `Stopper: schließen – ${a} offen`],
  [/^Scorer: score on the (\d+) open numbers$/, (a) => `Scorer: punkte auf den ${a} offenen Zahlen`],
  [/^(.*) loses a life$/, (a) => `${a} verliert ein Leben`],
  [/^Checked out – next: (\d+)$/, (a) => `Ausgecheckt – weiter mit ${a}`],
  [/^Missed – next: (\d+)$/, (a) => `Nicht geschafft – weiter mit ${a}`],
  [/^from (\d+)$/, (a) => `ab ${a}`],
  [/^Best: (.*)$/, (a) => `Bestes: ${a}`],
  [/^Shanghai: (\d+)$/, (a) => `Shanghai: ${a}`],
  [/^Part (\d)\/3$/, (a) => `Teil ${a}/3`],
  [/^Part (\d)\/3: (.*)$/, (a, b) => `Teil ${a}/3: ${tr(b)}`],
  [/^Doubles (\d+)\/(\d+)$/, (a, b) => `Doppel ${a}/${b}`],
  [/^Check out (\d+): (.*)$/, (a, b) => `Checke ${a}: ${b}`],
  [/^Doubles (\d+)\/21$/, (a) => `Doppel ${a}/21`],
  [/^(.*) – (\d+) holes$/, (a, b) => `${a} – ${b} Löcher`],
  [/^(.*) – from (\d+)$/, (a, b) => `${tr(a)} – ab ${b}`],
  [/^Done in (\d+) darts$/, (a) => `Geschafft in ${a} Darts`],
  [/^(.*) – (any segment|singles|doubles|trebles)$/, (a, b) => `${tr(a)} – ${tr(b)}`],
  [/^(.*) – (T\d+|D\d+|S\d+|Bull|25)$/, (a, b) => `${tr(a)} – ${b}`],
];

// ------------------------------------------------------------------ German
const DE = {
  'Put the playroom on your home screen': 'Playroom auf den Startbildschirm', 'Install': 'Installieren', 'Close': 'Schließen',
  'Safari: tap Share (the square with the arrow) → "Add to Home Screen". It then opens like an app.': 'Safari: Teilen antippen (Quadrat mit Pfeil) → „Zum Home-Bildschirm“. Danach öffnet es sich wie eine App.',
  'Chrome: tap ⋮ at the top right → "Add to Home screen".': 'Chrome: oben rechts ⋮ antippen → „Zum Startbildschirm hinzufügen“.',
  // league
  'League': 'Liga', 'Season {n}': 'Saison {n}', 'W': 'S', 'L': 'N', 'D': 'U', 'win': 'Sieg', 'loss': 'Niederlage',
  'Pick 2 players for a single or 4 for doubles.': 'Wähle 2 Spieler für ein Einzel oder 4 für ein Doppel.',
  'Tap who is at the board.': 'Tippe an, wer am Board ist.', 'Win chance': 'Siegchance',
  '1st & 4th against 2nd & 3rd. The lower rated side throws first.': '1. & 4. gegen 2. & 3. Die schwächer bewertete Seite beginnt.',
  'The lower rated player throws first.': 'Der schwächer bewertete Spieler beginnt.',
  'Sitting out: {names} (played most today).': 'Setzt aus: {names} (heute am meisten gespielt).',
  'Set up {game}': '{game} vorbereiten', 'Next game': 'Nächstes Spiel', 'Provisional until {n} games': 'Vorläufig bis {n} Spiele',
  'new': 'neu', '{n} wins in a row': '{n} Siege in Folge', 'Rating after each league game': 'Wertung nach jedem Ligaspiel',
  'Month': 'Monat', '{n} league games': '{n} Ligaspiele', 'Player of the month': 'Spieler des Monats',
  '{d} rating': '{d} Punkte', 'Best average': 'Bester Schnitt', 'Most 180s': 'Meiste 180er', 'Highest checkout': 'Höchstes Finish',
  'Iron man': 'Dauerbrenner', '{n} games': '{n} Spiele', 'Best duo': 'Bestes Duo', '{w} of {n} won': '{w} von {n} gewonnen',
  'Won': 'Siege', 'Rating': 'Wertung', 'today': 'heute', 'Table': 'Tabelle', 'W–L': 'S–N', 'Win %': 'Sieg %', 'Form': 'Form',
  'Player of the month: most rating gained, at least 3 games. Best average: X01, at least 15 visits.': 'Spieler des Monats: größter Wertungsgewinn, mindestens 3 Spiele. Bester Schnitt: X01, mindestens 15 Aufnahmen.',
  'A finished season. The current table and the line-up are in {s}.': 'Eine abgeschlossene Saison. Die aktuelle Tabelle und die Aufstellung findest du in {s}.',
  'Elo rating, everyone starts at {s}. Doubles use the team average; both partners win or lose the same. New players count as provisional for their first {n} games and are listed below the others.': 'Elo-Wertung, alle starten mit {s}. Im Doppel zählt der Teamschnitt; beide Partner gewinnen oder verlieren gleich viel. Neue Spieler sind in ihren ersten {n} Spielen vorläufig und stehen unter den anderen.',
  'No league games yet. Choose who is at the board above, or switch on "League game" when setting up a game for two or more people.': 'Noch keine Ligaspiele. Wähle oben, wer am Board ist, oder schalte beim Einrichten eines Spiels für zwei oder mehr Personen „Ligaspiel“ ein.',
  'With more than two players or teams, a game counts as a duel between every two of them by finishing place, divided by the number of opponents. Places that were not played out do not count against each other. Only 1st place counts as a win.': 'Bei mehr als zwei Spielern oder Teams zählt ein Spiel als Duell zwischen je zweien nach Platzierung, geteilt durch die Zahl der Gegner. Nicht ausgespielte Plätze zählen nicht gegeneinander. Nur Platz 1 zählt als Sieg.',
  'Play on for place {n}': 'Weiterspielen um Platz {n}', 'Place {n}': 'Platz {n}', '{name} – place {n}': '{name} – Platz {n}',
  'Places marked – are not played out. Play on to decide them, or leave them open: in the league only the decided places count.': 'Mit – markierte Plätze sind nicht ausgespielt. Spielt weiter, um sie zu entscheiden, oder lasst sie offen: In der Liga zählen nur die entschiedenen Plätze.',
  'Stop playing on? The places decided so far are saved.': 'Weiterspielen beenden? Die bisher entschiedenen Plätze werden gespeichert.',
  'Duos': 'Duos', 'Rivalries': 'Duelle', 'Recent league games': 'Letzte Ligaspiele', 'Seasons': 'Saisons', 'running': 'läuft',
  'Start a new season': 'Neue Saison starten',
  'A new season resets every rating to {s}. Past seasons stay viewable here, and all games stay in the statistics.': 'Eine neue Saison setzt alle Wertungen auf {s} zurück. Frühere Saisons bleiben hier einsehbar, alle Spiele bleiben in der Statistik.',
  'Name of the new season': 'Name der neuen Saison',
  'Start "{name}"? Every rating starts again at {s}. {old} is closed and stays viewable.': '„{name}“ starten? Alle Wertungen beginnen wieder bei {s}. {old} wird abgeschlossen und bleibt einsehbar.',
  'Open the league table': 'Zur Ligatabelle', 'League game': 'Ligaspiel', 'Counts for the league table.': 'Zählt für die Ligatabelle.',
  // ---- navigation / common
  'Play': 'Spielen', 'Stats': 'Statistik', 'Players': 'Spieler', 'Settings': 'Einstellungen', 'Hub': 'Hub',
  'Games': 'Spiele', 'Training': 'Training', 'Add': 'Hinzufügen', 'Done': 'Fertig', 'Yes': 'Ja', 'No': 'Nein',
  'none': 'keins', 'Automatic': 'Automatisch',
  'Board off': 'Board aus', 'Board …': 'Board …', 'Board offline': 'Board offline', 'Board: takeout': 'Board: Darts ziehen',
  'Board on · {n} in board': 'Board an · {n} im Board',
  'Board: calibrating …': 'Board: kalibriert …', 'Board: not calibrated': 'Board: nicht kalibriert', 'Board: stopped': 'Board: gestoppt',
  'Takeout stuck? Tap': 'Hängt beim Ziehen? Tippen',
  'Board status, reset and calibration': 'Board-Status, Zurücksetzen und Kalibrieren',
  'Checking the board …': 'Board wird geprüft …', 'Board manager not reachable': 'Board Manager nicht erreichbar',
  'Is Autodarts running on the box? A restart of the box usually helps.': 'Läuft Autodarts auf der Box? Ein Neustart der Box hilft meistens.',
  'Calibrating …': 'Kalibriert …', 'Keep the board empty until it is finished.': 'Board leer lassen, bis es fertig ist.',
  'Not calibrated': 'Nicht kalibriert', 'Take all darts out of the board and press Calibrate.': 'Alle Darts aus dem Board ziehen und Kalibrieren drücken.',
  'Detection is stopped': 'Erkennung ist gestoppt', 'Press Start to detect darts again.': 'Starten drücken, damit Darts wieder erkannt werden.',
  'Takeout seems stuck': 'Hängt beim Darts-Ziehen', 'All darts out of the board? Then press Reset.': 'Alle Darts draußen? Dann Zurücksetzen drücken.',
  'Takeout – pull the darts': 'Darts ziehen', 'Detection continues once the board is empty.': 'Die Erkennung geht weiter, sobald das Board leer ist.',
  'Ready – throw!': 'Bereit – wirf!', '{n} darts in the board': '{n} Darts im Board', 'Board is empty.': 'Board ist leer.',
  'yes': 'ja', 'no': 'nein', 'Calibration error (lower is better)': 'Kalibrierfehler (kleiner ist besser)', 'Cam {n}': 'Kamera {n}',
  'calibrating': 'kalibriert', 'failed': 'fehlgeschlagen', 'not calibrated': 'nicht kalibriert',
  'Autodarts board': 'Autodarts-Board', 'Close': 'Schließen', 'Live camera picture': 'Live-Kamerabild', 'No camera picture': 'Kein Kamerabild',
  'Detection': 'Erkennung', 'stopped': 'gestoppt', 'running': 'läuft', 'Calibrated': 'Kalibriert', 'In the board': 'Im Board',
  'Board manager': 'Board Manager', '↺ Reset': '↺ Zurücksetzen', 'stuck takeout, wrong darts': 'hängt beim Ziehen, falsche Darts',
  '🎯 Calibrate': '🎯 Kalibrieren', 'board must be empty': 'Board muss leer sein',
  '▶ Start detection': '▶ Erkennung starten', '⏸ Stop detection': '⏸ Erkennung stoppen', '⟳ Restart cameras': '⟳ Kameras neu starten',
  'Use the board in the playroom': 'Board im Playroom verwenden', 'Off: enter darts by hand (this device only).': 'Aus: Darts von Hand eingeben (nur dieses Gerät).',
  'Open the full board manager': 'Kompletten Board Manager öffnen',
  'Calibrate the board now? Take all darts out first – it takes a few seconds.': 'Board jetzt kalibrieren? Vorher alle Darts ziehen – dauert ein paar Sekunden.',
  'Restart the cameras? Detection pauses for a moment.': 'Kameras neu starten? Die Erkennung pausiert kurz.',
  'Stop dart detection? Darts are then not recognised until you press Start.': 'Dart-Erkennung stoppen? Darts werden dann erst nach Starten wieder erkannt.',
  'Board reset': 'Board zurückgesetzt', 'Calibration started': 'Kalibrierung gestartet', 'Detection started': 'Erkennung gestartet',
  'Detection stopped': 'Erkennung gestoppt', 'Cameras restarting …': 'Kameras starten neu …',
  'The board manager did not accept that ({error})': 'Der Board Manager hat das abgelehnt ({error})',
  'Automatic detection on': 'Automatische Erkennung an',
  'Automatic detection off – enter darts manually': 'Automatische Erkennung aus – Darts von Hand eingeben',
  'Sound and display settings': 'Ton- und Anzeige-Einstellungen',
  'Automatic dart detection (Autodarts board manager)': 'Automatische Dart-Erkennung (Autodarts Board Manager)',

  // ---- home
  '{game} is running here': '{game} läuft hier', 'Back to game': 'Zurück zum Spiel',
  'is running on another screen': 'läuft auf einem anderen Bildschirm', 'was not finished': 'wurde nicht beendet',
  'Remote keypad': 'Fernbedienung', 'Take over here': 'Hier übernehmen', 'Resume': 'Fortsetzen', 'Discard': 'Verwerfen',
  'Discard the unfinished game?': 'Das nicht beendete Spiel verwerfen?',
  'Update {tag} available': 'Update {tag} verfügbar', '☕ Buy me a coffee': '☕ Spendier mir einen Kaffee',

  // ---- setup
  'Tap names below to add players': 'Namen unten antippen, um Spieler hinzuzufügen',
  '🔀 Shuffle order': '🔀 Reihenfolge mischen', 'New player name': 'Name neuer Spieler',
  'No settings.': 'Keine Einstellungen.', 'Start {game}': '{game} starten', 'Choose {n} player(s).': '{n} Spieler wählen.',
  'Could not add player': 'Spieler konnte nicht angelegt werden', 'A game is running here. Replace it?': 'Hier läuft ein Spiel. Ersetzen?',

  // ---- game screen
  'Double': 'Double', 'Treble': 'Triple', 'Miss': 'Miss', '↶ Undo': '↶ Zurück', 'Next ▶': 'Weiter ▶', 'End': 'Ende',
  'Leg over – pull the darts (or press Next) to start the next leg': 'Leg vorbei – Darts ziehen (oder Weiter) für das nächste Leg',
  'Leg over – press Next to start the next leg': 'Leg vorbei – Weiter drücken für das nächste Leg',
  'Pull the darts (or press Next)': 'Darts ziehen (oder Weiter drücken)', 'Press Next for the next player': 'Weiter drücken für den nächsten Spieler',
  'Correcting dart {n} – choose the right segment': 'Dart {n} korrigieren – richtiges Feld wählen',
  'End the training session? The darts thrown so far are saved to your statistics.': 'Training beenden? Die bisherigen Darts werden in der Statistik gespeichert.',
  'End this game without a result?': 'Dieses Spiel ohne Ergebnis beenden?',

  // ---- results
  'Session complete': 'Training beendet', '{name} wins!': '{name} gewinnt!', '{name} win!': '{name} gewinnen!', '{name} win the leg': '{name} gewinnen das Leg', 'Again': 'Nochmal', 'Rematch': 'Revanche',
  'Change settings': 'Einstellungen ändern', '↶ Undo last dart': '↶ Letzten Dart zurück', 'Results are saved to the statistics.': 'Die Ergebnisse sind in der Statistik gespeichert.',
  'Where the darts landed': 'Wo die Darts gelandet sind',
  'Points left (last leg)': 'Restpunkte (letztes Leg)', 'Score (last leg)': 'Punkte (letztes Leg)', 'Targets done': 'Ziele geschafft',
  'Lives': 'Leben', 'Hit % (running)': 'Trefferquote (laufend)', 'Successful finishes': 'Erfolgreiche Finishes', 'Score': 'Punkte',
  'first 9': 'First 9', 'checkout': 'Checkout', 'hit': 'Treffer', 'success': 'Erfolg', 'visit': 'Aufnahme', 'darts': 'Darts', 'visits →': 'Aufnahmen →',

  // ---- celebrations / messages
  '{name} wins the leg': '{name} gewinnt das Leg', '{name} is a killer': '{name} ist ein Killer', '{name} is out': '{name} ist raus',
  'Checkout {n}': 'Checkout {n}', 'ONE HUNDRED AND EIGHTY': 'HUNDERTACHTZIG', 'White horse': 'White Horse', '9 marks': '9 Marks',
  '{name} back to zero': '{name} zurück auf null', 'Bust': 'Überworfen', 'Halved!': 'Halbiert!', '{n} marks': '{n} Marks',
  'TON FORTY PLUS': 'ÜBER 140', 'TON PLUS': 'ÜBER 100',

  // ---- remote
  'No game is running.': 'Es läuft kein Spiel.', 'Start one': 'Eins starten',
  'The screen running {game} is not responding.': 'Der Bildschirm mit {game} antwortet nicht.',
  'Continue the game here': 'Spiel hier fortsetzen', 'Remote keypad · {info}': 'Fernbedienung · {info}', 'Game over – see the screen': 'Spiel vorbei – siehe Bildschirm',

  // ---- players
  'Rename': 'Umbenennen', 'Remove': 'Entfernen', 'No players yet.': 'Noch keine Spieler.', 'New name': 'Neuer Name',
  'Remove {name} from the name list? Their statistics stay saved.': '{name} aus der Namensliste entfernen? Die Statistik bleibt gespeichert.',

  // ---- statistics
  'Statistics': 'Statistik', 'No players yet – play a game or training first.': 'Noch keine Spieler – spiel erst ein Spiel oder Training.',
  'Player': 'Spieler', 'Where your darts land': 'Wo deine Darts landen', '{n} darts, last {m} sessions': '{n} Darts, letzte {m} Einheiten',
  'One dot per dart, where the board saw it.': 'Ein Punkt pro Dart, dort wo die Scheibe ihn erkannt hat.',
  'One dot per dart: {p} of {n} where the board saw them, the others (typed in or corrected) at a random spot in the bed they hit.': 'Ein Punkt pro Dart: {p} von {n} dort, wo die Scheibe sie erkannt hat, die übrigen (eingetippt oder korrigiert) an einer zufälligen Stelle im getroffenen Feld.',
  '{n} session': '{n} Einheit', '{n} sessions': '{n} Einheiten', '{w} won of {m}': '{w} von {m} gewonnen', '{label} per session': '{label} pro Einheit', 'Show values': 'Werte anzeigen', 'Chart': 'Diagramm', 'Visit': 'Aufnahme',
  'No games or training sessions recorded yet.': 'Noch keine Spiele oder Trainings gespeichert.', 'Recent sessions': 'Letzte Einheiten',
  '(stopped early)': '(vorzeitig beendet)', 'Delete this record': 'Eintrag löschen',
  'Delete this session from the statistics (for all its players)?': 'Diese Einheit aus der Statistik löschen (für alle Spieler)?',
  'Play more sessions to see a trend.': 'Spiel mehr Einheiten, um einen Verlauf zu sehen.',
  '3-dart average': '3-Dart-Average', 'First 9 average': 'First-9-Average', 'Checkout %': 'Checkout-Quote', 'Highest checkout': 'Höchstes Finish',
  'Best leg (darts)': 'Bestes Leg (Darts)', 'Highest visit': 'Höchste Aufnahme', '180s': '180er', 'Legs won': 'Legs gewonnen',
  'Marks per round': 'Marks pro Runde', 'Best score': 'Bestwert', 'Average score': 'Durchschnitt', 'Double hit %': 'Doppel-Quote',
  'Completed': 'Durchgespielt', 'Darts thrown': 'Geworfene Darts', 'Success %': 'Erfolgsquote', 'Finishes': 'Finishes',
  'Darts per success': 'Darts pro Erfolg', 'Hit %': 'Trefferquote', 'Number hit %': 'Zahl getroffen', 'Points per visit': 'Punkte pro Aufnahme',
  'Darts': 'Darts', 'Best (darts)': 'Bestwert (Darts)', 'Average (darts)': 'Schnitt (Darts)', 'Best total': 'Bestes Ergebnis',
  'Average per visit': 'Schnitt pro Aufnahme', 'MPR': 'MPR', 'Darts needed': 'Benötigte Darts', 'Total': 'Gesamt',
  'any segment': 'beliebiges Feld', 'singles': 'Singles', 'doubles': 'Doppel', 'trebles': 'Triples',

  // ---- settings page
  'Saved on this device only – the box\'s screen and your phone can be set up differently.': 'Nur auf diesem Gerät gespeichert – der Bildschirm der Box und dein Handy können unterschiedlich eingestellt sein.',
  'Language': 'Sprache', 'Language of the playroom and the caller.': 'Sprache des Playrooms und des Callers.',
  'Sound': 'Ton', 'Visuals': 'Anzeige', 'Sounds': 'Töne', 'Master switch for all sounds on this device.': 'Hauptschalter für alle Töne auf diesem Gerät.',
  'Volume': 'Lautstärke', 'Dart sounds': 'Dart-Geräusche', 'A short sound for every dart – higher for doubles and trebles.': 'Ein kurzer Ton für jeden Dart – heller bei Doubles und Triples.',
  'Event sounds': 'Ereignis-Töne', 'Bust, target hit, 180, checkout, leg and match won.': 'Überworfen, Treffer, 180, Checkout, Leg und Match gewonnen.',
  'Caller (voice)': 'Caller (Stimme)', 'Calls scores and "you require …" like on TV. Needs a voice on this device.': 'Ruft Punkte und „du brauchst …“ wie im Fernsehen. Braucht eine Stimme auf diesem Gerät.',
  'Voice': 'Stimme', 'Celebrations': 'Jubel-Effekte', 'Big on-screen messages for 180, high scores, checkouts, busts and wins.': 'Große Einblendungen für 180, hohe Aufnahmen, Checkouts, Überworfen und Siege.',
  'Confetti': 'Konfetti', 'Confetti for 180s and won matches.': 'Konfetti bei 180 und gewonnenen Matches.',
  'Animations': 'Animationen', 'Scores count down, darts pop onto the board. Switch off on slow devices.': 'Punkte zählen herunter, Darts erscheinen animiert. Auf langsamen Geräten ausschalten.',
  'Dartboard view': 'Dartboard-Ansicht', 'A dartboard next to the scoreboard showing this turn\'s darts.': 'Ein Dartboard neben der Anzeige mit den Darts der aktuellen Aufnahme.',
  'Dartboard on phones': 'Dartboard auf Handys', 'Also show the dartboard on narrow screens.': 'Das Dartboard auch auf schmalen Bildschirmen zeigen.',
  'Show targets': 'Ziele zeigen', 'Highlight what to aim for: checkout route, cricket numbers, training target.': 'Zeigt, worauf du zielen solltest: Checkout-Weg, Cricket-Zahlen, Trainingsziel.',
  'Caller': 'Caller', "Announces scores, what's left and checkouts – like on TV.": 'Sagt Punkte, Rest und Checkouts an – wie im Fernsehen.',
  'basic quality': 'einfache Qualität', 'high quality': 'hohe Qualität', 'excited for 180s & checkouts': 'jubelt bei 180 & Checkouts',
  'box default': 'Standard der Box', 'Automatic – {v}': 'Automatisch – {v}',
  'Natural voice: generated on the box, sounds human, works on every device that opens the playroom.': 'Natürliche Stimme: wird auf der Box erzeugt, klingt menschlich und funktioniert auf jedem Gerät, das den Playroom öffnet.',
  'Voice of this device (browser/operating system) – usually sounds more robotic than the box voices.': 'Stimme dieses Geräts (Browser/Betriebssystem) – klingt meist roboterhafter als die Stimmen der Box.',
  'No natural voice installed on the box for this language – the voice of this device is used.': 'Für diese Sprache ist keine natürliche Stimme auf der Box installiert – die Stimme dieses Geräts wird verwendet.',
  'No voice available for this language on this device.': 'Für diese Sprache gibt es auf diesem Gerät keine Stimme.',
  'Natural voices (box)': 'Natürliche Stimmen (Box)', 'Voices of this device': 'Stimmen dieses Geräts', '▶ Listen': '▶ Anhören',
  '▶ Test sounds': '▶ Töne testen', '▶ Test caller': '▶ Caller testen', '▶ Test effects': '▶ Effekte testen', 'Reset to defaults': 'Zurücksetzen',
  'Celebrations are switched off': 'Jubel-Effekte sind ausgeschaltet',

  // ---- game titles and descriptions
  'Around the Clock': 'Around the Clock', 'Halve-It': 'Halve-It', 'Count Up': 'Count Up', 'Doubles practice': 'Doppel-Training',
  'Checkout practice': 'Checkout-Training', 'Target practice': 'Ziel-Training', 'Solo X01': 'Solo X01', "Bob's 27": "Bob's 27",
  'Count down from 301, 501, … to exactly zero.': 'Von 301, 501, … genau auf null herunterspielen.',
  'Close 15–20 and bull with three marks each; score on numbers your opponents have not closed.': 'Schließe 15–20 und Bull mit je drei Treffern; punkte auf Zahlen, die deine Gegner noch offen haben.',
  'Hit 1 to 20 (and bull) in order. First one through wins.': 'Triff 1 bis 20 (und Bull) der Reihe nach. Wer zuerst durch ist, gewinnt.',
  'Round n: only number n scores. Single, double and treble of the number in one visit = Shanghai, instant win.': 'Runde n: nur die Zahl n zählt. Single, Double und Triple der Zahl in einer Aufnahme = Shanghai, sofortiger Sieg.',
  'Everyone gets a number. Hit your own double to become a killer, then take lives with your opponents\' doubles.': 'Jeder bekommt eine Zahl. Triff dein eigenes Doppel, um Killer zu werden – dann nimmst du den anderen mit ihren Doppeln Leben.',
  'A target every round. Miss it with all three darts and your score is halved.': 'Jede Runde ein Ziel. Verfehlst du es mit allen drei Darts, werden deine Punkte halbiert.',
  'Score as many points as possible in a fixed number of rounds.': 'So viele Punkte wie möglich in einer festen Zahl von Runden.',
  '9 innings. Inning n: hit number n. Single = 1 run, double = 2, treble = 3.': '9 Innings. Inning n: triff die Zahl n. Single = 1 Run, Double = 2, Triple = 3.',
  'Count up to exactly the target. Match an opponent\'s score and they go back to zero.': 'Zähl genau bis zum Ziel hoch. Triffst du den Punktestand eines Gegners, fällt er auf null zurück.',
  'Start with 27. Three darts at each double: every hit adds the double, no hit subtracts it.': 'Start mit 27. Drei Darts auf jedes Doppel: jeder Treffer zählt dazu, kein Treffer zieht ab.',
  'Work through the doubles and see which ones are your strong and weak ones.': 'Arbeite dich durch die Doppel und finde deine starken und schwachen Felder.',
  'Random finishes from a range you choose – check out within the dart limit.': 'Zufällige Finishes aus einem Bereich deiner Wahl – check innerhalb des Dart-Limits aus.',
  'A fixed number of darts at one target (T20, T19, bull, …) – accuracy and scoring power.': 'Eine feste Zahl Darts auf ein Ziel (T20, T19, Bull, …) – Genauigkeit und Scoring.',
  'Go round the board as fast as you can – fewer darts is better.': 'Einmal ums Board, so schnell es geht – weniger Darts ist besser.',
  'Practise legs of 501 (or 301 …) on your own – averages, first 9, checkout %.': 'Allein Legs auf 501 (oder 301 …) üben – Average, First 9, Checkout-Quote.',
  'Golf': 'Golf', 'Scram': 'Scram', 'Nine Lives': 'Nine Lives', '121 checkout ladder': '121-Checkout-Leiter', 'JDC Challenge': 'JDC Challenge',
  '9 or 18 holes, hole n is number n. Double = 1 stroke, treble = 2, single = 3, miss = 5. Fewest strokes wins.': '9 oder 18 Löcher, Loch n ist die Zahl n. Double = 1 Schlag, Triple = 2, Single = 3, daneben = 5. Die wenigsten Schläge gewinnen.',
  'For two, in two innings: the stopper closes numbers with one hit each, the scorer scores on every number still open. Then roles swap – most points wins.': 'Für zwei, in zwei Durchgängen: Der Stopper schließt Zahlen mit je einem Treffer, der Scorer punktet auf jeder noch offenen Zahl. Dann werden die Rollen getauscht – die meisten Punkte gewinnen.',
  'Around the Clock with lives: miss your number with all three darts and lose a life. First round the board – or last one standing – wins.': 'Around the Clock mit Leben: Verfehlst du deine Zahl mit allen drei Darts, verlierst du ein Leben. Wer zuerst rum ist – oder als Letzter übrig bleibt – gewinnt.',
  'Check out 121 within 9 darts. Done: the next finish is one higher. Missed: back down. How high can you climb?': 'Checke 121 mit höchstens 9 Darts. Geschafft: das nächste Finish ist eins höher. Nicht geschafft: wieder runter. Wie hoch kommst du?',
  'The junior academy test: Shanghai 10–15, one dart at every double (50 each, bull 100), Shanghai 15–20. Maximum 3380.': 'Der Test der Jugend-Akademie: Shanghai 10–15, ein Dart auf jedes Doppel (je 50, Bull 100), Shanghai 15–20. Maximal 3380.',

  // ---- game settings
  'Start score': 'Startpunkte', 'Check-in': 'Check-in', 'Check-out': 'Check-out', 'Straight in': 'Straight In', 'Double in': 'Double In',
  'Master in (D/T)': 'Master In (D/T)', 'Double out': 'Double Out', 'Straight out': 'Straight Out', 'Master out (D/T)': 'Master Out (D/T)',
  'Master out': 'Master Out', 'Legs (first to)': 'Legs (Gewinn-Legs)', 'Sets (first to)': 'Sätze (Gewinn-Sätze)', 'Round limit': 'Rundenlimit',
  'Scoring': 'Wertung', 'Standard (points for you)': 'Standard (Punkte für dich)', 'Cut-throat (points to opponents)': 'Cut-Throat (Punkte für die Gegner)',
  'No score (just close)': 'Ohne Punkte (nur schließen)', 'Numbers': 'Zahlen', 'Tactics: 10–20 + Bull': 'Tactics: 10–20 + Bull',
  'Random: 6 numbers + Bull': 'Zufällig: 6 Zahlen + Bull', 'Order': 'Reihenfolge', 'Random order': 'Zufällig', 'Random': 'Zufällig',
  'Segment to hit': 'Zu treffen', 'Any (S/D/T)': 'Egal (S/D/T)', 'Singles only': 'Nur Singles', 'Doubles only': 'Nur Doubles', 'Trebles only': 'Nur Triples',
  'Double/treble skips ahead': 'Double/Triple überspringt', 'Yes (D = +2, T = +3)': 'Ja (D = +2, T = +3)', 'Finish on bull': 'Mit Bull beenden',
  'Rounds': 'Runden', 'Shanghai wins instantly': 'Shanghai gewinnt sofort', 'No (scores only)': 'Nein (zählt nur Punkte)',
  'Counts': 'Zählt', 'Whole number (S=1, D=2, T=3)': 'Ganze Zahl (S=1, D=2, T=3)', 'Killer hitting own number': 'Killer trifft eigene Zahl',
  'Loses a life': 'Verliert ein Leben', 'Nothing happens': 'Nichts passiert', 'Targets': 'Ziele',
  'Classic: 15 16 D 17 18 T 19 20 Bull': 'Klassisch: 15 16 D 17 18 T 19 20 Bull', 'Bermuda Triangle: 12–20, D, T, 25, Bull': 'Bermuda-Dreieck: 12–20, D, T, 25, Bull',
  'Long: 12 rounds': 'Lang: 12 Runden', 'Tie after 9 innings': 'Unentschieden nach 9 Innings', 'Extra innings': 'Extra-Innings', 'Ends in a tie': 'Endet unentschieden',
  'Bull in any inning': 'Bull in jedem Inning', 'Nothing': 'Nichts', '25 = 1 run, Bull = 2 runs': '25 = 1 Run, Bull = 2 Runs', 'Target': 'Ziel',
  'Include bull at the end': 'Bull am Ende', 'Below zero': 'Unter null', 'Game over': 'Spiel vorbei', 'Keep playing': 'Weiterspielen',
  'Favourites: D20 D16 D8 D10 D12 D18 Bull': 'Favoriten: D20 D16 D8 D10 D12 D18 Bull', 'Include bull': 'Mit Bull', 'Darts per double': 'Darts pro Doppel',
  '3 darts': '3 Darts', '6 darts': '6 Darts', '9 darts': '9 Darts', 'Until hit (max 9)': 'Bis zum Treffer (max. 9)', 'Number of finishes': 'Anzahl Finishes',
  'Darts per finish': 'Darts pro Finish',
  'Teams': 'Teams', 'Off (everyone for themselves)': 'Aus (jeder für sich)', '2 teams': '2 Teams', '3 teams': '3 Teams', '4 teams': '4 Teams',
  'Holes': 'Löcher', '9 (1–9)': '9 (1–9)', '18 (1–18)': '18 (1–18)', 'Which dart counts': 'Welcher Dart zählt',
  'The last one thrown (stop with Next)': 'Der zuletzt geworfene (mit Weiter aufhören)', 'The best of three': 'Der beste von dreien',
  '1–20 + Bull': '1–20 + Bull', '1–20': '1–20', 'Start at': 'Start bei', 'After a miss': 'Nach einem Fehlversuch',
  'Back to the start': 'Zurück zum Start', 'One down (not below the start)': 'Eins runter (nicht unter den Start)', 'Same finish again': 'Gleiches Finish nochmal', '3 (one visit)': '3 (eine Aufnahme)', '6 (two visits)': '6 (zwei Aufnahmen)', '9 (three visits)': '9 (drei Aufnahmen)',

  // ---- engine / game strings (exact)
  'Bust!': 'Überworfen!', 'Bust': 'Überworfen', '180!': '180!', 'SHANGHAI!': 'SHANGHAI!', 'Shanghai!': 'Shanghai!', 'Round limit reached': 'Rundenlimit erreicht', 'Draw': 'Unentschieden',
  'White horse! 9 marks': 'White Horse! 9 Marks', 'Killer – go after the others!': 'Killer – jetzt die anderen!', 'KILLER': 'KILLER',
  'no checkout': 'kein Finish möglich', 'Double or treble in': 'Double oder Triple In', 'Standard': 'Standard', 'Cut-throat': 'Cut-Throat', 'No score': 'Ohne Punkte',
  'double in': 'Double In', 'master in': 'Master In', 'double out': 'Double Out', 'straight out': 'Straight Out', 'master out': 'Master Out',
  'Any double': 'beliebiges Doppel', 'Any treble': 'beliebiges Triple', 'Bull (25/50)': 'Bull (25/50)', '25 (outer bull)': '25 (Single Bull)', 'Bull (50)': 'Bull (50)',
  'game over': 'Spiel vorbei', 'All doubles done': 'Alle Doppel geschafft', 'Checked out – session complete': 'Ausgecheckt – Training beendet',
  'Checked out!': 'Ausgecheckt!', 'Not this time': 'Diesmal nicht', 'Done': 'Fertig',
  'Hole in one!': 'Hole in One!', 'All closed – roles swap': 'Alles zu – Rollentausch', 'All closed': 'Alles zu', 'Stopper': 'Stopper', 'Scorer': 'Scorer',
  'Last one standing': 'Als Letzter übrig', 'Shanghai! +100': 'Shanghai! +100',
  'Team {n}': 'Team {n}',
  'Computer opponents': 'Computer-Gegner', 'Beginner': 'Anfänger', 'Casual': 'Gelegenheitsspieler', 'Club': 'Verein', 'League': 'Liga',
  'Pro': 'Profi', 'World class': 'Weltklasse',
  'Beginner Bot': 'Anfänger-Bot', 'Casual Bot': 'Gelegenheits-Bot', 'Club Bot': 'Vereins-Bot', 'League Bot': 'Liga-Bot', 'Pro Bot': 'Profi-Bot', 'World class Bot': 'Weltklasse-Bot', '{name} is throwing': '{name} wirft gerade', '{name} is throwing …': '{name} wirft …', 'Players are dealt into teams in list order and throw in that order – use ↑ ↓ to change teams.': 'Die Spieler werden der Liste nach auf die Teams verteilt und werfen in dieser Reihenfolge – mit ↑ ↓ wechselst du die Teams.',
  'per hole': 'pro Loch', 'hole in one': 'Hole in One', 'as scorer': 'als Scorer', 'best finish': 'bestes Finish', 'doubles': 'Doppel',
  'Strokes': 'Schläge', 'Finish': 'Finish', 'Best round': 'Beste Runde', 'Strokes per hole': 'Schläge pro Loch', 'Holes in one': 'Holes in One',
  'Points per visit as scorer': 'Punkte pro Aufnahme als Scorer', 'Darts per number as stopper': 'Darts pro Zahl als Stopper', 'Points': 'Punkte',
  'Lives lost per game': 'Verlorene Leben pro Spiel', 'Highest finish': 'Höchstes Finish', 'Doubles hit %': 'Doppel-Quote %', 'Shanghais': 'Shanghais',
  // ---- personal trainer
  'Trainer': 'Trainer', 'No data yet': 'Noch keine Daten', 'focus': 'Schwerpunkt', 'few darts': 'wenige Darts', 'Your level': 'Dein Niveau',
  'Measured from every dart with a known target – skill checks, trainings and games – on the same scale as the computer opponents. The bar shows where your level is with 95 % certainty; newer darts count more. It narrows the more you throw.': 'Gemessen an jedem Dart mit bekanntem Ziel – Leistungstests, Trainings und Spiele – auf derselben Skala wie die Computer-Gegner. Der Balken zeigt, wo dein Niveau mit 95 % Sicherheit liegt; neuere Darts zählen mehr. Je mehr du wirfst, desto schmaler wird er.',
  'Not measured yet. Start with the skill check above – about ten minutes.': 'Noch nicht gemessen. Fang oben mit dem Leistungstest an – etwa zehn Minuten.',
  'Next drill': 'Nächste Übung', 'Start': 'Starten', 'Level (as average)': 'Niveau (als Schnitt)', '95 % range, top': '95-%-Bereich oben', '95 % range, bottom': '95-%-Bereich unten',
  'Your level over time': 'Dein Niveau im Verlauf', 'The chart starts after two weeks of training.': 'Die Kurve beginnt nach zwei Wochen Training.',
  'Too early to tell. The trainer compares your first four weeks with your latest four – it needs eight weeks of darts.': 'Noch zu früh. Der Trainer vergleicht deine ersten vier Wochen mit den letzten vier – dafür braucht er acht Wochen Darts.',
  'Progress': 'Fortschritt', 'Skill checks': 'Leistungstests', 'Trainer settings': 'Trainer-Einstellungen', 'Minutes per drill': 'Minuten pro Übung', 'Focus': 'Schwerpunkt', 'Goal': 'Ziel',
  'Back to the trainer': 'Zurück zum Trainer',
  'First a skill check, so the trainer knows where you stand.': 'Zuerst ein Leistungstest, damit der Trainer weiß, wo du stehst.',
  'Not enough darts yet for a reliable level – a skill check gives the trainer the basics.': 'Noch zu wenige Darts für ein sicheres Niveau – ein Leistungstest gibt dem Trainer die Grundlage.',
  'Hitting what you aim at comes first – the basics.': 'Zuerst treffen, worauf du zielst – die Grundlagen.',
  'Beginner level': 'Anfängerniveau', 'Casual level': 'Gelegenheitsniveau', 'Club level': 'Vereinsniveau', 'League level': 'Liganiveau', 'Pro level': 'Profiniveau', 'World class': 'Weltklasse',
  'Scoring power': 'Scoring', 'Doubles': 'Doppel', 'Finishing': 'Finishen', 'Finishes': 'Finishes', 'Basics': 'Grundlagen', 'Skill check': 'Leistungstest',
  '≈ {v} average': '≈ {v} Schnitt', '≈ {v} % on doubles': '≈ {v} % auf Doppel', '{n} darts, last {d} days': '{n} Darts, letzte {d} Tage',
  '≈ {avg} 3-dart average': '≈ {avg} 3-Dart-Schnitt', '95 %: {lo}–{hi}': '95 %: {lo}–{hi}',
  'You have improved: {d} points of average since your first four weeks – more than normal ups and downs.': 'Du hast dich verbessert: {d} Punkte Schnitt seit deinen ersten vier Wochen – mehr als normale Schwankung.',
  'Your level is {d} points below your first four weeks – more than normal ups and downs.': 'Dein Niveau liegt {d} Punkte unter deinen ersten vier Wochen – mehr als normale Schwankung.',
  'No change beyond normal ups and downs yet ({d} points against your first four weeks).': 'Noch keine Veränderung über die normale Schwankung hinaus ({d} Punkte gegenüber deinen ersten vier Wochen).',
  'Goal: {level}': 'Ziel: {level}', 'The trainer asks for a new skill check every {n} days.': 'Der Trainer fragt alle {n} Tage nach einem neuen Leistungstest.',
  '{n} minutes': '{n} Minuten', 'Saved on the box for {name}.': 'Auf der Box für {name} gespeichert.',
  'Goal reached: {v} (goal {g}).': 'Ziel erreicht: {v} (Ziel {g}).', 'Goal {g} – this time {v}. It is set just above your level: keep at it.': 'Ziel {g} – diesmal {v}. Es liegt knapp über deinem Niveau: dranbleiben.',
  'Result: {v}. That is your benchmark for next time.': 'Ergebnis: {v}. Das ist deine Messlatte fürs nächste Mal.',
  'Your level: {level} (≈ {avg} 3-dart average).': 'Dein Niveau: {level} (≈ {avg} 3-Dart-Schnitt).', 'Next: {drill}': 'Als Nächstes: {drill}',
  'Points per visit: {v} or more': 'Punkte pro Aufnahme: {v} oder mehr', '3-dart average: {v} or more': '3-Dart-Schnitt: {v} oder mehr', 'Hit rate: {v} % or more': 'Trefferquote: {v} % oder mehr',
  'Score: {v} or more': 'Punkte: {v} oder mehr', 'Round the doubles in {v} darts or fewer': 'Einmal um die Doppel in höchstens {v} Darts', 'Round the clock in {v} darts or fewer': 'Einmal rund ums Board in höchstens {v} Darts',
  'Highest finish: {v} or more': 'Höchstes Finish: {v} oder mehr', 'Success rate: {v} % or more': 'Erfolgsquote: {v} % oder mehr',
  'Climb as high as you can – this sets your benchmark': 'Klettere so hoch du kannst – das setzt deine Messlatte',
  'Check out as many as you can – this sets your benchmark': 'Checke so viele wie möglich – das setzt deine Messlatte',
  'Your last skill check is more than {n} days old – time for a new one.': 'Dein letzter Leistungstest ist älter als {n} Tage – Zeit für einen neuen.',
  'Your chosen focus: {area}.': 'Dein gewählter Schwerpunkt: {area}.',
  'Your doubles ({d}) are behind your scoring ({s}) – that is where the points are.': 'Deine Doppel ({d}) liegen hinter deinem Scoring ({s}) – dort liegen die Punkte.',
  'Your scoring ({s}) is behind your doubles ({d}).': 'Dein Scoring ({s}) liegt hinter deinen Doppeln ({d}).',
  'Scoring and doubles are level – keep both going. {area} is up next.': 'Scoring und Doppel sind gleich auf – beides weiter trainieren. Als Nächstes: {area}.',
  "The trainer's level test, always the same: 10 visits at T20, three darts at eight doubles, six one-visit finishes. About 70 darts.": 'Der Leistungstest des Trainers, immer gleich: 10 Aufnahmen auf T20, drei Darts auf acht Doppel, sechs Finishes mit einer Aufnahme. Etwa 70 Darts.',
  'Points per visit at T20': 'Punkte pro Aufnahme auf T20', 'Checked out!': 'Gecheckt!',
};
