"""Autodarts Board Manager helpers for the playroom: realtime events and a watch over the board.

EventStream  listens on the board manager's websocket (/api/events), so a dart reaches the
             playroom the moment the board sees it instead of on the next poll. Plain stdlib
             (RFC 6455 client, text frames only); it reconnects on its own and the playroom
             falls back to polling while it is down.

BoardWatch   decides, from what the board reports, when the board is stuck and when to warn:
  - a takeout that holds on the empty board, with no hand at it, counting no darts
    (seen on Board Manager 2.0.2): reset the board, at most a few times in a row;
  - a hand the board keeps seeing although nothing moves (seen on Board Manager 2.1, e.g. after
    switching on a light ring): warn, and restart the detection once on an empty board while no
    game runs - a stop and a start is what clears it;
  - a camera that delivers 0 frames per second while the detection runs;
  - many darts corrected by hand (DetectionQuality): suggest calibrating.

The rules are pure functions of (time, state) so they can be tested without a board.
"""
import base64
import collections
import hashlib
import os
import socket
import ssl
import struct
import threading
import time
import urllib.parse

# ------------------------------------------------------------------ thresholds
STUCK_TAKEOUT_S = 10        # real takeouts last 0.3-2.5 s; on an empty board 10 s means stuck
STUCK_TAKEOUT_RESETS = 3    # resets in a row before the board is left to the player (a dart allows more)
STUCK_HAND_S = 60           # a real takeout takes 1-3 s; a hand still there after a minute is no hand
HAND_MOVING_S = 1           # a hand that keeps the picture unsettled this long is someone at the board
CAMERA_DOWN_S = 15          # 0 fps this long while detecting = the camera is gone
QUALITY_DARTS = 100         # detection quality looks at the last 100 board darts …
QUALITY_MIN = 50            # … and says nothing below 50
RECALIBRATE_ON = 0.20       # suggest calibrating from 20 % corrected darts …
RECALIBRATE_OFF = 0.10      # … until it is below 10 % again
FIX_LOG = 5                 # automatic fixes remembered for the board panel


# ------------------------------------------------------------------ websocket client
class WSError(Exception):
    pass


class WebSocket:
    """Minimal websocket client: connect, receive text messages, answer pings, close."""

    GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
    MAX_MESSAGE = 1024 * 1024

    def __init__(self, url, timeout=5.0):
        u = urllib.parse.urlsplit(url)
        if u.scheme not in ("ws", "wss"):
            raise WSError("not a websocket URL: " + url)
        host, port = u.hostname or "localhost", u.port or (443 if u.scheme == "wss" else 80)
        sock = socket.create_connection((host, port), timeout=timeout)
        if u.scheme == "wss":
            ctx = ssl.create_default_context()
            ctx.check_hostname, ctx.verify_mode = False, ssl.CERT_NONE   # local board, self-signed
            sock = ctx.wrap_socket(sock, server_hostname=host)
        self.sock, self.buf = sock, bytearray()
        key = base64.b64encode(os.urandom(16)).decode()
        path = (u.path or "/") + ("?" + u.query if u.query else "")
        req = (f"GET {path} HTTP/1.1\r\nHost: {host}:{port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
               f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n")
        try:
            sock.sendall(req.encode())
            head = self._read_until(b"\r\n\r\n", 16384).decode("latin-1")
        except (OSError, WSError):
            sock.close()
            raise
        status = head.split("\r\n", 1)[0]
        accept = hashlib.sha1((key + self.GUID).encode()).digest()
        want = base64.b64encode(accept).decode()
        headers = {k.strip().lower(): v.strip() for k, _, v in (ln.partition(":") for ln in head.split("\r\n")[1:])}
        if " 101 " not in status + " " or headers.get("sec-websocket-accept") != want:
            sock.close()
            raise WSError("handshake refused: " + status[:80])

    def _fill(self):
        chunk = self.sock.recv(65536)
        if not chunk:
            raise WSError("connection closed")
        self.buf += chunk

    def _read_until(self, marker, limit):
        while marker not in self.buf:
            if len(self.buf) > limit:
                raise WSError("header too long")
            self._fill()
        i = self.buf.index(marker) + len(marker)
        out, self.buf = bytes(self.buf[:i]), self.buf[i:]
        return out

    def _read(self, n):
        while len(self.buf) < n:
            self._fill()
        out, self.buf = bytes(self.buf[:n]), self.buf[n:]
        return out

    def send(self, opcode, payload=b""):
        """Send one frame; a client masks everything it sends."""
        head = bytes([0x80 | opcode])
        n = len(payload)
        if n < 126:
            head += bytes([0x80 | n])
        elif n < 65536:
            head += bytes([0x80 | 126]) + struct.pack(">H", n)
        else:
            head += bytes([0x80 | 127]) + struct.pack(">Q", n)
        mask = os.urandom(4)
        self.sock.sendall(head + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(payload)))

    def _frame(self):
        b0, b1 = self._read(2)
        n = b1 & 0x7F
        if n == 126:
            n = struct.unpack(">H", self._read(2))[0]
        elif n == 127:
            n = struct.unpack(">Q", self._read(8))[0]
        if n > self.MAX_MESSAGE:
            raise WSError("frame too large")
        mask = self._read(4) if b1 & 0x80 else None
        data = self._read(n)
        if mask:
            data = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
        return bool(b0 & 0x80), b0 & 0x0F, data

    def recv(self):
        """Next text (str) or binary (bytes) message; None when the server closes.
        Raises socket.timeout when nothing arrives within the socket timeout."""
        parts, kind = [], None
        while True:
            fin, op, data = self._frame()
            if op == 0x9:                                   # ping -> pong
                self.send(0xA, data)
                continue
            if op == 0xA:                                   # pong
                continue
            if op == 0x8:                                   # close
                try:
                    self.send(0x8, data[:2])
                except OSError:
                    pass
                return None
            if op in (0x1, 0x2):
                kind, parts = op, [data]
            elif op == 0x0 and kind is not None:            # continuation
                parts.append(data)
            else:
                raise WSError("unexpected frame")
            if sum(len(p) for p in parts) > self.MAX_MESSAGE:
                raise WSError("message too large")
            if fin:
                msg = b"".join(parts)
                return msg.decode("utf-8", "replace") if kind == 0x1 else msg

    def settimeout(self, t):
        self.sock.settimeout(t)

    def close(self):
        try:
            self.send(0x8, struct.pack(">H", 1000))
        except OSError:
            pass
        try:
            self.sock.close()
        except OSError:
            pass


def ws_url(http_url, path="/api/events"):
    u = urllib.parse.urlsplit(http_url)
    scheme = "wss" if u.scheme == "https" else "ws"
    return urllib.parse.urlunsplit((scheme, u.netloc, path, "", ""))


class EventStream(threading.Thread):
    """Keeps a websocket to the board manager open and hands every message to on_message(text).
    on_live(True/False) reports when the stream is (not) usable. Reconnects with a back-off."""

    IDLE_S = 25           # nothing for this long -> ping; nothing after the ping either -> reconnect
    BACKOFF = (1, 2, 4, 8, 15, 30)

    def __init__(self, url_fn, on_message, on_live, name="board-events"):
        super().__init__(name=name, daemon=True)
        self.url_fn, self.on_message, self.on_live = url_fn, on_message, on_live
        self.stopped = threading.Event()
        self.ws = None

    def run(self):
        fails = 0
        while not self.stopped.is_set():
            started = time.monotonic()
            try:
                self.ws = WebSocket(self.url_fn(), timeout=5)
                self.ws.settimeout(self.IDLE_S)
                self.on_live(True)
                pinged = False
                while not self.stopped.is_set():
                    try:
                        msg = self.ws.recv()
                    except socket.timeout:
                        if pinged:
                            raise WSError("no answer to ping")
                        self.ws.send(0x9, b"dartbox")
                        pinged = True
                        continue
                    pinged = False
                    if msg is None:
                        break
                    if isinstance(msg, str):
                        self.on_message(msg)
            except (OSError, WSError, ValueError):
                pass
            finally:
                if self.ws:
                    self.ws.close()
                    self.ws = None
                self.on_live(False)
            fails = 0 if time.monotonic() - started > 30 else fails + 1
            self.stopped.wait(self.BACKOFF[min(max(fails - 1, 0), len(self.BACKOFF) - 1)])

    def stop(self):
        self.stopped.set()
        ws = self.ws
        if ws:
            try:
                ws.sock.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass


# ------------------------------------------------------------------ detection quality
class DetectionQuality:
    """Share of board darts corrected by hand among the last QUALITY_DARTS, with hysteresis."""

    def __init__(self, darts=None, advise=False):
        self.darts = collections.deque((bool(d) for d in (darts or [])), maxlen=QUALITY_DARTS)
        self.advise = bool(advise)

    def add(self, darts, corrected):
        """darts board darts of a visit, `corrected` of them fixed by hand."""
        corrected = max(0, min(corrected, darts))
        self.darts.extend([True] * corrected + [False] * (darts - corrected))
        self._decide()

    def clear(self):
        self.darts.clear()
        self.advise = False

    def rate(self):
        return sum(self.darts) / len(self.darts) if self.darts else 0.0

    def _decide(self):
        if len(self.darts) < QUALITY_MIN:
            self.advise = False
            return
        r = self.rate()
        if r >= RECALIBRATE_ON:
            self.advise = True
        elif r < RECALIBRATE_OFF:
            self.advise = False

    def to_json(self):
        return {"darts": [1 if d else 0 for d in self.darts], "advise": self.advise}

    @classmethod
    def from_json(cls, data):
        data = data if isinstance(data, dict) else {}
        darts = data.get("darts") if isinstance(data.get("darts"), list) else []
        return cls(darts[-QUALITY_DARTS:], data.get("advise"))


# ------------------------------------------------------------------ the watch
class BoardWatch:
    """Feed it the board's state every second or two with step(); it answers with the actions
    to take ("reset", "redetect") and keeps the warnings for the board panel.

    st:   normalised board state  {ok, running, status, throws}
    info: board health            {ok, running, cams_open, cams: [{fps}], motion: {isHand, isStable} | None}
          motion is only given where the board reports it reliably (Board Manager 2.1).
    """

    def __init__(self, quality=None):
        self.quality = quality or DetectionQuality()
        # stuck takeout
        self.takeout_since = None
        self.takeout_resets = 0
        # stuck hand: since when a hand is seen that does not move, since when the picture is
        # unsettled (a moving hand), since when no hand is seen, warned, restarted this time
        self.still_since = None
        self.unsettled_since = None
        self.gone_since = None
        self.hand_stuck = False
        self.hand_restarted = False
        # cameras
        self.cam_zero_since = {}
        self.fixes = collections.deque(maxlen=FIX_LOG)

    # ---------------------------------------------------------- one look at the board
    def step(self, now, st, info, game_running=False, autofix=True):
        acts = []
        st, info = st or {}, info or {}
        known = bool(st.get("ok")) and st.get("running") is not False
        throws = len(st.get("throws") or []) if known else None
        motion = info.get("motion") if info.get("ok") else None
        hand = motion.get("isHand") if isinstance(motion, dict) else None
        if self._takeout(now, known, st, throws, hand) and autofix:
            acts.append("reset")
        if self._hand(now, known, motion, hand) and autofix and throws == 0 and not game_running:
            self.hand_restarted = True                     # once per case (held back until the board is free)
            acts.append("redetect")
        self._cameras(now, info)
        return acts

    def done(self, action, ok, ts):
        """The playroom reports what became of an action, ts = wall-clock time (for the panel)."""
        self.fixes.append({"t": ts, "what": {"reset": "takeout", "redetect": "hand"}.get(action, action), "ok": bool(ok)})

    def _takeout(self, now, known, st, throws, hand):
        if throws:                                         # the board counts darts again
            self.takeout_resets = 0
        stuck = known and str(st.get("status", "")).startswith("takeout") and throws == 0 and hand is not True
        if not stuck:
            self.takeout_since = None
            return False
        if self.takeout_since is None:
            self.takeout_since = now
            return False
        if now - self.takeout_since < STUCK_TAKEOUT_S or self.takeout_resets >= STUCK_TAKEOUT_RESETS:
            return False
        self.takeout_resets += 1
        self.takeout_since = now                           # still stuck after the reset: another period
        return True

    def _hand(self, now, known, motion, hand):
        """True while a still hand has been seen for a minute and this case got no restart yet."""
        if not known or hand is None:                      # stopped / unknown: wait anew, keep the warning
            self.still_since = self.unsettled_since = None
            return False
        if not hand:
            self.still_since = self.unsettled_since = None
            self.hand_stuck = False
            if self.gone_since is None:
                self.gone_since = now
            if now - self.gone_since >= STUCK_HAND_S:      # gone for a minute: the next one is a new case
                self.hand_restarted = False
            return False
        if self.gone_since is not None and now - self.gone_since >= STUCK_HAND_S:
            self.hand_restarted = False
        self.gone_since = None
        if self.still_since is None:
            self.still_since = now
        if motion.get("isStable") is False:
            if self.unsettled_since is None:
                self.unsettled_since = now
            elif now - self.unsettled_since >= HAND_MOVING_S:
                self.still_since = now                     # the picture keeps moving: someone is there
        else:
            self.unsettled_since = None
        if self.unsettled_since is not None or now - self.still_since < STUCK_HAND_S:
            return False
        self.hand_stuck = True
        return not self.hand_restarted

    def _cameras(self, now, info):
        running = bool(info.get("ok")) and info.get("running") is not False and info.get("cams_open") is not False
        if not running:
            self.cam_zero_since = {}
            return
        for i, c in enumerate(info.get("cams") or []):
            fps = c.get("fps") if isinstance(c, dict) else None
            if isinstance(fps, (int, float)) and not isinstance(fps, bool) and fps <= 0:
                self.cam_zero_since.setdefault(i, now)
            else:
                self.cam_zero_since.pop(i, None)

    # ---------------------------------------------------------- what the panel shows
    def warnings(self, now):
        out = [{"kind": "camera", "cam": i + 1} for i, t in sorted(self.cam_zero_since.items()) if now - t >= CAMERA_DOWN_S]
        if self.hand_stuck:
            out.append({"kind": "hand", "restarted": self.hand_restarted})
        if self.quality.advise:
            out.append({"kind": "recalibrate", "rate": round(100 * self.quality.rate()), "darts": len(self.quality.darts)})
        return out
