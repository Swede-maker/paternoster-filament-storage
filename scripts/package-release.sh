#!/usr/bin/env bash
# Builds the installer downloads attached to a GitHub release.
#
#   scripts/package-release.sh v0.1.0 [out-dir]
#
# Produces, in out-dir (default dist/):
#   PAX-Windows-Installer-<tag>.zip   double-click Install-PAX.cmd
#   PAX-Linux-Installer-<tag>.tar.gz  sudo ./setup.sh
#   SHA256SUMS.txt
#
# The installers download the app itself and build it on the target machine
# (better-sqlite3 is a native module, so the build has to match that machine).
set -euo pipefail

TAG="${1:?usage: $0 <tag> [out-dir]}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${2:-$ROOT/dist}"
OUT="$(mkdir -p "$OUT" && cd "$OUT" && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

# ---------------------------------------------------------------- Windows
WIN="$WORK/PAX-Windows-Installer-$TAG"
mkdir -p "$WIN"
cp "$ROOT/windows/Install-PAX.cmd" "$ROOT/windows/install.ps1" \
   "$ROOT/windows/Uninstall-PAX.cmd" "$ROOT/windows/uninstall.ps1" "$WIN/"
sed 's/$/\r/' > "$WIN/README.txt" <<TXT
PAX - Paternoster Filament Manager $TAG
Windows installer (Windows 10 1809+ / Windows 11)

1. Unzip this folder anywhere.
2. Double-click Install-PAX.cmd and allow administrator rights.
3. When it finishes, open the address it prints (http://<pc-name>.local).

The installer downloads Git, Node.js and Python with winget if they are
missing, fetches the app, builds it and starts it as a background task.
Run Install-PAX.cmd again to update. Your data is kept in
%ProgramData%\PAX\data.

To remove PAX: Start menu > PAX > Uninstall PAX, Settings > Apps > PAX,
or double-click Uninstall-PAX.cmd.

https://github.com/Swede-maker/paternoster-filament-storage
TXT

# ---------------------------------------------------------------- Linux
LIN="$WORK/PAX-Linux-Installer-$TAG"
mkdir -p "$LIN"
cp "$ROOT/setup.sh" "$ROOT/uninstall.sh" "$LIN/"
chmod 755 "$LIN/setup.sh" "$LIN/uninstall.sh"
cat > "$LIN/README.txt" <<TXT
PAX - Paternoster Filament Manager $TAG
Linux installer (Raspberry Pi OS Bookworm+, Debian, Ubuntu, Mint,
Arch, Manjaro, EndeavourOS, CachyOS, Fedora, openSUSE Tumbleweed)

  tar xzf PAX-Linux-Installer-$TAG.tar.gz
  cd PAX-Linux-Installer-$TAG
  sudo ./setup.sh

It asks what this device should be (master PC, master Pi with or without a
carousel, or slave) and installs everything as services. Run it again to
update or reconfigure. sudo ./setup.sh --help lists every option.

To remove PAX: sudo ./uninstall.sh   (your data is kept unless --purge)

https://github.com/Swede-maker/paternoster-filament-storage
TXT

# ---------------------------------------------------------------- archives
rm -f "$OUT/PAX-Windows-Installer-$TAG.zip" "$OUT/PAX-Linux-Installer-$TAG.tar.gz"
(cd "$WORK" && zip -qr -X "$OUT/PAX-Windows-Installer-$TAG.zip" "PAX-Windows-Installer-$TAG")
tar -C "$WORK" --owner=0 --group=0 -czf "$OUT/PAX-Linux-Installer-$TAG.tar.gz" "PAX-Linux-Installer-$TAG"
(cd "$OUT" && sha256sum "PAX-Windows-Installer-$TAG.zip" "PAX-Linux-Installer-$TAG.tar.gz" > SHA256SUMS.txt)
ls -l "$OUT"
