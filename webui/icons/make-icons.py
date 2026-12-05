#!/usr/bin/env python3
"""Draws the home-screen icons of the hub (dark) and the playroom (blue) as PNG, no libraries needed.

    python3 webui/icons/make-icons.py

Writes webui/icons/*.png and playroom/icons/*.png. The board fills the inner 68 %, so Android's
round/squircle masks ("maskable") and iOS's rounded corners never cut into it.
"""
import math
import os
import struct
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
SIZES = {"icon-192.png": 192, "icon-512.png": 512, "apple-touch-icon.png": 180, "favicon-32.png": 32}
THEMES = {
    os.path.join(ROOT, "webui", "icons"): (20, 22, 26),          # hub: page background
    os.path.join(ROOT, "playroom", "icons"): (31, 111, 179),     # playroom: accent blue
}
RED, GREEN, BLACK, CREAM, WIRE = (214, 58, 58), (31, 157, 85), (26, 26, 28), (239, 230, 207), (150, 150, 150)


def color_at(x, y, bg):
    """Colour of the board at x, y in -1..1 (board radius 0.68)."""
    r = math.hypot(x, y) / 0.68
    if r > 1:
        return bg
    seg = int(((math.degrees(math.atan2(x, -y)) + 9) % 360) // 18)        # 20 segments, one centred at the top
    if r < 0.09:
        return RED
    if r < 0.19:
        return GREEN
    if r > 0.97:
        return BLACK                                                      # outer rim
    if 0.47 < r < 0.53 or r > 0.87:
        return RED if seg % 2 == 0 else GREEN                             # treble and double rings
    if abs(r - 0.47) < 0.01 or abs(r - 0.53) < 0.01:
        return WIRE
    return BLACK if seg % 2 == 0 else CREAM


def render(size, bg, ss=3):
    rows = []
    for py in range(size):
        row = bytearray([0])                                              # PNG filter: none
        for px in range(size):
            acc = [0, 0, 0]
            for sy in range(ss):
                for sx in range(ss):
                    x = ((px + (sx + 0.5) / ss) / size) * 2 - 1
                    y = ((py + (sy + 0.5) / ss) / size) * 2 - 1
                    c = color_at(x, y, bg)
                    acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2]
            row += bytes(v // (ss * ss) for v in acc)
        rows.append(bytes(row))
    return rows


def png(path, size, rows):
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
    data = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0))
    data += chunk(b"IDAT", zlib.compress(b"".join(rows), 9)) + chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(data)


if __name__ == "__main__":
    for out, bg in THEMES.items():
        os.makedirs(out, exist_ok=True)
        for name, size in SIZES.items():
            png(os.path.join(out, name), size, render(size, bg))
            print("wrote", os.path.relpath(os.path.join(out, name), ROOT))
