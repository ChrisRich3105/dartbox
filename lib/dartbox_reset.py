"""Resetting the box's own data (hub -> System -> Reset, `dartbox-ctl reset`).

Parts that can be reset:
  results   game history, league seasons and tables, tournaments, the running game (playroom)
  players   remembered player names                                     (playroom)
  traffic   the data-usage counter of the Network tab  (owned by dartbox-netmgr: done by request)
  backups   update and reset backups - they hold copies of names and results; needed for a
            complete wipe (e.g. before giving the box away), but then there is no undo

Before results/players are touched, the playroom data is saved as a "before-reset" backup;
`undo()` puts the newest one back - each undo goes one reset further back. What was there
before an undo is kept as a "before-undo" backup (restorable by hand, never picked by undo).
WiFi, network and box settings are never touched here.
"""
import glob
import os
import shutil
import tarfile
import time

from dartbox_common import STATE_DIR, submit_request

PLAYROOM = os.environ.get("DARTBOX_PLAYROOM_DATA", os.path.join(STATE_DIR, "playroom"))
BACKUPS = os.path.join(STATE_DIR, "backups")
PARTS = ("results", "players", "traffic", "backups")
RESULT_FILES = ("history.jsonl", "league.json", "active.json", "trainer.json", "tournaments.json")
PLAYER_FILES = ("players.json",)
RESET_TAG = "-before-reset.tar.gz"
UNDO_TAG = "-before-undo.tar.gz"
KEEP_BACKUPS = 10


def _remove(path):
    try:
        os.remove(path)
        return True
    except FileNotFoundError:
        return False


def _count_lines(path):
    try:
        with open(path, encoding="utf-8") as f:
            return sum(1 for line in f if line.strip())
    except OSError:
        return 0


def _count_json_list(path):
    import json
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        return len(data) if isinstance(data, list) else 0
    except (OSError, ValueError):
        return 0


def summary():
    """What there is to reset, for the confirmation in the hub."""
    reset_backups = reset_backup_list()
    return {
        "players": _count_json_list(os.path.join(PLAYROOM, "players.json")),
        "games": _count_lines(os.path.join(PLAYROOM, "history.jsonl")),
        "running_game": os.path.exists(os.path.join(PLAYROOM, "active.json")),
        "backups": len(_backup_files()),
        "undo": ({"time": reset_backups[-1][0], "file": os.path.basename(reset_backups[-1][1])}
                 if reset_backups else None),
    }


def _backup_files():
    try:
        return sorted(f for f in os.listdir(BACKUPS) if f.endswith(".tar.gz"))
    except OSError:
        return []


def _stamp_time(name):
    try:
        return time.mktime(time.strptime(name[:15], "%Y%m%d-%H%M%S"))
    except ValueError:
        return 0


def reset_backup_list():
    """[(epoch, path)] of the before-reset backups, oldest first. Ordered by name
    (<time>-<nnn>-before-reset): file times are too coarse for two resets in a row."""
    return [(_stamp_time(f), os.path.join(BACKUPS, f)) for f in _backup_files() if f.endswith(RESET_TAG)]


def backup_playroom(tag=RESET_TAG):
    """Save the playroom data as <time><tag>. Returns the path (None if there is no data)."""
    if not os.path.isdir(PLAYROOM) or not os.listdir(PLAYROOM):
        return None
    os.makedirs(BACKUPS, exist_ok=True)
    stamp = time.strftime("%Y%m%d-%H%M%S")
    n = 1
    while glob.glob(os.path.join(BACKUPS, f"{stamp}-{n:03d}-*")):   # several within the same second
        n += 1
    path = os.path.join(BACKUPS, f"{stamp}-{n:03d}{tag}")
    with tarfile.open(path, "w:gz") as t:
        t.add(PLAYROOM, arcname="playroom")
    for old in _backup_files()[:-KEEP_BACKUPS]:       # same limit as the updater
        _remove(os.path.join(BACKUPS, old))
    return path


def reset(parts):
    """Reset the given parts (see PARTS). Returns {"done": [...], "backup": path or None}."""
    parts = [p for p in PARTS if p in set(parts)]
    if not parts:
        raise ValueError("nothing selected")
    done, backup = [], None
    if "results" in parts or "players" in parts:
        if "backups" not in parts:                     # wiping everything means no copy is kept either
            backup = backup_playroom()
        files = (RESULT_FILES if "results" in parts else ()) + (PLAYER_FILES if "players" in parts else ())
        for f in files:
            _remove(os.path.join(PLAYROOM, f))
        done += [p for p in ("results", "players") if p in parts]
    if "traffic" in parts:
        submit_request({"action": "traffic_reset"})    # dartbox-netmgr keeps the counter in memory
        done.append("traffic")
    if "backups" in parts:
        shutil.rmtree(BACKUPS, ignore_errors=True)
        done.append("backups")
    return {"done": done, "backup": backup}


def undo():
    """Put the newest before-reset backup back (the current data is saved as before-undo first)."""
    backups = reset_backup_list()
    if not backups:
        raise FileNotFoundError("there is no reset to undo")
    path = backups[-1][1]
    current = backup_playroom(UNDO_TAG)
    with tarfile.open(path) as t:
        members = [m for m in t.getmembers()
                   if (m.isfile() or m.isdir()) and (m.name == "playroom" or m.name.startswith("playroom/"))
                   and ".." not in m.name.split("/")]
        os.makedirs(PLAYROOM, exist_ok=True)
        for f in RESULT_FILES + PLAYER_FILES:          # exactly the saved state, nothing from after the reset
            _remove(os.path.join(PLAYROOM, f))
        for m in members:
            if m.isfile():
                target = os.path.join(PLAYROOM, m.name[len("playroom/"):])
                os.makedirs(os.path.dirname(target), exist_ok=True)
                with t.extractfile(m) as src, open(target + ".tmp", "wb") as dst:
                    shutil.copyfileobj(src, dst)
                os.replace(target + ".tmp", target)
    _remove(path)                                      # undone: the next undo goes one step further back
    return {"restored": os.path.basename(path), "saved_current": os.path.basename(current) if current else None}
