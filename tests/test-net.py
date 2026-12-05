#!/usr/bin/env python3
"""Tests for lib/dartbox_net.py (traffic counting, IP settings). Runs anywhere:  python3 tests/test-net.py"""
import os
import sys
import tempfile
import time

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))
import dartbox_net as N  # noqa: E402

fails = 0


def eq(name, got, want):
    global fails
    if got != want:
        fails += 1
        print(f"FAIL {name}\n     got:  {got!r}\n     want: {want!r}")


T0 = time.mktime((2026, 12, 5, 10, 30, 0, 0, 0, -1))           # 5 Dec 2026, 10:30 local time
day = lambda ts: time.strftime("%Y-%m-%d", time.localtime(ts))

# ---------------------------------------------------------------- traffic
s = N.accumulate({}, {"eno1": [5000, 1000]}, "b1", T0)
eq("first sample only sets the baseline", (s["days"], s["last"]), ({}, {"eno1": [5000, 1000]}))
s = N.accumulate(s, {"eno1": [8000, 1500], "wlx": [100, 50]}, "b1", T0 + 60)
eq("deltas summed over interfaces, new interface counts from zero", s["days"][day(T0)], [3100, 550])
s = N.accumulate(s, {"eno1": [300, 40]}, "b2", T0 + 120)
eq("reboot: counters started at zero again", s["days"][day(T0)], [3400, 590])
s = N.accumulate(s, {"eno1": [100, 40]}, "b2", T0 + 180)
eq("counter went down within a boot (interface re-created)", s["days"][day(T0)], [3500, 590])
s2 = N.accumulate(s, {"eno1": [1100, 140]}, "b2", T0 + 86400)
eq("next day has its own bucket", (s2["days"][day(T0)], s2["days"][day(T0 + 86400)]), ([3500, 590], [1000, 100]))
eq("hour buckets", sum(v[0] for v in s2["hours"].values()), 4500)
big = {"since": 1, "boot": "b", "last": {}, "days": {f"2025-01-{k:02d}": [1, 1] for k in range(1, 32)},
       "hours": {f"2026-12-01 {k:02d}": [1, 1] for k in range(24)} | {f"2026-12-02 {k:02d}": [1, 1] for k in range(24)} | {f"2026-12-03 {k:02d}": [1, 1] for k in range(24)} | {f"2026-12-04 {k:02d}": [1, 1] for k in range(24)}}
eq("hours pruned to 72", len(N.accumulate(big, {}, "b", T0)["hours"]), 72)

sm = N.traffic_summary(s, {"eno1": [600, 90]}, "b2", T0 + 200)
eq("summary includes the unsaved part of today", sm["today"], {"rx": 4000, "tx": 640})
eq("summary daily series ends today", (len(sm["days"]), sm["days"][-1]["key"]), (31, day(T0)))
eq("summary live counters", sm["live"]["rx"], 600)
eq("summary month", sm["month"], {"rx": 4000, "tx": 640})
eq("summary on an empty state", N.traffic_summary({}, {}, "x", T0)["today"], {"rx": 0, "tx": 0})

with tempfile.TemporaryDirectory() as d:
    for name, dev in (("eno1", True), ("lo", True), ("docker0", False)):
        os.makedirs(os.path.join(d, name, "statistics"))
        if dev:
            os.makedirs(os.path.join(d, name, "device"))
        for k, v in (("rx_bytes", "123"), ("tx_bytes", "45")):
            with open(os.path.join(d, name, "statistics", k), "w") as f:
                f.write(v + "\n")
    eq("only physical interfaces are counted", N.read_counters(d), {"eno1": [123, 45]})

# ---------------------------------------------------------------- IP settings
ok = lambda d: N.validate_ipconfig(d)[0]
err = lambda d: N.validate_ipconfig(d)[1]
c = ok({"method": "manual", "address": "192.168.178.50", "prefix": 24, "gateway": "192.168.178.1", "dns": ["192.168.178.1"]})
eq("valid fixed address", (c["address"], c["prefix"], c["gateway"], c["dns"]), ("192.168.178.50", 24, "192.168.178.1", ["192.168.178.1"]))
eq("nmcli args for a fixed address", N.ipconfig_args(c), ["ipv4.method", "manual", "ipv4.addresses", "192.168.178.50/24",
   "ipv4.gateway", "192.168.178.1", "ipv4.dns", "192.168.178.1", "ipv4.ignore-auto-dns", "yes", "ipv6.method", "auto"])
eq("nmcli args for DHCP", N.ipconfig_args(ok({"method": "auto"})), ["ipv4.method", "auto", "ipv4.gateway", "", "ipv4.addresses", "",
   "ipv4.dns", "", "ipv4.ignore-auto-dns", "no", "ipv6.method", "auto"])
eq("DHCP with own DNS and IPv6 off", N.ipconfig_args(ok({"method": "auto", "dns": ["1.1.1.1", " 9.9.9.9 "], "ipv6": "disabled"}))[-6:],
   ["ipv4.dns", "1.1.1.1,9.9.9.9", "ipv4.ignore-auto-dns", "yes", "ipv6.method", "disabled"])
eq("gateway outside the network", "not in the box's network" in err({"method": "manual", "address": "192.168.1.5", "prefix": 24, "gateway": "192.168.2.1", "dns": ["1.1.1.1"]}), True)
eq("broadcast address", "broadcast" in err({"method": "manual", "address": "192.168.1.255", "prefix": 24, "dns": ["1.1.1.1"]}), True)
eq("bad address", err({"method": "manual", "address": "192.168.1.300", "prefix": 24, "dns": ["1.1.1.1"]}) is not None, True)
eq("fixed address needs DNS", "DNS" in err({"method": "manual", "address": "192.168.1.5", "prefix": 24, "gateway": "192.168.1.1"}), True)
eq("bad DNS", "DNS" in err({"method": "auto", "dns": ["dns.google"]}), True)
eq("prefix range", err({"method": "manual", "address": "10.0.0.5", "prefix": 31, "dns": ["1.1.1.1"]}) is not None, True)
eq("unknown method", err({"method": "static"}) is not None, True)

f = N.parse_fields("ipv4.method:manual\nipv4.addresses:192.168.1.5/24\nipv4.gateway:192.168.1.1\nipv4.dns:192.168.1.1,1.1.1.1\n"
                   "ipv4.ignore-auto-dns:yes\nipv6.method:disabled\nGENERAL.HWADDR:A0\\:47\\:D7\\:63\\:42\\:C9\nIP4.ADDRESS[1]:10.0.0.2/8\nIP4.ADDRESS[2]:10.0.0.3/8")
eq("parse nmcli fields (escaped MAC, multi-value)", (f["GENERAL.HWADDR"], f["IP4.ADDRESS"]), (["A0:47:D7:63:42:C9"], ["10.0.0.2/8", "10.0.0.3/8"]))
eq("profile settings for the form", N.profile_settings(f), {"method": "manual", "address": "192.168.1.5", "prefix": 24,
   "gateway": "192.168.1.1", "dns": ["192.168.1.1", "1.1.1.1"], "ipv6": "disabled"})
eq("restore args put the old values back", N.restore_args(N.parse_fields("ipv4.method:auto\nipv4.addresses:\nipv4.gateway:--\nipv4.dns:\nipv4.ignore-auto-dns:no\nipv6.method:auto")),
   ["ipv4.method", "auto", "ipv4.addresses", "", "ipv4.gateway", "", "ipv4.dns", "", "ipv4.ignore-auto-dns", "no", "ipv6.method", "auto"])

print("ok  test-net" if not fails else f"{fails} test(s) failed")
sys.exit(1 if fails else 0)
