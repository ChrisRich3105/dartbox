// Computer opponents. A bot aims where the game points (game.targets(): the checkout route,
// open numbers, the next target, …) and misses by a random amount: its throw lands at the aim
// point plus a normal spread of `sigma` mm in x and y. Averages, double rates and checkouts
// all follow from that one number. Bot darts carry their spot, like darts the board saw.
import { bedAt, parse } from './darts.js';

// sigma: spread in mm per axis. avg: rough 3-dart average when aiming at T20 (see tests).
export const BOT_LEVELS = [
  { id: 'beginner', name: 'Beginner', sigma: 70, avg: 28 },     // a quarter of the darts miss the board
  { id: 'casual', name: 'Casual', sigma: 40, avg: 37 },
  { id: 'club', name: 'Club', sigma: 22, avg: 49 },
  { id: 'league', name: 'League', sigma: 15, avg: 65 },
  { id: 'pro', name: 'Pro', sigma: 10, avg: 89 },
  { id: 'world', name: 'World class', sigma: 7.5, avg: 106 },   // ~40 % on the doubles
];export const botLevel = (id) => BOT_LEVELS.find((l) => l.id === id) || null;

/** bot player for a setup id 'bot:<level>:<n>' (null if it is no bot) */
export function botPlayer(id, translate = (x) => x) {
  const m = /^bot:([a-z]+):(\d+)$/.exec(String(id));
  const lv = m && botLevel(m[1]);
  // plain text: the caller reads names out loud (and the kiosk font has no robot emoji)
  return lv ? { id, name: `${translate(lv.name + ' Bot')}${+m[2] > 1 ? ' ' + m[2] : ''}`, bot: lv.id } : null;
}

const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const at = (n, r) => { const a = ((-90 + ORDER.indexOf(n) * 18) * Math.PI) / 180; return [r * Math.cos(a), r * Math.sin(a)]; };

/** aim point (mm, y down) for a game target spec {n, m} | {any: 'D'|'T'} */
export function aimPoint(t, sigma) {
  if (!t) return at(20, 103);
  if (t.any === 'D') return at(20, 166);
  if (t.any === 'T') return at(20, 103);
  if (t.n === 25) return t.m === 1 ? [0, -11] : [0, 0];
  // m = 0 (any part of the number): good bots go for the treble, weak ones for the fat single
  const r = { 1: 134, 2: 166, 3: 103 }[t.m] || (sigma <= 20 ? 103 : 134);
  return at(t.n, r);
}

function gauss(rand) {
  const u = Math.max(rand(), 1e-12), v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** where a throw at (ax, ay) with spread sigma lands -> dart {n, m, x, y} */
export function throwAt([ax, ay], sigma, rand = Math.random) {
  const x = Math.round((ax + sigma * gauss(rand)) * 2) / 2, y = Math.round((ay + sigma * gauss(rand)) * 2) / 2;
  const key = bedAt(x, y);
  return { ...(key === 'Miss' ? { n: 0, m: 0 } : parse(key)), x, y };
}

/** the bot's next dart in this game */
export function botDart(game, levelId, rand = Math.random) {
  const lv = botLevel(levelId) || BOT_LEVELS[2];
  const t = ((game.liveTargets ? game.liveTargets() : game.targets()) || [])[0];
  return throwAt(aimPoint(t, lv.sigma), lv.sigma, rand);
}
