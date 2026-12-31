#!/bin/sh
# Installs this copy of rendr for the current user, without sudo. The build ships it as `install` at the
# top of each archive; run it from there. Run a newer copy's `install` to update.
#
#   ~/.local/share/rendr/     this folder (replaced on each install)
#   ~/.local/bin/rendr        the command
#   ~/.claude/skills/         the agent skills (this folder's skill/ and skills/), when Claude Code is installed
#   ~/.codex/skills/          the same, when Codex is installed
#
# RENDR_INSTALL_PREFIX moves ~/.local elsewhere.
set -eu

src=$(cd "$(dirname "$0")" && pwd)
prefix=${RENDR_INSTALL_PREFIX:-$HOME/.local}
home=$prefix/share/rendr
bin=$prefix/bin
mkdir -p "$prefix/share" "$bin"

# Copy beside the old install, then swap with two renames, so a failed or stopped copy never leaves a broken one,
# and there's always a whole rendr in place but for the instant between the renames.
rm -rf "$home.new" "$home.old"
cp -R "$src" "$home.new"
if [ -e "$home" ]; then mv "$home" "$home.old"; fi
mv "$home.new" "$home"
rm -rf "$home.old"

# Remove first: a link left by `pnpm cli:link` would otherwise be written through, into the repo.
rm -f "$bin/rendr"
cat >"$bin/rendr" <<EOF
#!/bin/sh
exec "$home/bin/rendr" "\$@"
EOF
chmod 755 "$bin/rendr"

for tool in "$HOME/.claude" "$HOME/.codex"; do
  [ -d "$tool" ] || continue
  for name in rendr rendr-gpu rendr-animation stickman cobalt-reels crimson-studio-reels cutalike; do
    source=$home/skills/$name
    if [ "$name" = rendr ]; then source=$home/skill; fi
    link=$tool/skills/$name
    if [ -e "$link" ] && [ ! -L "$link" ]; then
      echo "Skipped the skill for $tool: $link exists and isn't a link."
      continue
    fi
    mkdir -p "$tool/skills"
    ln -sfn "$source" "$link"
    echo "Installed the $name skill: $link"
  done
done

echo "Installed rendr $(cat "$home/VERSION") in $home"
case ":$PATH:" in
  *":$bin:"*) echo "Run \`rendr --help\` to get started." ;;
  *) echo "Add $bin to your PATH, e.g. in ~/.zshrc: export PATH=\"$bin:\$PATH\". Then run \`rendr --help\`." ;;
esac
