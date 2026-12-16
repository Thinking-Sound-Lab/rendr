#!/bin/bash
# First-boot setup for the machine that becomes rendr's GPU image. rendr fills in the {{...}} values and
# passes this script as EC2 user data, so it runs once, as root, when the machine is created. It installs
# Blender, the scratch disk, the idle timer and the storage proxy, checks that Cycles and EEVEE can use the
# GPU, then switches the machine off so rendr can save its disk as the image every GPU machine starts from.
# Progress goes to the serial console, where `rendr gpu setup` reads it: the line formats are a contract
# with parseBootLog in src/cloud/bootstrap.ts.
set -Eeuo pipefail

BLENDER_VERSION="{{BLENDER_VERSION}}"
BLENDER_SHA256="{{BLENDER_SHA256}}"
IDLE_MINUTES="{{IDLE_MINUTES}}"
MAX_HOURS="{{MAX_HOURS}}"

console() {
  echo "$*"
  echo "$*" >/dev/console 2>/dev/null || true
}
say() { console "rendr-setup: $*"; }
fail() {
  trap - ERR
  console "RENDR_SETUP_FAILED $*"
  shutdown -h now
  exit 1
}
trap 'fail "step failed at line $LINENO"' ERR

export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
APT=(apt-get -q -o DPkg::Lock::Timeout=600)

gpu=$(nvidia-smi --query-gpu=name,driver_version --format=csv,noheader) || fail "nvidia-smi can't see a GPU"
say "GPU: $gpu"

# Updates mid-render would slow renders and could swap the GPU driver. No ports are open to the internet,
# and the machine is off most of the time.
systemctl disable --now apt-daily.timer apt-daily-upgrade.timer unattended-upgrades.service >/dev/null 2>&1 || true

say "Installing Blender's system libraries"
"${APT[@]}" update || say "Some package lists didn't update. Continuing."
"${APT[@]}" install -y --no-install-recommends \
  curl xz-utils libx11-6 libxext6 libxi6 libxxf86vm1 libxfixes3 libxrender1 libxkbcommon0 libsm6 libice6 \
  libgl1 libegl1 libglu1-mesa

say "Downloading Blender $BLENDER_VERSION"
series="${BLENDER_VERSION%.*}"
archive="blender-${BLENDER_VERSION}-linux-x64.tar.xz"
# download.blender.org refuses some cloud addresses (403), so Blender's official mirrors follow it. Every
# copy is checked against the checksum rendr carries, so any of them is as good as the original.
mirrors="https://download.blender.org/release
https://mirrors.ocf.berkeley.edu/blender/release
https://mirror.clarkson.edu/blender/release
https://ftp.halifax.rwth-aachen.de/blender/release
https://mirrors.dotsrc.org/blender/blender-release
https://ftp.nluug.nl/pub/graphics/blender/release"
cd /tmp
downloaded=""
for base in $mirrors; do
  if curl -fsSL --retry 3 -o "$archive" "$base/Blender${series}/$archive" &&
    echo "$BLENDER_SHA256  $archive" | sha256sum -c - >/dev/null 2>&1; then
    downloaded=$base
    break
  fi
  say "No good copy from $base; trying the next mirror"
done
[ -n "$downloaded" ] || fail "couldn't download Blender $BLENDER_VERSION from blender.org or its mirrors"
say "Downloaded Blender from $downloaded"
mkdir -p "/opt/blender-$BLENDER_VERSION"
tar -xJf "$archive" -C "/opt/blender-$BLENDER_VERSION" --strip-components=1
ln -sfn "/opt/blender-$BLENDER_VERSION" /opt/blender
ln -sf /opt/blender/blender /usr/local/bin/blender
rm -f "$archive"
say "Installed $(blender --version 2>/dev/null | sed -n 1p)"

# Optional on new images. Keep stock Blender usable when the extension host is down.
# Never load it by default on a customer's scene. Only character scripts opt in.
install_mpfb() {
  local sha="c075b3e9b94b8e5556a5f03f4653602d02ea306de08126e8f55ed6dee28a2dad"
  local url="https://extensions.blender.org/download/sha256:$sha/add-on-mpfb-v2.0.18.zip"
  local zip=/opt/rendr-mpfb.zip
  curl -fsSL --proto '=https' --proto-redir '=https' --max-time 120 --retry 1 "$url" -o "$zip" || return 1
  echo "$sha  $zip" | sha256sum -c - || return 1
  timeout 120 blender -b --factory-startup --disable-autoexec --command extension install-file \
    -r user_default --no-prefs "$zip" || return 1
  # Each project step starts a fresh Blender. Exercise the same path without saving a file.
  timeout 180 blender -b --factory-startup -noaudio --disable-autoexec --python-exit-code 3 --python-expr '
import addon_utils
if not addon_utils.enable("bl_ext.user_default.mpfb", default_set=True):
    raise RuntimeError("MPFB activation failed")
from bl_ext.user_default.mpfb.services import HumanService
mesh = HumanService.create_human()
rig = HumanService.add_builtin_rig(mesh, "default")
if not mesh.data.vertices or not rig or not rig.data.bones:
    raise RuntimeError("MPFB rig check failed")
print("RENDR_MPFB_READY")
' || return 1
}
say "Checking optional MPFB 2.0.18 character tools"
if install_mpfb >/var/log/rendr-mpfb.log 2>&1 && grep -qx RENDR_MPFB_READY /var/log/rendr-mpfb.log; then
  touch /opt/rendr-mpfb-ready
  console "RENDR_CHECK mpfb=ok"
else
  console "RENDR_CHECK mpfb=failed"
  say "MPFB unavailable. Use a supplied rig or procedural character."
fi
rm -f /opt/rendr-mpfb.zip

say "Installing the scratch disk and the idle timer"
install -d /etc/rendr
printf 'IDLE_MINUTES=%s\nMAX_HOURS=%s\nBLENDER_VERSION=%s\n' "$IDLE_MINUTES" "$MAX_HOURS" "$BLENDER_VERSION" > /etc/rendr/machine.env

cat > /usr/local/sbin/rendr-scratch <<'SCRIPT'
#!/bin/bash
# Points /scratch at the machine's local NVMe disk, for render output. AWS wipes that disk whenever the
# machine stops, so it's formatted fresh on every boot. Falls back to a folder on the system disk.
set -euo pipefail
if mountpoint -q /opt/dlami/nvme; then
  target=/opt/dlami/nvme
else
  disk=$(ls /dev/disk/by-id/nvme-Amazon_EC2_NVMe_Instance_Storage_* 2>/dev/null | head -n 1 || true)
  if [ -n "$disk" ]; then
    target=/mnt/rendr-nvme
    mkdir -p "$target"
    mountpoint -q "$target" || { mkfs.ext4 -q -F "$disk" && mount -o noatime "$disk" "$target"; }
  else
    target=/var/rendr-scratch
    mkdir -p "$target"
  fi
fi
chmod 1777 "$target"
ln -sfn "$target" /scratch
SCRIPT

cat > /usr/local/sbin/rendr-idle-check <<'SCRIPT'
#!/bin/bash
# Runs every minute. Switches the machine off, which deletes it, when Blender hasn't run for IDLE_MINUTES
# or once it has been on for MAX_HOURS. A job can keep the machine on, while it uploads say, by creating
# /run/rendr-busy.
set -u
. /etc/rendr/machine.env
last=/run/rendr-last-active # /run is emptied on every boot, so idle time counts from boot.
[ -e "$last" ] || touch "$last"
if pgrep -x blender >/dev/null || [ -e /run/rendr-busy ]; then touch "$last"; fi
uptime_s=$(cut -d. -f1 /proc/uptime)
idle_s=$(($(date +%s) - $(stat -c %Y "$last")))
if ((uptime_s >= MAX_HOURS * 3600)); then
  logger -t rendr "On for $MAX_HOURS hours: switching off"
  shutdown -h now
elif ((idle_s >= IDLE_MINUTES * 60)); then
  logger -t rendr "No render for $IDLE_MINUTES minutes: switching off"
  shutdown -h now
fi
SCRIPT
chmod 755 /usr/local/sbin/rendr-scratch /usr/local/sbin/rendr-idle-check

cat > /etc/systemd/system/rendr-scratch.service <<'UNIT'
[Unit]
Description=rendr scratch disk
After=local-fs.target dlami-nvme.service

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/local/sbin/rendr-scratch

[Install]
WantedBy=multi-user.target
UNIT

cat > /etc/systemd/system/rendr-idle.service <<'UNIT'
[Unit]
Description=Switch the machine off when no render is running

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/rendr-idle-check
UNIT

cat > /etc/systemd/system/rendr-idle.timer <<'UNIT'
[Unit]
Description=Check every minute whether the machine is idle

[Timer]
OnBootSec=1min
OnUnitActiveSec=1min
AccuracySec=10s

[Install]
WantedBy=timers.target
UNIT

say "Installing the storage proxy"
# cloud/storage-proxy.py, which machine programs reach their files through. rendr fills it in gzipped and in
# base64, to leave room in EC2's 16 KB. It waits for /etc/rendr/storage.env, which rendr's server has each
# machine's startup script write (storagePreamble in src/cloud/storage-proxy.ts).
install -d /opt/rendr
base64 -d <<'PROXY' | gunzip > /opt/rendr/storage-proxy.py
{{STORAGE_PROXY}}
PROXY
/usr/bin/python3 -I -c 'import sys; compile(open(sys.argv[1]).read(), "proxy", "exec")' /opt/rendr/storage-proxy.py ||
  fail "the image's python3 can't run the storage proxy"

cat > /etc/systemd/system/rendr-storage-proxy.service <<'UNIT'
[Unit]
Description=rendr storage proxy: signs this machine's file requests to S3

[Service]
ExecStart=/usr/bin/python3 /opt/rendr/storage-proxy.py
Restart=always
RestartSec=1

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
# Enabled for the GPU machines made from the image: starting the timer now could switch this one off mid-setup.
systemctl enable rendr-scratch.service rendr-idle.timer rendr-storage-proxy.service >/dev/null 2>&1
/usr/local/sbin/rendr-scratch

say "Checking Cycles and EEVEE on the GPU"
cat > /opt/rendr-gpu-check.py <<'PYTHON'
import sys

import bpy

engine, output = sys.argv[sys.argv.index("--") + 1 :]
scene = bpy.context.scene
scene.render.resolution_x = scene.render.resolution_y = 256
scene.render.filepath = output
if engine == "CYCLES":
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.refresh_devices()
    if not any(device.type == "OPTIX" for device in prefs.devices):
        raise SystemExit("Cycles found no OptiX GPU")
    for device in prefs.devices:
        device.use = device.type == "OPTIX"
    scene.render.engine = "CYCLES"
    scene.cycles.device = "GPU"
    scene.cycles.samples = 16
else:
    scene.render.engine = "BLENDER_EEVEE"
bpy.ops.render.render(write_still=True)
PYTHON

check() {
  local engine=$1 name=$2 output="/scratch/rendr-check-$2.png" log="/var/log/rendr-check-$2.log"
  if timeout 600 blender -b --factory-startup -noaudio --python-exit-code 3 \
    --python /opt/rendr-gpu-check.py -- "$engine" "$output" >"$log" 2>&1 && [ -s "$output" ]; then
    console "RENDR_CHECK $name=ok"
    return 0
  fi
  console "RENDR_CHECK $name=failed"
  while read -r line; do say "  $line"; done < <(tail -n 5 "$log" 2>/dev/null || true)
  return 1
}
check CYCLES cycles || fail "Cycles can't render on the GPU"
check BLENDER_EEVEE eevee || say "EEVEE can't render on this machine yet. Cycles works."

# Every GPU machine starts as a copy of this disk. An empty machine id makes each copy generate its own.
truncate -s 0 /etc/machine-id
console "RENDR_SETUP_OK blender=$BLENDER_VERSION"
shutdown -h now
