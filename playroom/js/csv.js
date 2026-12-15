// CSV export: the history (one row per player and game) and a tournament (its matches and the
// final places) as spreadsheet files. German spreadsheets expect ";" between fields and a decimal
// comma, so the format follows the playroom's language; a BOM makes Excel read UTF-8.

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** one field: numbers with the decimal sign, text quoted when it has to be */
export function field(v, { sep = ',', decimal = '.' } = {}) {
  if (v === null || v === undefined) return '';
  let s = isNum(v) ? String(Math.round(v * 100) / 100) : String(v);
  if (isNum(v) && decimal !== '.') s = s.replace('.', decimal);
  if (/^[=+\-@]/.test(s) && !isNum(v)) s = "'" + s;                 // no formulas from player names
  return /["\n\r]/.test(s) || s.includes(sep) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** rows (the first is the head) as a CSV file's text; an empty row stays an empty line */
export function csvText(rows, opts = {}) {
  const line = (r) => r.map((v) => field(v, opts)).join(opts.sep || ',');
  return '\uFEFF' + rows.map(line).join('\r\n') + '\r\n';
}

/** ';' and ',' for German, ',' and '.' otherwise */
export const csvFormat = (lang) => (lang === 'de' ? { sep: ';', decimal: ',' } : { sep: ',', decimal: '.' });

const pad = (n) => String(n).padStart(2, '0');
const dateOf = (ts) => { const d = new Date(ts * 1000); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const timeOf = (ts) => { const d = new Date(ts * 1000); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const val = (v) => (v === undefined || v === null || v === '' ? null : v);

export const GAME_COLUMNS = ['Date', 'Time', 'Game', 'Kind', 'Player', 'Opponents', 'Result', 'Place', 'Legs', 'Sets', 'Darts',
  'Average', 'First 9', 'Checkout %', 'Highest checkout', 'Best leg', '180s', '140+', '100+', 'MPR', 'Score', 'Hit %'];

/**
 * history -> rows of GAME_COLUMNS, oldest first; pid: only that player. t: translates the words
 * (kind, result); title(type, title): a game's name; tourName(id): a tournament's name.
 */
export function gameRows(history, { pid = null, t = (s) => s, title = (type, ttl) => ttl || type, tourName = () => '' } = {}) {
  const rows = [];
  for (const r of [...history].sort((a, b) => (a.ts || 0) - (b.ts || 0))) {
    const players = r.players || [];
    for (const p of players) {
      if (pid && p.id !== pid) continue;
      const st = (r.stats && r.stats[p.id]) || {};
      const team = r.teams ? r.teams.find((ids) => ids.includes(p.id)) || [p.id] : [p.id];
      const opp = players.filter((x) => !team.includes(x.id)).map((x) => x.name).join(' & ');
      const tour = r.cfg && r.cfg.tournament;
      const kind = r.training ? t('Training') : tour ? `${t('Tournament')}${tourName(tour.id) ? ': ' + tourName(tour.id) : ''}` : r.league ? t('League') : t('Game');
      let result = '';
      if (!r.training && players.length > 1) {
        const winners = r.teams ? r.winners || [] : r.winner ? [r.winner] : [];
        result = r.partial ? t('not finished') : winners.includes(p.id) ? t('won') : winners.length || (r.places && r.places[p.id] > 1) ? t('lost') : t('draw');
      } else if (r.partial) result = t('not finished');
      const sc = r.score && r.score[p.id];
      rows.push([
        dateOf(r.ts || 0), timeOf(r.ts || 0), title(r.type, r.title), kind, p.name, opp, result,
        val(r.places && r.places[p.id]), val(sc && sc.legs), val(sc && +r.cfg?.sets > 1 ? sc.sets : null), val(st.darts),
        val(st.avg ?? st.ppv), val(st.first9), val(r.stype === 'x01' ? st.coPct : null), val(st.highCo), val(st.bestLeg),
        val(st.t180), val(st.t140), val(st.t100), val(st.mpr), val(st.score ?? st.total ?? st.best), val(st.hitPct ?? st.successPct),
      ]);
    }
  }
  return rows;
}

export const MATCH_COLUMNS = ['Stage', 'Player 1', 'Player 2', 'Score', 'Winner', 'Date'];
export const PLACE_COLUMNS = ['Place', 'Player'];

/** a tournament's matches (played and open) and, when it is over, the places */
export function tournamentRows(T, st, { t = (s) => s, stage = (m) => '', history = [] } = {}) {
  const name = (id) => (T.players.find((p) => p.id === id) || {}).name || '';
  const when = Object.fromEntries(history.filter((r) => r.id).map((r) => [r.id, r.ts || 0]));
  const matches = st.matches.map((m) => [
    stage(m), name(m.a), name(m.b),
    m.result && m.result.score ? `${m.result.score[0]}–${m.result.score[1]}` : '',
    m.winner ? name(m.winner) : m.result ? t('draw') : '',
    m.result && when[m.result.hid] ? `${dateOf(when[m.result.hid])} ${timeOf(when[m.result.hid])}` : '',
  ]);
  const places = st.places.flatMap((p) => p.ids.map((id) => [p.place, name(id)]));
  return { matches, places };
}
