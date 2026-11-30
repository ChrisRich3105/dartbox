#!/bin/bash
# End-to-end test of the Dartbox installer image in QEMU:
#   1. boots the ISO from a virtual USB stick and lets it install itself onto an empty disk
#   2. boots the installed disk, waits for the first-boot setup to finish and checks the hub answers
# Build the ISO for this test with a serial console and an automatic start, e.g.
#   bash image/build-iso.sh --out test.iso --timeout 3 --kernel-args "console=ttyS0,115200n8"
# Usage: bash tests/test-image.sh test.iso [bios|uefi]      (needs qemu-system-x86, qemu-utils, curl; uefi: ovmf)
set -euo pipefail
ISO=$(realpath "${1:?usage: test-image.sh ISO [bios|uefi]}")
FW="${2:-bios}"
WORK=$(mktemp -d /tmp/dartbox-image-test.XXXXXX)
QPID=""
cleanup() { [ -n "$QPID" ] && kill "$QPID" 2>/dev/null || true; }
trap cleanup EXIT

ACCEL=(-accel tcg)
[ -w /dev/kvm ] && ACCEL=(-accel kvm)
echo "QEMU acceleration: ${ACCEL[1]}"

FWARGS=()
if [ "$FW" = uefi ]; then
    CODE=$(ls /usr/share/OVMF/OVMF_CODE_4M.fd /usr/share/OVMF/OVMF_CODE.fd 2>/dev/null | head -n1)
    VARS=$(ls /usr/share/OVMF/OVMF_VARS_4M.fd /usr/share/OVMF/OVMF_VARS.fd 2>/dev/null | head -n1)
    [ -n "$CODE" ] && [ -n "$VARS" ] || { echo "OVMF firmware not found (apt install ovmf)"; exit 1; }
    cp "$VARS" "$WORK/vars.fd"
    FWARGS=(-drive "if=pflash,format=raw,readonly=on,file=$CODE" -drive "if=pflash,format=raw,file=$WORK/vars.fd")
fi
qemu-img create -q -f qcow2 "$WORK/disk.qcow2" 20G

# $1 = log file, $2 = timeout in minutes, rest = extra qemu arguments
run_qemu() {
    local log=$1 minutes=$2; shift 2
    qemu-system-x86_64 "${ACCEL[@]}" -m 2048 -smp 2 -display none -serial "file:$log" "${FWARGS[@]}" \
        -device ich9-ahci,id=ahci -drive if=none,id=hd,file="$WORK/disk.qcow2",format=qcow2 \
        -device ide-hd,drive=hd,bus=ahci.0 "$@" &
    QPID=$!
    local i
    for ((i = 1; i <= minutes; i++)); do
        sleep 60
        kill -0 "$QPID" 2>/dev/null || return 0
        echo "[$i min] $(tail -n1 "$log" | tr -d '\r' | cut -c1-150)"
        [ -n "${WAIT_URL:-}" ] && curl -fsS -m 5 "$WAIT_URL" 2>/dev/null | grep -qi dartbox && return 0
    done
    return 1
}

echo "==> Stage 1: unattended install from a virtual USB stick ($FW)"
if ! WAIT_URL="" run_qemu "$WORK/stage1.log" 60 -nic user \
        -device qemu-xhci -drive if=none,id=stick,format=raw,readonly=on,file="$ISO" \
        -device usb-storage,drive=stick,bootindex=1; then
    echo "Installer did not power off in time. Serial log:"; tail -n 80 "$WORK/stage1.log"; exit 1
fi
wait "$QPID" 2>/dev/null || true
QPID=""
tail -n 15 "$WORK/stage1.log" | tr -d '\r'

echo "==> Stage 2: first boot of the installed disk ($FW)"
if WAIT_URL=http://127.0.0.1:18080/ run_qemu "$WORK/stage2.log" 60 -nic user,hostfwd=tcp::18080-:80 \
        && curl -fsS -m 10 http://127.0.0.1:18080/ | grep -qi dartbox; then
    echo "OK: the Dartbox hub answers after the first-boot setup."
    grep -a "\[dartbox\]" "$WORK/stage2.log" | tr -d '\r' | tail -n 8 || true
else
    echo "Hub did not come up in time. Serial log:"; tail -n 150 "$WORK/stage2.log" | tr -d '\r'; exit 1
fi
