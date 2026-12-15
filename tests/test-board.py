#!/usr/bin/env python3
"""Tests for lib/dartbox_board.py (websocket client, board watch, detection quality) and the
playroom's use of them against a fake board manager. Runs anywhere:  python3 tests/test-board.py"""
import base64
import hashlib
import json
import os
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(HERE, "..", "lib"))
import dartbox_board as B  # noqa: E402

fails = 0


def eq(name, got, want):
    global fails
    if got != want:
        fails += 1
        print(f"FAIL {name}\n     got:  {got!r}\n     want: {want!r}")


# ------------------------------------------------------------------ fake board manager
def frame(op, payload, fin=True):
    """server frame (unmasked)"""
    n = len(payload)
    head = bytes([(0x80 if fin else 0) | op])
    head += bytes([n]) if n < 126 else bytes([126]) + struct.pack(">H", n) if n < 65536 else bytes([127]) + struct.pack(">Q", n)
    return head + payload


def read_client_frame(sock):
    """one masked client frame -> (op, payload)"""
    def exact(n):
        b = b""
        while len(b) < n:
            c = sock.recv(n - len(b))
            if not c:
                raise ConnectionError
            b += c
        return b
    b0, b1 = exact(2)
    n = b1 & 0x7F
    if n == 126:
        n = struct.unpack(">H", exact(2))[0]
    elif n == 127:
        n = struct.unpack(">Q", exact(8))[0]
    mask = exact(4)
    data = bytes(x ^ mask[i % 4] for i, x in enumerate(exact(n)))
    return b0 & 0x0F, data


class FakeBM:
    """HTTP board manager with /api/state, /api/system, commands and the /api/events websocket."""

    def __init__(self):
        self.state = {"connected": True, "running": True, "status": "Throw", "event": "", "throws": []}
        self.calls = []
        self.sockets = []
        self.pongs = []
        bm = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_GET(self):
                if self.path == "/api/events" and self.headers.get("Upgrade", "").lower() == "websocket":
                    key = self.headers["Sec-WebSocket-Key"]
                    acc = base64.b64encode(hashlib.sha1((key + B.WebSocket.GUID).encode()).digest()).decode()
                    self.wfile.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                                      f"Sec-WebSocket-Accept: {acc}\r\n\r\n").encode())
                    self.wfile.flush()
                    bm.sockets.append(self.connection)
                    try:
                        while True:
                            op, data = read_client_frame(self.connection)
                            if op == 0xA:
                                bm.pongs.append(data)
                            if op == 0x8:
                                break
                    except (OSError, ConnectionError):
                        pass
                    self.close_connection = True
                    return
                if self.path == "/api/state":
                    body = json.dumps(bm.state).encode()
                elif self.path == "/api/system":
                    body = json.dumps({"status": {"version": "2.1.0", "calibrated": True}, "turn": bm.state,
                                       "camState": {"isOpened": True, "isRunning": True},
                                       "camStats": [{"id": 0, "fps": 30}], "calibration": {"cams": [{"calibrated": True}]},
                                       "vantage": {"motion": {"isHand": False, "isStable": True}}}).encode()
                else:
                    self.send_response(404)
                    self.end_headers()
                    return
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def do_POST(self):
                bm.calls.append(self.path)
                if self.path == "/api/reset":
                    bm.state.update(status="Throw", throws=[])
                self.send_response(200)
                self.send_header("Content-Length", "0")
                self.end_headers()

            do_PUT = do_POST

        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
        self.port = self.srv.server_address[1]
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()

    def push(self, raw):
        """send a text message to every connected websocket"""
        for s in list(self.sockets):
            try:
                s.sendall(frame(0x1, raw.encode()))
            except OSError:
                self.sockets.remove(s)

    def push_state(self):
        self.push(json.dumps({"type": "state", "data": self.state}))


def wait_for(cond, timeout=5.0):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if cond():
            return True
        time.sleep(0.02)
    return False


# ------------------------------------------------------------------ websocket client
def test_websocket():
    bm = FakeBM()
    eq("ws url", B.ws_url(f"http://127.0.0.1:{bm.port}"), f"ws://127.0.0.1:{bm.port}/api/events")
    eq("wss url", B.ws_url("https://board.local:3180/x"), "wss://board.local:3180/api/events")
    ws = B.WebSocket(f"ws://127.0.0.1:{bm.port}/api/events")
    ws.settimeout(3)
    wait_for(lambda: bm.sockets)
    s = bm.sockets[0]
    s.sendall(frame(0x1, b'{"a":1}'))
    eq("ws small text", ws.recv(), '{"a":1}')
    big = json.dumps({"x": "y" * 70000})
    s.sendall(frame(0x1, big.encode()))
    eq("ws 64-bit length", ws.recv(), big)
    mid = "z" * 300
    s.sendall(frame(0x1, mid.encode()))
    eq("ws 16-bit length", ws.recv(), mid)
    s.sendall(frame(0x9, b"hi") + frame(0x1, b"part1-", fin=False) + frame(0x0, b"part2"))
    eq("ws fragments + ping in between", ws.recv(), "part1-part2")
    eq("ws ping answered", wait_for(lambda: bm.pongs == [b"hi"]), True)
    s.sendall(frame(0x8, struct.pack(">H", 1000)))
    eq("ws close", ws.recv(), None)
    ws.close()
    try:
        B.WebSocket(f"ws://127.0.0.1:{bm.port}/api/nothing")
        eq("ws refused handshake", "connected", "WSError")
    except B.WSError:
        pass
    bm.srv.shutdown()


def test_event_stream():
    bm = FakeBM()
    got, live = [], []
    es = B.EventStream(lambda: f"ws://127.0.0.1:{bm.port}/api/events", got.append, live.append)
    es.start()
    eq("stream live", wait_for(lambda: live == [True]), True)
    wait_for(lambda: bm.sockets)
    bm.push('{"type":"state"}')
    eq("stream message", wait_for(lambda: got == ['{"type":"state"}']), True)
    for s in bm.sockets:                       # board manager goes away -> not live, reconnects
        s.shutdown(socket.SHUT_RDWR)
    bm.sockets.clear()
    eq("stream lost", wait_for(lambda: live[:2] == [True, False]), True)
    eq("stream reconnects", wait_for(lambda: live[:3] == [True, False, True], 5), True)
    es.stop()
    bm.srv.shutdown()


# ------------------------------------------------------------------ watch rules (synthetic time)
ST = {"ok": True, "running": True, "status": "throw", "throws": []}
TAKEOUT = dict(ST, status="takeoutinprogress")


def info(hand=None, stable=True, fps=(30, 30, 30)):
    return {"ok": True, "running": True, "cams_open": True, "cams": [{"fps": f} for f in fps],
            "motion": None if hand is None else {"isHand": hand, "isStable": stable}}


def run(w, t0, t1, st, inf, step=2, **kw):
    acts = []
    t = t0
    while t <= t1:
        acts += [(t, a) for a in w.step(t, st, inf, **kw)]
        t += step
    return acts


def test_takeout():
    w = B.BoardWatch()
    eq("takeout: reset after 10 s on an empty board", run(w, 0, 12, TAKEOUT, info()), [(10, "reset")])
    acts = run(w, 14, 60, TAKEOUT, info())
    eq("takeout: at most 3 resets in a row", [a for _, a in acts], ["reset", "reset"])
    run(w, 62, 62, dict(ST, throws=[{"n": 20, "m": 1}]), info())          # a dart counts again
    eq("takeout: a dart allows resets again", run(w, 64, 76, TAKEOUT, info()), [(74, "reset")])
    w = B.BoardWatch()
    eq("takeout: not with darts in the board", run(w, 0, 30, dict(TAKEOUT, throws=[{"n": 1, "m": 1}]), info()), [])
    eq("takeout: not with a hand at the board", run(w, 0, 30, TAKEOUT, info(hand=True)), [])
    eq("takeout: not when switched off", run(B.BoardWatch(), 0, 30, TAKEOUT, info(), autofix=False), [])
    eq("takeout: not while stopped", run(B.BoardWatch(), 0, 30, dict(TAKEOUT, running=False), info()), [])


def test_hand():
    w = B.BoardWatch()
    acts = run(w, 0, 70, ST, info(hand=True))
    eq("hand: restart once after a still minute", acts, [(60, "redetect")])
    eq("hand: warning", w.warnings(70), [{"kind": "hand", "restarted": True}])
    eq("hand: no second restart while it stays", run(w, 72, 200, ST, info(hand=True)), [])
    run(w, 202, 202, ST, info(hand=False))
    eq("hand: warning ends with the hand", w.warnings(202), [])
    eq("hand: back within a minute = same case, no restart", run(w, 220, 300, ST, info(hand=True)), [])
    run(w, 302, 372, ST, info(hand=False))
    eq("hand: gone a minute -> a new case may restart", run(w, 374, 440, ST, info(hand=True)), [(434, "redetect")])

    w = B.BoardWatch()
    moving = []
    for k in range(0, 200, 2):                 # someone at the board: the picture keeps moving
        moving += w.step(k, ST, info(hand=True, stable=(k % 6 == 0)))
    eq("hand: a moving hand is no stuck hand", [moving, w.warnings(200)], [[], []])
    w = B.BoardWatch()
    eq("hand: no restart during a game", run(w, 0, 70, ST, info(hand=True), game_running=True), [])
    eq("hand: but the warning", w.warnings(70), [{"kind": "hand", "restarted": False}])
    eq("hand: restart once the game is over", run(w, 72, 76, ST, info(hand=True)), [(72, "redetect")])
    w = B.BoardWatch()
    eq("hand: no restart with darts in the board", run(w, 0, 70, dict(ST, throws=[{"n": 5, "m": 1}]), info(hand=True)), [])
    w = B.BoardWatch()
    eq("hand: unknown motion (Board Manager 2.0) does nothing", [run(w, 0, 200, ST, info()), w.warnings(200)], [[], []])


def test_cameras():
    w = B.BoardWatch()
    run(w, 0, 14, ST, info(fps=(30, 0, 30)))
    eq("camera: not yet at 14 s", w.warnings(14), [])
    run(w, 16, 16, ST, info(fps=(30, 0, 30)))
    eq("camera: 0 fps for 15 s", w.warnings(16), [{"kind": "camera", "cam": 2}])
    run(w, 18, 18, ST, info(fps=(30, 25, 30)))
    eq("camera: back", w.warnings(18), [])
    run(w, 20, 60, ST, dict(info(fps=(0, 0, 0)), running=False))
    eq("camera: nothing while detection is stopped", w.warnings(60), [])
    run(w, 62, 90, ST, info(fps=(None, None, None)))
    eq("camera: unknown fps is no alarm", w.warnings(90), [])


def test_quality():
    q = B.DetectionQuality()
    for _ in range(14):
        q.add(3, 0)
    q.add(3, 3)                                # 3 of 45: too few darts to say anything
    eq("quality: silent below 50 darts", q.advise, False)
    for _ in range(5):
        q.add(3, 3)                            # 18 of 60 = 30 %
    eq("quality: advise from 20 %", [q.advise, round(q.rate(), 2)], [True, 0.3])
    for _ in range(10):
        q.add(3, 0)                            # 18 of 90 = 20 % -> stays
    eq("quality: hysteresis", q.advise, True)
    for _ in range(25):
        q.add(3, 0)                            # window of 100: the corrected darts drop out
    eq("quality: clears below 10 %", [q.advise, len(q.darts)], [False, 100])
    q2 = B.DetectionQuality.from_json(json.loads(json.dumps(B.DetectionQuality([1] * 30 + [0] * 70, True).to_json())))
    eq("quality: saved and loaded", [len(q2.darts), q2.advise, q2.rate()], [100, True, 0.3])
    w = B.BoardWatch(q2)
    eq("quality: warning", w.warnings(0), [{"kind": "recalibrate", "rate": 30, "darts": 100}])
    eq("quality: from junk", len(B.DetectionQuality.from_json("nonsense").darts), 0)


# ------------------------------------------------------------------ the playroom against the fake board
def test_playroom():
    bm = FakeBM()
    tmp = tempfile.mkdtemp(prefix="dartbox-board-test-")
    conf = os.path.join(tmp, "dartbox.conf")
    with open(conf, "w") as f:
        f.write(f"BOARD_MANAGER_URL=http://127.0.0.1:{bm.port}\n")
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    env = dict(os.environ, DARTBOX_CONF=conf, DARTBOX_PLAYROOM_DATA=os.path.join(tmp, "data"),
               DARTBOX_PLAYROOM_PORT=str(port), DARTBOX_VAR=os.path.join(tmp, "var"), PYTHONDONTWRITEBYTECODE="1")
    proc = subprocess.Popen([sys.executable, os.path.join(HERE, "..", "bin", "dartbox-playroom")], env=env,
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    base = f"http://127.0.0.1:{port}/api/"

    def get(p, timeout=20):
        with urllib.request.urlopen(base + p, timeout=timeout) as r:
            return json.loads(r.read())

    def post(p, body):
        req = urllib.request.Request(base + p, data=json.dumps(body).encode(), method="POST",
                                     headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=10) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, {}

    def send(method, p, body=None):
        req = urllib.request.Request(base + p, data=None if body is None else json.dumps(body).encode(), method=method,
                                     headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=10) as r:
            return json.loads(r.read())

    try:
        wait_for(lambda: _up(base), 10)
        # tournaments: kept as made, checked on the way in
        three = [{"id": "a1", "name": " Anna "}, {"id": "b2", "name": "Ben"}, {"id": "bot:club:1", "name": "Club Bot"}]
        code, T = post("tournaments", {"name": " Cup ", "type": "x01", "format": "ko", "bullOff": 1, "players": three,
                                       "cfg": {"start": 501, "teams": 2, "league": True}})
        eq("tournament: created", (code, T.get("name"), T.get("cfg"), T.get("bullOff"), T.get("players", [{}])[0].get("name"),
                                   len(get("tournaments"))), (200, "Cup", {"start": 501}, True, "Anna", 1))
        eq("tournament: refused", [post("tournaments", body)[0] for body in (
            {"type": "x01", "format": "ko", "players": three[:2]},
            {"type": "x01", "format": "swiss", "players": three},
            {"type": "x01", "format": "ko", "players": three[:2] + three[:1]},
            {"type": "../x", "format": "ko", "players": three},
            {"type": "x01", "format": "groups", "players": three})], [400] * 5)
        send("PUT", "tournaments/" + T["id"], {"name": "Winter Cup"})
        eq("tournament: renamed", get("tournaments")[0]["name"], "Winter Cup")
        send("DELETE", "tournaments/" + T["id"])
        eq("tournament: deleted", get("tournaments"), [])
        eq("playroom: websocket live", wait_for(lambda: get("board").get("live") is True, 8), True)
        st = get("board")
        # a dart via the websocket wakes a waiting long-poll at once
        res = {}

        def longpoll():
            t0 = time.monotonic()
            res["st"] = get(f"board?since={st['seq']}")
            res["dt"] = time.monotonic() - t0
        th = threading.Thread(target=longpoll)
        th.start()
        time.sleep(0.5)
        bm.state["throws"] = [{"segment": {"name": "T20", "number": 20, "multiplier": 3, "bed": "Treble"},
                               "coords": {"x": 0.0, "y": 0.6}}]
        bm.push_state()
        th.join(10)
        eq("playroom: long-poll gets the dart", [d["name"] for d in res["st"]["throws"]], ["T20"])
        eq("playroom: long-poll answers on the event, not the timeout", 0.4 < res["dt"] < 3, True)
        eq("playroom: seq moved on", res["st"]["seq"] > st["seq"], True)
        t0 = time.monotonic()
        same = get(f"board?since={res['st']['seq']}")
        eq("playroom: long-poll times out without changes", [same["seq"], 14 < time.monotonic() - t0 < 17],
           [res["st"]["seq"], True])
        # health: motion, warnings, quality report
        h = get("board/status")
        eq("playroom: status has motion and warnings", [h.get("motion"), h.get("warnings"), h.get("fps")],
           [{"isHand": False, "isStable": True}, [], [30]])
        eq("playroom: quality rejects nonsense", post("board/quality", {"darts": 2, "corrected": 3})[0], 400)
        for _ in range(20):
            post("board/quality", {"darts": 3, "corrected": 1})
        h = get("board/status")
        eq("playroom: recalibrate advised", [w["kind"] for w in h["warnings"]], ["recalibrate"])
        eq("playroom: quality saved", len(json.load(open(os.path.join(tmp, "data", "board-quality.json")))["darts"]), 60)
        eq("playroom: calibrating clears it", [post("board/calibrate", {})[0], get("board/status")["warnings"]], [200, []])
        # a takeout stuck on the empty board is reset by the box (10 s + up to 2 s of watch period)
        bm.state.update(status="Takeout in progress", throws=[])
        bm.push_state()
        eq("playroom: stuck takeout reset", wait_for(lambda: "/api/reset" in bm.calls, 16), True)
        eq("playroom: fix logged", wait_for(lambda: [f["what"] for f in get("board/status")["fixes"]] == ["takeout"], 4), True)
        # the websocket goes away: polling takes over
        bm.srv.shutdown()
        for s in bm.sockets:
            s.shutdown(socket.SHUT_RDWR)
        eq("playroom: falls back to polling", wait_for(lambda: get("board").get("live") is False, 8), True)
    finally:
        proc.terminate()
        out = proc.communicate(timeout=5)[0]
        if fails:
            print(out)


def _up(base):
    try:
        urllib.request.urlopen(base + "about", timeout=1).read()
        return True
    except OSError:
        return False


if __name__ == "__main__":
    for fn in (test_websocket, test_event_stream, test_takeout, test_hand, test_cameras, test_quality, test_playroom):
        fn()
    print("board tests:", "FAILED" if fails else "ok")
    sys.exit(1 if fails else 0)
