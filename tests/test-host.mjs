// Tests for the game host (playroom/js/host.js) with fake timers and a fake API:
//   node tests/test-host.mjs
const R = '../playroom/js/';
const { Host, BOT_UNDO_PAUSE_MS } = await import(R + 'host.js');
const { X01 } = await import(R + 'games.js');
const { X01Training } = await import(R + 'training.js');
const { parse } = await import(R + 'darts.js');

let fails = 0, total = 0;
function eq(name, got, want) {
  total++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { fails++; console.error(`FAIL ${name}\n     got:  ${JSON.stringify(got)}\n     want: ${JSON.stringify(want)}`); }
}
const tick = () => new Promise((r) => setTimeout(r, 0));

function fakeIO({ bots = true } = {}) {
  let t = 0, n = 0;
  const io = {
    hostId: 'test', sent: [], timers: [], changes: [],
    async send(method, path, body) { io.sent.push([method, path, body]); return method === 'POST' && path === 'history' ? { id: 'h' + ++n } : {}; },
    later(fn, ms) { const h = { fn, at: t + ms }; io.timers.push(h); return h; },
    cancel(h) { const k = io.timers.indexOf(h); if (k >= 0) io.timers.splice(k, 1); },
    now: () => t,
    botsAllowed: () => bots,
    onChange(c) { io.changes.push(c); },
    run(ms) {                                       // let ms pass, firing due timers in order
      const end = t + ms;
      for (;;) {
        const due = io.timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        io.timers.splice(io.timers.indexOf(due), 1);
        t = Math.max(t, due.at);
        due.fn();
      }
      t = end;
    },
    calls: (m, p) => io.sent.filter(([mm, pp]) => mm === m && pp === p),
  };
  return io;
}
const P = (...names) => names.map((nm, i) => ({ id: 'p' + i, name: nm }));
const B = (...ds) => ({ ok: true, throws: ds.map((d) => parse(d)) });

// ---------------- board input
{
  const io = fakeIO(), h = new Host(io);
  h.start(new X01({ start: 301 }, P('A', 'B')));
  h.boardInput(B('T20'));                                         // already in the board at the start
  eq('board: darts in the board at the start are ignored', h.game.s.visit.length, 0);
  h.boardInput(B('T20', 'T20'));
  h.boardInput(B('T20', 'T20', 'T20', 'T20'));
  eq('board: new darts count', [h.game.g.rem[0], h.game.s.visit.length], [121, 3]);
  h.boardInput(B());
  eq('board: pulled darts start the next visit', [h.game.cur, h.game.s.visit.length], [1, 0]);
  h.boardInput({ ok: false });
  h.boardInput(B('S1', 'S1'));                                    // thrown while the board was out of reach
  eq('board: darts thrown during a gap still count', h.game.g.rem[1], 299);
  h.boardInput(B('S1', 'S1', 'S5'));
  h.correct(2, parse('T5'));
  h.boardInput(B());                                               // next visit: the last one is reported
  eq('board: corrections are reported per visit', io.calls('POST', 'board/quality').map((c) => c[2]), [{ darts: 3, corrected: 0 }, { darts: 3, corrected: 1 }]);
  h.boardOn = false;
  h.boardInput(B('T20'));
  eq('board: off – nothing counts', h.game.s.visit.length, 0);
}

// ---------------- a new game starts from the board's last state
{
  const io = fakeIO(), h = new Host(io);
  h.boardInput(B('S5', 'S5'));                                      // read before any game runs
  h.start(new X01({ start: 301 }, P('A', 'B')));
  h.boardInput(B('S5', 'S5', 'T20'));                               // the long-poll's first answer brings a dart
  eq('board: the first dart of a new game counts', h.game.g.rem[0], 241);
  h.start(new X01({ start: 301 }, P('A', 'B')));                    // a rematch with the darts still in the board
  h.boardInput(B('S5', 'S5', 'T20', 'T19'));
  eq('board: also after a rematch', h.game.g.rem[0], 244);
}

// ---------------- actions, bots, history, the event log
{
  const io = fakeIO(), h = new Host(io);
  h.start(new X01({ start: 101 }, [{ id: 'a', name: 'A' }, { id: 'bot:pro:1', name: 'Pro', bot: 'pro' }]), { leader: 'tab1' });
  const r0 = h.rev;
  await h.action({ action: 'dart', dart: { n: 20, m: 3 } });
  await h.action({ action: 'next' });
  eq('actions: a dart and next', [h.game.g.rem[0], h.game.cur], [41, 1]);
  eq('actions: no dart for the bot', await h.action({ action: 'dart', dart: { n: 1, m: 1 } }), { ok: false, error: 'bot' });
  eq('actions: unknown action', (await h.action({ action: 'boom' })).ok, false);
  io.run(1500);
  eq('bots: the bot throws by itself', h.game.s.visit.length, 1);
  await h.action({ action: 'undo' });
  io.run(BOT_UNDO_PAUSE_MS - 100);
  eq('bots: wait after an undo', h.game.s.visit.length, 0);
  io.run(10000);
  eq('bots: then carry on', h.game.cur, 0);
  const snap = h.snapshot(r0);
  eq('log: events since a revision', [snap.events.length > 3, snap.events.some((e) => e.events.some((x) => x.type === 'dart')), snap.leader], [true, true, 'tab1']);
  const old = new Host(fakeIO());
  old.start(new X01({}, P('A', 'B')));
  for (let k = 0; k < 250; k++) old.change([], true);
  eq('log: too old a revision -> start over', [old.snapshot(1).events, old.snapshot(old.rev - 2).events.length], [null, 2]);
  // A checks out 41
  for (const d of ['S1', 'D20']) await h.action({ action: 'dart', dart: parse(d) });
  await h.saving; await tick();
  eq('history: saved once when the match is over', [h.game.s.matchOver, io.calls('POST', 'history').length, h.hid], [true, 1, 'h1']);
  const rec = io.calls('POST', 'history')[0][2];
  eq('history: the record', [rec.winner, rec.score.a, rec.players.map((p) => p.id)], ['a', { legs: 1, sets: 0 }, ['a', 'bot:pro:1']]);
  await h.action({ action: 'undo' });
  await h.action({ action: 'dart', dart: parse('D20') });
  await h.saving; await tick();
  eq('history: undo and finish again replaces the record', [io.calls('DELETE', 'history/h1').length, io.calls('POST', 'history').length, h.hid], [1, 2, 'h2']);
  io.run(100);
  const act = io.calls('PUT', 'active').pop()[2];
  eq('autosave: the game in /api/active', [act.hostId, act.matchOver, act.game.type, act.game.gid === h.gid, act.game.hid], ['test', true, 'x01', true, 'h2']);
  await h.action({ action: 'close' });
  eq('close: no game, /api/active removed', [h.game, io.calls('DELETE', 'active').length, h.snapshot().game], [null, 1, null]);
}

// ---------------- bots wait for someone to watch
{
  const io = fakeIO({ bots: false }), h = new Host(io);
  h.start(new X01({ start: 101 }, [{ id: 'bot:pro:1', name: 'Pro', bot: 'pro' }, { id: 'a', name: 'A' }]));
  io.run(5000);
  eq('bots: nobody watching – no throws', h.game.s.visit.length, 0);
}

// ---------------- ending a training session keeps the darts
{
  const io = fakeIO(), h = new Host(io);
  h.start(new X01Training({ start: 501 }, P('A')));
  for (const d of ['T20', 'T20', 'T20']) await h.action({ action: 'dart', dart: parse(d) });
  await h.action({ action: 'next' });
  await h.action({ action: 'end' });
  const rec = io.calls('POST', 'history')[0];
  eq('end: a training session is saved as partial', [!!rec, rec && rec[2].partial, h.game], [true, true, null]);
  const io2 = fakeIO(), h2 = new Host(io2);
  h2.start(new X01({}, P('A', 'B')));
  await h2.action({ action: 'dart', dart: parse('T20') });
  await h2.action({ action: 'end' });
  eq('end: a match without a result is not saved', io2.calls('POST', 'history').length, 0);
}

console.log(`${total - fails}/${total} host checks passed`);
process.exit(fails ? 1 : 0);
