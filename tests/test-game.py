#!/usr/bin/env python3
"""End-to-end test of games running on the box: dartbox-playroom (Python) + dartbox-game (Node)
against the fake board manager of test-board.py. No browser is open: darts the board detects
must count anyway. Needs python3 and node:  python3 tests/test-game.py"""
import importlib.util
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.join(HERE, "..")
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("tb", os.path.join(HERE, "test-board.py"))
tb = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tb)
eq, wait_for = tb.eq, tb.wait_for


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def dart(name, n, m):
    bed = {1: "Single", 2: "Double", 3: "Treble"}[m]
    return {"segment": {"name": name, "number": n, "multiplier": m, "bed": bed}, "coords": {"x": 0.0, "y": 0.5}}


def main():
    if not shutil.which("node"):
        print("test-game: node not installed - skipped")
        return 0
    bm = tb.FakeBM()
    tmp = tempfile.mkdtemp(prefix="dartbox-game-test-")
    conf = os.path.join(tmp, "dartbox.conf")
    with open(conf, "w") as f:
        f.write(f"BOARD_MANAGER_URL=http://127.0.0.1:{bm.port}\n")
    pport, gport = free_port(), free_port()
    env = dict(os.environ, DARTBOX_CONF=conf, DARTBOX_PLAYROOM_DATA=os.path.join(tmp, "data"), DARTBOX_PLAYROOM_PORT=str(pport),
               DARTBOX_VAR=os.path.join(tmp, "var"), PYTHONDONTWRITEBYTECODE="1", DARTBOX_GAME_PORT=str(gport),
               DARTBOX_GAME_URL=f"http://127.0.0.1:{gport}")
    procs = {}

    def start(name):
        cmd = [sys.executable, os.path.join(REPO, "bin", "dartbox-playroom")] if name == "playroom" else ["node", os.path.join(REPO, "bin", "dartbox-game")]
        procs[name] = subprocess.Popen(cmd, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)

    base = f"http://127.0.0.1:{pport}/api/"

    def req(method, path, body=None, timeout=40):
        r = urllib.request.Request(base + path, data=None if body is None else json.dumps(body).encode(), method=method,
                                   headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(r, timeout=timeout) as resp:
                return resp.status, json.loads(resp.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read() or b"{}")

    get = lambda p: req("GET", p)[1]                                                  # noqa: E731
    act = lambda **a: req("POST", "game/action", a)[1]                                # noqa: E731

    def throws(*ds):
        bm.state["throws"] = list(ds)
        bm.state["status"] = "Throw" if ds else "Takeout in progress"
        bm.push_state()

    try:
        start("playroom")
        wait_for(lambda: tb._up(base), 10)
        eq("game: 503 while the game service is not running", req("GET", "game")[0], 503)
        start("game")
        eq("game: service up", wait_for(lambda: req("GET", "game")[0] == 200, 10), True)
        g0 = get("game")
        eq("game: no game yet", (g0["game"], isinstance(g0["rev"], int), bool(g0["boot"])), (None, True, True))

        # a new X01 101 for A and B, made by the playroom's own code
        js = ("import('%s').then((m) => console.log(JSON.stringify(new m.X01({ start: 101 }, "
              "[{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]).toJSON())))") % (os.path.join(REPO, "playroom", "js", "games.js"))
        gj = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", js], text=True))
        throws(dart("S5", 5, 1))                                                        # a dart left in the board
        time.sleep(0.5)
        code, st = req("POST", "game/start", {"game": gj, "board": True, "client": "phone1", "leader": "dev1"})
        eq("game: started", (code, st["game"]["type"], st["leader"], bool(st["gid"])), (200, "x01", "dev1", True))
        gid = st["gid"]
        eq("game: saved on the box", wait_for(lambda: (get("active") or {}).get("hostId") == "box", 3), True)

        # nobody is watching any more: the board's darts count all the same
        time.sleep(0.5)
        throws(dart("S5", 5, 1), dart("T20", 20, 3))
        eq("game: a board dart counts with no screen open", wait_for(lambda: get("game")["game"]["s"]["g"]["rem"][0] == 41, 5), True)
        throws()
        eq("game: pulling the darts is Next", wait_for(lambda: get("game")["game"]["s"]["cur"] == 1, 5), True)

        # a long-poll wakes on a change
        rev = get("game")["rev"]
        res = {}

        def poll():
            t0 = time.monotonic()
            res["r"] = get(f"game?since={rev}&client=tv&kiosk=1")
            res["dt"] = time.monotonic() - t0
        th = threading.Thread(target=poll)
        th.start()
        time.sleep(0.6)
        r = act(action="dart", dart={"n": 1, "m": 1}, client="phone1")
        th.join(10)
        eq("game: an action", (r["ok"], r["game"]["s"]["g"]["rem"][1]), (True, 100))
        eq("game: the long-poll wakes with the events", (res["r"]["rev"] > rev, 0.4 < res["dt"] < 5,
                                                         any(e["type"] == "dart" for x in res["r"]["events"] for e in x["events"])), (True, True, True))
        eq("game: the box's screen is watching", get("game?client=tv&kiosk=1")["kiosk"], True)
        eq("game: unknown action refused", req("POST", "game/action", {"action": "explode"})[0], 400)
        act(action="next")

        # the game service restarts mid-game: the same game goes on
        procs["game"].terminate()
        procs["game"].wait(5)
        start("game")
        eq("game: resumed after a restart", wait_for(lambda: req("GET", "game")[0] == 200 and (get("game").get("gid") == gid), 10), True)
        eq("game: nothing lost", get("game")["game"]["s"]["g"]["rem"], [41, 100])
        eq("game: still knows the device that started it (its sounds)", get("game")["leader"], "dev1")

        # A checks out on the board: the result is saved by the box
        time.sleep(1.0)
        throws(dart("S1", 1, 1))
        throws(dart("S1", 1, 1), dart("D20", 20, 2))
        eq("game: match over", wait_for(lambda: get("game")["game"]["s"]["matchOver"], 5), True)
        eq("game: history saved by the box", wait_for(lambda: bool(get("game").get("hid")), 5), True)
        hist = get("history")
        eq("game: the record", (len(hist), hist[0]["winner"], hist[0]["score"]["a"]["legs"], hist[0]["id"] == get("game")["hid"]), (1, "a", 1, True))
        r = act(action="close")
        eq("game: closed", (r["ok"], r["game"], get("active")), (True, None, None))
    finally:
        for p in procs.values():
            p.terminate()
        outs = {k: p.communicate(timeout=5)[0] for k, p in procs.items()}
        if tb.fails:
            for k, o in outs.items():
                print(f"--- {k}\n{o}")
    print("game tests:", "FAILED" if tb.fails else "ok")
    return 1 if tb.fails else 0


if __name__ == "__main__":
    sys.exit(main())
