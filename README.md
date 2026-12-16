# 🎯 Dartbox

**Turn a small PC (e.g. a Dell Wyse thin client) into a plug-and-play box for your [Autodarts](https://autodarts.io) board – with or without a screen, online or completely offline.**

[![CI](https://github.com/ChrisRich3105/dartbox/actions/workflows/ci.yml/badge.svg)](https://github.com/ChrisRich3105/dartbox/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/ChrisRich3105/dartbox)](https://github.com/ChrisRich3105/dartbox/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Buy me a coffee](https://img.shields.io/badge/☕-Buy%20me%20a%20coffee-ffdd00)](https://www.buymeacoffee.com/chrisrich3105)

- Plug in a monitor → it shows Autodarts (or the offline playroom) fullscreen.
- No monitor → it runs headless; you use your phone.
- No known WiFi → it opens its own hotspot with a setup page.
- No internet / no Autodarts subscription needed for the built-in **local playroom** with 9 games, 6 training modes and statistics.
- Updates itself from GitHub releases – with release notes, one-click update and automatic rollback.
- English and **German** (Deutsch) – UI and caller. 🇩🇪 [Kurzanleitung auf Deutsch](README.de.md)

> Dartbox is a community project and **not affiliated with Autodarts**. It installs the official Autodarts board client and uses its local interface.

---

## Contents

- [What you get](#what-you-get)
- [Ways to use it](#ways-to-use-it)
- [Hardware](#hardware)
- [Installation](#installation)
- [First start](#first-start)
- [Using Dartbox](#using-dartbox)
- [Getting back into setup mode (reset)](#getting-back-into-setup-mode-reset)
- [Updates and rollback](#updates-and-rollback)
- [Configuration](#configuration)
- [Troubleshooting](#troubleshooting)
- [For developers](#for-developers)
- [Support the project](#support-the-project)

---

## What you get

| | |
|---|---|
| **Hub** – `http://dartbox.local/` | One page for everything: open Autodarts, the board manager or the local playroom, control what the box's screen shows from your phone, WiFi setup, updates. |
| **Local playroom** – `http://dartbox.local:8081/` | X01, Cricket (both also in teams), Around the Clock, Shanghai, Killer, Halve-It, Count Up, Baseball, Gotcha, Golf, Scram, Nine Lives + training (Bob's 27, doubles, checkouts, target practice, …) with per-player statistics, a personal trainer for every player, an Elo league table and tournaments. Works offline. |
| **WiFi setup hotspot** | No known network? The box opens `Dartbox-xxxx`; your phone shows the setup page automatically. |
| **Kiosk mode** | With a monitor: fullscreen browser, no desktop, a 🎯 button to get back to the hub. |
| **Reset without keyboard** | Power button 3× = setup mode, 5× = forget all WiFi, or a USB stick. |
| **Online updates** | New GitHub release → shown in the hub with its notes → update with one click → self-test → automatic rollback if anything fails. |

## Ways to use it

### With a screen or headless

| | **With a screen** (TV/monitor on HDMI/DP) | **Headless** (no screen) |
|---|---|---|
| After boot | Fullscreen browser opens the start page (Autodarts by default) | Nothing to see – the box just works |
| You control it with | Touchscreen, mouse/keyboard – or your phone | Your phone / PC: `http://dartbox.local/` |
| WiFi setup | On screen (hub → WiFi) or via the hotspot | Via the `Dartbox-xxxx` hotspot |
| Back to the hub | 🎯 button bottom-left on every page | – |

You don't have to decide: the box checks for a connected monitor and starts the kiosk as soon as one is plugged in.

### Online with Autodarts or local playroom

| | **Autodarts online** (play.autodarts.io) | **Local playroom** (on the box) |
|---|---|---|
| Needs | Internet + Autodarts account (and their plans) | Nothing – works offline, no account |
| Games | Everything Autodarts offers, online matches, lobbies | 9 local games + 6 training modes, 1–8 players at the board |
| Dart detection | Autodarts board client | The same board client, read locally (`:3180`) |
| Input without cameras | – | Touch keypad on screen or your phone as remote keypad |
| Statistics | In your Autodarts account | On the box, per player |

Switch between them any time from the hub. To make the playroom the start page of the screen, set `KIOSK_START=playroom` (see [Configuration](#configuration)).

## Hardware

- **PC:** any x86-64 mini PC; tested target is the **Dell Wyse 5070** (Pentium/Celeron J5005, 4–8 GB). A Wyse 3040 is too weak for three cameras plus a browser.
- **Cameras:** as required by Autodarts (usually 3 USB cameras). Use different USB controllers / a powered hub.
- **WiFi or Ethernet.** Ethernet is the most robust; WiFi works with the hotspot setup.
- **Optional:** monitor/TV, touchscreen, USB keyboard.

## Installation

### Quickest: the installer image

Every [release](https://github.com/ChrisRich3105/dartbox/releases/latest) has a ready-made installer image, `dartbox-<version>-amd64.iso` – the official Debian installer with Dartbox built in. No command line needed for installing:

1. Write the ISO to a USB stick (e.g. with [balenaEtcher](https://etcher.balena.io/)).
2. Plug in the **network cable** (the router end too), boot the PC from the stick (**F12** on the Wyse) and choose **Install Dartbox**. No cable possible? Build your own image with `--wifi-ssid` / `--wifi-password` (below).
3. ⚠️ **This erases the first internal disk** (never the stick). The PC installs by itself and **powers off** after a few minutes – remove the stick and switch it on again.
4. The first start finishes the setup on its own (about 10–20 minutes, needs internet) and reboots into Dartbox. Then continue with [3. Connect Autodarts](#3-connect-autodarts-one-time-needs-you).

The box has the user `darts` with the start password `dartbox` (you must choose a new one at the first login) and no root login. Updates come from the hub as usual.

<details><summary>Build your own image (other user, language, time zone, …)</summary>

```bash
sudo apt install xorriso cpio curl openssl
bash image/build-iso.sh --user darts --password secret --keymap us --timezone Europe/London
```

No network cable at the box? Add `--wifi-ssid "My WiFi" --wifi-password "…"`: the installer then uses that WiFi when no cable has a link, and the finished box keeps it (the password is stored readable on the image – don't pass such an image on).

`bash image/build-iso.sh --help` lists all options (hostname, locale, automatic start after a timeout, …). It downloads the current Debian netinst ISO, checks its checksum and adds the unattended install and the Dartbox files of your checkout.
</details>

Prefer to install Debian yourself? Follow the manual steps below.

### 1. Install Debian

Install **Debian 12 or 13 (amd64 "netinst")**: [debian.org/download](https://www.debian.org/download). Boot the PC from the USB stick (**F12** at the Dell logo on the Wyse) and choose *Install* (the text installer). Most screens can keep their default; these matter:

| Installer screen | Choose |
|---|---|
| *Root password* | **Leave it empty** (press Enter twice). Your own user then gets `sudo` rights, which makes every later step simpler. If you do set one, use path B in step 2. |
| *Full name / username / password* | Your user, e.g. `darts`, and a password you remember. |
| *Configure the network* | Plug in the cable if you can. WiFi set up here is taken over by Dartbox. |
| *Software selection* | **Untick** *Debian desktop environment* and *GNOME*. **Tick** *SSH server* and *standard system utilities*. |

Forgot *SSH server*? No problem: Dartbox installs it in step 2. Until then, work directly on the box (keyboard and monitor).

### 2. Install Dartbox

Log in on the box as your user (or from another computer: `ssh darts@<ip-of-the-box>`; `hostname -I` on the box shows its IP). A minimal Debian has no `curl` yet, so install that first.

**Not sure which path?** Type `sudo true`. Asks for your password and returns without an error → path A. Says *not in the sudoers file* → path B.

**A – your user has sudo** (root password left empty):

```bash
sudo apt install -y curl
curl -fsSL https://raw.githubusercontent.com/ChrisRich3105/dartbox/main/get.sh | sudo bash
```

**B – Debian with a root password:** become root with `su -` (it asks for the **root** password), install as root and name your user with `--user`:

```bash
su -
apt install -y curl
curl -fsSL https://raw.githubusercontent.com/ChrisRich3105/dartbox/main/get.sh | bash -s -- --user darts
exit
```

(Replace `darts` with your username.) Afterwards your user has `sudo` too – log out and in again once.

This takes 10–20 minutes, downloads the newest release and installs:
the hub, playroom, WiFi manager, kiosk, power-button handler, update service, the SSH server, the packages they need (Chromium, cage, NetworkManager, …) **and the Autodarts board client** for your user.
It also adds your user to the `sudo` group, sets the hostname to `dartbox` and switches off a desktop's autostart. At the end it lists what is left to do.

<details><summary>Installer options / installing from a downloaded copy</summary>

```bash
# from a copy of this repository (zip, git clone or scp):
cd dartbox
sudo bash install.sh            # or: su - -c "bash $PWD/install.sh --user $USER"
```

| Option | Effect |
|---|---|
| `--user NAME` | user that gets the Autodarts client (default: who called sudo / owner of the folder) |
| `--no-autodarts` | don't install the Autodarts client |
| `--keep-desktop` | leave a desktop environment's autostart alone (it will fight the kiosk for the screen) |
| `--no-sudo-group` | don't add the user to the `sudo` group |
| `--no-voice` | don't download the natural caller voices (~170 MB) |
| `--hostname NAME` | network name, e.g. `autodarts` → `http://autodarts.local/` (default on a fresh install: `dartbox`; updates keep the current name) |
| `DARTBOX_HOSTNAME=name` | other hostname than `dartbox` (environment variable) |

The installer can be re-run any time; settings, players and statistics are kept.
</details>

### 3. Connect Autodarts (one time, needs you)

The Autodarts board client is signed in and turned into a boot service from its own screen – this part can't be automated. **Log out and in again**, then:

```bash
autodarts
```

`autodarts` opens a text screen in the terminal (not the web page). Sign in / link your board there, then open its **Service** section and install the service. Afterwards the board manager runs at every boot on `http://dartbox.local:3180/` – calibrate your cameras there.

### 4. Reboot

```bash
sudo reboot
```

## First start

- **With Ethernet or a WiFi from the Debian installer:** after about a minute, open `http://dartbox.local/` (or `http://<ip-of-the-box>/`).
- **Without a known network:** after 90 seconds the box opens the WiFi **`Dartbox-xxxx`** (password **`dartsetup`**). Join it with your phone; the setup page opens by itself (otherwise open `http://10.42.0.1/`). Pick your WiFi, enter the password – done. Your phone goes back to your normal WiFi; the box is now at `http://dartbox.local/`.

> ⚠️ Change the hotspot password (`HOTSPOT_PASSWORD`) if the box is used anywhere public.

## Using Dartbox

### The hub – `http://dartbox.local/`

| Tab | |
|---|---|
| **Home** | Tiles for *Autodarts*, *Board manager* and *Local playroom*. On a phone, **Show on the dartbox screen** switches what the monitor shows (Autodarts / board manager / playroom / hub / reload). |
| **Board** | The Autodarts board manager (cameras, calibration). |
| **Network** | Cable and WiFi at a glance: addresses, gateway, DNS, WiFi signal (dBm), band, channel and speed, cable link speed. **Data used by the box** – today, yesterday, this month, last 30 days, live rate and a chart per day (30 days) or hour (48 hours). Connect to a WiFi, setup mode, forget all networks. **IP settings** per connection: automatic (DHCP) or a fixed address, own DNS servers, IPv6 on/off – a change to the active connection must be confirmed within 2 minutes, otherwise the old settings come back by themselves. Option: **switch WiFi off while a cable is connected**. **Display on the cable port:** share the box's WiFi internet over its network port, so a display (or any device) without WiFi can be plugged straight into the box – it gets an address by DHCP, opens the hub at `http://10.43.0.1/` and reaches Autodarts through the box. |
| **System** | Installed version, updates with release notes, rollback. **Reset:** delete results and statistics (game history, league, tournaments), players, the data-usage counter – and for a complete wipe the backups too. Type `RESET` to confirm; a backup is made first, so *Undo* brings everything back (unless the backups were deleted). |

On the box's own screen, every page has a small **🎯** button bottom-left that brings you back to the hub (on the playroom, use the *Hub* link at the top instead – the 🎯 would cover the keypad).

### The local playroom – `http://dartbox.local:8081/`

**Games**

| Game | Options |
|---|---|
| X01 | 101 – 1001 · straight / double / master in · double / straight / master out · legs and sets · round limit · checkout suggestions and set-up shots · optional handicap (fair start) · teams |
| Cricket | standard / cut-throat / no-score · 15–20 + Bull, Tactics (10–20 + Bull) or 6 random numbers · legs/sets · round limit · teams |
| Around the Clock | 1→20, 20→1 or random · any / singles / doubles / trebles · doubles/trebles skip ahead · finish on bull |
| Shanghai | 7, 10 or 20 rounds · Shanghai = instant win or just points |
| Killer | 1/3/5/7 lives · doubles only or whole number · self-hit costs a life or not |
| Halve-It | classic, Bermuda Triangle or 12-round variant · start at 0 or 40 |
| Count Up | 5–20 rounds |
| Baseball | 9 innings · extra innings on a tie · optional bull runs |
| Gotcha | 201 / 301 / 501 |
| Golf | 9 or 18 holes · last dart or best of three counts |
| Scram | 2 players, stopper and scorer swap after one inning · with or without bull · legs |
| Nine Lives | Around the Clock with 3 / 5 / 9 lives · finish on bull · legs |

**Computer opponents** (every game and training): add bots from *Beginner* (⌀ about 28) through *Casual*, *Club*, *League* and *Pro* to *World class* (⌀ about 106) next to the players. A bot throws by itself when it is its turn, aims where the game points (checkout route, open numbers, next target, …) and misses as much as its level does, so its averages, doubles and checkouts are realistic. Bots can also be team mates.

**Set-up shots** (X01): when the darts left can't finish, the hint shows where to aim for a good leave instead – e.g. 61 with one dart: *25 → 36*; 111 with two: *T20 · 11 → 40*. It avoids busts and bogey numbers and allows for a treble landing in its single. The board view highlights it and computer opponents play it too.

**Optional before the game** (both off by default, switched on in the setup and remembered per game):
- **Bull-off** (every match game): before the first leg everyone throws one dart at the bull – a team its first player – and the closest starts. With the board the exact spot decides (in mm), typed in the bed (bull before 25 before the rest); a tie throws again. Pull the dart or press Next after each throw. The darts count for nothing else.
- **Handicap – fair start** (X01, not in teams or league games): weaker players start lower, in proportion to their 3-dart averages as the trainer measures them (bots by their level) – half the average, half the start score. The strongest player keeps the full start; every start score can be changed by hand. A shortened start never counts as a best leg.

**Teams** (X01, Cricket): 2–4 teams. Players are dealt into teams in the order of the line-up and throw in that order, so team mates alternate visit by visit. Scores are shared; averages, checkouts and the hit map stay per person.

**Training** (1–4 players, everything goes into the statistics): Solo X01, Bob's 27, Doubles practice (hit rate per double), Checkout practice (random finishes from a range, 3/6/9 darts), Target practice (T20, T19, bull, … – hit % and points per visit), **Precision** (every dart rated by how many millimetres it lands from the spot aimed at – a fixed target or a new random treble, double or bed every visit; see below), 121 checkout ladder (one higher after every finish, back down after a miss), Around the Clock (darts needed), JDC Challenge (Shanghai 10–15, every double, Shanghai 15–20 – max. 3380).

**Players** – every name entered is remembered and offered as one-tap chips (most recently used first); line-up and settings are remembered per game.

**Look and sound** – a live dartboard next to the scoreboard shows your darts and what to aim for (checkout route, open cricket numbers, training target). 180s, ton-plus scores, checkouts and wins get celebrations with confetti; sounds for darts, hits, busts and wins; an optional caller ("you require 32"); a chart and hit map after every game.
Everything can be switched off in **⚙ Settings** (per device, so the box's screen and your phone can be set up differently):

| Setting | |
|---|---|
| Sounds, volume | master switch for everything audible |
| Dart sounds / event sounds | per dart, or only bust / 180 / checkout / win / target hit |
| Game sounds on this screen | *Automatic*: the box's own screen plays a game's sounds and caller; a phone or laptop only when it started the game and the box's screen is off – so a room full of phones stays quiet. *Always* / *Never* override it per device |
| Language | Deutsch / English / automatic (browser language, or the box default `LANGUAGE`) |
| Caller · Voice | spoken scores on/off; **Voice** picks a natural voice of the box or one of this device's own voices, **▶ Listen** plays a sample (also while the caller is off) |
| Celebrations, confetti, animations | big messages, confetti, counting scores; animations follow the system's "reduce motion" setting |
| Dartboard view, on phones, show targets | the board panel (wide screens by default) and the target highlights |

**The caller** – on the box, Dartbox speaks with a natural neural voice ([Piper](https://github.com/rhasspy/piper), runs offline, no cloud): German "Thorsten" (emotional variant – an excited style for 180s, checkouts and wins) and British "Alan" in English. Big moments are louder, a touch faster and get some arena reverb; ton-forty-plus scores sometimes get praise ("Great darts!" / "Klasse Darts!"). Phrases are rendered once in the background and cached, so calls are instant. The natural voices are rendered on the box, so phones and PCs that open the playroom get them too. Each device chooses its voice in ⚙ Settings → Caller (*Automatic* = the box default). More voices to choose from: add their names to `CALLER_VOICES_EXTRA` in `/etc/dartbox/dartbox.conf` (suggestions are listed there, any voice from [piper-voices](https://huggingface.co/rhasspy/piper-voices) works) and re-run the installer; `CALLER_VOICE_DE` / `CALLER_VOICE_EN` set the default.

**Trainer** (*Trainer* in the menu) – a personal trainer for every saved player:

- **Your level, measured:** every dart with a known target counts – the *skill check* (a fixed ten-minute test: 10 visits at T20, three darts at eight doubles, six one-visit finishes), the training modes and X01 games alike. The trainer uses the same dart model as the computer opponents, so your level reads like theirs – *Beginner* to *World class* – plus the 3-dart average it equals. Scoring and doubles are measured separately.
- **Honest numbers:** the level comes with a 95 % range that narrows the more you throw; newer darts count more (half after 30 days), the skill check twice. Over time the trainer compares your first four weeks with your latest four and only calls it *improved* when the change is bigger than normal ups and downs.
- **One drill at a time:** the trainer picks the next drill from the training modes, with settings for your level (checkout ranges, darts per double, …) and a goal just above what your level predicts – aimed at your weaker side. After the drill: goal reached or not, and *Next drill*. A new skill check every three weeks. Every drill (and each part of the skill check) starts with a short card: what to do, what to aim at and how it counts – **?** in the game header shows it again.
- **Precision drills:** aim at a target – T20, T19, D16, the bull, or a new random treble, double or bed every visit (the caller names it) – and the board measures how far every dart lands from the middle of the bed: 10 points within 5 mm, one less for every further 5 mm. The results show your **grouping** on a zoomed target: every dart, their middle, the circle holding half of them, and in words how far off you are on average, how tight you group and where you drift (*5 mm too far out and 3 mm clockwise*), and which level that spread equals. The measured distances feed your level directly, the most exact measure the trainer has. Typed-in darts count by the middle of their bed, so the drill works without the board too, but only measured darts rate it; the trainer only suggests precision drills while the board is on.
- **All drills:** besides the suggested drill, the trainer lists every drill (precision, target practice, Solo X01, doubles, Bob's 27, JDC, Around the Clock, checkouts, the 121 ladder) set up for your level with its goal – start any of them yourself.
- **Where to aim:** a heat map of the board for your scoring spread – how many points a dart aimed at each spot scores on average. Tight groupings belong on T20; with a wider spread T19, and further on the area left of the bull, score more because the misses still land on big numbers. The card names the best spot and what it is worth against T20 (in points per visit), and only advises a change of a point per visit or more.
- **Today and your streak:** darts thrown today against an optional daily goal (50–500 darts), and how many days in a row you have thrown.
- **Settings per player, saved on the box:** minutes per drill (10/20/30), focus (automatic, scoring, doubles, finishing), a goal level with a progress bar and the daily goal. A results reset in the hub also clears the trainer's progress.

**League** (🏅 *League* in the menu) – an office ladder with Elo ratings, like the ones for table tennis:

- **Who plays whom:** tap who is at the board. With four, the table sets the teams – **1st & 4th against 2nd & 3rd** – and shows each side's win chance and how many points every player wins or loses. Two players play a single. With more than four, the ones who played least today go first. *Set up X01 / Cricket* opens the game with the line-up and the *League game* switch already set; the weaker side throws first.
- **What counts:** any game with *League game* switched on in the setup – two or more players or teams, people only, played to the end. Everyone starts at 1000; teams use their average and team mates win or lose the same. New players move faster and are listed as *new* for their first 5 games. After a league game the results show every player's change and new place.
- **More than two players:** the game counts as a duel between every two of them by finishing place, divided by the number of opponents – so it weighs as much as a single. When the winner is through, the others' places are open (–): In a match over several legs everyone plays every leg and the places go by legs won; only players level on legs are left open. *Play on for place 2* lets the open ones finish the last leg – the players with a place sit out – until the next one is through, and so on. Stop whenever you like: places that were not played out don't count against each other – the winner simply beats everyone. Places decided by the round limit or by being knocked out (Killer, Nine Lives) count as they are. Only 1st place is a win in the table.
- **Table:** rating, last change, games, wins–losses, win %, form (last five), winning streaks and the X01 average. Below it a rating chart over the season, **duos** (best partnerships) and **rivalries** (head-to-head records), and the latest league games.
- **Month:** pick a month for its awards – *Player of the month* (most rating gained), best average, most 180s, highest checkout, most games, best duo – and a monthly table.
- **Seasons (reset):** *Start a new season* puts every rating back to 1000. Past seasons stay viewable with their champion, and no game is deleted. Deleting a wrong record in the statistics recalculates the table.

**Tournaments** (🏆 *Tournament* on the *Play* page) – for 3 to 32 players, people and computer opponents:

- **Formats:** *Knockout* (lose once and you are out; when the numbers don't fit, the top seeds get a bye into round 2), *Round robin* (everyone plays everyone: a win is 2 points, a draw 1, then legs, then the games among the players level) and *Groups + knockout* (2, 4 or 8 groups dealt like a snake by seed; the top two of each group go into a knockout where group winners meet runners-up of another group).
- **Set-up:** any match game with its settings, the players in seed order (↑ ↓, or *Draw lots*) and an optional bull-off before every match – otherwise the higher seed throws first.
- **Playing it:** the tournament page shows the next match, the group tables and the bracket; *Play* starts a match, its results screen offers *Play next match*. A match between two computer opponents can be played out at once (*Quick result*). Running tournaments are listed on the *Play* page.
- **Always right:** results come from the saved games, like the league table – undo a match on its results screen or delete it in the statistics, and the bracket follows. A drawn knockout match is played again. Tournament games don't count for the league.
- **Download (CSV)** on the tournament page: every match with its stage, score, winner and date, and the final places.

**Idle screen** – when nobody plays for a few minutes, the box's screen shows the clock, a running tournament, the latest results, the league table, the house records and who threw today, one after the other. A tap or a dart in the board brings the playroom back. On by default after 3 minutes on the box's own screen, off on phones and laptops (⚙ Settings → Visuals; *Show now* to try it).

**Personal bests** – highest visit, highest checkout, best 501 leg, best match average (30+ darts), best Cricket MPR, Bob's 27, fastest Around the Clock, JDC, 121 ladder, skill check and Count Up, each with its date on the statistics page. Beat your highest visit, checkout or best leg and the playroom celebrates on the spot (and the caller says so); the results screen lists every new best of the game against the old one.

**Statistics** – per player, for the last 7 or 30 days, the last year or all time, and for everything, games only or training only (the personal bests always count all time): an interactive **hit map**, X01 average, first-9 average, checkout %, highest checkout, best leg, 180s / 140+ / 100+, Cricket MPR, Bob's 27, doubles heat map, checkout and target practice rates, trend charts, recent sessions (wrong records can be deleted).

**Hit map** – on the statistics page and after every game. Four views: *Beds* colours every bed by how often it was hit (scale from fewest to most), *Numbers* the whole numbers, *Positions* shows one dot per dart where the board saw it, and *Aim* the trainer's map of where you score most for your spread. Tap a bed or a number for its numbers – e.g. *Treble 20 · 21 darts · 4.4 % · #4 most hit*, and for the whole 20 the split into single, double and treble. After a game you switch between the whole game and each player; the last dart is ringed.

**Download as a spreadsheet** – on the statistics page, *Games of {player}* or *All games* downloads a CSV file for Excel, Numbers or LibreOffice: one row per player and game with date, game, league/tournament/training, opponents, result, place, legs and sets, average, first 9, checkout %, highest checkout, best leg, 180s / 140+ / 100+, MPR and hit %. In German the file uses `;` and decimal commas, so German Excel opens it as columns straight away.

**On your phone's home screen** – hub and playroom can be added as icons: Android Chrome *⋮ → Add to Home screen*, iPhone Safari *Share → Add to Home Screen* (opens full screen there). Phones see a short hint with these steps. A real "Install app" button would need HTTPS, which a box in the home network doesn't have.

**The game runs on the box** – the box itself keeps the score, reads the board, throws for the computer opponents and saves the result; every screen (the box's monitor, phones, laptops) is just a window onto it. Start a game anywhere, and every other screen that opens the playroom shows the same game and can enter darts, correct or undo – a phone going to sleep or a closed tab changes nothing. A game survives a reboot or an update and goes on where it stopped. (If the box's game service is missing – it needs Node.js, which the installer adds – the screen that starts a game runs it itself, as before 1.15.)

**Entering darts**

- **Automatic:** with *Board on* (top right; on by default on the box's screen) darts detected by the Autodarts board are entered by themselves; pulling the darts out = next player.
- **Instant darts:** the box listens to the board manager's live event stream, so a dart appears the moment the board sees it (polling takes over if the stream is unavailable).
- **Board panel:** tap the board chip (top right) for the board's status – live camera picture, detection, calibration per camera – and one-tap **Reset** (stuck takeout), **Calibrate**, **Start/Stop detection** and **Restart cameras**. The chip turns red when the board isn't calibrated, hangs in takeout for more than 20 s, a camera delivers no picture for 15 s, or the board keeps seeing a hand.
- **The box looks after the board:** a takeout that hangs on the empty board for 10 s is reset automatically (up to three times in a row). A hand the board keeps seeing for a minute although nothing moves (Board Manager 2.1, e.g. after switching on a light ring) gets a warning with **Restart detection**, and the box restarts the detection once by itself when the board is empty and no game is open. When more than a fifth of the last 100 detected darts had to be corrected by hand, the panel suggests calibrating. The panel lists what the box fixed. `BOARD_AUTO_FIX=0` turns the automatic fixes off. Automatic detection is **on by default** (the board belongs to the box); switching it off in the same panel switches it off for the running game on every screen.
- **Keypad:** tap *Double* / *Treble*, then the number; *Next* = next player (missing darts count as misses). Tap a dart in the visit bar to correct it – also fixes wrong detections.
- **Phone as keypad:** open the playroom on your phone while a game runs – it shows the game with the keypad.
- **Keyboard:** Enter = next, Backspace = undo, D / T = double / treble, M = miss.


## Getting back into setup mode (reset)

| How | Effect |
|---|---|
| **Power button 3×** (within ~2 s) | Setup hotspot until a network is configured or the box reboots. Saved WiFi is kept. |
| **Power button 5×** | Forget **all** saved WiFi networks → hotspot. |
| Power button 1× | Clean shutdown (holding 4 s = hard power-off, as always). |
| **USB stick** with an empty file `dartbox-reset` | Forget all WiFi → hotspot. |
| USB stick with a file `dartbox-hotspot` | Hotspot only, WiFi kept. |
| USB stick with `dartbox-wifi.txt` (`SSID=…` and `PASSWORD=…` lines) | Connect to that network directly – no phone needed. |
| Hub → WiFi → *Setup mode* / *Forget all WiFi* | same as 3× / 5× |
| Automatic | Known WiFi gone for 90 s → hotspot. With no phone connected, the box retries the saved networks every 5 minutes (e.g. after a router restart). |

## Updates and rollback

Dartbox updates itself from the **releases of this GitHub repository**.

1. The box looks for a new release a few minutes after boot and every 6 hours (or press **Check for updates** in hub → System).
2. A new version shows up as a banner in the hub (and a hint in the playroom) with **its release notes** – for every version between yours and the newest.
3. **Update** → the box
   - downloads the release,
   - backs up settings, players and statistics (`/var/lib/dartbox/backups/`),
   - installs it,
   - runs a **self-test** (all services up, hub and playroom answering).
4. If installing or the self-test fails, it **goes back to the previous version automatically** and restores the backup.
5. Not happy with a new version? **Roll back** (hub → System) returns to the previous one at any time; statistics recorded since the update are kept.

From the command line:

```bash
sudo dartbox-update check       # look for a new release
sudo dartbox-update apply       # install the newest (or: apply v1.2.0)
sudo dartbox-update rollback    # back to the previous version
dartbox-update status           # what's installed / available / last result
sudo dartbox-selftest           # run the self-test by hand
```

Every installed version is kept in `/opt/dartbox/versions/` (the active one, the previous one and one older).
`UPDATE_CHANNEL=beta` also offers pre-releases (`v1.3.0-beta.1`); `UPDATE_CHECK=0` turns automatic checks off.

## Configuration

Everything lives in **`/etc/dartbox/dartbox.conf`**. After a change: `sudo systemctl restart dartbox-web dartbox-netmgr dartbox-playroom dartbox-button`.

| Key | Default | |
|---|---|---|
| `HOTSPOT_SSID_PREFIX` | `Dartbox` | hotspot name (+ last 4 characters of the WiFi MAC) |
| `HOTSPOT_PASSWORD` | `dartsetup` | hotspot password (min. 8 characters; empty = open) |
| `CONNECT_GRACE` | `90` | seconds without network before the hotspot starts |
| `RETRY_INTERVAL` / `RETRY_TIMEOUT` | `300` / `45` | retrying saved WiFi while in hotspot mode |
| `KIOSK_START` | `autodarts` | what the screen opens after boot: `autodarts`, `playroom`, `board`, `hub` |
| `AUTODARTS_URL` | `https://play.autodarts.io` | |
| `BOARD_MANAGER_URL` | `http://localhost:3180` | Autodarts board manager (also the playroom's dart source) |
| `BOARD_AUTO_FIX` | `1` | the playroom resets a takeout stuck on the empty board and restarts the detection when the board keeps seeing a hand; `0` = only warn |
| `PLAYROOM_URL` | `http://localhost:8081/` | empty = hide the playroom |
| `POWER_BUTTON_ENABLED` | `1` | `0` = normal power button behaviour |
| `LANGUAGE` | `auto` | default language of hub and playroom: `auto` (browser), `de`, `en`; each device can override it in ⚙ Settings |
| `CALLER_VOICE_DE` / `CALLER_VOICE_EN` | `de_DE-thorsten_emotional-medium` / `en_GB-alan-medium` | default natural caller voice per language (Piper); empty = device voice |
| `CALLER_VOICES_EXTRA` | *(empty)* | more Piper voices to download, space separated – selectable per device in the playroom |
| `UPDATE_CHECK` | `1` | automatic update checks |
| `UPDATE_CHANNEL` | `stable` | `beta` = also pre-releases |
| `UPDATE_REPO` | from `release.conf` | install updates from a fork (`owner/name`) |

Your data: `/var/lib/dartbox/playroom/` (players and statistics) – back it up if you care about your stats.

## Troubleshooting

| Problem | Fix |
|---|---|
| Installer image stops at *Configure the network* with "Invalid passphrase" | No cable link was found, so the installer tried the WiFi card without a password. Plug the cable in (check the router end and the port LEDs) and start again, or build the image with `--wifi-ssid` / `--wifi-password`. |
| `curl: command not found` / `Kommando nicht gefunden` | A minimal Debian has no curl: `sudo apt install -y curl` (path A) or as root `apt install -y curl` (path B), see [2. Install Dartbox](#2-install-dartbox). |
| `»user« ist nicht in der sudoers-Datei` / *not in the sudoers file* | Debian was installed with a root password: use path B (`su -`, root password). After the Dartbox install your user is in the `sudo` group (log out and in again). |
| `ssh: connect to host … Connection refused` | *SSH server* wasn't ticked when Debian was installed. On the box: `su -c "apt install -y openssh-server"` (or with `sudo`) – or simply install Dartbox, which adds it. |
| `useradd: command not found` with `su -c` | Use `su - -c` (with the dash) – it loads root's full PATH. |
| Box unreachable after setting a fixed IP | Without confirmation the old settings come back after 2 minutes (also after a restart). Still stuck: press the power button 5× (or a USB stick with `dartbox-reset`) – it forgets the WiFi networks **and** sets the cable connection back to automatic; or plug a monitor in and use the hub on the box. |
| Board manager `:3180` refuses the connection | The Autodarts service isn't installed or running: log in as your user, run `autodarts`, install the service in its **Service** section (in the terminal screen, not the web page). Check with `systemctl --user status autodarts`. |
| `autodarts` exits immediately without output | It needs a real terminal: use `ssh -t …` or log in directly on the box. Try `autodarts --help`. |
| Playroom says *Board offline* | Board manager not running (see above). You can always use the keypad or your phone. |
| Board hangs in takeout / needs calibrating | Playroom → tap the board chip → **Reset** or **Calibrate** (take the darts out first). |
| Darts are not entered automatically although *Board on* | Board manager 2.0.x may not provide dart data locally – update it (`autodarts update`) or enter darts by keypad. |
| Screen stays black / shows a login | A desktop environment is still active: `sudo systemctl set-default multi-user.target && sudo systemctl disable display-manager` and reboot. |
| Box not reachable as `dartbox.local` | Some networks/Windows setups don't resolve `.local` – use the IP address (shown in your router or on the hub). Type it with a slash (`dartbox.local/`) so the browser doesn't search for it. With a FRITZ!Box, `http://dartbox/` usually works too. |
| Want another name (e.g. `autodarts.local`) | `sudo hostnamectl set-hostname autodarts && sudo systemctl restart avahi-daemon` – updates keep it. |
| No sound / no caller on the box's screen | Check ⚙ Settings in the playroom (sounds and caller on, volume) and that the TV/monitor has audio over HDMI/DP and isn't muted. After installing, reboot once (PipeWire). Natural voice missing? `ls /var/lib/dartbox/voices` – re-run the installer to download it. |
| Something else | `sudo dartbox-selftest`, and the logs: `journalctl -u 'dartbox-*' -b` |

Commands in Windows **Command Prompt**: quotes and `|` inside ssh commands get mangled – rather log in with `ssh user@ip` and type the commands on the box.

## For developers

```
install.sh                  installer (also used by the updater with --update)
get.sh                      one-line installer: newest release from GitHub -> install.sh
VERSION / release.conf      version of this tree / GitHub repo + support link
bin/dartbox-netmgr          WiFi watchdog + hotspot state machine
bin/dartbox-web             hub, WiFi setup, captive portal, screen remote, update API (:80)
bin/dartbox-playroom        playroom server: players, history, board proxy, game proxy (:8081)
bin/dartbox-game            game service (Node): runs the games on the box with the playroom's own JS (127.0.0.1:8082)
bin/dartbox-update          online updates: check / apply / rollback
bin/dartbox-selftest        post-update self-test
bin/dartbox-kiosk           monitor detection + cage/Chromium
bin/dartbox-button          power-button multi-press
bin/dartbox-usbreset        USB stick reset/config (udev)
bin/dartbox-ctl             small CLI (status / hotspot / forget / connect / reset / reset-undo)
lib/dartbox_common.py       shared helpers
lib/dartbox_board.py        board manager websocket client + watch (stuck takeout/hand, cameras, detection quality)
lib/dartbox_game.mjs        the game service: board loop, bots, autosave, long-poll API for the screens
webui/index.html            the hub
playroom/                   playroom web app (plain ES modules, no build step):
                              engine/games/training = rules, host = running a game (box or tab),
                              dartboard/charts/fx/sound = presentation
kiosk-extension/            Chromium extension: 🎯 button + remote screen switching
fonts/                      bundled web fonts (DejaVu Sans + Noto Emoji subsets) and build-fonts.py
systemd/, config/           units, udev rule, default config
image/                      installer image: build-iso.sh (Debian netinst + preseed), first-boot service
tests/                      static checks + game engine tests (also run in CI);
                              test-image.sh installs the image in QEMU (CI: "Installer image" workflow)
```

**Tests**

```bash
bash tests/check-scripts.sh          # Python compiles, shell scripts parse, JSON valid
node tests/run-engine-tests.mjs      # 90+ rule checks for all games and training modes
python3 tests/test-board.py          # websocket client, board watch, playroom against a fake board manager
node tests/test-host.mjs             # running a game: board darts, takeout, bots, undo, autosave
python3 tests/test-game.py           # playroom + game service + fake board manager end to end (needs Node)
```

**Making a release**

1. Bump `VERSION` (e.g. `1.1.0`).
2. Add a `## v1.1.0 – YYYY-MM-DD` section to `CHANGELOG.md` – it becomes the release notes users see before updating.
3. Commit, then tag and push:
   ```bash
   git tag v1.1.0 && git push && git push --tags
   ```
4. GitHub Actions runs the tests, publishes the release and attaches the installer image (ISO). Boxes offer the update within a few hours.

Tags with a suffix (`v1.1.0-beta.1`) become pre-releases and are only offered to boxes with `UPDATE_CHANNEL=beta`.

**Forking:** change `GITHUB_REPO` and `SUPPORT_URL` in `release.conf` and the links in this README.

Pull requests and bug reports are welcome – please describe your hardware and Autodarts version.

## Support the project

Dartbox is free and open source. If it saves you an evening of tinkering or you simply enjoy it, you can buy me a coffee:

[![Buy me a coffee](https://img.shields.io/badge/☕-Buy%20me%20a%20coffee-ffdd00?style=for-the-badge)](https://www.buymeacoffee.com/chrisrich3105)

The link also appears in the hub (System tab and page footer) and in the playroom.

## License

[MIT](LICENSE). The caller voices are downloaded at install time from their original sources and keep their own licenses (Thorsten: CC0; Alan: see [piper-voices](https://huggingface.co/rhasspy/piper-voices)); Piper itself is MIT-licensed. Autodarts is a trademark of its respective owners; this project is not affiliated with or endorsed by Autodarts.
