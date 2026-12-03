#!/bin/bash
# Builds the Dartbox installer image: the official Debian "netinst" ISO with an unattended
# install added. Boot a mini PC from it and it installs Debian, then Dartbox on the first boot.
#
#   bash image/build-iso.sh                         # downloads Debian, writes dartbox-<version>-amd64.iso
#   bash image/build-iso.sh --user darts --password secret --timezone Europe/Vienna
#
# Needs: xorriso cpio gzip curl openssl   (Debian/Ubuntu: apt install xorriso cpio curl openssl)
#
# Options (all optional):
#   --iso FILE         use this Debian netinst ISO instead of downloading the current one
#   --out FILE         output file (default: dartbox-<version>-amd64.iso)
#   --user NAME        login name of the box's user (default: darts)
#   --password PASS    its start password (default: dartbox; must be changed at the first login)
#   --keep-password    don't force a password change at the first login
#   --hostname NAME    network name (default: dartbox -> dartbox.local)
#   --locale LOCALE    system language (default: en_US.UTF-8)
#   --keymap KEYMAP    console keyboard layout (default: de)
#   --timezone ZONE    time zone (default: Europe/Berlin)
#   --timeout SECONDS  start the install by itself after this time; 0 = wait for Enter (default).
#                      Use a timeout only for media that is removed after the install.
#   --kernel-args STR  extra kernel arguments (e.g. console=ttyS0,115200n8 for a serial console)
#   --wifi-ssid NAME   install over this WiFi (WPA/WPA2) when no network cable is plugged in;
#   --wifi-password P  needs both. Without them the installer needs a network cable.
#                      The password is stored readable on the image - don't share such an image.
#
# WARNING: the image ERASES the first internal disk of the PC it is started on.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$PWD

ISO=""
OUT=""
USER_NAME=darts
PASSWORD=dartbox
EXPIRE_PASSWORD=1
HOSTNAME_NEW=dartbox
LOCALE=en_US.UTF-8
KEYMAP=de
TIMEZONE=Europe/Berlin
TIMEOUT=0
KERNEL_ARGS=""
WIFI_SSID=""
WIFI_PASSWORD=""
while [ $# -gt 0 ]; do
    case "$1" in
        --iso) ISO="$2"; shift ;;
        --out) OUT="$2"; shift ;;
        --user) USER_NAME="$2"; shift ;;
        --password) PASSWORD="$2"; shift ;;
        --keep-password) EXPIRE_PASSWORD=0 ;;
        --hostname) HOSTNAME_NEW="$2"; shift ;;
        --locale) LOCALE="$2"; shift ;;
        --keymap) KEYMAP="$2"; shift ;;
        --timezone) TIMEZONE="$2"; shift ;;
        --timeout) TIMEOUT="$2"; shift ;;
        --kernel-args) KERNEL_ARGS="$2"; shift ;;
        --wifi-ssid) WIFI_SSID="$2"; shift ;;
        --wifi-password) WIFI_PASSWORD="$2"; shift ;;
        -h|--help) sed -n '2,/^# WARNING/p' "$0"; exit 0 ;;
        *) echo "Unknown option: $1" >&2; exit 1 ;;
    esac
    shift
done

die() { echo "Error: $*" >&2; exit 1; }
[[ "$USER_NAME" =~ ^[a-z][a-z0-9_-]{0,30}$ ]] || die "invalid --user (lowercase letters, digits, - and _)"
[[ "$HOSTNAME_NEW" =~ ^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$ ]] || die "invalid --hostname"
[[ "$LOCALE" =~ ^[a-z]{2,3}_[A-Z]{2}(\.UTF-8)?$ ]] || die "invalid --locale (e.g. en_US.UTF-8)"
[[ "$LOCALE" == *.UTF-8 ]] || LOCALE="$LOCALE.UTF-8"
[[ "$KEYMAP" =~ ^[a-z0-9_-]+$ ]] || die "invalid --keymap (e.g. de, us)"
[[ "$TIMEZONE" =~ ^[A-Za-z0-9_+/-]+$ ]] || die "invalid --timezone (e.g. Europe/Berlin)"
[[ "$TIMEOUT" =~ ^[0-9]+$ ]] || die "invalid --timeout"
[[ "$KERNEL_ARGS" =~ ^[A-Za-z0-9_=,.:/\ -]*$ ]] || die "invalid --kernel-args"
[ -n "$PASSWORD" ] || die "empty --password"
if [ -n "$WIFI_SSID$WIFI_PASSWORD" ]; then
    [ -n "$WIFI_SSID" ] && [ -n "$WIFI_PASSWORD" ] || die "--wifi-ssid and --wifi-password go together"
    [ "${#WIFI_SSID}" -le 32 ] && [[ "$WIFI_SSID" != *$'
'* ]] || die "invalid --wifi-ssid (1-32 characters)"
    [ "${#WIFI_PASSWORD}" -ge 8 ] && [ "${#WIFI_PASSWORD}" -le 63 ] && [[ "$WIFI_PASSWORD" =~ ^[[:print:]]+$ ]]         || die "invalid --wifi-password (WPA: 8-63 printable characters)"
fi
for tool in xorriso cpio gzip curl openssl; do
    command -v "$tool" >/dev/null || die "'$tool' is missing (apt install xorriso cpio curl openssl)"
done

VERSION=$(tr -d '[:space:]' < VERSION)
[ -n "$OUT" ] || OUT="dartbox-$VERSION-amd64.iso"
WORK=$(mktemp -d /tmp/dartbox-iso.XXXXXX)
trap 'rm -rf "$WORK"' EXIT

# ---------------------------------------------------------------- Debian netinst ISO
if [ -z "$ISO" ]; then
    BASE=https://cdimage.debian.org/debian-cd/current/amd64/iso-cd
    CACHE="${DARTBOX_ISO_CACHE:-${XDG_CACHE_HOME:-$HOME/.cache}/dartbox-iso}"
    mkdir -p "$CACHE"
    LINE=$(curl -fsSL "$BASE/SHA512SUMS" | grep -E ' debian-[0-9.]+-amd64-netinst\.iso$' | head -n1)
    [ -n "$LINE" ] || die "could not find the current Debian netinst ISO at $BASE"
    SUM=${LINE%% *}
    NAME=${LINE##* }
    ISO="$CACHE/$NAME"
    if [ ! -f "$ISO" ] || [ "$(sha512sum "$ISO" | cut -d' ' -f1)" != "$SUM" ]; then
        echo "==> Downloading $NAME"
        curl -fSL --retry 3 -o "$ISO.part" "$BASE/$NAME"
        [ "$(sha512sum "$ISO.part" | cut -d' ' -f1)" = "$SUM" ] || die "checksum of $NAME does not match"
        mv "$ISO.part" "$ISO"
    else
        echo "==> Using cached $NAME"
    fi
fi
[ -f "$ISO" ] || die "ISO not found: $ISO"

# ---------------------------------------------------------------- extra initrd: preseed + scripts
echo "==> Preparing the unattended install"
INITRD="$WORK/initrd"
mkdir -p "$INITRD"
HASH=$(printf '%s' "$PASSWORD" | openssl passwd -6 -stdin)
sed -e "s|@@LOCALE@@|$LOCALE|g" -e "s|@@KEYMAP@@|$KEYMAP|g" -e "s|@@TIMEZONE@@|$TIMEZONE|g" \
    -e "s|@@HOSTNAME@@|$HOSTNAME_NEW|g" -e "s|@@USER@@|$USER_NAME|g" \
    -e "s|@@PASSWORD_HASH@@|$(printf '%s' "$HASH" | sed 's/[&|\\]/\\&/g')|g" \
    image/preseed.cfg.in > "$INITRD/preseed.cfg"
if grep -q '@@' "$INITRD/preseed.cfg"; then die "unfilled placeholder in the preseed file"; fi
if [ -n "$WIFI_SSID" ]; then
    # used only when no cable has a link; the installed system gets it too (Dartbox moves it to NetworkManager)
    cat >> "$INITRD/preseed.cfg" <<EOF

# WiFi (--wifi-ssid): answers for the wireless questions netcfg asks when no cable has a link
d-i netcfg/wireless_show_essids select manual
d-i netcfg/wireless_essid string $WIFI_SSID
d-i netcfg/wireless_essid_again string $WIFI_SSID
d-i netcfg/wireless_security_type select wpa
d-i netcfg/wireless_wpa string $WIFI_PASSWORD
EOF
    chmod 600 "$INITRD/preseed.cfg"
fi
cp image/select-disk.sh "$INITRD/select-disk.sh"
cp image/late-command.sh "$INITRD/late-command.sh"
cp image/dartbox-firstboot "$INITRD/dartbox-firstboot"
cp image/dartbox-firstboot.service "$INITRD/dartbox-firstboot.service"
printf 'OWNER_USER=%s\nHOSTNAME_NEW=%s\nEXPIRE_PASSWORD=%s\n' "$USER_NAME" "$HOSTNAME_NEW" "$EXPIRE_PASSWORD" \
    > "$INITRD/dartbox-firstboot.conf"
chmod 755 "$INITRD"/*.sh "$INITRD/dartbox-firstboot"
( cd "$INITRD" && find . -mindepth 1 | cpio -o -H newc --quiet --owner=0:0 | gzip -9 ) > "$WORK/initrd.gz"

# The Dartbox files of this checkout travel on the medium, so the first boot installs exactly this version
mkdir -p "$WORK/src"
tar --exclude=.git --exclude='*.iso' -cf - . | tar -xf - -C "$WORK/src"

# ---------------------------------------------------------------- boot menus (BIOS and UEFI)
ARGS="auto=true priority=critical $KERNEL_ARGS"
NET_HINT="needs a network cable"
[ -z "$WIFI_SSID" ] || NET_HINT="cable or WiFi $WIFI_SSID"
NET_HINT=$(printf '%s' "$NET_HINT" | tr -c 'A-Za-z0-9 ._()+-' '_')   # keep the boot menu syntax intact
AFTER="--- quiet $KERNEL_ARGS"
cat > "$WORK/isolinux.cfg" <<EOF
default vesamenu.c32
prompt 0
timeout $((TIMEOUT * 10))
menu title Dartbox installer

label dartbox
  menu label ^Install Dartbox (ERASES the whole internal disk, $NET_HINT)
  menu default
  kernel /install.amd/vmlinuz
  append $ARGS initrd=/install.amd/initrd.gz,/dartbox/initrd.gz $AFTER

label debian
  menu label Debian installer (^manual, no Dartbox)
  kernel /install.amd/vmlinuz
  append initrd=/install.amd/initrd.gz $AFTER
EOF
GRUB_TIMEOUT=$TIMEOUT
[ "$TIMEOUT" -gt 0 ] || GRUB_TIMEOUT=-1
cat > "$WORK/grub.cfg" <<EOF
set default=0
set timeout=$GRUB_TIMEOUT

menuentry --hotkey=i 'Install Dartbox (ERASES the whole internal disk, $NET_HINT)' {
    linux /install.amd/vmlinuz $ARGS $AFTER
    initrd /install.amd/initrd.gz /dartbox/initrd.gz
}
menuentry --hotkey=m 'Debian installer (manual, no Dartbox)' {
    linux /install.amd/vmlinuz $AFTER
    initrd /install.amd/initrd.gz
}
EOF

# ---------------------------------------------------------------- write the new ISO
echo "==> Writing $OUT"
rm -f "$OUT"
xorriso -indev "$ISO" -outdev "$OUT" -overwrite on -boot_image any replay \
    -map "$WORK/initrd.gz" /dartbox/initrd.gz \
    -map "$WORK/src" /dartbox/src \
    -map "$WORK/grub.cfg" /boot/grub/grub.cfg \
    -map "$WORK/isolinux.cfg" /isolinux/isolinux.cfg \
    -commit -end >/dev/null
echo
echo "Done: $OUT ($(du -h "$OUT" | cut -f1))"
echo "Write it to a USB stick (balenaEtcher, or: sudo dd if=$OUT of=/dev/sdX bs=4M status=progress conv=fsync),"
echo "boot the PC from it and choose \"Install Dartbox\". Login: $USER_NAME / start password: $PASSWORD"
