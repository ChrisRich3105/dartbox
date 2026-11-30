#!/bin/sh
# Runs inside the Debian installer after the base system is installed (preseed/late_command):
# puts the Dartbox first-boot service and the bundled Dartbox files into the new system.
T=/target
install -d "$T/opt/dartbox-firstboot" "$T/usr/local/sbin" "$T/etc/systemd/system/multi-user.target.wants"
if [ -d /cdrom/dartbox/src ]; then
    cp -a /cdrom/dartbox/src/. "$T/opt/dartbox-firstboot/"
else
    logger -t dartbox "no bundled Dartbox files on the installer medium - first boot will download them"
fi
cp /dartbox-firstboot "$T/usr/local/sbin/dartbox-firstboot"
chmod 755 "$T/usr/local/sbin/dartbox-firstboot"
cp /dartbox-firstboot.conf "$T/etc/dartbox-firstboot.conf"
cp /dartbox-firstboot.service "$T/etc/systemd/system/dartbox-firstboot.service"
ln -sf /etc/systemd/system/dartbox-firstboot.service \
    "$T/etc/systemd/system/multi-user.target.wants/dartbox-firstboot.service"
