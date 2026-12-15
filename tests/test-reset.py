#!/usr/bin/env python3
"""Tests for lib/dartbox_reset.py (reset, backups, undo). Runs anywhere:  python3 tests/test-reset.py"""
import glob
import json
import os
import sys
import tempfile
import time

TMP = tempfile.mkdtemp(prefix="dartbox-reset-test-")
os.environ["DARTBOX_VAR"] = os.path.join(TMP, "var")
os.environ["DARTBOX_RUN"] = os.path.join(TMP, "run")
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))
import dartbox_reset as R  # noqa: E402

fails = 0


def eq(name, got, want):
    global fails
    if got != want:
        fails += 1
        print(f"FAIL {name}\n     got:  {got!r}\n     want: {want!r}")


PR = R.PLAYROOM


def seed(players=("Anna", "Ben"), games=3, active=True):
    os.makedirs(PR, exist_ok=True)
    with open(os.path.join(PR, "players.json"), "w") as f:
        json.dump([{"id": n.lower(), "name": n} for n in players], f)
    with open(os.path.join(PR, "history.jsonl"), "w") as f:
        for k in range(games):
            f.write(json.dumps({"id": f"g{k}", "type": "x01"}) + "\n")
    with open(os.path.join(PR, "league.json"), "w") as f:
        json.dump({"seasons": [{"id": "s1"}]}, f)
    with open(os.path.join(PR, "trainer.json"), "w") as f:
        json.dump({"anna": {"minutes": 20}}, f)
    with open(os.path.join(PR, "tournaments.json"), "w") as f:
        json.dump([{"id": "t1", "name": "Cup"}], f)
    if active:
        with open(os.path.join(PR, "active.json"), "w") as f:
            json.dump({"game": "x01"}, f)


def files():
    return sorted(os.listdir(PR)) if os.path.isdir(PR) else []


seed()
s = R.summary()
eq("summary counts", (s["players"], s["games"], s["running_game"], s["undo"]), (2, 3, True, None))

res = R.reset(["results"])
eq("results only: players stay", files(), ["players.json"])
eq("results only: backup made", res["backup"] is not None and os.path.exists(res["backup"]), True)
eq("summary offers undo", R.summary()["undo"] is not None, True)

res = R.reset(["players"])
eq("players reset", files(), [])

# play on after the reset, then undo: the state before the *last* reset comes back
seed(players=("Neu",), games=1, active=False)
u = R.undo()
eq("undo restores the state before the last reset", files(), ["players.json"])
eq("undo: names are the old ones", [p["name"] for p in json.load(open(os.path.join(PR, "players.json")))], ["Anna", "Ben"])
eq("undo keeps what was there as before-undo", u["saved_current"] is not None and u["saved_current"].endswith(R.UNDO_TAG), True)
u = R.undo()
eq("second undo goes one reset further back", (files(), R.summary()["games"]), (["active.json", "history.jsonl", "league.json", "players.json", "tournaments.json", "trainer.json"], 3))
try:
    R.undo()
    eq("nothing left to undo raises", True, False)
except FileNotFoundError:
    pass

res = R.reset(["traffic"])
reqs = glob.glob(os.path.join(os.environ["DARTBOX_RUN"], "requests", "*.json"))
eq("traffic: request for dartbox-netmgr", [json.load(open(p))["action"] for p in reqs], ["traffic_reset"])
eq("traffic only: playroom untouched, no backup", (len(files()), res["backup"]), (6, None))

res = R.reset(list(R.PARTS))
eq("everything: playroom empty", files(), [])
eq("everything: no backups left, no undo", (os.path.exists(R.BACKUPS), res["backup"], R.summary()["undo"]), (False, None, None))

try:
    R.reset([])
    eq("empty selection raises", True, False)
except ValueError:
    pass
eq("unknown parts are ignored", R.reset(["results", "rm -rf"])["done"], ["results"])

# backups are capped like the updater's (10 newest), reset backups included
seed()
for _ in range(12):
    R.backup_playroom()
eq("backup limit", len(R._backup_files()), R.KEEP_BACKUPS)

# a crafted backup cannot write outside the playroom folder
import io, tarfile  # noqa: E402,E401
evil = os.path.join(R.BACKUPS, time.strftime("%Y%m%d-%H%M%S") + "-999" + R.RESET_TAG)
with tarfile.open(evil, "w:gz") as t:
    for name in ("playroom/../../escape.txt", "etc/passwd", "playroom/players.json"):
        data = b"[]"
        ti = tarfile.TarInfo(name)
        ti.size = len(data)
        t.addfile(ti, io.BytesIO(data))
R.undo()
eq("undo ignores paths outside playroom/", (os.path.exists(os.path.join(TMP, "var", "escape.txt")), os.path.exists(os.path.join(TMP, "var", "etc"))), (False, False))

import shutil  # noqa: E402
shutil.rmtree(TMP, ignore_errors=True)
print("ok  test-reset" if not fails else f"{fails} test(s) failed")
sys.exit(1 if fails else 0)
