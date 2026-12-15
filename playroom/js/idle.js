// Idle screen: what the box's screen shows while nobody plays – the clock, a running tournament,
// the latest results, the league table, the house records and who threw today. Only slides with
// something to show are made; the page (app.js) turns them into HTML and cycles through them.
import { RECORDS, personalBests, activity } from './records.js';

export const SLIDE_MS = 12000;
export const IDLE_CHOICES = [0, 1, 3, 5, 10, 30];          // minutes; 0 = never
const RECENT = 6;
const isBot = (id) => String(id).startsWith('bot:');

/**
 * history: all records; players: [{id, name}]; now: seconds.
 * league: [{name, rating, games, provisional}] best first, or null; tournaments: [{name, …}] to show as they are.
 * Returns [{kind: 'clock' | 'tournament' | 'results' | 'league' | 'records' | 'today', …}].
 */
export function idleSlides({ history = [], players = [], now = Date.now() / 1000, league = null, tournaments = [] }) {
  const names = Object.fromEntries(players.map((p) => [p.id, p.name]));
  const people = players.filter((p) => !isBot(p.id));
  const today = people.map((p) => ({ name: p.name, ...activity(history, p.id, now) }))
    .filter((a) => a.today > 0 || a.streak >= 2)
    .sort((a, b) => (b.today - a.today) || (b.streak - a.streak));
  const slides = [{ kind: 'clock', darts: today.reduce((a, r) => a + r.today, 0), players: today.filter((r) => r.today > 0).length }];

  for (const T of tournaments) slides.push({ kind: 'tournament', ...T });

  const recent = history.filter((r) => !r.training && !r.partial && (r.players || []).length >= 2)
    .sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, RECENT)
    .map((r) => ({
      ts: r.ts || 0, title: r.title || r.type, league: !!r.league, tournament: !!(r.cfg && r.cfg.tournament),
      names: (r.players || []).map((p) => names[p.id] || p.name),
      winner: r.teams ? (r.winners || []).map((id) => names[id] || id).join(' & ') : r.winner ? names[r.winner] || (r.players.find((p) => p.id === r.winner) || {}).name : '',
      score: r.score && (r.players || []).length === 2 ? r.players.map((p) => (r.score[p.id] ? (+r.cfg?.sets > 1 ? r.score[p.id].sets : r.score[p.id].legs) : '')).join('–') : '',
    }));
  if (recent.length) slides.push({ kind: 'results', items: recent });

  if (league && league.length >= 2) slides.push({ kind: 'league', rows: league.slice(0, 8) });

  // house records: the best of everyone, with the name of whoever holds it
  const records = [];
  const bests = people.map((p) => ({ p, b: personalBests(history, p.id) }));
  for (const r of RECORDS) {
    let top = null;
    for (const { p, b } of bests) {
      const x = b[r.id];
      if (x && (!top || (r.up ? x.v > top.v : x.v < top.v) || (x.v === top.v && x.ts < top.ts))) top = { id: r.id, label: r.label, v: x.v, ts: x.ts, name: p.name };
    }
    if (top) records.push(top);
  }
  if (records.length) slides.push({ kind: 'records', items: records });

  if (today.length) slides.push({ kind: 'today', items: today.slice(0, 8) });
  return slides;
}
