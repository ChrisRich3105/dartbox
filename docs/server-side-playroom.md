# Plan: run playroom games on the box

Status: steps 1–3 done in v1.15.0 (2026-12-15); step 4 (removing the fallback) waits until a
release has run in the field. Decided 2026-12-02.

What was built differs from the plan in a few details:

- The pure logic lives in `playroom/js/host.js` (class `Host`: board input, bots, quality, autosave,
  history, event log) and `playroom/js/record.js`, instead of `boardinput.js` and `bots.js`. The
  service (`lib/dartbox_game.mjs`, started by `bin/dartbox-game`) and the fallback tab use the same
  class.
- Board on/off is per game: the switch on any screen sends `{action:'board'}`.
- Sound: setting `gameSound` (`auto`/`on`/`off`); in `auto` the kiosk plays, and the screen that
  started the game only while no kiosk is watching.
- The fallback is decided at page load: `/api/game` answering 503 means the tab hosts the game.
- Tests: `tests/test-host.mjs` (Host) and `tests/test-game.py` (playroom + service + fake board
  manager). The Playwright smoke test was replaced by manual CDP drives.

## Why

Today a game lives in the browser tab that started it (`game` in `playroom/js/app.js`). That tab
applies the rules, polls the board every 0.35 s, runs the bots, plays the caller and saves the
result. The Python server only stores a snapshot (`/api/active`) and relays remote keypad input
(`/api/input`).

So a game stops whenever the host tab stops. Seen in practice: the host phone took a call, the
other player threw and pulled three darts, and the darts were never counted. Board went 0 → 3 →
0 while the tab was frozen, so on waking it saw no change. Bots, the caller and history saving
stop the same way, and the "take over here" logic for other screens is the most fragile part of
the playroom.

Goal: the box owns the game. Every screen (kiosk, phones, PCs) is an equal view that can also send
input. Darts count while no screen is open.

## Target architecture

```
 board manager :3180
        │  (polled by)
 dartbox-playroom (Python, :8081)  ── static files, players, history, TTS, board proxy
        │  /api/game/*  proxied to  ↓
 dartbox-game (Node, 127.0.0.1:8082)  ── the running game: engine, board input, bots, autosave
        ↑  state + events (long-poll)      ↓  actions (dart, next, undo, correct, …)
 browsers: kiosk, phones, PCs  ── render, keypad, sounds/effects/caller (per-device setting)
```

- **Node, not a Python port.** `engine.js`, `games.js`, `training.js`, `darts.js` and `bots.js`
  have no browser dependencies and already run in Node for the tests. Running the same files on
  the box keeps one copy of every rule. Debian's `nodejs` package (bookworm: 18, trixie: 20) is
  enough: stdlib only (`node:http`), no npm dependencies.
- **Python stays the front door.** One port (8081) and one origin for the browser; Python proxies
  `/api/game/*` to the Node service. Python keeps the board-manager normalising (`norm_dart`),
  history and players storage, TTS and board commands. The game service reads the board via
  `GET http://127.0.0.1:8081/api/board`, so there is one normaliser.
- **One game at a time**, as today.

## Game service (`bin/dartbox-game`, Node)

State: the hosted `Game` (or none), a revision counter, an event log (last ~200 events with their
revision), board-input state, bot timer.

API (behind the Python proxy):

| Call | Purpose |
|---|---|
| `GET /api/game?since=<rev>` | Long-poll (≤ 25 s): returns `{rev, game: {type, cfg, s}, view, events: [...since rev]}` or `{rev}` on timeout. |
| `POST /api/game/start` | `{type, cfg, players}`: replaces any running game (the UI confirms first). |
| `POST /api/game/action` | `{action: 'dart'|'next'|'undo'|'correct'|'end'|'rematch', dart?, index?}`. Serialized, applied with the same guards as today (no darts during a bot's turn, etc.). |
| `POST /api/game/board` | `{on: true|false}`: use the board for this game (today a per-device setting). |

Responsibilities moved from `app.js`:

- **Acting:** `act()` minus rendering. Apply the action, append the engine's events with the new
  revision, autosave, save history on match end (`saveHistory`, including partial saves on
  "End" for training).
- **Board input:** the `pollBoard` state machine (`seen` / `key` / `gap` / takeout → `next()`),
  running every 0.35 s regardless of screens. This is the fix for the lost darts.
- **Bots:** `scheduleBot` with its timings and undo pause.
- **Autosave:** write `active.json` (same `toJSON()` format as today) after every change, and
  restore it on service start. The format is unchanged, so a game started in the browser before
  the update resumes on the box.

## Browser changes

- **One game page for everyone.** It long-polls `/api/game`, rebuilds a read-only `Game` from
  `{type, cfg, s}` with the existing restore constructor, and renders it with the current
  `renderGame` / `scoreboardHTML` / `renderResults` code (they only read the game).
- **Input:** keypad, Next, Undo and corrections post actions. `sel` and `mod` stay local.
- **Events → effects:** `handleEvents` runs for events received since the last revision. Each
  device decides whether to play sounds and the caller (see below); effects and toasts show
  everywhere.
- **Sound policy:** new setting "Sounds and caller on this screen". Default on for the box's own
  screen (`isKiosk`), off elsewhere, with a quick toggle on the game page. Otherwise every phone
  would call "One hundred and eighty" at once.
- **Removed:** `hostGame`, `saveActive` + heartbeat, takeover and resume banners, `pollRemote`,
  the separate remote keypad page, `/api/active` writes from the browser, the board loop and the
  bot driver.

## Steps (each one releasable)

1. **Extract pure logic (no behaviour change).** Move the board-input state machine, the
   history-record builder and the bot scheduling decision out of `app.js` into pure modules
   (`boardinput.js`, `record.js`, inside `bots.js`). The browser still uses them, and they get
   Node tests. This is most of the risk reduction.
2. **Game service + proxy + new API.** Add `bin/dartbox-game`, a `dartbox-game.service` unit,
   `nodejs` in `install.sh`, and the Python proxy. Keep the old browser-host path behind a
   fallback: if the service is not reachable (for example `apt` failed during an update), the
   UI keeps hosting in the tab as today.
3. **Switch the UI** to the server game page, add the sound setting, and fold the remote keypad
   into the game page.
4. **Clean up:** remove the browser-host code, `/api/input` and the takeover logic once a release
   has run in the field without needing the fallback. Update the READMEs.

## Testing

- Engine tests stay as they are.
- New Node tests for the game service against the fake board manager used for manual testing
  (serves `/api/state`, darts settable via POST): darts counted with no client connected,
  throw → takeout → next, a gap in board polling, undo, correction, bot turns, autosave and
  restore, start-while-running.
- Playwright smoke test: two browser pages on one game stay in sync; only the kiosk-flagged page
  plays sound.
- On the real box: a phone asleep mid-visit (the original bug), a box restart mid-game, an update
  mid-game, and kiosk plus two phones at once.

## Risks and open questions

- **Node on the box:** about 40 MB of RSS and an extra package. The updater installs packages via
  `install.sh --update` but tolerates apt failures, hence the fallback in step 2.
- **Long-poll through Python:** each waiting client holds one thread for up to 25 s. That is fine
  for a handful of screens on a `ThreadingHTTPServer`. Server-sent events are an alternative if
  latency matters.
- **Latency:** a LAN round trip per dart (a few ms). Keypad taps should stay instant; consider
  showing the tapped dart optimistically until the revision arrives.
- **Open: board on/off.** Today it is per device. On the box it becomes per game; does anyone need
  "this phone ignores the board"?
- **Open: start-over protection.** A second phone can now replace a running game from setup
  (today it can too, on its own tab). Keep the confirm dialog, and maybe require it twice when the
  running game has darts thrown.
