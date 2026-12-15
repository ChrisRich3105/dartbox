// Shared game engine: players, turn order, visits (3 darts), legs/sets, rounds,
// undo and single-dart correction. Concrete games subclass Game and implement:
//
//   initStats()            -> per-player stats object (kept for the whole match)
//   initLeg()              reset per-leg state
//   onVisitStart(i)        optional
//   onDart(d, i)           apply one dart for player i (may call closeVisit(msg) / winLeg(i))
//   onVisitEnd(i)          optional: commit the visit (stats, halve-it rule, ...)
//   onRoundEnd()           optional
//   maxRounds()            0 = unlimited
//   decideByRounds()       winner index when the round limit is reached (null = draw)
//   standing(i)            number used to rank players (higher = better)
//   view()                 scoreboard model for the UI
//   summary(i)             stats saved to history for player i
//   targets()              optional: segments to highlight on the board for the current player
//                          [{n, m}] (m = 0: whole number), [{any: 'D'|'T'}]
//   traceValue(i)          optional: number charted after every visit (remaining, score, …)
//
// The UI asks liveView() / liveTargets() rather than view() / targets(): during the optional
// bull-off (cfg.bullOff, see below) they show the bull-off instead of the game.
//   callTurn(i)            optional: what the caller says when player i steps up
//
// Teams (games with static teams = true and cfg.teams >= 2): s.players are the sides, in
// throwing order, each with members (indexes into s.people). The members of a side take
// turns visit by visit. Per-person data (s.ps, s.hist) is indexed by person, everything
// else (scores, legs, turn order, trace) by side. Use ps(i) for the stats of whoever is
// throwing for side i, sideStats(i) for the side's totals. Without teams people = players.
//
// Events: every action appends {type, …} to game.events (not part of the saved state). The UI
// turns them into sounds, effects and caller lines: dart, turn, hit, bust, score, 180, checkout,
// leg, match, place, plus game specific ones (shanghai, whitehorse, killer, out, halved, gotcha, fail).
//
// Places: when the match ends, s.places gives every side its finishing place (1 = best, equal
// places = a tie) or null while it is undecided. Places go by sets and legs won, then by the
// last leg: who got through it (s.finish, the winner first), the standing when the round limit
// ended it (everyone threw the same rounds) or the order players were knocked out. Sides still
// racing in the last leg with the same sets and legs stay undecided. Two or more undecided can
// play on (playOn) – only within that last leg: the sides with a place sit out (s.done, s.out),
// the others carry on, and the next one through takes the next place. Legs won don't change.
// Stopping (stopPlayOn) keeps the places reached; s.winner always stays the match winner.
import { MISS, posFits } from './darts.js';

/** the place the undecided sides share: the first place no placed side holds (a tie for place p by k sides holds p … p+k-1) */
export function openPlace(places) {
  const count = {};
  for (const p of places) if (p !== null && p !== undefined) count[p] = (count[p] || 0) + 1;
  const held = new Set();
  for (const [p, c] of Object.entries(count)) for (let k = 0; k < c; k++) held.add(+p + k);
  let k = 1;
  while (held.has(k)) k++;
  return k;
}

export function defaultsOf(settings) {
  const o = {};
  for (const s of settings) o[s.key] = s.default;
  return o;
}

export class Game {
  static id = 'base';
  static title = 'Game';
  static settings = [];
  static minPlayers = 1;
  static maxPlayers = 8;
  static training = false;
  static teams = false;

  constructor(cfg = {}, players = [], restore = null) {
    this.cfg = { ...defaultsOf(this.constructor.settings), ...cfg };
    this.undoStack = [];
    this.events = [];
    if (restore) {
      this.s = restore.s;
      this.undoStack = restore.undo || [];
      const n = this.s.players.length, np = (this.s.people || this.s.players).length;
      this.s.hist = this.s.hist || Array.from({ length: np }, () => ({}));
      this.s.pos = this.s.pos || Array.from({ length: np }, () => []);
      this.s.trace = this.s.trace || Array.from({ length: n }, () => []);
      this.fixState();
      return;
    }
    const { sides, people } = Game.makeSides(players, this.constructor.teams ? +this.cfg.teams || 0 : 0);
    const n = sides.length;
    this.s = {
      players: sides,
      ...(people ? { people, up: sides.map(() => 0) } : {}),
      cur: 0, legStarter: 0,
      visit: [], visitClosed: false, visitCommitted: false, visitNo: 0, visitOwner: 0,
      leg: 1, set: 1, legsWon: Array(n).fill(0), setsWon: Array(n).fill(0),
      round: 1, legWinner: null, matchOver: false, winner: null, ranking: null,
      places: null, finish: [], done: Array(n).fill(false), byRounds: false, playOn: false,
      out: Array(n).fill(false),
      msg: null,
      g: {},                                     // game specific state
      ps: (people || sides).map(() => this.initStats()),
      hist: (people || sides).map(() => ({})),    // where the darts landed: {'T20': 5, '1': 2, …}
      pos: (people || sides).map(() => []),       // exact spots the board saw: [[x, y, key], …] in mm
      trace: players.map(() => []),              // traceValue after every visit (this leg)
    };
    this.initMatch();
    this.initLeg();
    this.resetTrace();
    this.beginVisit();
    if (this.cfg.bullOff && n >= 2 && !this.constructor.training) this.startBullOff();
  }

  /**
   * players -> sides. teams < 2: every player is a side (people = null). Otherwise player k
   * plays for team p.team (or k % teams, so the setup list order is the throwing order);
   * sides are ordered by team number, members keep their list order.
   */
  static makeSides(players, teams) {
    const plain = players.map((p) => ({ id: p.id, name: p.name, ...(p.bot ? { bot: p.bot } : {}) }));   // bot: level of a computer player
    if (teams < 2 || players.length < 2) return { sides: plain, people: null };
    const tix = players.map((p, k) => (Number.isInteger(p.team) ? p.team : k % teams));
    const people = plain.map((p, k) => ({ ...p, team: tix[k] }));
    const sides = [...new Set(tix)].sort((a, b) => a - b).map((tm) => {
      const members = tix.map((x, k) => (x === tm ? k : -1)).filter((k) => k >= 0);
      return { id: 'team:' + members.map((k) => people[k].id).join('+'), name: members.map((k) => people[k].name).join(' & '), team: tm, members };
    });
    return { sides, people };
  }

  /** fields a game saved by an older version (or an undo step of it) may lack */
  fixState() {
    const s = this.s, n = s.players.length;
    if (!s.finish) s.finish = s.matchOver && s.winner !== null && s.winner !== undefined ? [s.winner] : [];
    if (!s.done) s.done = Array(n).fill(false);
    if (s.playOn === undefined) s.playOn = false;
  }

  // ------------------------------------------------------------ hooks (defaults)
  initMatch() {}
  initStats() { return { darts: 0 }; }
  initLeg() {}
  onVisitStart() {}
  onDart() {}
  onVisitEnd() {}
  onRoundEnd() {}
  maxRounds() { return 0; }
  decideByRounds() {
    const best = this.bestBy((i) => this.standing(i));
    const tied = [...Array(this.n).keys()].some((i) => i !== best && !this.s.done[i] && this.standing(i) === this.standing(best));
    return tied ? null : best;
  }
  standing() { return 0; }
  summary(i) { return { ...this.s.ps[i] }; }
  hint() { return ''; }
  targets() { return []; }
  traceValue() { return null; }
  callTurn() { return ''; }
  botStop() { return false; }               // true: a bot ends its visit now (keeps what it has)
  get dartsPerVisit() { return 3; }

  emit(type, data = {}) { this.events.push({ type, ...data }); }

  static histKey(d) {
    if (!d || !d.m) return 'Miss';
    if (d.n === 25) return d.m === 2 ? 'Bull' : '25';
    return (d.m === 3 ? 'T' : d.m === 2 ? 'D' : 'S') + d.n;
  }

  resetTrace() {
    this.s.trace = this.s.players.map((_, i) => {
      const v = this.traceValue(i);
      return v === null || v === undefined ? [] : [v];
    });
  }

  /** darts to count for the visit being committed: actual darts if it won the leg, else 3 */
  visitDarts() {
    const s = this.s;
    return s.legWinner === s.visitOwner ? s.visit.length : this.dartsPerVisit;
  }

  /** standard scoreboard column */
  col(i, big, sub = [], extra = {}) {
    const s = this.s;
    return {
      name: this.name(i), big, sub,
      active: i === s.cur && !s.matchOver && s.legWinner === null,
      out: s.out[i], legs: s.legsWon[i], sets: s.setsWon[i],
      winner: s.legWinner === i, up: s.people ? this.throwerName(i) : '',
      place: s.playOn && !s.matchOver && s.done[i] ? s.places[i] : 0, ...extra,
    };
  }

  // ------------------------------------------------------------ helpers
  get n() { return this.s.players.length; }
  get cur() { return this.s.cur; }
  get g() { return this.s.g; }
  name(i) { return this.s.players[i].name; }
  get people() { return this.s.people || this.s.players; }
  get teamMode() { return !!this.s.people; }
  /** person index throwing for side i right now */
  thrower(i = this.s.cur) { return this.s.people ? this.s.players[i].members[this.s.up[i]] : i; }
  throwerName(i = this.s.cur) { return this.people[this.thrower(i)].name; }
  /** bot level of whoever throws for side i, or '' for a person */
  botOf(i = this.s.cur) { return this.people[this.thrower(i)].bot || ''; }
  /** side of person k */
  sideOf(k) { return this.s.people ? this.s.players.findIndex((p) => p.members.includes(k)) : k; }
  /** stats of whoever throws for side i */
  ps(i) { return this.s.ps[this.thrower(i)]; }
  /** stats of side i: numbers summed over its members */
  sideStats(i) {
    if (!this.s.people) return this.s.ps[i];
    const out = {};
    for (const k of this.s.players[i].members) {
      for (const [key, v] of Object.entries(this.s.ps[k])) {
        if (typeof v === 'number') out[key] = (out[key] || 0) + v;
        else if (!(key in out)) out[key] = v;
      }
    }
    return out;
  }
  legsToWin() { return +this.cfg.legs || 1; }
  setsToWin() { return +this.cfg.sets || 1; }
  msg(text, kind = 'info') { this.s.msg = { text, kind, t: Date.now() }; }

  /** index with the best value of f (ties -> earlier in turn order of this leg); sides sitting out a play-on are skipped */
  bestBy(f, lowest = false) {
    let best = -1, bv = null;
    for (let k = 0; k < this.n; k++) {
      const i = (this.s.legStarter + k) % this.n;
      if (this.s.done[i]) continue;
      const v = f(i);
      if (best < 0 || (lowest ? v < bv : v > bv)) { best = i; bv = v; }
    }
    return best;
  }

  /** order position of i in the current leg (legStarter = 0) */
  pos(i) { return (i - this.s.legStarter + this.n) % this.n; }

  nextActive(i) {
    for (let k = 1; k <= this.n; k++) {
      const j = (i + k) % this.n;
      if (!this.s.out[j]) return j;
    }
    return i;
  }

  aliveCount() { return this.s.out.filter((o) => !o).length; }

  // ------------------------------------------------------------ public actions
  canThrow() {
    const s = this.s;
    return !s.matchOver && !s.visitClosed && s.legWinner === null;
  }

  /** Throw one dart. Returns false if the visit is closed (waiting for next()). */
  dart(d) {
    if (!this.canThrow()) return false;
    if (this.s.bull) return this.bullDart(d);
    this.pushUndo();
    const s = this.s;
    s.msg = null;
    const key = Game.histKey(d);
    // keep the spot only if it lies in the bed that was scored (a typed-in or corrected dart has none)
    const exact = !!d && Number.isFinite(d.x) && Number.isFinite(d.y) && posFits(d.x, d.y, key);
    const at = exact ? { x: d.x, y: d.y } : {};
    d = d && d.m ? { n: d.n, m: d.m, ...at } : { ...MISS, ...at };   // the spot travels with the dart (corrections replay it)
    s.visit.push(d);
    const who = this.thrower(s.cur), h = s.hist[who];
    h[key] = (h[key] || 0) + 1;
    if (exact) s.pos[who].push([at.x, at.y, key]);
    // the dot for this dart: its exact spot, or random dot k among this bed's darts without one
    const placed = s.pos[who].filter((p) => p[2] === key).length;
    s.lastDart = exact ? { i: who, key, x: at.x, y: at.y } : { i: who, key, k: h[key] - 1 - placed };
    this.emit('dart', { d, i: s.cur, k: s.visit.length });
    this.onDart(d, s.cur);
    if (s.legWinner === null && !s.visitClosed && s.visit.length >= this.dartsPerVisit) s.visitClosed = true;
    return true;
  }

  /** Next player (button or darts pulled). Starts the next leg if one was just won. */
  next() {
    const s = this.s;
    if (s.matchOver) return false;
    if (s.bull) return this.bullNext();
    this.pushUndo();
    if (s.legWinner !== null) { this.startNextLeg(); return true; }
    // darts not thrown / not detected count as misses (games can tell them apart by this.padding)
    this.padding = true;
    while (!s.visitClosed && s.legWinner === null && s.visit.length < this.dartsPerVisit) {
      s.visit.push({ ...MISS });
      this.onDart({ ...MISS }, s.cur);
    }
    this.padding = false;
    if (s.legWinner === null) this.endVisit();
    return true;
  }

  undo() {
    if (!this.undoStack.length) return false;
    this.s = JSON.parse(this.undoStack.pop());
    this.fixState();
    return true;
  }

  /** Replace dart `idx` of the current visit with `d` (re-plays the darts after it). */
  correct(idx, d) {
    const s = this.s;
    if (idx < 0 || idx >= s.visit.length || s.visitOwner !== s.cur && s.legWinner === null) return false;
    const saved = { s: JSON.stringify(s), undo: [...this.undoStack] };
    const later = s.visit.slice(idx + 1);
    const vn = s.visitNo;
    for (;;) {
      if (!this.undoStack.length) return this.restoreSaved(saved);
      const st = JSON.parse(this.undoStack.pop());
      if (st.visitNo !== vn) return this.restoreSaved(saved);
      this.s = st;
      if (st.visit.length === idx) break;
    }
    this.dart(d);
    for (const x of later) this.dart(x);
    return true;
  }

  restoreSaved(saved) {
    this.s = JSON.parse(saved.s);
    this.undoStack = saved.undo;
    return false;
  }

  // ------------------------------------------------------------ bull-off (optional: cfg.bullOff)
  // Before the first leg every side throws one dart at the bull – a team its first player – and
  // the closest starts; the others follow in list order. Each throw is a visit of its own (pull
  // the dart or press Next). Sides that tie for closest throw again. Bull-off darts count for
  // nothing else (no statistics, no heat map).
  //   s.bull = { left: [sides still in], k: index in left of the thrower, round, res: {side: {key, mm, exact}} }

  /** distance from the centre in mm: the spot the board saw, else the middle of the bed hit */
  static bullDistance(d, key) {
    if (d && Number.isFinite(d.x) && Number.isFinite(d.y)) return Math.hypot(d.x, d.y);
    if (key === 'Bull') return 3;
    if (key === '25') return 11;
    if (key === 'Miss') return 999;
    return { T: 103, D: 166, S: 130 }[key[0]] || 130;      // a single: either side of the treble
  }

  startBullOff() {
    const s = this.s;
    s.bull = { left: [...Array(this.n).keys()], k: 0, round: 1, res: {} };
    this.events = [];
    this.bullTurn(0);
  }

  bullTurn(i) {
    const s = this.s;
    s.cur = i;
    s.visit = [];
    s.visitClosed = false;
    s.visitCommitted = true;                  // nothing to commit: the game's visit hooks stay out of it
    s.visitOwner = i;
    this.emit('turn', { i, who: this.throwerName(i), call: '' });
  }

  bullDart(d) {
    const s = this.s, b = s.bull;
    this.pushUndo();
    s.msg = null;
    const key = Game.histKey(d);
    const exact = !!d && Number.isFinite(d.x) && Number.isFinite(d.y) && posFits(d.x, d.y, key);
    const at = exact ? { x: d.x, y: d.y } : {};
    d = d && d.m ? { n: d.n, m: d.m, ...at } : { ...MISS, ...at };
    s.visit.push(d);
    b.res[s.cur] = { key, mm: Math.round(Game.bullDistance(exact ? d : null, key) * 10) / 10, exact };
    s.visitClosed = true;
    this.emit('dart', { d, i: s.cur, k: 1 });
    return true;
  }

  bullNext() {
    const s = this.s, b = s.bull;
    this.pushUndo();
    if (!b.res[s.cur]) b.res[s.cur] = { key: 'Miss', mm: 999, exact: false };    // Next without a dart
    s.visitNo++;
    b.k++;
    if (b.k < b.left.length) { this.bullTurn(b.left[b.k]); return true; }
    const best = Math.min(...b.left.map((i) => b.res[i].mm));
    const tied = b.left.filter((i) => b.res[i].mm - best < 0.5);           // the board reports to 0.5 mm
    if (tied.length > 1) {
      b.left = tied; b.k = 0; b.round++;
      this.msg(`Tie: ${tied.map((i) => this.name(i)).join(', ')} throw again`, 'info');
      this.bullTurn(tied[0]);
      return true;
    }
    const w = tied[0];
    s.bullWinner = w;
    delete s.bull;
    s.legStarter = w;
    s.round = 1;
    s.cur = w;
    this.msg(`${this.name(w)} throws first`, 'win');
    this.emit('bulloff', { i: w });
    this.beginVisit();
    return true;
  }

  /** the scoreboard model: the bull-off while it runs, else the game's view() */
  liveView() {
    const b = this.s.bull;
    if (!b) return this.view();
    return {
      info: b.round > 1 ? `Bull-off · round ${b.round}` : 'Bull-off',
      hint: 'Closest to the bull throws first',
      cols: this.s.players.map((_, i) => {
        const r = b.res[i];
        const big = r ? (r.key === 'Miss' ? 'Miss' : r.key.replace(/^S/, '')) : '–';
        return this.col(i, big, [r && r.exact ? `${r.mm} mm` : ''], { out: !b.left.includes(i), legs: 0, sets: 0 });
      }),
    };
  }

  /** where to aim now (board highlight, computer players) */
  liveTargets() { return this.s.bull ? [{ n: 25, m: 2 }] : this.targets(); }

  // ------------------------------------------------------------ flow
  pushUndo() {
    this.undoStack.push(JSON.stringify(this.s));
    if (this.undoStack.length > 400) this.undoStack.shift();
  }

  beginVisit() {
    const s = this.s;
    s.visit = [];
    s.visitClosed = false;
    s.visitCommitted = false;
    s.visitOwner = s.cur;
    this.onVisitStart(s.cur);
    this.emit('turn', { i: s.cur, who: this.throwerName(s.cur), call: this.callTurn(s.cur) });
  }

  /** Game logic ends the visit early (bust, player eliminated, ...) */
  closeVisit(text, kind = 'bad') {
    this.s.visitClosed = true;
    if (text) this.msg(text, kind);
  }

  commitVisit() {
    if (this.s.visitCommitted) return;
    this.s.visitCommitted = true;
    const o = this.s.visitOwner;
    this.onVisitEnd(o);
    const v = this.traceValue(o);
    if (v !== null && v !== undefined) this.s.trace[o].push(v);
    if (this.s.people) this.s.up[o] = (this.s.up[o] + 1) % this.s.players[o].members.length;   // next team mate
  }

  endVisit() {
    const s = this.s;
    this.commitVisit();
    s.visitNo++;
    const prev = s.cur;
    s.cur = this.nextActive(prev);
    if (this.pos(s.cur) <= this.pos(prev)) {
      s.round++;
      this.onRoundEnd();
      const mr = this.maxRounds();
      if (s.legWinner === null && mr && s.round > mr) {
        s.byRounds = true;               // everyone threw the same rounds: the standing decides every place
        const w = this.decideByRounds();
        if (w === null) this.drawLeg('Round limit reached'); else this.winLeg(w, 'Round limit reached');
        return;
      }
    }
    if (s.legWinner === null && !s.matchOver) this.beginVisit();
  }

  winLeg(i, text) {
    const s = this.s;
    if (s.legWinner !== null) return;
    s.legWinner = i;                 // set first: onVisitEnd may look at it
    this.commitVisit();
    s.visitClosed = true;
    if (s.playOn) {                  // playing on: i is through and takes the next place; legs won stay
      s.finish.push(i);
      this.endMatch();
      this.emit('place', { i, place: s.places[i] });
      this.msg(`${this.name(i)} takes place ${s.places[i]}`, 'win');
      return;
    }
    s.legsWon[i]++;
    this.onLegWon(i);
    let matchWon = false;
    if (this.setsToWin() > 1) {
      if (s.legsWon[i] >= this.legsToWin()) {
        s.setsWon[i]++;
        s.setJustWon = true;
        matchWon = s.setsWon[i] >= this.setsToWin();
      }
    } else {
      matchWon = s.legsWon[i] >= this.legsToWin();
    }
    this.emit(matchWon ? 'match' : 'leg', { i });
    if (matchWon) {
      s.winner = i;
      s.finish = [i];
      this.endMatch();
      this.msg(`${this.name(i)} wins!`, 'win');
    } else {
      this.msg(text ? `${text} – ${this.name(i)} wins the leg` : `${this.name(i)} wins the leg`, 'win');
    }
  }

  /** Nobody won the leg (equal at the round limit). legWinner -1 = "over, no winner". */
  drawLeg(text) {
    const s = this.s;
    if (s.legWinner !== null) return;
    s.legWinner = -1;
    this.commitVisit();
    s.visitClosed = true;
    if (s.playOn) this.endMatch();                             // round limit while playing on: the standing places the rest
    else if (this.legsToWin() <= 1 && this.setsToWin() <= 1) {  // single leg: the match ends in a draw
      s.winner = null;
      this.endMatch();
    }
    this.msg(text ? `${text} – draw` : 'Draw', 'win');
  }

  onLegWon() {}

  startNextLeg() {
    const s = this.s;
    if (s.setJustWon) {
      s.legsWon.fill(0);
      s.set++;
      s.leg = 1;
      s.setJustWon = false;
    } else {
      s.leg++;
    }
    s.legWinner = null;
    s.byRounds = false;
    s.legStarter = (s.legStarter + 1) % this.n;
    s.cur = s.legStarter;
    s.round = 1;
    s.out.fill(false);
    s.msg = null;
    this.initLeg();
    this.resetTrace();
    this.beginVisit();
  }

  /** the match is over (won, drawn or a play-on ended): decide the places */
  endMatch() {
    const s = this.s;
    s.matchOver = true;
    s.places = this.computePlaces();
    s.ranking = this.ranking();
  }

  /** place of every side, null = undecided (see the notes at the top) */
  computePlaces() {
    const s = this.s, oo = this.g.outOrder || [], places = Array(this.n).fill(null);
    // the last leg: through it (in order) > standing at the round limit > still racing (undecided) > knocked out
    const lastLeg = (i) => {
      if (s.finish.includes(i)) return { tier: 3, v: -s.finish.indexOf(i) };
      if (s.byRounds) return { tier: 2, v: this.standing(i) };
      if (oo.includes(i)) return { tier: 0, v: oo.indexOf(i) };       // later out = better
      return { tier: 1, v: 0 };
    };
    const all = [...Array(this.n).keys()].map((i) => ({ i, sets: s.setsWon[i], legs: s.legsWon[i], ...lastLeg(i) }));
    const cmp = (a, b) => (b.sets - a.sets) || (b.legs - a.legs) || (b.tier - a.tier) || (b.v - a.v);
    all.sort(cmp);
    let pos = 0;
    for (let a = 0; a < all.length;) {
      let b = a + 1;
      while (b < all.length && cmp(all[a], all[b]) === 0) b++;
      const grp = all.slice(a, b);
      if (grp[0].tier !== 1 || grp.length === 1) for (const x of grp) places[x.i] = pos + 1;
      pos += grp.length;
      a = b;
    }
    return places;
  }

  /** sides by place (undecided ones share the open place), then sets, legs and standing */
  ranking() {
    const s = this.s, pl = s.places || Array(this.n).fill(null), open = openPlace(pl);
    const eff = (i) => pl[i] ?? open;
    return [...Array(this.n).keys()].sort((a, b) => (eff(a) - eff(b))
      || (s.setsWon[b] - s.setsWon[a]) || (s.legsWon[b] - s.legsWon[a]) || (this.standing(b) - this.standing(a)));
  }

  /** after the match: two or more sides without a place can play on for the next one */
  canPlayOn() {
    const s = this.s;
    return !!s.matchOver && !this.constructor.training && !!s.places && s.places.filter((p) => p === null).length >= 2;
  }

  /** play on in the last leg: the sides with a place sit out, the others carry on from the next visit */
  playOn() {
    if (!this.canPlayOn()) return false;
    this.pushUndo();
    const s = this.s;
    s.playOn = true;
    s.matchOver = false;
    s.ranking = null;
    s.msg = null;
    delete s.saved;                                  // the host saves the result again when it ends
    s.done = s.places.map((p) => p !== null);
    s.out = s.out.map((o, i) => o || s.done[i]);
    s.legWinner = null;
    s.byRounds = false;
    this.endVisit();                                 // the last visit is done: next player
    return true;
  }

  /** stop playing on: the places reached so far stand */
  stopPlayOn() {
    const s = this.s;
    if (!s.playOn || s.matchOver) return false;
    this.pushUndo();
    s.legWinner = -1;
    s.visitClosed = true;
    this.endMatch();
    return true;
  }

  /** "Leg 2/3 · Set 1 · Round 4/20" */
  infoLine() {
    const s = this.s, parts = [];
    if (this.setsToWin() > 1) parts.push(`Set ${s.set} (first to ${this.setsToWin()})`);
    if (this.legsToWin() > 1 || this.setsToWin() > 1) parts.push(`Leg ${s.leg} (first to ${this.legsToWin()})`);
    const mr = this.maxRounds();
    parts.push(mr ? `Round ${Math.min(s.round, mr)}/${mr}` : `Round ${s.round}`);
    return parts.join(' · ');
  }

  toJSON() {
    return { type: this.constructor.id, cfg: this.cfg, s: this.s, undo: this.undoStack.slice(-60) };
  }
}
