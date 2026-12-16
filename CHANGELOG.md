# Changelog

All notable changes. The section of a version is used as its GitHub release notes
(and is what the box shows before you update), so write it for players, not developers.

Format: `## vX.Y.Z – YYYY-MM-DD`, newest first.

## v1.16.0 – 2026-12-16

A precision trainer, and statistics you can tap.

- **Precision drills** (new training mode, and in the trainer): aim at a target – T20, T19, D16, the bull, or a new random treble, double or bed every visit, called out by the caller – and the board measures how many millimetres every dart lands from the spot: 10 points within 5 mm, one less for every further 5 mm. Afterwards a zoomed target shows your **grouping**: how far off you are on average, how tight your darts group, where they drift (*5 mm too far out and 3 mm clockwise*) and which level that spread equals. The measured distances feed your trainer level directly. Typed darts count by their bed, so it works without the board too.
- **All drills** in the trainer: next to the suggested drill, every drill is listed with settings and a goal for your level – start any of them yourself. New in the trainer's rotation: five precision drills (while the board is on) and the JDC Challenge.

- **Hit map** on the statistics page and after every game, with four views: *Beds* colours every bed by how often it was hit, *Numbers* the whole numbers, *Positions* shows one dot per dart, *Aim* where you score most for your spread. Tap a bed or a number for its darts, share and rank, and the split of the number into single, double and treble.
- After a game, switch the hit map between the whole game and each player.
- **Filter the statistics** by period (7 days, 30 days, a year, all time) and by games or training. Personal bests always count all time.

## v1.15.1 – 2026-12-15

- Fixed: a phone or laptop that started a game lost its game sounds and caller for the rest of the match after the browser was closed and opened again, or after the box restarted mid-game. The box now recognises the device, not the browser tab.
- When a browser keeps a freshly opened page silent until it is tapped, the playroom says so ("Tap the screen to hear the game") instead of staying quiet.

## v1.15.0 – 2026-12-15

The game now runs on the box – and your results go into a spreadsheet.

- **The box runs the game:** the score, the board, the computer opponents and saving the result now happen on the box itself, not in a browser tab. Every screen – the box's monitor, phones, laptops – shows the same game and can enter darts, correct or undo. A phone that goes to sleep, a closed tab or two phones at once no longer stop a game, and darts count even when no screen is open. A game survives a reboot or an update. The remote keypad is now simply the game page on your phone.
- **Sounds where you want them:** new setting ⚙ Settings → Sound → *Game sounds on this screen*. *Automatic* plays a game's sounds and caller on the box's screen, and on a phone only when it started the game and the box's screen is off – a room full of phones stays quiet. *Always* and *Never* set it per device. Celebrations still show on every screen.
- **Download as a spreadsheet:** on the statistics page, *Games of …* or *All games* downloads a CSV file for Excel, Numbers or LibreOffice – one row per player and game with date, result, place, legs, average, first 9, checkout %, highest checkout, best leg, 180s and more. Tournaments download their matches and final places. German files use `;` and decimal commas, so German Excel opens them in columns straight away.
- Fixed: the first board dart right after starting a game (or a rematch) was sometimes not counted.
- The update installs Node.js for the game service. Without it, the screen that starts a game runs it as before.

## v1.14.0 – 2026-12-15

Tournaments, and a screen that keeps the room up to date.

- **Tournaments** (🏆 *Tournament* on the *Play* page): knockout, round robin, or groups followed by a knockout – for 3 to 32 players, computer opponents included. Pick the game and its settings, put the players in seed order (or *Draw lots*) and start. The tournament page shows the next match, the group tables and the bracket; *Play* starts a match, and its results screen offers *Play next match*. The top seeds get a bye when the numbers don't fit, group winners meet runners-up of another group, and two computer opponents can be played out at once. Optional bull-off before every match.
- Results come from the saved games, like the league: undo a match or delete it in the statistics and the tournament follows. A drawn knockout match is played again; tournament games don't count for the league.
- **Idle screen:** when nobody plays for a few minutes, the box's screen shows the clock, a running tournament, the latest results, the league table, the house records and who threw today. A tap or a dart in the board brings the playroom back. On by default after 3 minutes on the box's own screen, off on phones – ⚙ Settings → Visuals.
- Finished games now also save the legs and sets won, so results read *3–1*.
- A results reset in the hub also deletes the tournaments.

## v1.13.0 – 2026-12-15

Better X01 hints, a fair start for mixed levels, and your personal bests.

- **Set-up shots:** when the darts left in a visit can't finish, the X01 hint now shows where to aim for a good finish next time instead of "no checkout" – e.g. 61 with one dart: *25 → 36*, 111 with two: *T20 · 11 → 40*. It avoids busts and bogey numbers and allows for a treble landing in its single. The board view highlights the shot, and the computer opponents play it too.
- **Bull-off (optional):** switch on *Bull-off* in the setup of any match game. Before the first leg everyone throws one dart at the bull – the closest starts. With the board the exact distance decides; a tie throws again. Pull the dart or press *Next* after each throw. The darts don't count anywhere else.
- **Handicap – fair start (optional):** switch on *Handicap* in the X01 setup and weaker players start lower, in proportion to their 3-dart averages as the trainer measures them (bots by their level). The strongest player keeps the full start, and every start score can be changed in the player list. Not for team or league games; a shortened start never counts as a best leg.
- **Personal bests:** highest visit, highest checkout, best 501 leg, best match average, best Cricket MPR, Bob's 27, fastest Around the Clock, JDC, 121 ladder, skill check and Count Up – listed with their date on the statistics page. Beat your highest visit, checkout or best leg and the playroom celebrates on the spot; the results screen lists every new best of the game against the old one.
- **Today and your streak** (Trainer): darts thrown today against an optional daily goal, and how many days in a row you have thrown.

## v1.12.0 – 2026-12-15

A box that looks after its board – and tells you where to aim.

- **Darts appear at once:** the playroom now listens to the board manager's live event stream instead of asking several times a second. If the stream isn't available, it falls back to asking as before.
- **Stuck takeout fixed by itself:** when the board hangs in *takeout* on an empty board for 10 seconds and counts no darts, the box resets it – up to three times in a row.
- **"The board keeps seeing a hand":** some boards (Board Manager 2.1, e.g. after switching on a light ring) report a hand for minutes and detect nothing. After a minute of a hand that doesn't move, the board chip turns red and the board panel offers **Restart detection**. On an empty board with no game open, the box restarts the detection once by itself.
- **Camera warning:** a camera that delivers no picture for 15 seconds while the board detects shows up in the chip and the panel.
- **Calibrate when it's time:** when more than a fifth of the last 100 detected darts had to be corrected by hand, the panel suggests calibrating. Calibrating starts the count over.
- The board panel lists what the box fixed by itself. Set `BOARD_AUTO_FIX=0` to get warnings only.
- **Where to aim** (Trainer): a heat map of the board for your own spread – how many points a dart aimed at each spot scores on average, with the best spot marked. Tight groupings belong on T20; with a wider spread T19 or the area left of the bull score more, because the misses still land on big numbers. The card shows what the best spot is worth against T20 and only suggests a change when it gains you a point per visit or more.

## v1.11.1 – 2026-12-14

Clearer trainer drills.

- **Briefing before every drill:** when a trainer drill starts – and at each of the three parts of the skill check – a short card says what to do, what to aim at and how the trainer counts it, with the drill's goal. The **?** next to *End* shows it again.
- **Skill check, part 1:** the hint now says *Aim at T20*. Do aim at the treble 20 there, even when you would usually switch – the trainer measures how close your darts land to it.

## v1.11.0 – 2026-12-14

A personal trainer for every player.

- **Trainer** in the playroom menu: pick a player and see your level – *Beginner* to *World class* on the same scale as the computer opponents, with the 3-dart average it equals – measured separately for scoring and doubles.
- **Skill check:** a new ten-minute test that is always the same (10 visits at T20, three darts at eight doubles, six one-visit finishes), so results stay comparable. The trainer asks for one every three weeks.
- **Objective and stable:** the level uses every dart with a known target from the skill check, the trainings and your X01 games, newer darts counting more. It shows a 95 % range that narrows the more you throw, and *improved* only appears when the change is bigger than normal ups and downs.
- **One drill at a time:** the trainer picks the next drill for your weaker side, with settings for your level and a goal just above it. After each drill: goal reached or not, and *Next drill*.
- **Your settings on the box:** minutes per drill, focus and a goal level with a progress bar, per player.
- The hub's results reset now also clears the trainer's progress.

## v1.10.0 – 2026-12-14

League games for three or more.

- **Every game can be a league game** now – X01, Cricket, Killer, Shanghai, Count Up and all the others, with two or more players or teams (people only). Switch on *League game* in the setup.
- **How a game with more players counts:** as a duel between every two of them by finishing place, divided by the number of opponents, so it weighs as much as a single. 1 v 1 and 2 v 2 count exactly as before.
- **Play on for place 2:** when the winner is through, the others' places are still open. Play on and the last leg goes on without the players who already have a place until the next one is through – and so on, or stop any time with *End*. In a match over several legs everyone plays every leg; places go by legs won, and playing on only settles players level on legs. Places that were not played out don't count against each other: the winner just beats everyone.
- Places decided by the round limit or by being knocked out (Killer, Nine Lives) count as they are; equal scores share a place.

## v1.9.0 – 2026-12-07

Start over with a clean box.

- **Reset** (hub → System): delete *results and statistics* (all recorded games and training sessions, the league tables, a running game), *players*, the *data-usage counter* – each on its own or all together. Type `RESET` to confirm.
- **Undo:** before anything is deleted the box saves a backup, and *Undo* puts players and results back. Each undo goes one reset further back.
- **Complete wipe:** tick *Backups too* to also delete the update and reset backups – they hold copies of names and results. Use it before giving the box away; there is no undo then.
- Over SSH: `sudo dartbox-ctl reset` (options `--keep-players`, `--traffic`, `--backups`, `--all`, `--yes`) and `sudo dartbox-ctl reset-undo`.
- WiFi, network and box settings are never touched by a reset.

## v1.8.0 – 2026-12-07

A display next to the board, even without WiFi.

- **Display on the cable port:** new option in the hub's *Network* tab – *Share the box's WiFi internet over the cable port*. Plug a display (or any device without WiFi) into the box's network port and set it to automatic addresses (DHCP). It gets its address from the box, opens the hub at `http://10.43.0.1/` – and from there the playroom, the board manager and Autodarts, which reaches the internet through the box.
- The Network tab shows the shared port and the devices plugged into it with their addresses.
- While sharing is on, the box goes online over WiFi only; the cable port belongs to the display. *Forget all WiFi* (also power button 5× and the USB reset stick) switches sharing off again.
- Fixed: the setup hotspot's "every address leads to the box" rule now only applies while the hotspot runs.

## v1.7.0 – 2026-12-05

Dartbox on your phone's home screen.

- **Hub and playroom as icons on the home screen:** on Android (Chrome: ⋮ → *Add to Home screen*) and iPhone/iPad (Safari: Share → *Add to Home Screen*). Both have their own icon – the hub dark, the playroom blue – and their own name. On an iPhone they open full screen like an app.
- Phones get a short hint with the steps on the hub's start page and the playroom's game list; ✕ hides it for good.

## v1.6.0 – 2026-12-05

More control over the box's network.

- **Data used by the box:** the hub's new *Network* tab shows how much the box itself downloaded and uploaded – today, yesterday, this month and over the last 30 days, the current rate, and a chart per day or per hour.
- **Connection details:** address, gateway, DNS and MAC for cable and WiFi, plus the WiFi signal in dBm with a rating, band, channel and speed, and the cable's link speed. Handy for finding a weak WiFi spot.
- **Fixed IP address:** for every saved connection choose automatic (DHCP) or a fixed address, your own DNS servers and IPv6 on or off. *Use current address* fills in the address the box has right now. Changing the connection in use has to be confirmed within 2 minutes – if the box can't be reached with the new settings, the old ones come back by themselves.
- **WiFi off while a cable is connected** (option): keeps the box off your WiFi when it has a cable, and switches WiFi back on when the cable is unplugged.
- *Forget all WiFi* (also power button 5× and the USB reset stick) now also sets the cable connection back to automatic addresses.
- Installing by hand: clearer instructions (empty root password = sudo, install `curl` first, one path for each case), and the installer now always sets up SSH.

## v1.5.0 – 2026-12-03

An office league for the dartboard.

- **League table with Elo ratings** (🏅 *League* in the playroom menu): X01 and Cricket games marked as *League game* – singles or doubles – move the players' ratings. Beating a stronger side earns more than beating a weaker one. Everyone starts at 1000; new players are marked *new* for their first five games.
- **Fair teams from the table:** tap who is at the board. With four players the league sets **1st & 4th against 2nd & 3rd**, shows the win chance and what everyone can win or lose, and opens the game ready to play. With more than four, whoever played least today plays next.
- **More than a table:** form and winning streaks, a rating chart for the season, best duos, head-to-head rivalries, and a monthly view with *Player of the month*, best average, most 180s, highest checkout and more.
- **Seasons:** *Start a new season* resets the ranking. Old seasons and their champions stay viewable, and all games stay in the statistics.
- After a league game, the results show each player's rating change and new place.
- Installer image: it no longer stops at the network setup with "Invalid passphrase" when no cable is plugged in, and WiFi can be set when building the image (`--wifi-ssid`, `--wifi-password`).

## v1.4.1 – 2026-12-02

Play against the computer.

- **Computer opponents in the playroom:** add a bot next to the players – from *Beginner* (average about 28) through *Casual*, *Club*, *League* and *Pro* to *World class* (about 106). A bot throws by itself when it is its turn, about one dart a second, and goes for the right targets: checkout routes in X01, open numbers in Cricket, the next number in Around the Clock and so on. It misses as much as its level does, so its averages, doubles and checkouts feel real.
- Bots play every game and training, also as team mates. Their darts show on the board where they landed, and games against bots count in your statistics.
- While a bot throws, darts from the board, the keypad or a phone are ignored, so nothing is counted for the wrong player. *Undo* still works and gives you a few seconds to go back into your own visit.

## v1.4.0 – 2026-12-02

Install a Dartbox without typing a single command – plus team play, new games and a hit map that shows where your darts really landed.

- **Ready-made installer image:** every release now includes `dartbox-<version>-amd64.iso`. Write it to a USB stick, boot the PC from it and choose *Install Dartbox*: Debian and Dartbox install themselves (the first internal disk is erased), and the first start finishes the setup on its own. The box then updates itself as usual. Autodarts still has to be signed in once, as before.
- The start password of the image (`darts` / `dartbox`) must be changed at the first login.
- **Teams in X01 and Cricket:** choose 2, 3 or 4 teams. Players are dealt into teams in the order of the line-up and team mates take turns visit by visit. The scoreboard shows who is up next, and averages, checkouts and statistics still count for each player.
- **New games:** *Golf* (9 or 18 holes, fewest strokes wins), *Scram* (for two: one closes numbers, the other scores, then swap) and *Nine Lives* (Around the Clock with lives – miss your number three times in a visit and lose one).
- **New training:** the *121 checkout ladder* (every finish makes the next one a point higher – how high can you climb?) and the *JDC Challenge* (Shanghai 10–15, every double, Shanghai 15–20, up to 3380 points).
- **See where your darts really land:** the statistics show one dot per dart at the spot the board saw, so your grouping becomes visible – and with enough darts it turns into a heat map. Darts typed in by hand sit at a random spot in the field they hit. The board during a game shows the darts of a visit where they are, and the results mark the last dart thrown.

## v1.3.4 – 2026-11-26

Fairer results and safer WiFi and updates.

- **Equal scores at the round limit are now a draw.** Before, the player who threw first won (for example Baseball without extra innings at 0:0). Now the game ends as *Draw* with no winner in the results or statistics. In a match of several legs, a drawn leg counts for nobody and the next leg starts.
- **No more lost darts when the board hiccups.** A single failed check of the board during a visit could make the playroom ignore darts already thrown. They now count as soon as the board answers again.
- **Entering a wrong WiFi password no longer deletes the saved network.** The new login is tested first and only replaces the old one if it works. A network can also no longer overwrite the box's other connections (such as the cable connection) just by having the same name.
- **Rolling back after a failed update goes to the right version.** Before, the Roll back button could offer the version that had just failed.

## v1.3.3 – 2026-11-26

The board is used automatically on every device.

- **Automatic detection is now on by default everywhere**, not only on the box's own screen. Open the playroom on a phone or PC and the darts from the board are picked up right away – no need to switch it on first. If a game is already running on another screen, you can still take it over or join as remote keypad. Devices where you switched it off (or on) yourself keep their choice.

## v1.3.2 – 2026-11-26

- **Readable text and symbols on every screen:** Dartbox now ships its own font and icons, so the hub and playroom look the same on small kiosk devices (e.g. Siemens iE250), PCs and phones – no more odd lettering or missing symbols.

## v1.3.1 – 2026-11-25

Cleaner charts and an easier caller setup.

- **Statistics and results charts redrawn:** real axes with round numbers, dates under the trend, no more stretched text or squashed dots, and a scale that no longer turns a small change into a cliff.
- **Tap or hover a chart** to read the exact value of every player at that point; *Show values* lists them as a table.
- Player colours are now a colour-blind-checked set.
- **Choosing the caller voice is simpler:** one *Caller* switch and one *Voice* list – the box's natural voices first, then the device's own voices – with an explanation of what you picked and a **▶ Listen** button that plays a sample (also while the caller is off). The old "Natural voice" switch is gone; your choice carries over.
- **More voices:** list extra Piper voices in `CALLER_VOICES_EXTRA` (`/etc/dartbox/dartbox.conf`, suggestions included) and re-run the installer – they show up in the list on every device.

## v1.3.0 – 2026-11-25

Board trouble? Fix it without leaving the game.

- **Board panel in the playroom:** tap the board chip (top right) to see what the Autodarts board is doing – live camera picture, detection running or stopped, calibration per camera, darts currently in the board.
- **One-tap fixes:** *Reset* (stuck takeout, wrongly detected darts), *Calibrate*, *Start/Stop detection* and *Restart cameras* right from the playroom – on the box's screen or your phone. No more detour via the hub and the board manager.
- **Warnings on the chip:** the chip turns red when the board is not calibrated or hangs in takeout for more than 20 seconds ("Takeout stuck? Tap").
- Switching automatic detection on/off for a device moved into the same panel.

## v1.2.0 – 2026-11-25

Jetzt auch auf Deutsch – and a caller with some energy.

- **German version:** the playroom (all games, training, statistics, settings) and the hub are available in German. Language follows the browser, can be set for the whole box (`LANGUAGE=de`) or per device in ⚙ Settings.
- **Natural caller voice:** the box now speaks with a neural voice (Piper TTS, runs offline) instead of the robotic system voice – German "Thorsten" with an excited style for 180s and checkouts, British "Alan" in English. Big moments get a louder, slightly faster delivery with a touch of arena reverb, plus a bit of praise ("Great darts!", "Klasse Darts!").
- **Caller in German:** "Hundertachtzig!", "Anna, du brauchst 32.", "Überworfen!", "gewinnt das Leg!"
- **Sound on the TV:** the installer adds PipeWire so the kiosk browser plays sound through HDMI/DisplayPort.
- New installer option `--no-voice` to skip the voice download (~170 MB).

## v1.1.0 – 2026-11-25

Looks and sounds like a real darts night – and every bit of it can be switched off.

- **Live dartboard** next to the scoreboard: your darts appear where they landed, and the board shows what to aim for (checkout route, open cricket numbers, the current training target).
- **Celebrations:** 180s, ton-plus scores, checkouts, Shanghai, white horse, killers and wins get a big on-screen moment – confetti included. Busts shake.
- **Sounds:** dart hits, target hits, bust, 180 fanfare, checkout and win jingles – made in the browser, no sound files.
- **Caller (optional):** scores, "you require 32", "game shot and the leg" in an English voice.
- **Animated scores:** the remaining score counts down instead of jumping.
- **After every game:** a chart of how the leg went and a hit map per player.
- **Statistics:** "Where your darts land" – your all-time hit map.
- **⚙ Settings page** in the playroom: sounds, volume, caller, voice, celebrations, confetti, animations, dartboard view and targets – saved per device, so the box's screen and your phone can differ.
- **Installer:** keeps the box's network name on updates (choose one with `--hostname`), installs a voice for the caller.

## v1.0.0 – 2026-11-24

First public release.

- **Headless or with a screen** – the same box works with and without a monitor; with a monitor it shows a fullscreen browser (kiosk).
- **WiFi setup hotspot** – no known WiFi? The box opens the `Dartbox-xxxx` hotspot with a setup page that opens by itself on your phone.
- **Reset without a keyboard** – press the power button 3× (setup mode) or 5× (forget all WiFi), or use a USB stick.
- **Hub** at `http://dartbox.local/` – Autodarts, board manager and local playroom in one place; switch what the screen shows from your phone.
- **Local playroom** – X01, Cricket, Around the Clock, Shanghai, Killer, Halve-It, Count Up, Baseball, Gotcha and six training modes, without the Autodarts cloud. Darts come in automatically from the Autodarts board, or via touch keypad / phone.
- **Statistics** per player – averages, checkout %, doubles heat map, training trends.
- **Online updates** – new releases show up in the hub with their release notes; update with one click, automatic rollback if the self-test fails.
- **One installer** – also installs the Autodarts board client.
