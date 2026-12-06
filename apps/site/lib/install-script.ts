import { CLI_TARGETS } from "@rendr/core/account";

/** `case` arms for each system rendr is built for, from what `uname -s`-`uname -m` says there. */
const SYSTEMS = Object.entries(CLI_TARGETS)
  .map(([target, unames]) => `  ${unames.join(" | ")}) target=${target} ;;`)
  .join("\n");

/**
 * The script behind `curl -fsSL <site>/install | sh`: downloads the rendr command built by
 * packages/cli/scripts/build.ts from `downloads`, where packages/cli/scripts/release.ts put it (`latest`, and
 * `<version>/` with SHA256SUMS.txt and the archives), checks it, and runs its own installer.
 */
export function installScript(downloads: string | undefined): string {
  if (!downloads || !/^https:\/\/[^\s'"\\]+$/.test(downloads)) {
    return `#!/bin/sh
echo "rendr can't be installed from this site yet: its downloads aren't set up." >&2
exit 1
`;
  }
  const base = downloads.replace(/\/+$/, "");
  return `#!/bin/sh
# Installs the rendr command for this user, without sudo, in ~/.local/bin/rendr.
set -eu

base='${base}'
case "$(uname -s)-$(uname -m)" in
${SYSTEMS}
  *) echo "rendr doesn't run on $(uname -s) $(uname -m)." >&2; exit 1 ;;
esac

version=$(curl -fsSL "$base/latest")
case "$version" in
  "" | *[!0-9A-Za-z.-]*) echo "rendr's download site gave no version." >&2; exit 1 ;;
esac
name="rendr-$version-$target"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

echo "Downloading rendr $version for $target"
curl -fsSL "$base/$version/$name.tar.gz" -o "$work/$name.tar.gz"
curl -fsSL "$base/$version/SHA256SUMS.txt" -o "$work/SHA256SUMS.txt"
expected=$(awk -v file="$name.tar.gz" '$2 == file { print $1 }' "$work/SHA256SUMS.txt")
if command -v sha256sum >/dev/null 2>&1; then
  actual=$(sha256sum "$work/$name.tar.gz" | awk '{ print $1 }')
else
  actual=$(shasum -a 256 "$work/$name.tar.gz" | awk '{ print $1 }')
fi
if [ -z "$expected" ] || [ "$expected" != "$actual" ]; then
  echo "The download didn't match its checksum, so rendr wasn't installed." >&2
  exit 1
fi

tar -xzf "$work/$name.tar.gz" -C "$work"
"$work/$name/install"
`;
}
