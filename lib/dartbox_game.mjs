// dartbox-game: runs the playroom's games on the box (127.0.0.1:8082, behind dartbox-playroom).
//
// The playroom's own game code (playroom/js: engine, games, bots, host.js) hosts the game here,
// so it goes on while no screen is open: darts the board detects count, bots throw, results are
// saved. Every screen is a view of this game and sends its input here. dartbox-playroom (Python)
// passes /api/game* through; everything else (history, players, board) this service reads and
// writes through dartbox-playroom's API, like a browser.
//
//   GET  /api/game?since=<rev>&client=<id>&kiosk=1   the game; with since, waits (up to 25 s) for
//                                                    a newer revision and returns the events since
//   POST /api/game/start   {game: <Game.toJSON()>, board, client}   host this game (replaces any)
//   POST /api/game/action  {action, dart?, index?, on?, since?}     see host.js ACTIONS
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const env = process.env;
const PORT = +(env.DARTBOX_GAME_PORT || 8082);
const API = env.DARTBOX_PLAYROOM_API || `http://127.0.0.1:${env.DARTBOX_PLAYROOM_PORT || 8081}/api/`;
const WAIT_MS = 25000;            // long-poll
const WATCH_MS = 35000;           // a screen that asked within this time is watching
const KIOSK_MS = 35000;

function playroomDir() {
  if (env.DARTBOX_PLAYROOM_STATIC) return env.DARTBOX_PLAYROOM_STATIC;
  const repo = path.join(HERE, '..', 'playroom');
  return fs.existsSync(path.join(repo, 'js', 'host.js')) ? repo : '/usr/local/share/dartbox/playroom';
}

async function send(method, p, body) {
  const r = await fetch(API + p, {
    method, headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20000),
  });
  return r.json().catch(() => ({}));
}

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

export async function main() {
  const dir = playroomDir();
  const imp = (f) => import(pathToFileURL(path.join(dir, 'js', f)).href);
  const [{ Host }, { GAMES }, { TRAININGS }] = await Promise.all([imp('host.js'), imp('games.js'), imp('training.js')]);
  const BY_ID = Object.fromEntries([...GAMES, ...TRAININGS].map((G) => [G.id, G]));
  const restore = (data) => {
    const G = data && BY_ID[data.type];
    if (!G || !data.s) return null;
    try { return new G(data.cfg, [], data); } catch { return null; }
  };

  // ---- screens: who is watching (bots wait for someone), is the box's own screen among them
  const screens = new Map();                          // client -> {t, kiosk}
  const seen = (client, kiosk) => { if (client) screens.set(String(client).slice(0, 40), { t: Date.now(), kiosk }); };
  const watched = () => { const now = Date.now(); return [...screens.values()].some((s) => now - s.t < WATCH_MS); };
  const kioskWatching = () => { const now = Date.now(); return [...screens.values()].some((s) => s.kiosk && now - s.t < KIOSK_MS); };

  const waiting = new Set();                          // long-polls: {since, done}
  const host = new Host({
    hostId: 'box', send, restore,
    later: (fn, ms) => setTimeout(fn, ms), cancel: (h) => clearTimeout(h), now: () => Date.now(),
    botsAllowed: watched,
    onChange: () => { for (const w of [...waiting]) w.done(); },
  });
  const boot = Math.random().toString(36).slice(2, 10);   // screens notice a restart (revisions start over)
  const snapshot = (since) => ({ ...host.snapshot(since), boot, kiosk: kioskWatching() });

  // ---- resume the game the box was running (or one a screen hosted that has gone quiet)
  for (let k = 0; k < 30; k++) {
    try {
      const a = await send('GET', 'active');
      if (a && a.game && (a.hostId === 'box' || Date.now() - (a.beat || 0) > 15000)) {
        const g = restore(a.game);
        if (g) {
          host.start(g, { board: a.game.board !== false, gid: a.game.gid || null, hid: a.game.hid || null, leader: a.game.leader || null });
          log('resumed', a.title);
        }
      }
      break;
    } catch { await new Promise((r) => setTimeout(r, 2000)); }       // dartbox-playroom not up yet
  }
  setInterval(() => { if (host.game) host.saveNow(); }, 10000);      // heartbeat: the board watch sees a game is on

  // ---- the board: read like a screen does, also while no screen is open – and while no game runs,
  // so a new game knows at once what is in the board (see Host.resetBoard)
  let seq = null;
  const boardLoop = async () => {
    let wait = 350;
    try {
      let st;
      try { st = await send('GET', 'board' + (seq !== null ? '?since=' + seq : '')); } catch { st = { ok: false, throws: [] }; wait = 1000; }
      seq = st.live && Number.isFinite(st.seq) ? st.seq : null;
      if (st.live) wait = 0;
      host.boardInput(st);
    } catch (e) { log('board:', e.message); wait = 1000; } finally { setTimeout(boardLoop, wait); }
  };
  boardLoop();

  // ---- HTTP
  const reply = (res, code, body) => {
    const data = Buffer.from(JSON.stringify(body));
    res.writeHead(code, { 'Content-Type': 'application/json', 'Content-Length': data.length, 'Cache-Control': 'no-store' });
    res.end(data);
  };
  const readBody = (req) => new Promise((resolve) => {
    const parts = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n <= 5e6) parts.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(parts).toString() || '{}')); } catch { resolve({}); } });
  });
  let chain = Promise.resolve();                     // actions one after another
  const serial = (fn) => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; };

  const srv = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const q = url.searchParams;
    try {
      if (req.method === 'GET' && url.pathname === '/api/game') {
        seen(q.get('client'), q.get('kiosk') === '1');
        host.scheduleBot();                            // a screen is back: bots may go on
        const since = /^\d{1,12}$/.test(q.get('since') || '') ? +q.get('since') : null;
        // behind: what happened since; ahead (this service restarted) or none: the whole game
        if (since === null || since !== host.rev) return reply(res, 200, snapshot(since !== null && since < host.rev ? since : null));
        const w = { done: null };
        const timer = setTimeout(() => w.done(), WAIT_MS);
        w.done = () => { clearTimeout(timer); waiting.delete(w); if (!res.writableEnded) reply(res, 200, snapshot(since)); };
        waiting.add(w);
        req.on('close', () => { clearTimeout(timer); waiting.delete(w); });
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/game/start') {
        const b = await readBody(req);
        return reply(res, ...(await serial(async () => {
          const g = restore(b.game);
          if (!g) return [400, { error: 'unknown game' }];
          seen(b.client, !!b.kiosk);
          const since = host.rev;
          host.start(g, { board: b.board !== false, leader: b.leader || b.client ? String(b.leader || b.client).slice(0, 40) : null });
          log('start', g.constructor.title, g.people.map((p) => p.name).join(', '));
          return [200, { ok: true, ...snapshot(since) }];
        })));
      }
      if (req.method === 'POST' && url.pathname === '/api/game/action') {
        const b = await readBody(req);
        return reply(res, ...(await serial(async () => {
          seen(b.client, !!b.kiosk);
          const since = Number.isInteger(b.since) && b.since <= host.rev ? b.since : null;
          const r = await host.action(b);
          return [r.ok || r.error === 'bot' || r.error === 'no game' ? 200 : 400, { ...r, ...snapshot(since) }];
        })));
      }
      reply(res, 404, { error: 'not found' });
    } catch (e) {
      log('error', e && e.stack);
      if (!res.writableEnded) reply(res, 500, { error: 'internal error' });
    }
  });
  srv.listen(PORT, '127.0.0.1', () => log(`dartbox-game listening on 127.0.0.1:${PORT}, playroom code from ${dir}`));

  const stop = async () => { try { await host.saveNow(); } finally { process.exit(0); } };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
