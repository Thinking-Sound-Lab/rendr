#!/bin/bash
# First-boot setup for the machine that becomes rendr's GPU image. rendr fills in the {{...}} values and
# passes this script as EC2 user data, so it runs once, as root, when the machine is created. It installs
# Blender, PyTorch, the model runner and the LoRA trainer, the scratch disk and the idle timer, checks that
# Cycles and EEVEE can use the GPU, then switches the machine off so rendr can save its disk as the image
# every GPU machine starts from. The runner and the trainer are downloaded and checked against the checksums
# below, the same way Blender is: they do not fit in this script, which EC2 caps at 16 KB.
# Progress goes to the serial console, where `rendr gpu setup` reads it: the line formats are a contract
# with parseBootLog in src/cloud/bootstrap.ts.
set -Eeuo pipefail

BLENDER_VERSION="{{BLENDER_VERSION}}"
BLENDER_SHA256="{{BLENDER_SHA256}}"
IDLE_MINUTES="{{IDLE_MINUTES}}"
MAX_HOURS="{{MAX_HOURS}}"
MODELS_COMMIT="{{MODELS_COMMIT}}"
MODEL_RUNNER_SHA256="{{MODEL_RUNNER_SHA256}}"
LORA_TRAIN_SHA256="{{LORA_TRAIN_SHA256}}"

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
  curl xz-utils ca-certificates python3-pip python3-venv \
  libx11-6 libxext6 libxi6 libxxf86vm1 libxfixes3 libxrender1 libxkbcommon0 libsm6 libice6 \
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

systemctl daemon-reload
# Enabled for the GPU machines made from the image: starting the timer now could switch this one off mid-setup.
systemctl enable rendr-scratch.service rendr-idle.timer >/dev/null 2>&1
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

say "Installing PyTorch"
python3 -m venv /opt/rendr/venv
/opt/rendr/venv/bin/pip install --disable-pip-version-check --upgrade pip
# cu128 covers the image's GPUs, including Blackwell (RTX PRO 6000). The wheel brings its own CUDA runtime.
/opt/rendr/venv/bin/pip install --disable-pip-version-check 'torch==2.11.0' --index-url https://download.pytorch.org/whl/cu128
say "Installing diffusers and the LoRA libraries"
/opt/rendr/venv/bin/pip install --disable-pip-version-check \
  'diffusers==0.43.0' 'transformers==5.24.0' 'peft==0.22.0' \
  'accelerate==1.16.0' 'safetensors==0.8.0' 'pillow==13.0.0' 'huggingface_hub==2.4.0'

# cloud/model-runner and cloud/lora-train, published at MODELS_COMMIT and checked like the Blender download.
fetch_checked() {
  local name=$1 sha=$2 dest=$3 url
  for url in \
    "https://raw.githubusercontent.com/Thinking-Sound-Lab/rendr/${MODELS_COMMIT}/packages/core/cloud/${name}" \
    "https://cdn.jsdelivr.net/gh/Thinking-Sound-Lab/rendr@${MODELS_COMMIT}/packages/core/cloud/${name}"
  do
    if curl -fsSL --retry 3 -o "$dest" "$url" && echo "$sha  $dest" | sha256sum -c - >/dev/null 2>&1; then
      return 0
    fi
    say "No good copy of $name from $url"
  done
  return 1
}
say "Installing the model runner and the LoRA trainer"
install -d /opt/rendr
fetch_checked model-runner "$MODEL_RUNNER_SHA256" /opt/rendr/model-runner || fail "couldn't download the model runner"
fetch_checked lora-train "$LORA_TRAIN_SHA256" /opt/rendr/lora-train || fail "couldn't download the LoRA trainer"
# The copies in the repo run on whatever python3 a test has. On the image they need the venv, which has PyTorch.
sed -i '1s|^#!.*|#!/opt/rendr/venv/bin/python|' /opt/rendr/model-runner /opt/rendr/lora-train
chmod 755 /opt/rendr/model-runner /opt/rendr/lora-train
say "Installed the model runner and the LoRA trainer"

# Every GPU machine starts as a copy of this disk. An empty machine id makes each copy generate its own.
truncate -s 0 /etc/machine-id
console "RENDR_SETUP_OK blender=$BLENDER_VERSION"
shutdown -h now
