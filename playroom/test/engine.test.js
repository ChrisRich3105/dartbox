// Engine tests – run in a browser: import('/test/engine.test.js').then(m => m.run())
import { parse, checkout, setupShot, label, score, bedAt as bedAtMM, boardPos, posFits } from '../js/darts.js';
import { fairStarts, averageOf } from '../js/handicap.js';
import { personalBests, newBests, recordValues, activity } from '../js/records.js';
import { X01, Cricket, AroundTheClock, Shanghai, Killer, HalveIt, CountUp, Baseball, Gotcha, Golf, Scram, NineLives } from '../js/games.js';
import { Bobs27, Doubles, CheckoutPractice, TargetPractice, AtcTraining, X01Training, Ladder121, JdcChallenge, Precision } from '../js/training.js';
import { offset, estDist, dartPoints, grouping, biasOf, randomTargets, expectedDist, aimSpot } from '../js/precision.js';
import { allDrills } from '../js/trainer.js';
import { playerStats } from '../js/stats.js';
import { boardSVG } from '../js/dartboard.js';
import { BOT_LEVELS, botPlayer, aimPoint, throwAt, botDart } from '../js/bots.js';
import { GAMES } from '../js/games.js';
import { TRAININGS } from '../js/training.js';
import { computeLeague, resultOf, lineup, stakes, monthStats, monthKey, nextFour, expected, START } from '../js/league.js';
import { openPlace } from '../js/engine.js';
import { avgOf, pHit, assess, estimate, weighted, levelOf, improvement, progress, DAY } from '../js/skill.js';
import { nextDrill, rateDrill, bobsExpected, prefsOf } from '../js/trainer.js';
import { SkillCheck } from '../js/training.js';
import { aimMap, aimAdvice } from '../js/aim.js';
import { ppd } from '../js/skill.js';
import { seedOrder, groupsOf, roundRobin, tournamentState, formatOk, playable } from '../js/tournament.js';
import { idleSlides } from '../js/idle.js';
import { field, csvText, csvFormat, gameRows, GAME_COLUMNS, tournamentRows } from '../js/csv.js';
import { numberOf, numberTotals, hitSummary, hitDetail, collectHits, filterHistory } from '../js/hits.js';

const P = (...names) => names.map((n, i) => ({ id: 'p' + i, name: n }));
const results = [];
function eq(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  results.push({ name, ok, got: got === undefined ? got : JSON.parse(JSON.stringify(got)), want });   // snapshot: games mutate their arrays
}
function throwAll(g, darts) { for (const d of darts.split(/\s+/).filter(Boolean)) { if (d === '|') g.next(); else g.dart(parse(d)); } }
const route = (r, n = 3, o = 'double') => { const c = checkout(r, n, o); return c ? c.map(label).join(' ') : null; };

export function run() {
  results.length = 0;

  // ---------------- checkout calculator
  eq('co 170', route(170), 'T20 T20 Bull');
  eq('co 167', route(167), 'T20 T19 Bull');
  eq('co 100', route(100), 'T20 D20');
  eq('co 40', route(40), 'D20');
  eq('co 50 1 dart', route(50, 1), 'Bull');
  eq('co 169 none', route(169), null);
  eq('co 159 none', route(159), null);
  eq('co 3', route(3), '1 D1');
  eq('co 61 2 darts', route(61, 2) !== null, true);
  eq('co 60 straight', route(60, 1, 'straight'), 'T20');
  eq('co 2..170 coverage', Array.from({ length: 169 }, (_, k) => k + 2).filter((v) => !checkout(v)).join(','), '159,162,163,165,166,168,169');

  // ---------------- X01 basic double out, 2 players
  let g = new X01({ start: 101, outMode: 'double' }, P('A', 'B'));
  throwAll(g, 'T20 S1 S1');                        // A 101-62 = 39
  eq('x01 rem after visit', g.g.rem[0], 39);
  eq('x01 visit closed after 3', g.s.visitClosed, true);
  eq('x01 dart rejected when closed', g.dart(parse('T20')), false);
  g.next();
  eq('x01 player B now', g.cur, 1);
  throwAll(g, 'T20 T20');                          // B 101-120 bust
  eq('x01 bust restores', g.g.rem[1], 101);
  eq('x01 bust closes visit', g.s.visitClosed, true);
  g.next();
  throwAll(g, 'S7 D16');                           // A 39 -> 32 -> 0 win
  eq('x01 leg won', g.s.legWinner, 0);
  eq('x01 match over', g.s.matchOver, true);
  eq('x01 stats darts', g.s.ps[0].darts, 5);
  eq('x01 stats points', g.s.ps[0].points, 101);
  eq('x01 high checkout', g.s.ps[0].highCo, 39);
  eq('x01 checkout attempts (at 40 and at 32)', g.s.ps[0].coAttempts, 2);
  eq('x01 B bust darts counted', g.s.ps[1].darts, 3);
  eq('x01 B points 0', g.s.ps[1].points, 0);
  eq('x01 summary avg', g.summary(0).avg, 60.6);

  // finishing on a single with double out = bust; leaving 1 = bust
  g = new X01({ start: 101 }, P('A'));
  throwAll(g, 'T20 S1 S20 |');                     // 101-81 = 20
  throwAll(g, 'S20');
  eq('x01 single finish busts', g.g.rem[0], 20);
  g = new X01({ start: 101 }, P('A'));
  throwAll(g, 'T20 S20 S20');                      // 1 left
  eq('x01 leaving 1 busts', g.g.rem[0], 101);
  g = new X01({ start: 101, outMode: 'straight' }, P('A'));
  throwAll(g, 'T20 S20 S20');                      // 1 left ok in straight out
  eq('x01 straight out leaves 1', g.g.rem[0], 1);
  g = new X01({ start: 101, outMode: 'master' }, P('A'));
  throwAll(g, 'T20 S20 |'); throwAll(g, 'T7');
  eq('x01 master out treble finish', g.s.matchOver, true);

  // double in
  g = new X01({ start: 301, inMode: 'double' }, P('A'));
  throwAll(g, 'T20 D10 T20');
  eq('x01 double in counts from opening dart', g.g.rem[0], 301 - 20 - 60);
  g = new X01({ start: 301, inMode: 'double' }, P('A'));
  throwAll(g, 'T20 T20 T20 |');
  eq('x01 not opened', g.g.rem[0], 301);

  // legs / sets / starter rotation
  g = new X01({ start: 101, legs: 2 }, P('A', 'B'));
  throwAll(g, 'T20 S1 D20');
  eq('x01 leg 1 won by A', [g.s.legWinner, g.s.matchOver], [0, false]);
  g.next();
  eq('x01 leg 2 starts with B', [g.s.leg, g.cur], [2, 1]);
  throwAll(g, 'T20 S1 D20');
  eq('x01 B wins leg 2', g.s.legsWon, [1, 1]);
  g.next();
  throwAll(g, 'T20 S1 D20');                       // leg 3 starts with A
  eq('x01 A wins match 2-1', [g.s.matchOver, g.s.winner], [true, 0]);
  g = new X01({ start: 101, legs: 1, sets: 2 }, P('A', 'B'));
  throwAll(g, 'T20 S1 D20'); g.next();
  eq('x01 set won', [g.s.set, g.s.setsWon], [2, [1, 0]]);

  // round limit
  g = new X01({ start: 501, maxRounds: 2 }, P('A', 'B'));
  throwAll(g, 'T20 T20 T20 | S1 S1 S1 | T20 | S5 |');
  eq('x01 round limit lowest wins', [g.s.matchOver, g.s.winner], [true, 0]);

  // undo + correction
  g = new X01({ start: 501 }, P('A', 'B'));
  throwAll(g, 'T20 T20 S5');
  g.correct(2, parse('T20'));
  eq('x01 correct last dart -> 180', g.g.rem[0], 321);
  g.correct(0, parse('S20'));
  eq('x01 correct first dart', g.g.rem[0], 501 - 20 - 120);
  g.undo();
  eq('x01 undo', g.s.visit.length, 2);
  g = new X01({ start: 501 }, P('A', 'B'));
  throwAll(g, 'T20 T20 T20');
  g.next();
  eq('x01 180 counted', g.s.ps[0].t180, 1);
  eq('x01 first9 after one visit', g.summary(0).first9, 180);
  g.undo();
  eq('x01 undo next', [g.cur, g.s.visit.length], [0, 3]);
  // next() pads misses
  g = new X01({ start: 501 }, P('A', 'B'));
  throwAll(g, 'T20 |');
  eq('x01 next pads misses', [g.s.ps[0].darts, g.cur], [3, 1]);

  // ---------------- Cricket
  g = new Cricket({ variant: 'standard', maxRounds: 0 }, P('A', 'B'));
  throwAll(g, 'T20 T20 S20');                      // A closes 20 and scores 80
  eq('cricket marks', g.g.marks[0][20], 3);
  eq('cricket scoring', g.g.score[0], 80);
  eq('cricket MPR marks', g.s.ps[0].marks, 7);
  g.next();
  throwAll(g, 'T20 S1 S1');                        // B closes 20
  eq('cricket 20 dead', g.dead(20), true);
  g.next();
  throwAll(g, 'T20');                              // dead number: nothing
  eq('cricket dead no score', [g.g.score[0], g.s.ps[0].marks], [80, 7]);
  g = new Cricket({ variant: 'cutthroat', maxRounds: 0 }, P('A', 'B'));
  throwAll(g, 'T19 T19');
  eq('cricket cutthroat points to opponent', g.g.score, [0, 57]);
  // win: A closes everything with more points
  g = new Cricket({ variant: 'standard', maxRounds: 0 }, P('A', 'B'));
  throwAll(g, 'T20 T19 T18 | S1 | T17 T16 T15 | S1 | Bull Bull');
  eq('cricket win after closing all', [g.s.matchOver, g.s.winner], [true, 0]);
  g = new Cricket({ variant: 'noscore', numbers: 'tactics', maxRounds: 0 }, P('A'));
  eq('cricket tactics targets', g.g.targets.length, 12);
  g = new Cricket({ numbers: 'random' }, P('A'));
  eq('cricket random targets', [g.g.targets.length, g.g.targets[6]], [7, 25]);
  g = new Cricket({ variant: 'standard', maxRounds: 1 }, P('A', 'B'));
  throwAll(g, 'T20 S20 | S19 |');
  eq('cricket round limit winner by points', g.s.winner, 0);

  // ---------------- Around the clock
  g = new AroundTheClock({ order: 'asc', bull: true, hit: 'any', skip: false }, P('A'));
  throwAll(g, 'S1 D2 T3 | S4');
  eq('atc progress', g.g.pos[0], 4);
  g = new AroundTheClock({ order: 'asc', bull: true, hit: 'any', skip: true }, P('A'));
  throwAll(g, 'T1');
  eq('atc skip treble', g.g.pos[0], 3);
  g = new AroundTheClock({ order: 'asc', bull: true, hit: 'double', skip: false }, P('A'));
  throwAll(g, 'S1 T1 D1');
  eq('atc doubles only', g.g.pos[0], 1);
  g = new AroundTheClock({ order: 'desc', bull: false }, P('A'));
  eq('atc desc first target', g.target(0), 20);
  g = new AroundTheClock({ order: 'asc', bull: true, skip: true }, P('A'));
  g.g.pos[0] = 19;                                 // on 20
  throwAll(g, 'T20');
  eq('atc never skips bull', g.target(0), 25);
  throwAll(g, '25');
  eq('atc bull finishes', g.s.matchOver, true);

  // ---------------- Shanghai
  g = new Shanghai({ rounds: 7, instant: true }, P('A', 'B'));
  throwAll(g, 'S1 D1 S5 | S1 | S2 T2 |');
  eq('shanghai score per round', [g.g.score[0], g.g.score[1]], [11, 1]);
  throwAll(g, 'S2 D2 T2');
  eq('shanghai instant win', [g.s.matchOver, g.s.winner], [true, 1]);

  // ---------------- Killer
  g = new Killer({ lives: 1, zone: 'double', selfKill: true }, P('A', 'B', 'C'));
  g.g.num = [1, 2, 3];
  throwAll(g, 'D2');
  eq('killer not yet killer', g.g.lives[1], 1);
  throwAll(g, 'D1 D2');
  eq('killer takes life + out', [g.g.killer[0], g.s.out[1]], [true, true]);
  g.next();
  eq('killer skips eliminated', g.cur, 2);
  throwAll(g, 'D3 S1 |');                          // C becomes killer
  throwAll(g, 'D3');                               // A: kill C -> A wins
  eq('killer last standing wins', [g.s.matchOver, g.s.winner], [true, 0]);

  // ---------------- Halve-it
  g = new HalveIt({ preset: 'classic', startScore: 40 }, P('A'));
  throwAll(g, 'S15 T15 S1 |');                     // 40+15+45 = 100
  eq('halveit hit', g.g.score[0], 100);
  throwAll(g, 'S1 S1 S1 |');                       // target 16 missed -> 50
  eq('halveit halved', g.g.score[0], 50);
  throwAll(g, 'D5 |');                             // any double
  eq('halveit any double', g.g.score[0], 60);

  // ---------------- Count up / Baseball / Gotcha
  g = new CountUp({ rounds: 2 }, P('A'));
  throwAll(g, 'T20 T20 T20 | S1 |');
  eq('countup total + end', [g.g.score[0], g.s.matchOver], [181, true]);
  g = new Baseball({ extra: true }, P('A', 'B'));
  throwAll(g, 'T1 |');
  eq('baseball runs', g.g.score[0], 3);
  for (let k = 0; k < 17; k++) g.next();         // rest of 9 innings: A=3, B=0
  eq('baseball over after 9', [g.s.matchOver, g.s.winner], [true, 0]);
  g = new Baseball({ extra: true }, P('A', 'B'));
  for (let k = 0; k < 18; k++) g.next();         // 0:0 after 9 -> extra innings
  eq('baseball extra inning', [g.s.matchOver, g.s.round], [false, 10]);
  g = new Baseball({ extra: false }, P('A', 'B'));
  for (let k = 0; k < 18; k++) g.next();         // 0:0 after 9, no extra innings -> draw
  eq('baseball draw', [g.s.matchOver, g.s.winner, g.s.legsWon], [true, null, [0, 0]]);
  eq('baseball draw ranking', g.s.ranking.length, 2);
  g = new Baseball({ extra: false }, P('A', 'B'));
  throwAll(g, 'T1 |');
  for (let k = 0; k < 17; k++) g.next();
  eq('baseball no draw when ahead', [g.s.matchOver, g.s.winner], [true, 0]);
  g = new Gotcha({ target: 301 }, P('A', 'B'));
  throwAll(g, 'T20 |  T20 |');
  eq('gotcha reset opponent', g.g.score, [0, 60]);
  g = new Gotcha({ target: 201 }, P('A', 'B'));
  g.g.score[0] = 190; g.g.vs = 190;
  throwAll(g, 'S20');
  eq('gotcha bust', [g.g.score[0], g.s.visitClosed], [190, true]);

  // ---------------- Training
  g = new Bobs27({ bull: true, stop: true }, P('A'));
  throwAll(g, 'D1 S1 S1 |');                       // 27+2 = 29
  eq('bobs27 hit', g.g.score[0], 29);
  throwAll(g, 'S2 S2 S2 |');                       // 29-4 = 25
  eq('bobs27 miss', g.g.score[0], 25);
  for (let k = 0; k < 5; k++) g.next();             // D3..D7 missed: 25-6-8-10-12 = <0
  eq('bobs27 game over below zero', g.s.matchOver, true);
  eq('bobs27 per-double stats', g.summary(0).per[1], [1, 3]);

  g = new Doubles({ order: 'asc', bull: false, per: 'hit' }, P('A'));
  throwAll(g, 'S1 D1 D2');
  eq('doubles until hit', [g.g.pos[0], g.s.ps[0].hits, g.s.ps[0].darts], [2, 2, 3]);
  g = new Doubles({ order: 'asc', bull: false, per: 3 }, P('A'));
  for (let k = 0; k < 20; k++) g.next();
  eq('doubles session ends', [g.s.matchOver, g.s.ps[0].darts], [true, 60]);

  g = new CheckoutPractice({ range: '41-80', attempts: 2, limit: 3, outMode: 'double' }, P('A'));
  g.g.seq = [60, 41]; g.g.rem = [60];
  throwAll(g, 'S20 D20');
  eq('checkout success', [g.s.ps[0].success, g.g.rem[0], g.s.visitClosed], [1, 41, true]);
  g.next();
  throwAll(g, 'S1 S1 S1');
  eq('checkout fail + session end', [g.s.ps[0].attempts, g.s.ps[0].success, g.s.matchOver], [2, 1, true]);
  g = new CheckoutPractice({ range: '41-80', attempts: 1, limit: 6 }, P('A'));
  g.g.seq = [50]; g.g.rem = [50]; g.g.vs = 50;
  throwAll(g, 'T20');                              // bust -> visit burnt, 3 darts used
  eq('checkout bust burns visit', [g.g.used[0], g.g.rem[0], g.s.visitClosed], [3, 50, true]);
  g.next();
  throwAll(g, 'Bull');
  eq('checkout second visit success', [g.s.ps[0].success, g.s.ps[0].successDarts], [1, 4]);

  g = new TargetPractice({ target: 'T20', darts: 30 }, P('A'));
  for (let k = 0; k < 10; k++) throwAll(g, 'T20 S20 S5 |');
  eq('target practice stats', [g.s.matchOver, g.summary(0).exactPct, g.summary(0).numberPct, g.summary(0).ppv], [true, 33.3, 66.7, 85]);

  g = new AtcTraining({ order: 'asc', bull: false, hit: 'any', skip: true }, P('A'));
  throwAll(g, 'T1 T4 T7 | T10 T13 T16 | T19 S20');
  eq('atc training finish darts (T19 skips past 20)', [g.s.matchOver, g.s.ps[0].finishDarts], [true, 7]);

  g = new X01Training({ start: 101 }, P('A'));
  eq('x01 training legs default', g.legsToWin(), 5);

  // ---------------- serialisation round trip
  g = new Cricket({}, P('A', 'B'));
  throwAll(g, 'T20 T19');
  const g2 = new Cricket(g.cfg, [], JSON.parse(JSON.stringify(g.toJSON())));
  throwAll(g2, 'T18');
  eq('restore + continue', [g2.g.marks[0][18], g2.s.visit.length], [3, 3]);
  g2.undo();
  eq('restored undo', g2.s.visit.length, 2);

  // ---------------- events, hit map, score trace, board targets, caller
  g = new X01({ start: 101 }, P('A', 'B'));
  g.events = [];
  throwAll(g, 'T20 T20');                          // bust
  eq('events: darts + bust', g.events.map((e) => e.type), ['dart', 'dart', 'bust']);
  eq('hit map counts', g.s.hist[0], { T20: 2 });
  g.next();
  eq('trace after a bust visit', g.s.trace[0], [101, 101]);
  g = new X01({ start: 501 }, P('A'));
  throwAll(g, 'T20 T20 T20');
  g.events = []; g.next();
  eq('180 event on visit end', g.events.some((e) => e.type === '180'), true);
  g = new X01({ start: 101 }, P('A', 'B'));
  g.events = [];
  throwAll(g, 'T20 S1 D20');
  eq('checkout + match events', g.events.filter((e) => e.type !== 'dart').map((e) => e.type), ['checkout', 'match']);
  g = new X01({ start: 101 }, P('A'));
  throwAll(g, 'T20 S1');                           // 40 left, 1 dart
  eq('x01 board target = checkout route', g.targets(), [{ n: 20, m: 2 }]);
  eq('caller line', new X01({ start: 100 }, P('Anna')).callTurn(0), 'Anna, you require 100');
  eq('no caller line above 170', new X01({ start: 501 }, P('Anna')).callTurn(0), '');
  eq('cricket targets = open numbers', new Cricket({ maxRounds: 0 }, P('A', 'B')).targets().length, 7);
  eq('bobs27 target', new Bobs27({}, P('A')).targets(), [{ n: 1, m: 2 }]);
  g = new HalveIt({ preset: 'classic' }, P('A'));
  g.events = [];
  throwAll(g, 'S1 S1 S1 | S1 S1 S1 |');
  eq('halve-it: halved events', g.events.filter((e) => e.type === 'halved').length, 2);
  eq('halve-it target "any double"', g.targets(), [{ any: 'D' }]);
  g = new Killer({ lives: 3 }, P('A', 'B'));
  g.g.num = [1, 2];
  eq('killer target before becoming killer', g.targets(), [{ n: 1, m: 2 }]);
  const r1 = new Cricket({}, P('A', 'B'));
  throwAll(r1, 'T20');
  const r2 = new Cricket(r1.cfg, [], JSON.parse(JSON.stringify(r1.toJSON())));
  eq('hit map survives save/restore', r2.s.hist[0], { T20: 1 });

  // ---------------- stats aggregation
  const a = new X01({ start: 101 }, P('A', 'B'));
  throwAll(a, 'T20 S1 D20');
  const rec = { ts: 1, type: 'x01', stype: 'x01', title: 'X01', players: a.s.players, winner: 'p0',
    stats: { p0: a.summary(0), p1: a.summary(1) } };
  const st = playerStats([rec, { ...rec, ts: 2 }], 'p0');
  eq('stats groups', st.map((x) => [x.stype, x.count, x.wins]), [['x01', 2, 2]]);
  eq('stats avg card', st[0].cards[0], ['3-dart average', 101]);

  // ---------------- board scatter (one dot per dart, inside the bed it hit)
  const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  const bedAt = (x, y) => {
    const r = Math.hypot(x, y);
    if (r <= 6.35) return 'Bull'; if (r <= 15.9) return '25'; if (r > 170) return 'Miss';
    const a = (((Math.atan2(y, x) * 180) / Math.PI + 99) % 360 + 360) % 360;
    return (r >= 99 && r <= 107 ? 'T' : r >= 162 ? 'D' : 'S') + ORDER[Math.floor(a / 18)];
  };
  const dots = (svg) => [...svg.matchAll(/<g[^>]*><title>([^:]+):[^<]*<\/title>((?:<circle[^>]*>)*)<\/g>/g)]
    .flatMap(([, key, cs]) => [...cs.matchAll(/cx="([-\d.]+)" cy="([-\d.]+)"/g)].map(([, x, y]) => [key, bedAt(+x, +y)]));
  const scat = { T20: 7, S20: 9, D16: 3, Bull: 2, 25: 4, S3: 5, Miss: 6 };
  const sd = dots(boardSVG({ scatter: scat, scatterMode: 'density' }));
  eq('scatter: one dot per dart, misses left out', sd.length, 30);
  eq('scatter: every dot inside its bed', sd.filter(([k, b]) => (/^\d/.test(k) && k !== '25' ? 'S' + k : k) !== b), []);
  eq('scatter: same dots on every render', boardSVG({ scatter: scat }), boardSVG({ scatter: scat }));
  eq('scatter: capped for big histories', dots(boardSVG({ scatter: { T20: 20000, S1: 10000 } })).length, 2500);
  eq('scatter: nothing to draw without darts', /b-scatter/.test(boardSVG({ scatter: { Miss: 3 } })), false);

  // ---------------- last dart marker
  const ld = new X01({ start: 101 }, P('A', 'B'));
  throwAll(ld, 'T20 S1 T20 | S5 S5 S5 | S1 D20');
  eq('last dart recorded with its dot index', ld.s.lastDart, { i: 0, key: 'D20', k: 0 });
  const lm = new X01({ start: 501 }, P('A'));
  throwAll(lm, 'T20 T20');
  eq('last dart: second dart in T20 is dot 1', lm.s.lastDart, { i: 0, key: 'T20', k: 1 });
  lm.undo();
  eq('last dart follows undo', lm.s.lastDart, { i: 0, key: 'T20', k: 0 });
  const msvg = boardSVG({ scatter: { T20: 3, S1: 2 }, mark: { key: 'T20', k: 2 }, small: true });
  const mpos = (msvg.match(/class="b-last" transform="translate\(([-\d.]+) ([-\d.]+)\)"/) || []).slice(1).map(Number);
  const t20 = [...msvg.matchAll(/cx="([-\d.]+)" cy="([-\d.]+)"/g)].map(([, x, y]) => [+x, +y]);
  eq('marker sits on that dart\'s dot', t20.some(([x, y]) => x === mpos[0] && y === mpos[1]), true);
  eq('marker inside its bed', bedAt(...mpos), 'T20');
  eq('no marker for a miss', /b-last/.test(boardSVG({ scatter: { T20: 1 }, mark: { key: 'Miss', k: 0 } })), false);

  // ---------------- teams (X01, Cricket)
  const tx = new X01({ start: 301, teams: 2 }, P('A', 'B', 'C', 'D'));
  eq('teams: dealt in list order', tx.s.players.map((p) => p.name), ['A & C', 'B & D']);
  const order = [];
  for (let k = 0; k < 5; k++) { order.push(tx.throwerName()); throwAll(tx, 'S20 S20 S20 |'); }
  eq('teams: team mates alternate', order, ['A', 'B', 'C', 'D', 'A']);
  eq('teams: one score per side', tx.g.rem, [301 - 180, 301 - 120]);
  eq('teams: stats per person', tx.s.ps.map((p) => p.points), [120, 60, 60, 60]);
  eq('teams: side stats are summed', tx.sideStats(0).points, 180);
  eq('teams: darts land on the thrower', [tx.s.hist[0].S20, tx.s.hist[2].S20], [6, 3]);
  eq('teams: caller names the thrower', tx.callTurn(1), '');
  const tx2 = new X01({ start: 101, teams: 2 }, P('A', 'B', 'C', 'D'));
  throwAll(tx2, 'T20 S1 | S1 | S20 D10');                      // A 61, B 1, C checks out 40
  eq('teams: checkout by a team mate wins for the side', [tx2.s.winner, tx2.s.ps.map((p) => p.legsWon)], [0, [1, 0, 1, 0]]);
  eq('teams: no personal best leg from a team leg', tx2.summary(2).bestLeg, 0);
  eq('teams: summary per person', [tx2.summary(2).coHits, tx2.summary(0).coHits, tx2.summary(2).team], [1, 0, true]);
  const tx3 = new X01({ start: 501, teams: 2 }, P('A', 'B', 'C'));
  const o3 = [];
  for (let k = 0; k < 4; k++) { o3.push(tx3.throwerName()); tx3.next(); }
  eq('teams: uneven teams, the single player throws every time', o3, ['A', 'B', 'C', 'B']);
  const tx4 = new X01({ start: 101, teams: 2 }, P('A', 'B', 'C', 'D'));
  throwAll(tx4, '| S20 S20 S1');
  eq('teams: caller requires for the next thrower', tx4.callTurn(0), 'C, you require 101');
  const tx5 = new X01({ start: 301, teams: 2 }, [{ id: 'a', name: 'A', team: 1 }, { id: 'b', name: 'B', team: 0 }, { id: 'c', name: 'C', team: 1 }]);
  eq('teams: explicit teams (rematch) put team 0 first', [tx5.s.players.map((p) => p.name), tx5.throwerName()], [['B', 'A & C'], 'B']);
  const tc = new Cricket({ teams: 2 }, P('A', 'B', 'C', 'D'));
  throwAll(tc, 'T20 T20 | S19 | T20');
  eq('teams cricket: marks and points shared, credited per person', [tc.g.marks[0][20], tc.g.score[0], tc.s.ps.map((p) => p.marks)], [3, 120, [6, 1, 3, 0]]);
  const solo = new X01({ start: 301, teams: 2 }, P('A'));
  eq('teams: one player stays solo', [solo.teamMode, solo.s.players.length], [false, 1]);
  const tr2 = new X01Training({ teams: 2 }, P('A', 'B'));
  eq('teams: not offered in training', [X01Training.settings.some((x) => x.key === 'teams'), tr2.teamMode], [false, false]);

  // ---------------- Golf
  const gf = new Golf({ holes: 9 }, P('A', 'B'));
  throwAll(gf, 'D1');
  eq('golf: double = hole in one, visit over', [gf.g.vs, gf.s.visitClosed], [1, true]);
  throwAll(gf, '| S1 |');                                       // B keeps the single
  eq('golf: Next keeps the last dart', gf.g.score, [1, 3]);
  throwAll(gf, 'S2 T2 S5 |');                                   // A: last dart is a miss
  eq('golf: last dart counts', gf.g.score[0], 6);
  const gb = new Golf({ holes: 9, counts: 'best' }, P('A'));
  throwAll(gb, 'T1 S1 S7 |');
  eq('golf: best of three', gb.g.score[0], 2);
  for (let h = 2; h <= 9; h++) throwAll(gb, `D${h}`.concat(' |'));
  eq('golf: ends after the last hole, fewest strokes', [gb.s.matchOver, gb.g.score[0], gb.summary(0).aces, gb.summary(0).darts], [true, 10, 8, 11]);
  const gt = new Golf({ holes: 9 }, P('A', 'B'));
  for (let h = 1; h <= 9; h++) throwAll(gt, `S${h} | S${h} |`);
  eq('golf: equal strokes = draw', [gt.s.matchOver, gt.s.winner], [true, null]);

  // ---------------- Scram
  const sc = new Scram({ bull: false }, P('A', 'B'));
  throwAll(sc, 'S1 S2 S3 | T20 T1 S5');
  eq('scram: scorer scores only on open numbers', sc.g.score, [0, 65]);
  throwAll(sc, '| S4 S5 S6 | | S7 S8 S9 | | T10 S11 S12 | | S13 S14 S15 | | S16 S17 S18 | | S19 S20');
  eq('scram: all closed – roles swap', [sc.g.inning, sc.g.stopper, sc.cur, sc.s.visitClosed], [2, 1, 0, true]);
  throwAll(sc, '| T20 T20 T20 |');                              // B, the new stopper, throws next; then A scores
  eq('scram: inning 2, B stops, A scores', [sc.cur, sc.g.closed[20], sc.g.role, sc.g.score[0]], [0, true, 'score', 0]);
  throwAll(sc, 'T19 S1 S2 |');
  eq('scram: inning 2 scoring', sc.g.score, [60, 65]);
  throwAll(sc, 'S1 S2 S3 | | S4 S5 S6 | | S7 S8 S9 | | S10 S11 S12 | | S13 S14 S15 | | S16 S17 S18 | | S19');
  eq('scram: most points after both innings wins', [sc.s.matchOver, sc.s.winner], [true, 1]);

  // ---------------- Nine Lives
  const nl = new NineLives({ lives: 3 }, P('A', 'B'));
  throwAll(nl, 'S5 S5 S5 | S1 S2 S3 |');
  eq('nine lives: no hit costs a life, hits advance', [nl.g.lives, nl.g.pos], [[2, 3], [0, 3]]);
  throwAll(nl, '| S4 | | S5 | S5 S5 S5 |');
  eq('nine lives: last one standing wins', [nl.s.out[0], nl.s.matchOver, nl.s.winner], [true, true, 1]);
  const n2 = new NineLives({ lives: 9, bull: false }, P('A', 'B'));
  throwAll(n2, [...Array(20).keys()].map((k) => `S${k + 1} | S${k + 1}`).join(' | '));   // both hit every time, A is ahead
  eq('nine lives: first round the board wins', [n2.s.matchOver, n2.s.winner, n2.s.out, n2.g.lives], [true, 0, [false, false], [9, 9]]);

  // ---------------- 121 ladder
  const ld1 = new Ladder121({}, P('A'));
  throwAll(ld1, 'T20 T11 D14');
  eq('121: checked out -> next is 122', [ld1.g.tgt[0], ld1.s.ps[0].best, ld1.g.rem[0]], [122, 121, 122]);
  throwAll(ld1, '| S1 S1 S1 | S1 S1 S1 | S1 S1 S1');
  eq('121: missed -> back to the start', [ld1.g.tgt[0], ld1.s.ps[0].success, ld1.s.ps[0].attempts, ld1.s.ps[0].top], [121, 1, 2, 122]);
  const ld2 = new Ladder121({ onFail: 'down', start: 81, limit: 3, attempts: 3 }, P('A'));
  throwAll(ld2, 'T20 S1 D10 | S1 S1 S1 | S1 S1 S1');
  eq('121: one down, never below the start, session ends', [ld2.s.ps[0].results, ld2.s.matchOver, ld2.summary(0).best], [[[81, 3], [82, 0], [81, 0]], true, 81]);
  const ld3 = new Ladder121({}, P('A'));
  throwAll(ld3, 'T20 T20 S2');
  eq('121: bust keeps the attempt going', [ld3.g.rem[0], ld3.g.used[0], ld3.g.tgt[0]], [121, 3, 121]);

  // ---------------- JDC Challenge
  const jd = new JdcChallenge({}, P('A'));
  throwAll(jd, 'S10 D10 T10');
  eq('jdc: shanghai points + 100 bonus', jd.g.score[0], 160);
  for (let n = 11; n <= 15; n++) throwAll(jd, `| S${n} D${n} T${n}`);
  eq('jdc: part 1 maximum 1050', jd.s.ps[0].part1, 1050);
  for (let r = 0; r < 7; r++) throwAll(jd, '| ' + [1, 2, 3].map((k) => { const x = r * 3 + k; return x > 20 ? 'Bull' : 'D' + x; }).join(' '));
  eq('jdc: part 2: one dart per double, bull 100', [jd.s.ps[0].part2, jd.s.ps[0].doubles], [1100, 21]);
  for (let n = 15; n <= 20; n++) throwAll(jd, `| S${n} D${n} T${n}`);
  throwAll(jd, '|');
  eq('jdc: perfect run is 3380 and ends the session', [jd.g.score[0], jd.s.ps[0].part3, jd.s.matchOver, jd.s.ps[0].darts], [3380, 1230, true, 57]);
  const jd2 = new JdcChallenge({}, P('A'));
  throwAll(jd2, 'T10 T10 T10');
  eq('jdc: no bonus without single+double+treble', jd2.g.score[0], 90);
  for (let r = 0; r < 6; r++) throwAll(jd2, '|');
  throwAll(jd2, 'D2 D1');
  eq('jdc: each dart has its own double', jd2.g.score[0], 90);

  // ---------------- exact positions from the board
  eq('board coords: 1 = 170 mm, y up -> down', boardPos({ x: 0, y: 0.606 }), [0, -103]);
  eq('board coords: missing -> none', [boardPos({ n: 20, m: 3 }), boardPos({ x: NaN, y: 1 })], [null, null]);
  eq('bed at position', [bedAtMM(0, -103), bedAtMM(0, -166), bedAtMM(0, -60), bedAtMM(3, 3), bedAtMM(10, 0), bedAtMM(103, 0), bedAtMM(0, 180)],
    ['T20', 'D20', 'S20', 'Bull', '25', 'T6', 'Miss']);
  eq('position fits its bed, wire tolerance 1.5 mm', [posFits(0, -107.8, 'T20'), posFits(0, -110, 'T20'), posFits(0, -103, 'T1')], [true, false, false]);
  const xp = new X01({ start: 501 }, P('A'));
  const at = (n, m, x, y) => xp.dart({ n, m, x, y });
  at(20, 3, 2, -103);                                           // T20, fits
  eq('exact spot stored', xp.s.pos[0], [[2, -103, 'T20']]);
  eq('last dart marked at its exact spot', xp.s.lastDart, { i: 0, key: 'T20', x: 2, y: -103 });
  at(20, 3, 0, -60);                                            // says T20 but the spot is in S20: dropped
  eq('spot outside the scored bed is dropped', [xp.s.pos[0].length, xp.s.lastDart, 'x' in xp.s.visit[1]], [1, { i: 0, key: 'T20', k: 0 }, false]);
  eq('live board: visit marker at the exact spot', /translate\(2 -103\)/.test(boardSVG({ hits: xp.s.visit })), true);
  xp.dart({ n: 0, m: 0, x: 0, y: 190 });                        // bounce-out below the board
  eq('misses keep their spot', xp.s.pos[0][1], [0, 190, 'Miss']);
  xp.next();
  xp.dart(parse('T20'));                                        // typed in: no spot, random dot 1 of T20
  eq('typed darts get no spot', [xp.s.pos[0].length, xp.s.lastDart.k], [2, 1]);
  xp.undo();
  eq('undo takes the spot back too', xp.s.pos[0].length, 2);
  const xc = new X01({ start: 501 }, P('A'));
  xc.dart({ n: 20, m: 1, x: 0, y: -60 }); xc.dart({ n: 19, m: 3, x: -32, y: 98 }); xc.dart({ n: 5, m: 1, x: -40, y: -120 });
  xc.correct(0, parse('T20'));                                  // first dart misread: corrected by hand
  eq('correction: corrected dart has no spot, later darts keep theirs', xc.s.pos[0].map((p) => p[2]), ['T19', 'S5']);
  const posSvg = boardSVG({ scatter: { T20: 3, Miss: 1 }, pos: [[2, -103, 'T20'], [0, 400, 'Miss']] });
  eq('scatter: exact dot drawn where it landed', /cx="2" cy="-103"/.test(posSvg), true);
  eq('scatter: 1 exact + 2 random dots in T20, 1 miss dot', ['T20', 'Miss'].map((k) => dots(posSvg).filter(([key]) => key === k).length), [3, 1]);
  eq('scatter: miss far off the board sits on the rim', /cx="0" cy="208"/.test(posSvg), true);
  eq('scatter: mark at an exact spot', /class="b-last" transform="translate\(2 -103\)"/.test(boardSVG({ scatter: { T20: 1 }, pos: [[2, -103, 'T20']], mark: { key: 'T20', x: 2, y: -103 } })), true);

  // ---------------- computer players
  const seeded = (a) => () => { a = (a + 0x6d2b79f5) >>> 0; let x = a; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  eq('bot ids', [botPlayer('bot:club:1'), botPlayer('bot:pro:2').name, botPlayer('bot:nope:1'), botPlayer('anna')],
    [{ id: 'bot:club:1', name: 'Club Bot', bot: 'club' }, 'Pro Bot 2', null, null]);
  eq('bots aim at the right bed', [{ n: 20, m: 3 }, { n: 16, m: 2 }, { n: 7, m: 1 }, { n: 25, m: 2 }, { n: 25, m: 1 }, { any: 'D' }].map((tg) => bedAtMM(...aimPoint(tg, 10))),
    ['T20', 'D16', 'S7', 'Bull', '25', 'D20']);
  eq('weak bots go for the fat single, good ones for the treble', [bedAtMM(...aimPoint({ n: 19, m: 0 }, 40)), bedAtMM(...aimPoint({ n: 19, m: 0 }, 10))], ['S19', 'T19']);
  const perfect = throwAt(aimPoint({ n: 20, m: 3 }), 0);
  eq('a throw without spread hits the aim and keeps its spot', [perfect.n, perfect.m, posFits(perfect.x, perfect.y, 'T20')], [20, 3, true]);
  const avgs = BOT_LEVELS.map((lv) => {
    const rnd = seeded(7);
    let pts = 0;
    for (let k = 0; k < 15000; k++) { const d = throwAt(aimPoint({ n: 20, m: 3 }, lv.sigma), lv.sigma, rnd); pts += d.n * d.m; }
    return Math.abs((pts / 15000) * 3 - lv.avg) <= 4;
  });
  eq('bot levels throw their advertised average (±4)', avgs, BOT_LEVELS.map(() => true));
  const bp = new X01({ start: 501, teams: 2 }, [{ id: 'a', name: 'A' }, botPlayer('bot:pro:1'), { id: 'c', name: 'C' }, botPlayer('bot:club:1')]);
  eq('bots keep their level, also in teams', [bp.botOf(0), bp.botOf(1), bp.s.people[1].bot], ['', 'pro', 'pro']);
  const gs = new Golf({ holes: 9 }, [botPlayer('bot:pro:1')]);
  gs.dart({ n: 1, m: 1 });
  eq('golf: a bot keeps a single (last dart counts)', gs.botStop(), true);

  // every game and training, bots only, played to the end
  const playOut = (G, n, level, seed) => {
    const rnd = seeded(seed);
    const g = new G({}, Array.from({ length: n }, (_, k) => botPlayer(`bot:${level}:${k + 1}`)));
    let steps = 0;
    while (!g.s.matchOver && steps++ < 30000) {
      if (g.canThrow() && !(g.s.visit.length && g.botStop())) g.dart(botDart(g, g.botOf(), rnd));
      else g.next();
    }
    return [g.s.matchOver, g.s.pos.some((p) => p.length > 0)];
  };
  for (const G of [...GAMES, ...TRAININGS]) {
    const n = Math.max(2, G.minPlayers) > G.maxPlayers ? G.maxPlayers : Math.max(2, G.minPlayers);
    eq(`bots finish ${G.id} (world class and beginners), darts keep their spots`,
      [playOut(G, n, 'world', 3), playOut(G, n, 'beginner', 5)], [[true, true], [true, true]]);
  }


  // ---------------- places and playing on
  {
    // one leg: the winner is 1st, the two still racing are undecided
    let g = new X01({ start: 101 }, P('A', 'B', 'C'));
    throwAll(g, 'T20 S1 D20');
    eq('places: winner only, the rest undecided', [g.s.places, g.canPlayOn()], [[1, null, null], true]);
    eq('play on: same leg, B is next, A sits out', [g.playOn(), g.s.matchOver, g.cur, g.s.out, g.view().cols[0].place], [true, false, 1, [true, false, false], 1]);
    throwAll(g, 'T20 S1 D20');
    eq('play on: B takes place 2, C is 3rd, A stays the winner', [g.s.matchOver, g.s.places, g.s.winner, g.s.finish, g.s.ranking], [true, [1, 2, 3], 0, [0, 1], [0, 1, 2]]);
    eq('play on: the same leg is not counted twice', g.s.ps.map((p) => [p.legsPlayed, p.legsWon]), [[1, 1], [1, 0], [1, 0]]);
    eq('play on: nothing left to play for', g.canPlayOn(), false);
    g.undo();
    eq('play on: undo goes back into the race', [g.s.matchOver, g.s.finish], [false, [0]]);

    // stopping a play-on keeps the places reached
    g = new X01({ start: 101 }, P('A', 'B', 'C'));
    throwAll(g, 'T20 S1 D20');
    g.playOn();
    throwAll(g, 'S1 |');
    eq('stop play on: places so far', [g.stopPlayOn(), g.s.matchOver, g.s.places, g.s.winner], [true, true, [1, null, null], 0]);

    // round limit: everyone threw the same rounds, so every place is decided (ties share)
    g = new X01({ start: 101, maxRounds: 1 }, P('A', 'B', 'C'));
    throwAll(g, 'T20 S1 S1 | S20 S20 S1 | S20 S20 S1 |');
    eq('places at the round limit, tie shared', [g.s.winner, g.s.places, g.canPlayOn()], [0, [1, 2, 2], false]);

    // Gotcha: a finished player can't be sent back to zero
    g = new Gotcha({ target: 201 }, P('A', 'B', 'C'));
    throwAll(g, 'T20 T20 T20 | T20 T20 T19 | M M M | S20 S1');
    eq('gotcha: A wins', [g.s.matchOver, g.s.places], [true, [1, null, null]]);
    g.playOn();
    throwAll(g, 'S20 S4');
    eq('gotcha play on: B reaches 201, A keeps it', [g.s.places, g.g.score[0]], [[1, 2, 3], 201]);

    // Cricket: the 2nd only has to beat those still playing
    g = new Cricket({ maxRounds: 0 }, P('A', 'B', 'C'));
    const close = 'T20 T19 T18 | | | T17 T16 T15 | | | Bull Bull Bull';
    throwAll(g, close.replace(/Bull Bull Bull$/, 'Bull Bull 25'));
    eq('cricket: A closes all', [g.s.matchOver, g.s.places], [true, [1, null, null]]);
    g.playOn();
    throwAll(g, 'T20 T19 T18 | | T17 T16 T15 | | Bull Bull 25');               // A is skipped now
    eq('cricket play on: B closes all and is 2nd', [g.s.matchOver, g.s.places], [true, [1, 2, 3]]);

    // Nine Lives: knocked-out players are placed from the bottom, the others still racing are not
    g = new NineLives({ lives: 3, bull: false }, P('A', 'B', 'C', 'D'));
    let tg = 1;
    for (let v = 0; v < 7 && !g.s.matchOver; v++) {
      const a = [];
      for (let k = 0; k < 3 && tg <= 20; k++) a.push('S' + tg++);
      throwAll(g, a.join(' '));
      if (g.s.matchOver) break;
      throwAll(g, `| S${v + 1} | ${g.s.out[2] ? '' : '|'} S${v + 1} |`);
    }
    eq('nine lives: winner 1st, knocked out last, two undecided', [g.s.places, openPlace(g.s.places), g.canPlayOn()], [[1, null, 4, null], 2, true]);

    // longer match: everyone plays every leg, legs won decide; playing on only finishes the last leg
    g = new X01({ start: 101, legs: 2 }, P('A', 'B', 'C', 'D'));
    throwAll(g, 'T20 S1 D20 | T20 S1 D20 | T20 S1 D20 | | T20 S1 D20');       // legs: A, B, C, A (each leg starts one later)
    eq('legs: A 1st, D (0 legs) 4th, B and C (1 leg each) undecided', [g.s.matchOver, g.s.legsWon, g.s.places], [true, [2, 1, 1, 0], [1, null, null, 4]]);
    g = new X01({ start: 101, legs: 2 }, P('A', 'B', 'C', 'D'));
    throwAll(g, 'T20 S1 D20 | T20 S1 D20 | | | T20 S1 D20');                   // legs: A, B, A
    eq('legs: A wins 2–1, B 2nd, C and D undecided', [g.s.legsWon, g.s.places], [[2, 1, 0, 0], [1, 2, null, null]]);
    eq('legs play on: same leg, A and B sit out, C next', [g.playOn(), g.s.leg, g.s.out, g.cur, g.view().cols[1].place], [true, 3, [true, true, false, false], 2, 2]);
    throwAll(g, '| T20 S1 D20');
    eq('legs play on: D through the last leg, 3rd; legs won unchanged', [g.s.matchOver, g.s.places, g.s.legsWon, g.s.winner], [true, [1, 2, 4, 3], [2, 1, 0, 0], 0]);
    eq('legs play on: no extra leg in the stats', g.s.ps.map((p) => [p.legsPlayed, p.legsWon]), [[3, 2], [3, 1], [3, 0], [3, 0]]);
  }

  // ---------------- league (Elo)
  {
    const ts0 = Date.UTC(2026, 10, 3, 12) / 1000;                     // 3 Nov 2026
    const one = (id, a, b, win, ts, extra = {}) => ({ id, ts, league: true, type: 'x01', stype: 'x01',
      players: [{ id: a, name: a.toUpperCase() }, { id: b, name: b.toUpperCase() }], winner: win,
      stats: { [a]: { points: 501, darts: 18, t180: 1, highCo: 81 }, [b]: { points: 400, darts: 18, t180: 0, highCo: 0 } }, ...extra });
    const two = (id, t0, t1, w, ts) => ({ id, ts, league: true, type: 'x01', stype: 'x01',
      players: [...t0, ...t1].map((x) => ({ id: x, name: x })), winner: null, teams: [t0, t1], winners: w === 0 ? t0 : t1, stats: {} });
    eq('league ignores non-league, partial, bots, one side', [
      resultOf({ ...one('x', 'a', 'b', 'a', 1), league: false }), resultOf({ ...one('x', 'a', 'b', 'a', 1), partial: true }),
      resultOf(one('x', 'a', 'bot:club:1', 'a', 1)),
      resultOf({ league: true, players: [{ id: 'a' }], winner: 'a' })], [null, null, null, null]);
    eq('league old record: winner 1st, others undecided', resultOf({ league: true, players: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], winner: 'b' }).places, [null, 1, null]);
    eq('league uneven teams count', resultOf({ league: true, teams: [['a', 'b'], ['c']], winners: ['c'], players: [] }).places, [null, 1]);
    eq('league draw: everyone 1st', resultOf({ league: true, players: [{ id: 'a' }, { id: 'b' }], winner: null }).places, [1, 1]);
    eq('league places from the record', resultOf({ league: true, players: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], winner: 'a', places: { a: 1, c: 2 } }).places, [1, null, 2]);
    eq('open place', [openPlace([1, null, null]), openPlace([1, null, null, 4]), openPlace([1, 1, null]), openPlace([1, 2, 2, null]), openPlace([null, 2])], [2, 2, 3, 4, 1]);
    let L = computeLeague([one('1', 'a', 'b', 'a', ts0)]);
    eq('league first game: newcomer K 48, ±24', [L.table[0].id, Math.round(L.table[0].rating), Math.round(L.table[1].rating)], ['a', START + 24, START - 24]);
    eq('league provisional until 5 games', L.table[0].provisional, true);
    const six = Array.from({ length: 6 }, (_, k) => one('g' + k, 'a', 'b', 'a', ts0 + k));
    L = computeLeague(six);
    eq('league zero-sum for equal K', Math.round(L.table[0].rating + L.table[1].rating), 2 * START);
    eq('league record, form and streak', [L.table[0].wins, L.table[0].losses, L.table[0].form.join(''), L.table[0].streak, L.table[1].streak], [6, 0, 'WWWWW', 6, -6]);
    eq('league x01 average and 180s', [L.table[0].avg, L.table[0].t180, L.table[0].highCo], [83.5, 6, 81]);
    eq('league head to head', L.table[1].vs.a, { games: 6, wins: 0 });
    L = computeLeague([two('d1', ['a', 'b'], ['c', 'd'], 0, ts0)]);
    eq('league doubles: every winner +24', L.table.filter((p) => ['a', 'b'].includes(p.id)).map((p) => Math.round(p.rating)), [START + 24, START + 24]);
    eq('league doubles pair stats', L.pairs.find((p) => p.ids.join() === 'a,b'), { ids: ['a', 'b'], games: 1, wins: 1 });
    eq('league season window', computeLeague(six, { start: ts0 + 3, end: ts0 + 5 }).matches.length, 2);
    eq('league expected 400 apart', Math.round(expected(1400, 1000) * 100), 91);
    // more than two sides: duels by place, divided by the number of opponents (newcomers: K 48)
    const multi = (id, ids, places, ts) => ({ id, ts, league: true, type: 'killer', stype: 'killer',
      players: ids.map((x) => ({ id: x, name: x })), winner: ids[0], places, stats: {} });
    const rt = (L) => Object.fromEntries(L.table.map((p) => [p.id, Math.round(p.rating)]));
    eq('league 3 players, winner only: +24 / −12 / −12', rt(computeLeague([multi('m', ['a', 'b', 'c'], { a: 1 }, ts0)])), { a: 1024, b: 988, c: 988 });
    eq('league 3 players played out: +24 / 0 / −24', rt(computeLeague([multi('m', ['a', 'b', 'c'], { a: 1, b: 2, c: 3 }, ts0)])), { a: 1024, b: 1000, c: 976 });
    eq('league 4 players, 2 undecided between 1st and 4th', rt(computeLeague([multi('m', ['a', 'b', 'c', 'd'], { a: 1, d: 4 }, ts0)])), { a: 1024, b: 1000, c: 1000, d: 976 });
    L = computeLeague([multi('m', ['a', 'b', 'c'], { a: 1, b: 1, c: 1 }, ts0)]);
    eq('league 3-way draw: no change, all draws', [rt(L), L.table.map((p) => p.draws)], [{ a: 1000, b: 1000, c: 1000 }, [1, 1, 1]]);
    L = computeLeague([multi('m', ['a', 'b', 'c'], { a: 1, b: 2, c: 3 }, ts0)]);
    eq('league 3 players: 2nd is a loss, head to head per pair', [L.table.find((p) => p.id === 'b').losses, L.table.find((p) => p.id === 'b').vs, L.matches[0].result],
      [1, { a: { games: 1, wins: 0 }, c: { games: 1, wins: 1 } }, ['W', 'L', 'L']]);
    L = computeLeague([multi('m', ['a', 'b', 'c'], { a: 1 }, ts0)]);
    eq('league undecided players do not meet', L.table.find((p) => p.id === 'b').vs, { a: { games: 1, wins: 0 } });
    eq('league zero-sum with more sides', Math.round(L.table.reduce((x, p) => x + p.rating, 0)), 3 * START);
    const R = { a: 1200, b: 1100, c: 1000, d: 900 };
    const lu = lineup(['c', 'a', 'd', 'b'], (id) => R[id]);
    eq('league lineup 1&4 v 2&3, weaker side first, alternate throw order', [lu.sides, lu.order], [[['b', 'c'], ['a', 'd']], ['b', 'a', 'c', 'd']]);
    eq('league lineup equal teams = 50 %', Math.round(lu.p0 * 100), 50);
    eq('league lineup 1 v 1', lineup(['a', 'c'], (id) => R[id]).sides, [['c'], ['a']]);
    eq('league lineup needs 2 or 4', lineup(['a', 'b', 'c'], (id) => R[id]), null);
    const st = stakes([['c'], ['a']], (id) => R[id]);
    eq('league stakes: underdog wins more', st.win0.c > -st.win1.c, true);
    eq('league next four: fewest games today', nextFour(['a', 'b', 'c', 'd', 'e'], { a: 2, b: 1 }, {}).sort(), ['c', 'd', 'e', 'b'].sort());
    const ms = monthStats([computeLeague(six)], monthKey(ts0), Object.fromEntries(six.map((r) => [r.id, r])));
    eq('league month: games, climber, 180s, checkout', [ms.games, ms.awards.climber.id, ms.awards.t180.value, ms.awards.checkout.value], [6, 'a', 6, 81]);
  }

  // ---------------- skill model and trainer
  {
    const sig = [4, 7.5, 10, 15, 22, 40, 70, 120];
    eq('skill: average falls as the spread grows', sig.every((x, k) => !k || avgOf(x) < avgOf(sig[k - 1])), true);
    eq('skill: double rate falls as the spread grows', sig.every((x, k) => !k || pHit('D', x) < pHit('D', sig[k - 1])), true);
    eq('skill: model matches the bot levels (±10 %)', BOT_LEVELS.every((l) => Math.abs(avgOf(l.sigma) - l.avg) <= 0.1 * l.avg), true);
    eq('skill: levels by spread', [levelOf(80).id, levelOf(22).id, levelOf(16).id, levelOf(6).id], ['beginner', 'club', 'league', 'world']);

    // bots with a known spread play real sessions; the estimate has to find that spread again
    const seeded = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const session = (G, cfg, level, ts, rand) => {
      const g = new G(cfg, [{ id: 'p0', name: 'A' }]);
      for (let k = 0; k < 5000 && !g.s.matchOver; k++) {
        if (g.s.visitClosed || g.s.legWinner !== null) g.next(); else g.dart(botDart(g, level, rand));
      }
      return { id: G.id + ts, ts, type: G.id, stype: G.stype, training: true, cfg: g.cfg, players: [{ id: 'p0', name: 'A' }], stats: { p0: g.summary(0) } };
    };
    const now = Date.UTC(2026, 11, 1) / 1000;
    const plan = (level, days, rand, t0 = now) => {
      const h = [];
      for (let d = 0; d < days; d++) {
        const ts = t0 - (days - d) * DAY;
        h.push(session(d % 3 === 0 ? SkillCheck : d % 3 === 1 ? Bobs27 : X01Training, d % 3 === 1 ? { stop: false } : d % 3 === 2 ? { legs: 1 } : {}, level, ts, rand));
      }
      return h;
    };
    // a 95 % interval misses the truth now and then by design: check how often it holds over many runs
    for (const [level, s0] of [['league', 15], ['casual', 40]]) {
      let inside = 0, total = 0, right = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const A = assess(plan(level, 9, seeded(seed * 101 + s0)), 'p0', now);
        for (const e of [A.scoring, A.doubles]) { total++; if (e.lo <= s0 && s0 <= e.hi) inside++; }
        if (A.overall.level === level) right++;
      }
      eq(`skill: ${level} bot (σ ${s0}) – intervals hold the true spread in ≥ 85 % of runs, level right in ≥ 10 of 12`,
        [inside / total >= 0.85, right >= 10], [true, true]);
    }
    const width = (h) => { const e = estimate(weighted(h, 'p0', now)); return Math.log(e.hi / e.lo); };
    const many = plan('club', 15, seeded(7));
    eq('skill: more sessions, narrower interval', width(many) < width(many.slice(-3)), true);
    const mixed = [...plan('casual', 6, seeded(3), now - 90 * DAY), ...plan('league', 6, seeded(4))];
    eq('skill: recent sessions weigh more', assess(mixed, 'p0', now).overall.sigma < 22, true);
    eq('skill: improvement needs time', improvement(mixed.slice(-3), 'p0', now).verdict, 'early');
    const better = [...plan('casual', 9, seeded(5), now - 60 * DAY), ...plan('pro', 9, seeded(6))];
    eq('skill: a real improvement is detected', improvement(better, 'p0', now).verdict, 'better');
    eq('skill: progress points over time', progress(better, 'p0', now).length >= 3, true);

    // trainer
    const P0 = prefsOf({}, 'p0');
    eq('trainer: first drill is the skill check', nextDrill(assess([], 'p0', now), P0, [], 'p0', now).type, 'skillcheck');
    const base = plan('club', 6, seeded(9), now - 30 * DAY);
    eq('trainer: stale skill check is repeated', nextDrill(assess(base, 'p0', now), P0, base, 'p0', now).type, 'skillcheck');
    const fresh = plan('club', 6, seeded(9));
    const rec = (stype, type, st, ts, cfg = {}) => ({ id: type + ts, ts, stype, type, training: true, cfg, players: [{ id: 'p0' }], stats: { p0: st } });
    // good scoring, weak doubles -> doubles
    const lop = [...fresh,
      rec('target', 'target', { target: 'T20', points: Math.round(3 * 20 * 90 / 3 * 0 + 90 * 20), darts: 90 }, now - 2 * DAY),
      rec('doubles', 'doubles', { per: { 20: [2, 90] } }, now - DAY)];
    let nd = nextDrill(assess(lop, 'p0', now), P0, lop, 'p0', now);
    eq('trainer: weaker doubles get the drill', [nd.area === 'doubles' || nd.area === 'finishing', !!nd.cfg.trainer, nd.reason[0].includes('doubles')], [true, true, true]);
    eq('trainer: focus setting wins', nextDrill(assess(lop, 'p0', now), { ...P0, focus: 'scoring' }, lop, 'p0', now).area, 'scoring');
    const twice = [...lop, rec('doubles', 'doubles', { per: {} }, now - 100, { trainer: true, drill: nd.id }), rec('doubles', 'doubles', { per: {} }, now - 50, { trainer: true, drill: nd.id })];
    eq('trainer: never the same drill three times in a row', nextDrill(assess(twice, 'p0', now), { ...P0, focus: nd.area }, twice, 'p0', now).id !== nd.id, true);
    const t10 = nextDrill(assess(lop, 'p0', now), { ...P0, focus: 'scoring', minutes: 10 }, lop, 'p0', now);
    const t30 = nextDrill(assess(lop, 'p0', now), { ...P0, focus: 'scoring', minutes: 30 }, lop, 'p0', now);
    eq('trainer: drill size follows the minutes', t10.id === 't20' && t30.id === 't20' ? t10.cfg.darts < t30.cfg.darts : true, true);
    eq('trainer: goal rated', [rateDrill(rec('target', 'target', { ppv: 60 }, now), 'p0', { metric: 'ppv', value: 50, better: 'up' }).met,
      rateDrill(rec('atc', 'atc-training', { finished: true, finishDarts: 80 }, now), 'p0', { metric: 'finishDarts', value: 60, better: 'down' }).met], [true, false]);
    eq('trainer: Bob\'s 27 expectation rises with the double rate', bobsExpected(0.4, 0.3) > bobsExpected(0.1, 0.05) && bobsExpected(0, 0) < 0, true);

    // skill check mode
    const sc = new SkillCheck({}, P('A'));
    throwAll(sc, 'T20 T20 T20 |' + ' | '.repeat(9) + 'D20 D20 D20 |' + ' | '.repeat(7) + 'D20');
    eq('skill check: parts, scores, early finish', [sc.s.ps[0].p1points, sc.s.ps[0].p2hits, sc.s.ps[0].p3hits, sc.s.ps[0].p3darts, sc.s.visitClosed, sc.g.score[0]], [180, 3, 1, 1, true, 180 + 120 + 60]);
  }

  // ---------------- where to aim (aim map)
  {
    const near = (a, b, tol) => Math.abs(a - b) <= tol;
    eq('aim: tight spread -> T20', [aimAdvice(7.5).best.key, aimAdvice(7.5).stay], ['T20', true]);
    eq('aim: club spread -> T19', [aimAdvice(22).best.key, aimAdvice(22).stay], ['T19', false]);
    const wide = aimAdvice(70).best;
    eq('aim: wide spread -> towards the bull, left of it', Math.hypot(wide.x, wide.y) < 60 && wide.x < 0, true);
    eq('aim: T20 points agree with the skill model', [7.5, 15, 40, 100].every((sg) => near(aimMap(sg).ppdAt('T20'), ppd('T20', sg), 0.05 * ppd('T20', sg))), true);
    eq('aim: best is never worse than T20', [5, 10, 30, 150].every((sg) => aimAdvice(sg).best.ppd >= aimAdvice(sg).t20 - 1e-9), true);
    eq('aim: same map from the cache', aimMap(30) === aimMap(30.01), true);
    const svg = boardSVG({ overlay: { href: 'data:image/png;base64,AA', half: 173, marks: [{ x: 1, y: 2, kind: 'best' }, { x: 0, y: -103, kind: 'ref' }] } });
    eq('aim: board overlay drawn', [svg.includes('<image href="data:image/png;base64,AA"'), svg.includes('b-best'), svg.includes('b-ref')], [true, true, true]);
  }

  // ---------------- set-up shots (no checkout left)
  {
    const su = (r, k, o) => { const x = setupShot(r, k, o); return x ? `${x.darts.map(label).join(' ')} -> ${x.leave}` : null; };
    eq('setup: 61 with one dart -> 25 leaves 36', su(61, 1), '25 -> 36');
    eq('setup: 111 with two -> T20 11 leaves 40', su(111, 2), 'T20 11 -> 40');
    eq('setup: 501 -> trebles', su(501, 3), 'T20 T20 T20 -> 321');
    eq('setup: master out 61 -> T7 leaves 40', su(61, 1, 'master'), 'T7 -> 40');
    eq('setup: none while a checkout is on', [su(100, 2), su(40, 1), su(1, 3)], [null, null, null]);
    // the intended path never busts, and always leaves something finishable or ends in a checkout
    let bad = [];
    for (let r = 2; r <= 300; r++) for (let k = 1; k <= 3; k++) {
      const x = setupShot(r, k);
      if (!x) { if (!checkout(r, k)) bad.push(`${r}/${k}: no plan`); continue; }
      let left = r;
      for (const d of x.darts) { left -= score(d); if (left === 1 || left < 0) bad.push(`${r}/${k} busts`); }
      if (x.leave !== left || x.darts.some((d) => d.n === 25 && d.m === 2 && left !== 0)) bad.push(`${r}/${k} odd`);
      if (r - 60 * k <= 150 && left > 170) bad.push(`${r}/${k} leaves ${left}`);
    }
    eq('setup: plans for 2..300 never bust and leave a finish', bad.slice(0, 5), []);
    const g = new X01({ start: 501 }, P('A', 'B'));
    throwAll(g, 'T20 T20 T20 | T20 T20 T20 | T20 T20 T20 | T20 T20 T20 | 5');     // A on 136 after 365, then 5: 131 with 2 darts
    eq('setup: X01 hint shows the set-up and the leave', g.hint().includes('→'), true);
    eq('setup: X01 targets follow it', g.targets().length >= 1, true);
  }

  // ---------------- bull-off (optional)
  {
    const g = new X01({ start: 301, bullOff: true }, P('A', 'B'));
    eq('bull-off: starts before the first leg', [!!g.s.bull, g.liveView().info, g.liveTargets()], [true, 'Bull-off', [{ n: 25, m: 2 }]]);
    g.dart(parse('25')); g.next(); g.dart(parse('Bull')); g.next();
    eq('bull-off: closest starts', [g.s.bull, g.s.cur, g.s.legStarter, g.s.bullWinner], [undefined, 1, 1, 1]);
    eq('bull-off: darts count for nothing', [g.s.ps[0].darts, g.s.ps[1].darts, Object.keys(g.s.hist[0]).length, g.g.rem], [0, 0, 0, [301, 301]]);
    g.dart(parse('T20'));
    eq('bull-off: then the game as usual', g.g.rem, [301, 241]);
    const tie = new X01({ bullOff: true }, P('A', 'B', 'C'));
    tie.dart(parse('25')); tie.next(); tie.dart(parse('25')); tie.next(); tie.dart(parse('5')); tie.next();
    eq('bull-off: a tie throws again (only the tied)', [tie.s.bull.round, tie.s.bull.left, tie.s.cur], [2, [0, 1], 0]);
    tie.dart({ n: 25, m: 1, x: 12, y: 0 }); tie.next(); tie.dart({ n: 25, m: 1, x: 0, y: 9 }); tie.next();
    eq('bull-off: the board\'s spot decides', [tie.s.bull, tie.s.cur], [undefined, 1]);
    const u = new X01({ bullOff: true }, P('A', 'B'));
    u.dart(parse('Bull')); u.undo();
    eq('bull-off: undo', [u.s.visit.length, !!u.s.bull, u.canThrow()], [0, true, true]);
    u.dart(parse('5')); u.correct(0, parse('Bull')); u.next(); u.next();                   // B: Next without a dart = miss
    eq('bull-off: correction and a skipped throw', u.s.cur, 0);
    const tm = new Cricket({ teams: 2, bullOff: true }, P('A', 'B', 'C', 'D'));
    tm.dart(parse('5')); tm.next(); tm.dart(parse('Bull')); tm.next();
    eq('bull-off: teams (first player each)', [tm.s.cur, tm.throwerName()], [1, 'B']);
    const off = new X01({}, P('A', 'B'));
    eq('bull-off: off by default', off.s.bull, undefined);
    const solo = new X01({ bullOff: true }, P('A'));
    eq('bull-off: not alone', solo.s.bull, undefined);
    const bg = new X01({ bullOff: true }, [{ id: 'bot:pro:1', name: 'Bot', bot: 'pro' }, ...P('A')]);
    const bd = botDart(bg, 'world', seeded(3));
    eq('bull-off: bots aim at the bull', Math.hypot(bd.x, bd.y) < 40, true);
  }

  // ---------------- fair start (handicap)
  {
    eq('fair start: by the averages', fairStarts(501, { a: 60, b: 30, c: null }), { a: 501, b: 251, c: 501 });
    eq('fair start: never below 41', fairStarts(101, { a: 100, b: 5 }).b, 41);
    eq('fair start: bots from their level', Math.round(averageOf('bot:club:1')), Math.round(avgOf(22)));
    eq('fair start: unknown person', averageOf('p9', []), null);
    const g = new X01({ start: 501, starts: { p1: 301 } }, P('A', 'B'));
    eq('fair start: start scores per player', [g.g.rem, g.handicapped(), g.view().cols[1].sub.includes('Start: 301')], [[501, 301], true, true]);
    throwAll(g, '| T20 T20 T20 | | T20 T20 T20 | | T20 T19 D12');                   // B: 301 in 9 darts
    eq('fair start: no personal best leg from a short start', [g.summary(1).bestLeg, g.summary(1).handicap, g.summary(1).start], [0, true, 301]);
    const r = new X01({ start: 501, starts: { p1: 301 } }, [P('A', 'B')[1], P('A', 'B')[0]]);
    eq('fair start: follows the player in a rematch', r.g.rem, [301, 501]);
    eq('fair start: ignored for teams', new X01({ teams: 2, starts: { p1: 301 } }, P('A', 'B', 'C', 'D')).g.rem, [501, 501]);
  }

  // ---------------- personal bests, daily darts, streak
  {
    const rec = (ts, st, stype = 'x01', extra = {}) => ({ ts, stype, cfg: {}, stats: { a: st }, players: [{ id: 'a' }], ...extra });
    const H = [rec(100, { highVisit: 100, highCo: 60, start: 501, bestLeg: 24, darts: 60, avg: 50 }),
      rec(200, { highVisit: 140, highCo: 40, start: 301, bestLeg: 12, darts: 20, avg: 70 }),
      rec(300, { highVisit: 120, highCo: 80, start: 501, bestLeg: 21, handicap: true, darts: 40, avg: 55 })];
    const pb = personalBests(H, 'a');
    eq('bests: from the history', [pb.visit.v, pb.checkout.v, pb.leg501.v, pb.avg.v, pb.visit.ts], [140, 80, 24, 55, 200]);
    eq('bests: beaten values only, a first is none', newBests(pb, { visit: 180, checkout: 50, leg501: 18, mpr: 3 }),
      [{ id: 'visit', v: 180, prev: 140 }, { id: 'leg501', v: 18, prev: 24 }]);
    eq('bests: live ones only', newBests(pb, { visit: 180, avg: 90 }, 'live').map((b) => b.id), ['visit']);
    eq('bests: Around the Clock only in its plain form', [recordValues('atc', { finished: true, finishDarts: 40, mode: 'any' }, { cfg: {} }).atc,
      recordValues('atc', { finished: true, finishDarts: 30, mode: 'any' }, { cfg: { skip: true } }).atc], [40, undefined]);
    const day = 86400, noon = new Date(2026, 11, 15, 12).getTime() / 1000;
    const act = (k, darts) => ({ ts: noon - k * day, stats: { a: {} }, hist: { a: { T20: darts } }, players: [{ id: 'a' }] });
    eq('activity: today and the streak', activity([act(0, 30), act(0, 12), act(1, 9), act(2, 9), act(4, 9)], 'a', noon), { today: 42, streak: 3, active: true, best: 3 });
    eq('activity: the streak holds until tonight', activity([act(1, 9), act(2, 9)], 'a', noon), { today: 0, streak: 2, active: false, best: 2 });
  }

  // ---------------- tournaments
  {
    eq('tournament: seed order', [seedOrder(4), seedOrder(8)], [[1, 4, 2, 3], [1, 8, 4, 5, 2, 7, 3, 6]]);
    const ids = (n) => Array.from({ length: n }, (_, k) => 'p' + (k + 1));
    eq('tournament: snake groups', groupsOf(ids(8)), [['p1', 'p4', 'p5', 'p8'], ['p2', 'p3', 'p6', 'p7']]);
    eq('tournament: group sizes', [12, 23, 24, 32].map((n) => groupsOf(ids(n)).map((g) => g.length)), [[3, 3, 3, 3], [5, 6, 6, 6], [3, 3, 3, 3, 3, 3, 3, 3], [4, 4, 4, 4, 4, 4, 4, 4]]);
    const rr5 = roundRobin(ids(5)), pairs = rr5.flat().map((p) => [...p].sort().join('-'));
    eq('tournament: round robin plays everyone once', [rr5.length, pairs.length, new Set(pairs).size, rr5.every((r) => new Set(r.flat()).size === r.flat().length)], [5, 10, 10, true]);
    eq('tournament: format limits', [formatOk('ko', 3), formatOk('rr', 11), formatOk('groups', 5), formatOk('groups', 6)], [true, false, false, true]);

    const T = (format, n, extra = {}) => ({ id: 't1', format, cfg: { legs: 2 }, players: ids(n).map((id) => ({ id, name: id })), ...extra });
    let ts = 0;
    const rec = (key, a, b, winner, la = 2, lb = 0, extra = {}) => ({ id: 'h' + (++ts), ts, cfg: { tournament: { id: 't1', match: key } }, winner,
      players: [{ id: a }, { id: b }], score: { [a]: { legs: la, sets: 0 }, [b]: { legs: lb, sets: 0 } }, ...extra });
    // knockout, 5 players: bracket of 8, seeds 1–3 have a bye
    let H = [];
    let st = tournamentState(T('ko', 5), H);
    eq('ko: byes for the top seeds', st.rounds[0].map((m) => [m.a, m.b, m.bye]), [['p1', null, true], ['p4', 'p5', false], ['p2', null, true], ['p3', null, true]]);
    eq('ko: first match to play', [st.next.key, st.total, st.played], ['k0-1', 4, 0]);
    H.push(rec('k0-1', 'p4', 'p5', 'p5', 1, 2));
    st = tournamentState(T('ko', 5), H);
    eq('ko: the winner goes on', [st.rounds[1][0].a, st.rounds[1][0].b, st.next.key], ['p1', 'p5', 'k1-0']);
    H.push(rec('k1-0', 'p1', 'p5', 'p1'), rec('k1-1', 'p2', 'p3', 'p3', 1, 2));
    H.push(rec('k2-0', 'p1', 'p3', 'p3', 0, 2));
    st = tournamentState(T('ko', 5), H);
    eq('ko: champion and places', [st.done, st.champion, st.places], [true, 'p3', [{ place: 1, ids: ['p3'] }, { place: 2, ids: ['p1'] }, { place: 3, ids: ['p5', 'p2'] }, { place: 5, ids: ['p4'] }]]);
    eq('ko: score of a match', st.rounds[1][1].result.score, [1, 2]);
    // an earlier result changes: later results with other players no longer count
    H = H.filter((r) => r.cfg.tournament.match !== 'k0-1').concat(rec('k0-1', 'p4', 'p5', 'p4'));
    st = tournamentState(T('ko', 5), H);
    eq('ko: a changed result clears what followed', [st.rounds[1][0].b, st.rounds[1][0].winner, st.next.key, st.done], ['p4', null, 'k1-0', false]);
    // a draw in the knockout: play again
    st = tournamentState(T('ko', 3), [rec('k0-1', 'p2', 'p3', null, 0, 0)]);
    eq('ko: a draw is played again', [st.rounds[0][1].result.winner, playable(st.rounds[0][1]), st.next.key], [null, true, 'k0-1']);
    eq('ko: partial and other tournaments do not count', tournamentState(T('ko', 3), [rec('k0-1', 'p2', 'p3', 'p2', 2, 0, { partial: true }),
      { ...rec('k0-1', 'p2', 'p3', 'p2'), cfg: { tournament: { id: 'x', match: 'k0-1' } } }]).played, 0);

    // round robin, 4 players
    st = tournamentState(T('rr', 4), []);
    eq('rr: 6 matches, 3 rounds', [st.total, st.groups[0].rounds.length, playable(st.next)], [6, 3, true]);
    H = st.matches.map((m) => {
      const w = [m.a, m.b].sort()[0];                 // the lower number always wins
      return rec(m.key, m.a, m.b, w, w === m.a ? 2 : 1, w === m.a ? 1 : 2);
    });
    st = tournamentState(T('rr', 4), H);
    eq('rr: table and champion', [st.done, st.champion, st.groups[0].table.map((r) => [r.id, r.pts, r.lf, r.la]), st.places.map((p) => p.place)],
      [true, 'p1', [['p1', 6, 6, 3], ['p2', 4, 5, 4], ['p3', 2, 4, 5], ['p4', 0, 3, 6]], [1, 2, 3, 4]]);
    // three level on points and legs: shared place
    const T3 = T('rr', 3);
    st = tournamentState(T3, []);
    const circle = { 'p1|p2': 'p1', 'p2|p3': 'p2', 'p1|p3': 'p3' };
    H = st.matches.map((m) => {
      const w = circle[[m.a, m.b].sort().join('|')];
      return rec(m.key, m.a, m.b, w, w === m.a ? 2 : 1, w === m.a ? 1 : 2);
    });
    st = tournamentState(T3, H);
    eq('rr: a circle of results shares first place', st.places, [{ place: 1, ids: ['p1', 'p2', 'p3'] }]);
    eq('rr: a draw gives a point each', tournamentState(T('rr', 3), [rec('g0/p1/p2', 'p1', 'p2', null, 0, 0)]).groups[0].table.slice(0, 2).map((r) => [r.id, r.pts, r.drawn]),
      [['p1', 1, 1], ['p2', 1, 1]]);

    // groups + knockout: 8 players, 2 groups, A1 v B2 and B1 v A2 in the semi-finals
    st = tournamentState(T('groups', 8), []);
    eq('groups: placeholders until the groups are done', [st.groups.length, st.rounds[0].map((m) => [m.la, m.lb]), st.total], [2, [['A1', 'B2'], ['B1', 'A2']], 12 + 3]);
    H = st.matches.filter((m) => m.group !== undefined).map((m) => {
      const w = [m.a, m.b].sort()[0];
      return rec(m.key, m.a, m.b, w);
    });
    st = tournamentState(T('groups', 8), H);
    eq('groups: then the qualifiers', [st.groups.map((g) => g.table.slice(0, 2).map((r) => r.id)), st.rounds[0].map((m) => [m.a, m.b]), st.next.key],
      [[['p1', 'p4'], ['p2', 'p3']], [['p1', 'p3'], ['p2', 'p4']], 'k0-0']);
    H.push(rec('k0-0', 'p1', 'p3', 'p1'), rec('k0-1', 'p2', 'p4', 'p4'), rec('k1-0', 'p1', 'p4', 'p4'));
    st = tournamentState(T('groups', 8), H);
    eq('groups: places of everyone', st.places, [{ place: 1, ids: ['p4'] }, { place: 2, ids: ['p1'] }, { place: 3, ids: ['p3', 'p2'] }, { place: 5, ids: ['p5', 'p8', 'p6', 'p7'] }]);
  }

  // ---------------- idle screen
  {
    const now = new Date(2026, 11, 15, 20).getTime() / 1000;
    const g = (ts, extra = {}) => ({ id: 'h' + ts, ts, type: 'x01', title: 'X01', stype: 'x01', cfg: { start: 501 }, players: [{ id: 'a', name: 'Anna' }, { id: 'b', name: 'Ben' }], winner: 'a',
      stats: { a: { highVisit: 140, highCo: 80, bestLeg: 18, start: 501, darts: 40, avg: 70 }, b: { highVisit: 180, darts: 40, avg: 60 } }, hist: { a: { T20: 40 }, b: { T20: 40 } }, ...extra });
    const S = idleSlides({ history: [g(now - 3600), g(now - 7200, { training: true, players: [{ id: 'a', name: 'Anna' }], stats: { a: {} } })], players: [{ id: 'a', name: 'Anna' }, { id: 'b', name: 'Ben' }], now });
    eq('idle: slides with data', S.map((x) => x.kind), ['clock', 'results', 'records', 'today']);
    eq('idle: recent results without training', S[1].items.length, 1);
    eq('idle: house records', S[2].items.filter((r) => r.id === 'visit').map((r) => [r.name, r.v]), [['Ben', 180]]);
    eq('idle: today', S[3].items.map((r) => [r.name, r.today]), [['Anna', 80], ['Ben', 40]]);
    eq('idle: nothing yet – the clock only', idleSlides({ history: [], players: [], now }).map((x) => x.kind), ['clock']);
  }

  // ---------------- CSV export
  {
    const de = csvFormat('de'), en = csvFormat('en');
    eq('csv: fields', [field(91.567, de), field(91.5, en), field('Anna; Ben', de), field('say "hi"', en), field('=cmd', en), field(null, en)],
      ['91,57', '91.5', '"Anna; Ben"', '"say ""hi"""', "'=cmd", '']);
    eq('csv: text with BOM and CRLF', csvText([['a', 'b'], [1, 2.5]], de), '﻿a;b\r\n1;2,5\r\n');
    const ts = new Date(2026, 11, 15, 20, 5).getTime() / 1000;
    const H = [
      { ts, type: 'x01', stype: 'x01', title: 'X01', cfg: { tournament: { id: 't1', match: 'k0-0' }, sets: 1 }, winner: 'a',
        players: [{ id: 'a', name: 'Anna' }, { id: 'b', name: 'Ben' }], score: { a: { legs: 3, sets: 0 }, b: { legs: 1, sets: 0 } },
        stats: { a: { darts: 60, avg: 75.15, first9: 80, coPct: 50, highCo: 96, bestLeg: 15, t180: 1 }, b: { darts: 57, avg: 61 } } },
      { ts: ts - 100, type: 'bobs27', stype: 'bobs27', title: "Bob's 27", training: true, partial: true, cfg: {}, players: [{ id: 'a', name: 'Anna' }], stats: { a: { score: 120, darts: 30 } } },
    ];
    const rows = gameRows(H, { tourName: (id) => (id === 't1' ? 'Cup' : '') });
    eq('csv: one row per player, oldest first', rows.map((r) => [r[2], r[3], r[4], r[5], r[6]]),
      [["Bob's 27", 'Training', 'Anna', '', 'not finished'], ['X01', 'Tournament: Cup', 'Anna', 'Ben', 'won'], ['X01', 'Tournament: Cup', 'Ben', 'Anna', 'lost']]);
    const anna = rows[1];
    eq('csv: the numbers of a game', [anna[0], anna[1], anna[8], anna[9], anna[10], anna[11], anna[13], anna[14], anna[15], anna[16], anna.length],
      ['2026-12-15', '20:05', 3, null, 60, 75.15, 50, 96, 15, 1, GAME_COLUMNS.length]);
    eq('csv: one player only', gameRows(H, { pid: 'b' }).length, 1);
    const T = { id: 't1', format: 'ko', players: [{ id: 'a', name: 'Anna' }, { id: 'b', name: 'Ben' }, { id: 'c', name: 'Cem' }] };
    const st = tournamentState(T, [{ ...H[0], id: 'h1', cfg: { tournament: { id: 't1', match: 'k0-1' } }, players: [{ id: 'b', name: 'Ben' }, { id: 'c', name: 'Cem' }], winner: 'b', score: { b: { legs: 2 }, c: { legs: 0 } } }]);
    const tr2 = tournamentRows(T, st, { stage: (m) => m.key, history: [{ id: 'h1', ts }] });
    eq('csv: tournament matches', tr2.matches, [['k0-1', 'Ben', 'Cem', '2–0', 'Ben', '2026-12-15 20:05'], ['k1-0', 'Anna', 'Ben', '', '', '']]);
  }

  // ---- hit map (hits.js, dartboard fill/pick)
  {
    const heat = { S20: 10, T20: 4, D20: 1, S1: 3, S5: 2, '25': 3, Bull: 1, Miss: 6 };
    eq('hits: number of a bed', [numberOf('T20'), numberOf('25'), numberOf('Bull'), numberOf('Miss')], [20, 25, 25, null]);
    eq('hits: per number', numberTotals(heat)[20], { total: 15, S: 10, D: 1, T: 4 });
    eq('hits: bulls as one number', numberTotals(heat)[25], { total: 4, S: 3, D: 1, T: 0 });
    eq('hits: summary', hitSummary(heat), { darts: 30, misses: 6, board: 24, beds: [1, 10], numbers: [2, 15] });
    const t20 = hitDetail(heat, 'T20');
    eq('hits: a tapped bed', [t20.n, t20.pct, t20.numTotal, t20.numPct, t20.split, t20.rank], [4, 13.3, 15, 50, { S: 66.7, D: 6.7, T: 26.7 }, 2]);
    const n20 = hitDetail(heat, 'N20');
    eq('hits: a tapped number', [n20.n, n20.pct, n20.rank], [15, 50, 1]);
    eq('hits: a number never hit', [hitDetail(heat, 'N7').n, hitDetail(heat, 'N7').rank], [0, null]);
    eq('hits: misses', hitDetail(heat, 'Miss'), { key: 'Miss', n: 6, pct: 20, number: null });
    const recs = [{ ts: 1000, hist: { a: { T20: 1 }, b: { S1: 2 } }, pos: { a: [[1, -103, 'T20']] } }, { ts: 2000, training: true, hist: { a: { T20: 2, Miss: 1 } } }];
    eq('hits: collected per player', collectHits(recs, 'a'), { heat: { T20: 3, Miss: 1 }, pos: [[1, -103, 'T20']] });
    const now = 2000 + 86400 * 3;
    eq('hits: filter by period and kind', [filterHistory(recs, { period: '7' }, now).length, filterHistory(recs, { period: 'all', kind: 'training' }, now).length,
      filterHistory(recs, { kind: 'games' }, now).length, filterHistory([{ ts: 10 }], { period: '7' }, 10 + 86400 * 8).length], [2, 1, 1, 0]);
    const svg = boardSVG({ fill: { heat, by: 'beds' }, pick: 'beds', sel: 'S20' });
    eq('hits: beds coloured, every bed tappable, the selection outlined',
      [(svg.match(/class="b-fill"/g) || []).length, (svg.match(/class="b-pick"/g) || []).length, (svg.match(/class="b-sel"/g) || []).length], [10, 82, 2]);   // S20, S1, S5: inner and outer single each
    const nsvg = boardSVG({ fill: { heat, by: 'numbers' }, pick: 'numbers', sel: 'N25' });
    eq('hits: numbers coloured and tappable', [(nsvg.match(/class="b-fill"/g) || []).length, (nsvg.match(/data-k="N/g) || []).length, (nsvg.match(/class="b-sel"/g) || []).length], [4, 21, 2]);
  }

  // ---- precision drills (precision.js, Precision, skill from distances, trainer)
  {
    const r1 = (v) => Math.round(v * 10) / 10;
    const o = offset('T20', 3, -108);
    eq('precision: offset at T20 (outward = up, clockwise = right)', [r1(o.u), r1(o.v), r1(o.dist)], [3, 5, 5.8]);
    const [x6, y6] = aimSpot('T6'), o6 = offset('T6', x6 + 4, y6 + 2);
    eq('precision: offset at T6 turned into the target frame', [r1(o6.v), r1(o6.u)], [4, 2]);
    eq('precision: bull frame is up/right', [offset('Bull', 2, -3).u, offset('Bull', 2, -3).v], [2, 3]);
    eq('precision: points per dart', [0, 4.9, 5, 12, 49.9, 50, 80].map(dartPoints), [10, 10, 9, 8, 1, 0, 0]);
    eq('precision: typed darts by their bed', [estDist('T20', 'T20'), Math.round(estDist('T20', 'S20')), Math.round(estDist('D16', 'D8')), estDist('T20', 'Miss')], [0, 31, 52, null]);   // D16 and D8 are neighbours
    const g = grouping([[0, 5], [2, 7], [-2, 6], [1, 4], [-1, 8], [0, 6]]);
    eq('precision: grouping', [g.n, r1(g.mean[0]), r1(g.mean[1]), r1(g.avgDist)], [6, 0, 6, 6.1]);
    eq('precision: drift found', biasOf(g), [{ axis: 'v', mm: 6, dir: 'out' }]);
    eq('precision: no drift without a clear offset', biasOf(grouping([[3, 3], [-3, -3], [3, -3], [-3, 3], [1, 0], [-1, 0]])), []);
    eq('precision: a stuck random source cannot hang it', randomTargets('rd', 5, () => 0.999).length, 5);
    const rs = randomTargets('rt', 50);
    eq('precision: random trebles', [rs.length, rs.every((tg) => /^T\d+$/.test(tg)), rs.every((tg, k) => !k || tg !== rs[k - 1])], [50, true, true]);

    const gm = new Precision({ target: 'T20', darts: 6 }, P('Ann'));
    gm.dart({ n: 20, m: 3, x: 0, y: -103 }); gm.dart({ n: 20, m: 1, x: 0, y: -115 }); gm.dart({ n: 20, m: 3 }); gm.next();
    gm.dart({ n: 1, m: 1 }); gm.dart({ n: 0, m: 0 }); gm.dart({ n: 20, m: 3, x: 1, y: -104 });
    const sm = gm.summary(0);
    eq('precision: a session', [sm.darts, sm.measured, sm.est, sm.hits, sm.points, sm.avgDist, sm.dist.scoring[0], gm.s.matchOver],
      [6, 3, 2, 3, 10 + 8 + 10 + 1 + 0 + 10, 4.5, 3, true]);   // typed S1 aiming at T20: ≈ 48 mm, 1 point
    const gr = new Precision({ target: 'rt', darts: 9 }, P('Ann', 'Ben'));
    const first = gr.target(0);
    for (let k = 0; k < 3; k++) gr.dart({ n: 0, m: 0 });
    gr.next();
    eq('precision: both players get the same random target', gr.target(1), first);
    for (let k = 0; k < 3; k++) gr.dart({ n: 0, m: 0 });
    gr.next();
    eq('precision: a new target every visit', [gr.target(0) !== first, gr.targets()[0].m], [true, 3]);
    eq('precision: the caller names it', gr.callTurn(0), 'target ' + gr.target(0));

    // the level from measured distances: darts thrown with sigma 18 mm come out near 18
    let seed = 7; const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const gauss = () => Math.sqrt(-2 * Math.log(Math.max(rand(), 1e-12))) * Math.cos(2 * Math.PI * rand());
    let s2 = 0; for (let k = 0; k < 400; k++) { const a = 18 * gauss(), b = 18 * gauss(); s2 += a * a + b * b; }
    const A = assess([{ ts: 1000, stype: 'precision', training: true, stats: { a: { dist: { scoring: [400, s2] } } } }], 'a', 2000);
    eq('precision: level from distances', [Math.abs(A.scoring.sigma - 18) < 1.5, A.scoring.enough, A.doubles.darts], [true, true, 0]);
    eq('precision: expected distance', Math.round(expectedDist(20) * 10) / 10, 25.1);

    const B = assess([{ ts: 1000, stype: 'precision', training: true, stats: { a: { dist: { scoring: [300, 2 * 300 * 400], doubles: [100, 2 * 100 * 400] } } } }], 'a', 2000);
    const pre = { lastCheck: 1500, overall: B.overall, scoring: B.scoring, doubles: B.doubles, checks: [] };
    const types = (board) => new Set(Array.from({ length: 12 }, (_, k) => nextDrill(pre, { focus: 'scoring' }, Array.from({ length: k }, (_, j) => ({ ts: j, cfg: { trainer: true, drill: ['precT20', 'x01', 't20', 't19', 'precRT'][j % 5] }, stats: { a: {} } })), 'a', 2000, { board }).type));
    eq('trainer: precision only with the board', [types(true).has('precision'), types(false).has('precision')], [true, false]);
    const all = allDrills(pre, {}, [], 'a');
    const pt = all.find((d) => d.id === 'precT20');
    eq('trainer: every drill to pick', [all.length >= 15, pt.goal.metric, pt.goal.value, pt.cfg.trainer, pt.board], [true, 'avgDist', Math.round(expectedDist(20 * 0.93)), true, true]);
    eq('trainer: drills without a level have no model goal', allDrills({ overall: { enough: false }, scoring: {}, doubles: {} }, {}, [], 'a').find((d) => d.id === 'precT20').goal, null);
  }

  const failed = results.filter((r) => !r.ok);
  return { total: results.length, failed: failed.length, failures: failed };
}
