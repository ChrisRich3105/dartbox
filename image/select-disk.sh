#!/bin/sh
# Runs inside the Debian installer before partitioning (partman/early_command):
# picks the first disk that is NOT the USB stick the installer was started from.
media=""
for p in $(list-devices usb-partition); do
    media="$media $(echo "$p" | sed 's/[0-9]*$//')"
done
target=""
for d in $(list-devices disk); do
    skip=0
    for m in $media; do
        [ "$d" = "$m" ] && skip=1
    done
    if [ "$skip" = 0 ]; then
        target="$d"
        break
    fi
done
if [ -z "$target" ]; then
    logger -t dartbox "no internal disk found to install on"
    exit 1
fi
logger -t dartbox "installing on $target"
debconf-set partman-auto/disk "$target"
debconf-set grub-installer/bootdev "$target"
