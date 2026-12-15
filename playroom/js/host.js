// Hosting a game: the one place that changes the running game.
//
// The box's game service (lib/dartbox_game.mjs) runs a Host, so a game goes on while no screen
// is open; when that service is missing, a browser tab runs one instead (the fallback). Either way
// every change goes through act(): the engine applies it, its events go into a log with a new
// revision, the game is saved to /api/active, a finished game to the history, and the bots and
// the board are looked after. Screens render the game and send actions (dart, next, undo, …).
//
// io: { send(method, path, body) -> Promise<json>   the playroom's API (/api/…)
//       restore(data) -> Game | null                a game from its saved form {type, cfg, s, undo}
//       later(fn, ms) -> handle, cancel(handle)     timers
//       now() -> ms, botsAllowed() -> bool          bots only throw while someone watches
//       onChange({rev, events, silent})             after every change (optional)
//       hostId                                      written to /api/active }
import { boardPos } from './darts.js';
import { botDart } from './bots.js';
import { historyRecord } from './record.js';

export const BOT_DART_MS = 950, BOT_NEXT_MS = 1600, BOT_LEG_MS = 3200, BOT_UNDO_PAUSE_MS = 4000;
export const LOG_SIZE = 200;
export const ACTIONS = ['dart', 'next', 'undo', 'correct', 'playon', 'stopplayon', 'end', 'close', 'board'];
export const isTakeout = (st) => !!(st && st.status && String(st.status).startsWith('takeout'));
const newId = () => Math.random().toString(36).slice(2, 10);

export class Host {
  constructor(io) {
    this.io = io;
    this.game = null;
    this.gid = null;             // id of the hosted game: screens tell games apart by it
    this.rev = 0;
    this.log = [];               // [{rev, events, silent}]
    this.hid = null;             // history record of the finished game
    this.boardOn = true;         // darts the board detects count (per game, any screen can switch)
    this.leader = null;          // the screen that started the game: plays its sounds (see app.js)
    this.board = { seen: null, key: null, gap: false };
    this.lastBoard = null;       // the board's latest state, also while no game runs (see resetBoard)
    this.quality = { key: null, board: new Set(), fixed: new Set() };
    this.bot = { timer: null, key: '', pauseUntil: 0 };
    this.saving = Promise.resolve();
    this.saveTimer = null;
  }

  keyOf() { const s = this.game.s; return `${s.set}.${s.leg}.${s.visitNo}`; }
  botTurn() { const g = this.game; return !!(g && !g.s.matchOver && g.s.legWinner === null && g.botOf()); }

  // ------------------------------------------------------------ starting and stopping
  /** host game g (a new one, or one restored from /api/active), replacing whatever ran */
  start(g, { board, leader = null, gid = null, hid = null } = {}) {
    this.flushQuality();
    this.game = g;
    this.gid = gid || newId();
    this.hid = hid;
    if (board !== undefined) this.boardOn = !!board;
    this.leader = leader;
    this.resetBoard();
    this.bot.pauseUntil = 0;
    this.change([], true);
  }

  /** no game any more (finished and left, or ended without a result) */
  async close() {
    this.flushQuality();
    this.game = null;
    this.gid = null;
    this.hid = null;
    this.io.cancel(this.saveTimer);
    this.change([], true);
    await this.io.send('DELETE', 'active').catch(() => {});
  }

  // ------------------------------------------------------------ changes
  /** run fn(game) and publish the change. silent: no sounds or effects for it (undo, corrections) */
  act(fn, { silent = false } = {}) {
    const g = this.game;
    if (!g) return false;
    g.events = [];
    const r = fn(g);
    const events = g.events;
    g.events = [];
    this.trackQuality();
    if (g.s.matchOver && !g.s.saved) {
      g.s.saved = true;
      this.saving = this.saveHistory(false);
    }
    this.change(events, silent);
    return r;
  }

  change(events, silent) {
    this.rev++;
    this.log.push({ rev: this.rev, events, silent });
    if (this.log.length > LOG_SIZE) this.log.splice(0, this.log.length - LOG_SIZE);
    this.autosave();
    this.scheduleBot();
    if (this.io.onChange) this.io.onChange({ rev: this.rev, events, silent });
  }

  /** a screen's action: {action, dart?, index?, on?}. Returns {ok, error?} */
  async action(a) {
    const g = this.game, kind = a && a.action;
    if (!ACTIONS.includes(kind)) return { ok: false, error: 'unknown action' };
    if (kind === 'board') {
      this.boardOn = !!a.on;
      this.resetBoard();
      this.change([], true);
      return { ok: true };
    }
    if (!g) return { ok: false, error: 'no game' };
    const dart = a.dart && Number.isInteger(+a.dart.n) && Number.isInteger(+a.dart.m)
      ? { n: +a.dart.n, m: +a.dart.m, ...(Number.isFinite(+a.dart.x) && Number.isFinite(+a.dart.y) && a.dart.x !== undefined ? { x: +a.dart.x, y: +a.dart.y } : {}) } : null;
    switch (kind) {
      case 'dart':
        if (!dart) return { ok: false, error: 'dart required' };
        if (this.botTurn()) return { ok: false, error: 'bot' };
        return { ok: !!this.act((x) => x.dart(dart)) };
      case 'next':
        if (this.botTurn()) return { ok: false, error: 'bot' };
        return { ok: !!this.act((x) => x.next()) };
      case 'undo':
        this.bot.pauseUntil = this.io.now() + BOT_UNDO_PAUSE_MS;
        return { ok: !!this.act((x) => x.undo(), { silent: true }) };
      case 'correct': {
        const i = +a.index;
        if (!dart || !Number.isInteger(i)) return { ok: false, error: 'dart and index required' };
        return { ok: this.correct(i, dart) };
      }
      case 'playon': return { ok: !!this.act((x) => x.playOn(), { silent: true }) };
      case 'stopplayon': return { ok: !!this.act((x) => x.stopPlayOn(), { silent: true }) };
      case 'end': {
        // ended early: a training session keeps the darts thrown so far, a match is dropped
        const thrown = g.s.ps.some((p) => p.darts > 0 || p.attempts > 0);
        if (g.constructor.training && thrown && !g.s.matchOver) await this.saveHistory(true);
        await this.close();
        return { ok: true };
      }
      case 'close':
        await this.saving;
        await this.close();
        return { ok: true };
      default: return { ok: false };
    }
  }

  /** correct dart i of the visit; counts against the board when the board had thrown it */
  correct(i, d) {
    const g = this.game;
    this.trackQuality();
    const old = g.s.visit[i];
    const changed = !old || old.n !== d.n || old.m !== d.m;
    const ok = !!this.act((x) => x.correct(i, d), { silent: true });
    if (ok && changed && this.quality.board.has(i)) this.quality.fixed.add(i);
    return ok;
  }

  // ------------------------------------------------------------ history and autosave
  async saveHistory(partial) {
    const g = this.game;
    if (!g) return null;
    const rec = historyRecord(g, partial);
    if (this.hid) { await this.io.send('DELETE', 'history/' + this.hid).catch(() => {}); this.hid = null; }
    let r = {};
    try { r = await this.io.send('POST', 'history', rec); } catch { /* the box's server is restarting */ }
    if (this.game === g) {
      this.hid = r.id || null;
      this.change([], true);                 // screens learn the record's id (league and trainer boxes)
    }
    return r.id || null;
  }

  /** what /api/active keeps (the same form as always, so either kind of host can resume it) */
  activeRecord() {
    const g = this.game, s = g.s;
    return {
      hostId: this.io.hostId, beat: this.io.now(), title: g.constructor.title, game: { ...g.toJSON(), gid: this.gid, hid: this.hid, board: this.boardOn, leader: this.leader },
      view: g.liveView(), visit: s.visit, cur: g.throwerName(g.cur), visitClosed: s.visitClosed,
      legWinner: s.legWinner, matchOver: s.matchOver,
    };
  }

  autosave() {
    this.io.cancel(this.saveTimer);
    this.saveTimer = this.io.later(() => this.saveNow(), 80);
  }
  async saveNow() {
    if (!this.game) return;
    await this.io.send('PUT', 'active', this.activeRecord()).catch(() => {});
  }

  // ------------------------------------------------------------ board input
  /**
   * The board's state (from /api/board) – pass every one, also while no game runs. Darts that
   * appear count for whoever's turn it is; darts pulled out after a visit start the next one.
   * Darts already in the board when the game started are ignored; when the board was out of
   * reach, darts thrown meanwhile still count, but an emptied board only resyncs.
   */
  boardInput(st) {
    const g = this.game;
    if (st) this.lastBoard = st;
    if (!g || !this.boardOn) { this.board.seen = null; return; }
    if (!st || !st.ok) { this.board.gap = true; return; }
    const t = st.throws || [], b = this.board;
    if (b.seen === null) { b.seen = t.length; b.gap = false; return; }
    if (b.gap) {
      b.gap = false;
      if (t.length < b.seen) { b.seen = t.length; return; }
    }
    if (t.length < b.seen) {                                  // darts pulled -> takeout finished
      if (b.key && b.key === this.keyOf()) this.act((x) => x.next());
      b.key = null;
      b.seen = t.length;
    }
    while (b.seen < t.length) {
      const d = t[b.seen++];
      if (!this.game) return;
      if (!b.key) b.key = this.keyOf();
      const at = boardPos(d);                                  // where the board saw it, in mm (if it says)
      if (this.game.canThrow() && !this.botTurn()) {
        this.trackQuality();
        const idx = this.game.s.visit.length;
        if (this.act((x) => x.dart({ n: d.n, m: d.m, ...(at ? { x: at[0], y: at[1] } : {}) }))) this.quality.board.add(idx);
      }
    }
  }

  /**
   * Count from what the board holds now. The board is read with a long-poll that only answers
   * when something changes, so a new game must not wait for that answer to learn what is in the
   * board: the answer would already carry the first dart, which would then be taken for an old one.
   */
  resetBoard() {
    const lb = this.lastBoard;
    this.board = { seen: lb && lb.ok ? (lb.throws || []).length : null, key: null, gap: false };
  }

  // ------------------------------------------------------------ detection quality
  // Which darts of the current visit came from the board, and which of them were then corrected
  // by hand. Reported per visit; many corrections make the board panel suggest calibrating.
  flushQuality() {
    const q = this.quality;
    if (q.key && q.board.size) this.io.send('POST', 'board/quality', { darts: q.board.size, corrected: q.fixed.size }).catch(() => {});
    q.key = null; q.board.clear(); q.fixed.clear();
  }
  trackQuality() {
    const k = this.game && !this.game.s.matchOver ? this.keyOf() : null;
    if (k !== this.quality.key) { this.flushQuality(); this.quality.key = k; }
  }

  // ------------------------------------------------------------ computer players
  // A bot throws a dart about every second, then Next. After an undo the bots wait a moment, so
  // a person can undo further back into their own visit.
  scheduleBot() {
    const g = this.game, b = this.bot;
    if (!g || g.s.matchOver || !this.io.botsAllowed()) { this.io.cancel(b.timer); b.timer = null; b.key = ''; return; }
    const s = g.s, wait = Math.max(0, b.pauseUntil - this.io.now());
    const key = `${this.gid}|${this.keyOf()}|${s.visit.length}|${s.visitClosed}|${s.legWinner}|${b.pauseUntil}|${!!s.bull}`;
    if (b.timer && key === b.key) return;                     // the same step is already waiting
    this.io.cancel(b.timer); b.timer = null; b.key = key;
    let ms = 0, step = null;
    if (s.legWinner !== null) {
      // a leg a bot finished: carry on by itself (after a person's leg, the person presses Next)
      const last = s.lastDart && g.people[s.lastDart.i];
      if (last && last.bot) { ms = BOT_LEG_MS; step = (x) => x.next(); }
    } else if (g.botOf()) {
      if (s.visitClosed || (s.visit.length && g.botStop())) { ms = BOT_NEXT_MS; step = (x) => x.next(); }
      else { ms = s.visit.length ? BOT_DART_MS : BOT_DART_MS + 500; step = (x) => x.dart(botDart(x, x.botOf())); }
    }
    if (step) {
      const gid = this.gid;
      b.timer = this.io.later(() => { b.timer = null; b.key = ''; if (this.gid === gid) this.act(step); }, ms + wait);
    }
  }

  // ------------------------------------------------------------ what screens get
  /** {rev, gid, game: {type, cfg, s} | null, events since rev (null: too old, start over), hid, board, leader} */
  snapshot(since = null) {
    const g = this.game;
    let events = [];
    if (since !== null && since < this.rev) {
      const first = this.log.length ? this.log[0].rev : this.rev + 1;
      events = since + 1 >= first ? this.log.filter((e) => e.rev > since).map((e) => ({ rev: e.rev, events: e.events, silent: e.silent })) : null;
    }
    return {
      rev: this.rev, gid: this.gid, hid: this.hid, board: this.boardOn, leader: this.leader, events,
      game: g ? { type: g.constructor.id, cfg: g.cfg, s: g.s } : null,
    };
  }
}
