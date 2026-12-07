"""Network helpers for the hub's Network tab and dartbox-netmgr.

- Traffic: the box's own download/upload per hour and day. The kernel counters of the
  physical network interfaces (/sys/class/net/*/statistics) reset at every boot, so
  dartbox-netmgr samples them and adds the differences to a small JSON file.
- IP settings: validation of what the hub sends and the matching nmcli arguments.
- Details: devices, addresses, WiFi signal, link speed (read-only, for the hub).
- Sharing: the cable port can pass the box's internet on to one device (e.g. a display
  without WiFi) - a NetworkManager "shared" profile with its own DHCP server and NAT.

The pure functions (accumulate, traffic_summary, validate_ipconfig, ipconfig_args, …) have
no side effects and are tested in tests/test-net.py.
"""
import ipaddress
import os
import re
import time

from dartbox_common import (
    HOTSPOT_CON, SHARE_CON, STATE_DIR, active_connections, nm_split, read_json, run, write_json,
)

SYS_NET = os.environ.get("DARTBOX_SYSNET", "/sys/class/net")
BOOT_ID = os.environ.get("DARTBOX_BOOT_ID", "/proc/sys/kernel/random/boot_id")
TRAFFIC_FILE = os.path.join(STATE_DIR, "traffic.json")
NET_PREFS = os.path.join(STATE_DIR, "network.json")
IP_PENDING = os.path.join(STATE_DIR, "ip-pending.json")
PENDING_CON = "dartbox-pending"
KEEP_HOURS = 72
KEEP_DAYS = 400
CONFIRM_SECONDS = 120
PREF_DEFAULTS = {"wifi_off_on_cable": False, "share_cable": False}
LEASES = os.environ.get("DARTBOX_NM_LEASES", "/var/lib/NetworkManager/dnsmasq-{dev}.leases")


# ====================================================================== traffic
def physical_ifaces(sysnet=SYS_NET):
    """Real network cards (wired, WiFi, USB sticks); skips lo, bridges, tunnels and the like."""
    try:
        names = sorted(os.listdir(sysnet))
    except OSError:
        return []
    return [n for n in names if n != "lo" and os.path.exists(os.path.join(sysnet, n, "device"))]


def read_counters(sysnet=SYS_NET):
    """{iface: [rx_bytes, tx_bytes]} since boot."""
    out = {}
    for n in physical_ifaces(sysnet):
        try:
            with open(os.path.join(sysnet, n, "statistics", "rx_bytes")) as f:
                rx = int(f.read().strip() or 0)
            with open(os.path.join(sysnet, n, "statistics", "tx_bytes")) as f:
                tx = int(f.read().strip() or 0)
        except (OSError, ValueError):
            continue
        out[n] = [rx, tx]
    return out


def boot_id(path=BOOT_ID):
    try:
        with open(path) as f:
            return f.read().strip()
    except OSError:
        return ""


def _keys(now):
    lt = time.localtime(now)
    return time.strftime("%Y-%m-%d", lt), time.strftime("%Y-%m-%d %H", lt)


def _deltas(state, counters, boot, skip=()):
    """Bytes since the last sample: [rx, tx]. New boot → the counters started at zero.
    Interfaces in `skip` (the shared cable port) are left out: what a display there loads from
    the internet is already counted once on the box's uplink."""
    same_boot = state.get("boot") == boot
    last = state.get("last", {}) if same_boot else {}
    rx = tx = 0
    for iface, (r, t) in counters.items():
        if iface in skip:
            continue
        pr, pt = last.get(iface, [0, 0])
        rx += r - pr if r >= pr else r          # counter reset (interface re-created): count from zero
        tx += t - pt if t >= pt else t
    return rx, tx


def accumulate(state, counters, boot, now, skip=()):
    """Add the traffic since the last sample to the day and hour buckets. Returns the new state.
    The very first sample only sets the baseline (traffic from before Dartbox counted is unknown).
    Skipped interfaces still update the baseline, so they never count in a burst later."""
    state = {"since": state.get("since"), "boot": state.get("boot"), "last": dict(state.get("last", {})),
             "days": dict(state.get("days", {})), "hours": dict(state.get("hours", {}))}
    if state["since"] is None:
        state.update(since=now, boot=boot, last={k: list(v) for k, v in counters.items()})
        return state
    rx, tx = _deltas(state, counters, boot, skip)
    day, hour = _keys(now)
    for bucket, key in ((state["days"], day), (state["hours"], hour)):
        r, t = bucket.get(key, [0, 0])
        bucket[key] = [r + rx, t + tx]
    state["boot"] = boot
    state["last"] = {k: list(v) for k, v in counters.items()}
    for bucket, keep in ((state["hours"], KEEP_HOURS), (state["days"], KEEP_DAYS)):
        for k in sorted(bucket)[:-keep]:
            del bucket[k]
    return state


def traffic_summary(state, counters, boot, now, days=31, hours=48, skip=()):
    """What the hub shows: totals, a daily and an hourly series and the live counters.
    Includes the traffic since the last saved sample, so 'today' is up to date."""
    st = accumulate(state, counters, boot, now, skip) if state.get("since") is not None else state
    live = [v for k, v in counters.items() if k not in skip]
    D, H = st.get("days", {}), st.get("hours", {})
    lt = time.localtime(now)

    def day_key(offset):
        return time.strftime("%Y-%m-%d", time.localtime(time.mktime((lt.tm_year, lt.tm_mon, lt.tm_mday - offset, 12, 0, 0, 0, 0, -1))))

    def hour_key(offset):
        return time.strftime("%Y-%m-%d %H", time.localtime(now - offset * 3600))

    def total(keys, bucket=D):
        r = t = 0
        for k in keys:
            a, b = bucket.get(k, [0, 0])
            r += a
            t += b
        return {"rx": r, "tx": t}

    month = time.strftime("%Y-%m", lt)
    prev_month = time.strftime("%Y-%m", time.localtime(time.mktime((lt.tm_year, lt.tm_mon - 1, 1, 12, 0, 0, 0, 0, -1))))
    return {
        "since": st.get("since"),
        "today": total([day_key(0)]),
        "yesterday": total([day_key(1)]),
        "month": total([k for k in D if k.startswith(month)]),
        "last_month": total([k for k in D if k.startswith(prev_month)]),
        "last30": total([day_key(k) for k in range(30)]),
        "all": total(list(D)),
        "days": [{"key": day_key(k), "rx": D.get(day_key(k), [0, 0])[0], "tx": D.get(day_key(k), [0, 0])[1]} for k in range(days - 1, -1, -1)],
        "hours": [{"key": hour_key(k), "rx": H.get(hour_key(k), [0, 0])[0], "tx": H.get(hour_key(k), [0, 0])[1]} for k in range(hours - 1, -1, -1)],
        "live": {"t": now, "rx": sum(v[0] for v in live), "tx": sum(v[1] for v in live)},
    }


class TrafficMeter:
    """Used by dartbox-netmgr: sample every minute, write the file every five."""
    SAMPLE = 60
    SAVE = 300

    def __init__(self, path=TRAFFIC_FILE):
        self.path = path
        self.state = read_json(path, {}) or {}
        self.last_sample = 0.0
        self.last_save = time.monotonic()

    def tick(self, force=False):
        mono = time.monotonic()
        if not force and mono - self.last_sample < self.SAMPLE:
            return
        self.last_sample = mono
        self.state = accumulate(self.state, read_counters(), boot_id(), time.time(), shared_devices())
        if force or mono - self.last_save >= self.SAVE:
            self.last_save = mono
            write_json(self.path, self.state)


    def reset(self):
        """Start counting from zero (hub -> System -> Reset). The next sample sets a new baseline."""
        self.state = {}
        self.last_sample = 0.0
        write_json(self.path, self.state)


def load_traffic():
    return traffic_summary(read_json(TRAFFIC_FILE, {}) or {}, read_counters(), boot_id(), time.time(),
                           skip=shared_devices())


# ====================================================================== IP settings
def _ip4(s):
    try:
        return ipaddress.IPv4Address(str(s).strip())
    except ValueError:
        return None


def validate_ipconfig(d):
    """Hub form → clean settings, or (None, error message).
    {method: auto|manual, address, prefix, gateway, dns: [..], dns_auto: bool, ipv6: auto|disabled}"""
    method = d.get("method")
    if method not in ("auto", "manual"):
        return None, "unknown IPv4 method"
    out = {"method": method, "ipv6": "disabled" if d.get("ipv6") == "disabled" else "auto"}
    dns = [x.strip() for x in d.get("dns", []) if str(x).strip()] if isinstance(d.get("dns"), list) else []
    if len(dns) > 3:
        return None, "at most 3 DNS servers"
    for x in dns:
        if not _ip4(x):
            return None, f"DNS server '{x}' is not an IPv4 address"
    out["dns"] = dns
    if method == "manual":
        addr = _ip4(d.get("address"))
        if not addr:
            return None, "the IP address is not valid (e.g. 192.168.1.50)"
        try:
            prefix = int(d.get("prefix"))
        except (TypeError, ValueError):
            return None, "subnet mask missing"
        if not 8 <= prefix <= 30:
            return None, "subnet mask must be between /8 and /30"
        net = ipaddress.IPv4Network(f"{addr}/{prefix}", strict=False)
        if addr in (net.network_address, net.broadcast_address):
            return None, f"{addr} is the network or broadcast address of {net}"
        if addr.is_loopback or addr.is_multicast or addr.is_unspecified:
            return None, f"{addr} cannot be used as the box's address"
        gw_raw = str(d.get("gateway") or "").strip()
        gw = _ip4(gw_raw) if gw_raw else None
        if gw_raw and not gw:
            return None, "the gateway is not a valid address"
        if gw and gw not in net:
            return None, f"the gateway {gw} is not in the box's network {net}"
        if gw and gw == addr:
            return None, "the gateway cannot be the box's own address"
        if not dns:
            return None, "a fixed address needs a DNS server (usually the router, e.g. the gateway)"
        out.update(address=str(addr), prefix=prefix, gateway=str(gw) if gw else "")
    out["dns_auto"] = method == "auto" and not dns
    return out, None


def ipconfig_args(c):
    """Clean settings → nmcli 'connection modify' property list."""
    args = ["ipv4.method", c["method"]]
    if c["method"] == "manual":
        args += ["ipv4.addresses", f"{c['address']}/{c['prefix']}", "ipv4.gateway", c.get("gateway", "")]
    else:
        args += ["ipv4.gateway", "", "ipv4.addresses", ""]
    if c.get("dns"):
        args += ["ipv4.dns", ",".join(c["dns"]), "ipv4.ignore-auto-dns", "yes"]
    else:
        args += ["ipv4.dns", "", "ipv4.ignore-auto-dns", "no"]
    args += ["ipv6.method", c.get("ipv6", "auto")]
    return args


PROFILE_FIELDS = ["ipv4.method", "ipv4.addresses", "ipv4.gateway", "ipv4.dns", "ipv4.ignore-auto-dns", "ipv6.method"]


def parse_fields(out):
    """`nmcli -t -f a,b … show` → {field: [values]} (multi-value fields like IP4.ADDRESS[1] are merged)."""
    res = {}
    for line in out.splitlines():
        parts = nm_split(line)
        if len(parts) < 2:
            continue
        key = re.sub(r"\[\d+\]$", "", parts[0])
        val = ":".join(parts[1:])
        res.setdefault(key, [])
        if val != "":
            res[key].append(val)
    return res


def profile_settings(fields):
    """nmcli connection fields → the hub's form values."""
    g = lambda k: (fields.get(k) or [""])[0]
    addr = g("ipv4.addresses").split(",")[0].strip()
    a, _, p = addr.partition("/")
    dns = [x.strip() for x in ",".join(fields.get("ipv4.dns") or []).replace(" ", ",").split(",") if x.strip()]
    return {
        "method": "manual" if g("ipv4.method") == "manual" else "auto",
        "address": a, "prefix": int(p) if p.isdigit() else 24, "gateway": g("ipv4.gateway").replace("--", ""),
        "dns": dns, "ipv6": "disabled" if g("ipv6.method") in ("disabled", "ignore") else "auto",
    }


def restore_args(fields):
    """Saved fields of a profile → nmcli modify arguments that put them back exactly."""
    out = []
    for k in PROFILE_FIELDS:
        v = ",".join(fields.get(k) or [])
        out += [k, "" if v == "--" else v]
    return out


def read_profile(uuid):
    _, out, _ = run(["nmcli", "-t", "-f", ",".join(PROFILE_FIELDS), "connection", "show", uuid])
    return parse_fields(out)


def profiles():
    """Saved wired and WiFi profiles: [{uuid, name, type, device, active, settings}]."""
    _, out, _ = run(["nmcli", "-t", "-f", "NAME,UUID,TYPE,DEVICE,ACTIVE", "connection", "show"])
    res = []
    for line in out.splitlines():
        p = nm_split(line)
        if len(p) < 5 or p[0] in (HOTSPOT_CON, PENDING_CON, SHARE_CON):
            continue
        kind = "wifi" if p[2] in ("802-11-wireless", "wifi") else "ethernet" if p[2] in ("802-3-ethernet", "ethernet") else None
        if not kind:
            continue
        res.append({"uuid": p[1], "name": p[0], "type": kind, "device": p[3] if p[3] != "--" else "",
                    "active": p[4] == "yes", "settings": profile_settings(read_profile(p[1]))})
    return res


# ====================================================================== device details (read-only)
def wifi_link(iface):
    """Signal, band and speed of the WiFi link from `iw dev <iface> link`."""
    rc, out, _ = run(["iw", "dev", iface, "link"])
    if rc != 0 or "Not connected" in out:
        return None
    info = {}
    m = re.search(r"signal:\s*(-?\d+)\s*dBm", out)
    if m:
        info["signal_dbm"] = int(m.group(1))
    m = re.search(r"freq:\s*([\d.]+)", out)
    if m:
        f = float(m.group(1))
        info["freq"] = int(f)
        info["band"] = "2.4 GHz" if f < 3000 else "5 GHz" if f < 5925 else "6 GHz"
        info["channel"] = (14 if f == 2484 else int((f - 2407) / 5)) if f < 3000 else int((f - 5000) / 5) if f < 5925 else int((f - 5950) / 5)
    m = re.search(r"tx bitrate:\s*([\d.]+)\s*MBit/s", out)
    if m:
        info["tx_mbit"] = float(m.group(1))
    m = re.search(r"rx bitrate:\s*([\d.]+)\s*MBit/s", out)
    if m:
        info["rx_mbit"] = float(m.group(1))
    m = re.search(r"SSID:\s*(.+)", out)
    if m:
        info["ssid"] = m.group(1).strip()
    return info


def link_speed(iface, sysnet=SYS_NET):
    try:
        with open(os.path.join(sysnet, iface, "speed")) as f:
            v = int(f.read().strip())
        return v if v > 0 else None
    except (OSError, ValueError):
        return None


def devices():
    """Wired and WiFi devices with state, addresses and link quality."""
    _, out, _ = run(["nmcli", "-t", "-f", "DEVICE,TYPE,STATE,CONNECTION", "device"])
    res = []
    for line in out.splitlines():
        p = nm_split(line)
        if len(p) < 4 or p[1] not in ("wifi", "ethernet"):
            continue
        dev, typ, state, con = p[:4]
        _, show, _ = run(["nmcli", "-t", "-f", "GENERAL.HWADDR,IP4.ADDRESS,IP4.GATEWAY,IP4.DNS,IP6.ADDRESS", "device", "show", dev])
        f = parse_fields(show)
        d = {"device": dev, "type": typ, "state": state, "connected": con not in ("", "--"),          # (state text is localised)
             "connection": "" if con == "--" else con, "mac": (f.get("GENERAL.HWADDR") or [""])[0],
             "ip4": f.get("IP4.ADDRESS", []), "gateway": (f.get("IP4.GATEWAY") or [""])[0].replace("--", ""),
             "dns": f.get("IP4.DNS", []), "ip6": [a for a in f.get("IP6.ADDRESS", []) if not a.lower().startswith("fe80")]}
        if typ == "wifi":
            d["link"] = wifi_link(dev)
            d["hotspot"] = d["connection"] == HOTSPOT_CON
        else:
            d["speed"] = link_speed(dev)
            d["shared"] = d["connection"] == SHARE_CON
            if d["shared"]:
                d["clients"] = share_clients(dev)
        res.append(d)
    return res


# ====================================================================== sharing the cable port
def share_args(dev, address):
    """nmcli 'connection add' arguments for the shared cable port: the box is the router
    (address/24), hands out addresses by DHCP and passes traffic on to its own uplink (NAT)."""
    return ["type", "ethernet", "ifname", dev, "con-name", SHARE_CON,
            "connection.autoconnect", "yes", "connection.autoconnect-priority", "100",
            "ipv4.method", "shared", "ipv4.addresses", f"{address}/24", "ipv6.method", "disabled"]


def share_address(cfg_value, default="10.43.0.1"):
    """SHARE_ADDRESS from dartbox.conf, or the default if it is not a usable private IPv4 address."""
    a = _ip4(cfg_value)
    if not a or not a.is_private or a.is_loopback or a.packed[3] in (0, 255):
        return default
    return str(a)


def parse_leases(text, now=None):
    """dnsmasq lease file → [{ip, mac, name}] of the devices that are still leased.
    Line format: <expiry epoch> <mac> <ip> <hostname or *> <client id or *>"""
    now = time.time() if now is None else now
    out = []
    for line in text.splitlines():
        p = line.split()
        if len(p) < 4 or not p[0].isdigit():
            continue
        if int(p[0]) and int(p[0]) < now:              # 0 = never expires
            continue
        out.append({"ip": p[2], "mac": p[1].upper(), "name": "" if p[3] == "*" else p[3]})
    return out


def share_clients(dev):
    try:
        with open(LEASES.format(dev=dev)) as f:
            return parse_leases(f.read())
    except OSError:
        return []


def shared_devices():
    """Devices the shared cable profile is active on (normally none or one)."""
    return {dev for name, _, dev in active_connections() if name == SHARE_CON and dev}


def load_prefs():
    p = dict(PREF_DEFAULTS)
    p.update({k: v for k, v in (read_json(NET_PREFS, {}) or {}).items() if k in PREF_DEFAULTS})
    return p


def save_prefs(p):
    write_json(NET_PREFS, {k: bool(p.get(k, v)) for k, v in PREF_DEFAULTS.items()})


def pending_info():
    """The IP change waiting for confirmation, for the hub: {name, seconds_left} or None."""
    p = read_json(IP_PENDING, None)
    if not p:
        return None
    return {"name": p.get("name"), "seconds_left": max(0, int(p.get("deadline", 0) - time.time()))}


def write_pending(p):
    if p is None:
        try:
            os.remove(IP_PENDING)
        except FileNotFoundError:
            pass
    else:
        write_json(IP_PENDING, p)
