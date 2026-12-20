#!/usr/bin/env bash
#
# PAX one-command installer for Raspberry Pi and Linux PCs.
#
# It detects the distribution and uses its own package manager:
#   Raspberry Pi OS, Debian, Ubuntu, Mint          every setup below
#   Arch (Manjaro, EndeavourOS, CachyOS), Fedora,  MASTER on a PC (server); a
#   openSUSE                                       carousel needs a Debian-based Pi
#
#   curl -fsSL https://raw.githubusercontent.com/OWNER/REPO/main/setup.sh | sudo bash
#
# or, from a checked-out copy:
#
#   sudo ./setup.sh
#
# It asks what this Pi should be, then does everything:
#
#   1  MASTER          the host for the whole system: web app, database, slave
#                      sign-in and Wi-Fi provisioning. There is only ever ONE.
#                      It then asks: a PC or a Raspberry Pi?
#        a  PC           SERVER: no carousel, no GPIO, no hotspot; this
#                        computer's own network is left alone. Every carousel
#                        is installed as a SLAVE.
#        b  Pi           then: is a carousel wired to this Pi?
#             no         PI SERVER: no carousel, no GPIO, but opens the
#                        PAX-Setup hotspot if the router disappears.
#             yes        + CAROUSEL: also drives one carousel, with hotspot.
#   2  SLAVE           drives one carousel and follows the master (Pi Zero 2 W)
#
# (Older "filament only" installs keep working and can be upgraded to a
# SERVER master in place; --role app still installs one for scripting.)
#
# For carousels it also asks which motors are wired up (integrated servos,
# closed-loop steppers, AC servos or DC motors) and how many shelves the
# carousel has. Integrated servos, closed-loop steppers and AC servos are all
# pulsed by an ESP32 (pi-agent/esp32-servo), so it also asks how the ESP32 is
# connected.
#
# The answers are remembered in /etc/pax-install.conf. Running the same command
# again on an installed Pi does NOT start over: it shows what is installed and
# offers to update it, add carousel control to a filament-only install, change
# the motor type, or reconfigure. Your data is never touched by any of these:
#
#   /var/lib/pax/paternoster.db     spools, shelves, storage units, printers, history
#   /var/lib/pax-agent/motor.json   motor tuning (pulses/rev, speeds, hold timeout)
#   /etc/paxnet.conf                hotspot name + password
#
# A timestamped copy of paternoster.db is made in /var/lib/pax/backups before
# every update (the five newest are kept).
#
# Non-interactive use (for scripting / re-imaging):
#   sudo ./setup.sh --role server
#   sudo ./setup.sh --role pi-server
#   sudo ./setup.sh --role master --motor servo --shelves 9
#   sudo ./setup.sh --role master --pulse-drive closed-loop-stepper --esp32-link usb --shelves 9
#   sudo ./setup.sh --role slave  --motor dc --number 1 --shelves 9 --master pax-master.local --ap-psk <pw>
#
#   --pulse-drive integrated-servo|closed-loop-stepper|ac-servo   (implies --motor servo)
#   --servo-driver gpio|esp32       who makes the pulses (default: esp32;
#                                   gpio pulses from the Pi header instead)
#   --esp32-link usb|uart|wifi      how the ESP32 reaches this Pi
#   --esp32-host <host[:port]>      the ESP32's address when --esp32-link wifi
#   sudo ./setup.sh -y            # re-run with the saved answers (update only)
#
#   APP_PORT=<n> (before bash)      web app port; default 80, or 8080 when another
#                                   program (Mainsail, Fluidd) already uses 80
#   --auto-update / --no-auto-update
#                                   check GitHub every 5 minutes and install new
#                                   versions by themselves (remembered)
#
# One-line update over SSH (never asks anything, never installs from scratch):
#   curl -fsSL https://raw.githubusercontent.com/OWNER/REPO/main/setup.sh | sudo bash -s -- --update
#
# Uninstall over SSH (data in /var/lib/pax is kept unless you add --purge):
#   curl -fsSL https://raw.githubusercontent.com/OWNER/REPO/main/uninstall.sh | sudo bash
#   (same as: setup.sh --uninstall [--purge] [--keep-code] [-y])
#
set -euo pipefail
umask 022

# --------------------------------------------------------------------------
# Edit this ONE line when you publish the project. Everything else derives.
# --------------------------------------------------------------------------
PAX_REPO="${PAX_REPO:-https://github.com/Swede-maker/paternoster-filament-storage.git}"
# Empty = use the branch saved in /etc/pax-install.conf, else main (see below).
PAX_BRANCH="${PAX_BRANCH:-}"
AUTO_UPDATE=""

# Empty = the port this Pi already uses, else 80, else (80 taken by another
# program, e.g. Mainsail/Fluidd on a Klipper printer) the first free from 8080.
APP_PORT="${APP_PORT:-}"
AGENT_PORT=8765
DATA_DIR=/var/lib/pax
STATE_FILE=/etc/pax-install.conf
MOTOR_CONF=/var/lib/pax-agent/motor.json

ROLE=""
MOTOR=""
PULSE_DRIVE=""
SERVO_DRIVER=""
ESP32_LINK=""
ESP32_HOST=""
SHELVES=""
NUMBER=""
MASTER_HOST=""
AP_PSK=""
AP_SSID=""
ASSUME_YES=0
RECONFIGURE=0
UPDATE_ONLY=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --role) ROLE="$2"; shift 2 ;;
    --motor) MOTOR="$2"; shift 2 ;;
    --pulse-drive) PULSE_DRIVE="$2"; shift 2 ;;
    --servo-driver) SERVO_DRIVER="$2"; shift 2 ;;
    --esp32-link) ESP32_LINK="$2"; shift 2 ;;
    --esp32-host) ESP32_HOST="$2"; shift 2 ;;
    --shelves) SHELVES="$2"; shift 2 ;;
    --number) NUMBER="$2"; shift 2 ;;
    --master) MASTER_HOST="$2"; shift 2 ;;
    --ap-ssid) AP_SSID="$2"; shift 2 ;;
    --ap-psk) AP_PSK="$2"; shift 2 ;;
    --repo) PAX_REPO="$2"; shift 2 ;;
    --branch) PAX_BRANCH="$2"; shift 2 ;;
    --auto-update) AUTO_UPDATE=1; shift ;;
    --no-auto-update) AUTO_UPDATE=0; shift ;;
    --reconfigure) RECONFIGURE=1; shift ;;
    -y|--yes) ASSUME_YES=1; shift ;;
    --update) UPDATE_ONLY=1; ASSUME_YES=1; shift ;;
    --uninstall)
      # Hand off to uninstall.sh (beside this file, or fetched from the repo
      # when setup.sh itself was piped in from curl). Remaining flags pass on.
      shift
      SELF="$(cd "$(dirname "${BASH_SOURCE[0]:-/dev/null}")" 2>/dev/null && pwd || true)"
      if [[ -n "$SELF" && -f "$SELF/uninstall.sh" ]]; then
        exec bash "$SELF/uninstall.sh" "$@"
      fi
      RAW="${PAX_REPO%.git}"; RAW="${RAW/github.com/raw.githubusercontent.com}/${PAX_BRANCH:-main}/uninstall.sh"
      TMP="$(mktemp)"
      curl -fsSL "$RAW" -o "$TMP" || { echo "error: could not download $RAW" >&2; exit 1; }
      exec bash "$TMP" "$@"
      ;;
    -h|--help) awk 'NR > 1 && /^#/ { print; next } NR > 1 { exit }' "$0"; exit 0 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
done

# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------
BOLD=$'\e[1m'; DIM=$'\e[2m'; GREEN=$'\e[32m'; YELLOW=$'\e[33m'; RED=$'\e[31m'; RESET=$'\e[0m'
say()  { printf '%s\n' "${BOLD}==>${RESET} $*"; }
note() { printf '%s\n' "    ${DIM}$*${RESET}"; }
warn() { printf '%s\n' "${YELLOW}warning:${RESET} $*" >&2; }
die()  { printf '%s\n' "${RED}error:${RESET} $*" >&2; exit 1; }
# The in-app updater runs under systemd with no terminal at all; opening
# /dev/tty there fails with "No such device or address".
has_tty() { { : > /dev/tty; } 2>/dev/null; }
tty_say() {
  if has_tty; then printf '%s\n' "$*" > /dev/tty; else printf '%s\n' "$*" >&2; fi
}

# Any unexpected failure under `set -e` used to drop straight back to the
# prompt with no message. Say where it stopped instead.
on_error() {
  local code=$? line=$1 cmd=$2
  printf '\n%s\n' "${RED}error:${RESET} the installer stopped at line ${line} (exit ${code}):" >&2
  printf '%s\n' "    ${DIM}${cmd}${RESET}" >&2
  printf '%s\n' "Nothing is half-removed: your data and backups are untouched. Fix the cause and run the same command again." >&2
  exit "$code"
}
trap 'on_error "$LINENO" "$BASH_COMMAND"' ERR

# Prompts read from the terminal, not stdin, so they work when the script is
# piped in from curl.
ask() {
  local prompt="$1" default="${2:-}" reply
  if [[ $ASSUME_YES -eq 1 ]]; then printf '%s' "$default"; return; fi
  has_tty || die "no terminal to ask \"$prompt\" on. Re-run with --update (keep the saved setup) or pass the answers as flags."
  if [[ -n "$default" ]]; then
    printf '%s [%s]: ' "$prompt" "$default" > /dev/tty
  else
    printf '%s: ' "$prompt" > /dev/tty
  fi
  IFS= read -r reply < /dev/tty || reply=""
  printf '%s' "${reply:-$default}"
}
ask_secret() {
  local prompt="$1" reply
  if [[ $ASSUME_YES -eq 1 ]]; then printf ''; return; fi
  has_tty || die "no terminal to ask \"$prompt\" on. Pass it as a flag instead."
  printf '%s: ' "$prompt" > /dev/tty
  IFS= read -rs reply < /dev/tty || reply=""
  printf '\n' > /dev/tty
  printf '%s' "$reply"
}

role_label() {
  case "$1" in
    app) printf 'FILAMENT ONLY (web app, no motors)' ;;
    server) printf 'MASTER – SERVER (web app + slave sign-in, no carousel)' ;;
    pi-server) printf 'MASTER – PI SERVER (web app + slave sign-in + hotspot, no carousel)' ;;
    master) printf 'MASTER + CAROUSEL (web app + this carousel + hotspot fallback)' ;;
    slave) printf 'SLAVE (carousel only, follows the master)' ;;
    *) printf '%s' "$1" ;;
  esac
}
# motor_label <mode> [pulse drive] [servo driver] [esp32 link]
motor_label() {
  local via=""
  [[ "${3:-}" == "esp32" ]] && via=" via ESP32 (${4:-usb})"
  case "$1" in
    servo)
      case "${2:-}" in
        closed-loop-stepper) printf 'closed-loop steppers (PUL/DIR)%s' "$via" ;;
        ac-servo) printf 'AC servos (PUL/DIR)%s' "$via" ;;
        *) printf 'integrated servos (PUL/DIR)%s' "$via" ;;
      esac
      ;;
    dc) printf 'DC motors (H-bridge)' ;;
    *) printf 'not set' ;;
  esac
}

[[ $EUID -eq 0 ]] || die "run with sudo:  curl -fsSL .../setup.sh | sudo bash"

# --------------------------------------------------------------------------
# Which Linux is this? The distribution decides, not the commands found: Arch
# for one offers an "apt" package that is of no use here.
# --------------------------------------------------------------------------
os_value() { (. /etc/os-release 2>/dev/null; printf '%s' "${!1:-}"); }
OS_NAME="$(os_value PRETTY_NAME)"; OS_NAME="${OS_NAME:-this Linux}"
PKG=""
for id in $(os_value ID) $(os_value ID_LIKE); do
  case "$id" in
    debian|ubuntu|raspbian) PKG=apt ;;
    arch|archarm|manjaro) PKG=pacman ;;
    fedora|rhel|centos) PKG=dnf ;;
    suse|opensuse*|sles) PKG=zypper ;;
    nixos|alpine) break ;;
  esac
  [[ -n "$PKG" ]] && break
done
if [[ -z "$PKG" ]] && command -v apt-get >/dev/null 2>&1; then PKG=apt; fi
PKG_CMD="${PKG/#apt/apt-get}"
if [[ -z "$PKG" ]] || ! command -v "$PKG_CMD" >/dev/null 2>&1; then
  die "$OS_NAME is not supported. PAX installs on Debian, Ubuntu, Mint, Raspberry Pi OS, Arch, Manjaro, EndeavourOS, CachyOS, Fedora and openSUSE."
fi
if [[ -e /run/ostree-booted || "$(os_value ID)" == "steamos" ]]; then
  die "$OS_NAME has a read-only system, so PAX cannot install its services there. Use an ordinary Linux PC or a Raspberry Pi."
fi
[[ -d /run/systemd/system ]] || die "PAX runs as systemd services, and this system was not started with systemd."

# need_packages <name…>: install whatever is missing. Distributions other than
# Debian only get asked for packages that are not there yet, so an update works
# without touching the system.
need_packages() {
  local missing=() p
  case "$PKG" in
    apt)
      apt-get update -qq
      apt-get install -y -qq "$@" >/dev/null || die "could not install: $*"
      return
      ;;
    pacman) mapfile -t missing < <(pacman -T "$@" || true) ;;
    *) for p in "$@"; do rpm -q --whatprovides "$p" >/dev/null 2>&1 || missing+=("$p"); done ;;
  esac
  [[ ${#missing[@]} -gt 0 ]] || return 0
  note "installing ${missing[*]}"
  case "$PKG" in
    dnf) dnf install -y -q "${missing[@]}" </dev/null >/dev/null || die "could not install: ${missing[*]} (see above)" ;;
    zypper) zypper --non-interactive --quiet install "${missing[@]}" </dev/null >/dev/null || die "could not install: ${missing[*]} (see above)" ;;
    pacman)
      # Arch does not support "refresh the list, then install one package"
      # (a partial upgrade), so use the list as it is. A system that has not
      # been upgraded for a while asks for versions the mirrors have dropped;
      # only a full upgrade fixes that, and that is the owner's decision.
      local out
      if ! compgen -G '/var/lib/pacman/sync/*.db' >/dev/null; then pacman -Sy --noconfirm >/dev/null || die "could not download the package lists"; fi
      if ! out="$(pacman -S --needed --noconfirm "${missing[@]}" </dev/null 2>&1)"; then
        printf '%s\n' "$out" | tail -n 8 >&2
        tty_say ""
        tty_say "The packages could not be installed. Usually the system needs a full upgrade first."
        case "$(ask "Run a full system upgrade now (pacman -Syu)? y/n" "n")" in
          y|Y|yes) pacman -Syu --needed --noconfirm "${missing[@]}" </dev/null || die "the upgrade failed (see above)" ;;
          *) die "run 'sudo pacman -Syu', restart if it asks, and then run this installer again" ;;
        esac
      fi
      ;;
  esac
}

# Node.js of PAX's own, from nodejs.org. Used where the distribution has no
# Node 22: a rolling release replaces its Node with new major versions, and
# each one would break the compiled database module. Nothing else uses it.
NODE_HOME=/opt/pax/node
install_private_node() {
  if [[ -x "$NODE_HOME/bin/npm" && "$("$NODE_HOME/bin/node" -p 'process.versions.node.split(".")[0]' 2>/dev/null)" == "22" ]]; then return 0; fi
  local arch base tmp file
  case "$(uname -m)" in
    x86_64) arch=x64 ;;
    aarch64|arm64) arch=arm64 ;;
    armv7l) arch=armv7l ;;
    *) die "Node.js has no build for this processor ($(uname -m))" ;;
  esac
  say "Installing Node.js 22 for PAX in $NODE_HOME"
  base=https://nodejs.org/dist/latest-v22.x
  tmp="$(mktemp -d)"
  curl -fsSL "$base/SHASUMS256.txt" -o "$tmp/sums" || die "could not reach nodejs.org. Check the internet connection and run this again"
  file="$(awk -v end="-linux-$arch.tar.gz" 'substr($2, length($2) - length(end) + 1) == end {print $2; exit}' "$tmp/sums")"
  [[ -n "$file" ]] || die "nodejs.org has no Node.js 22 for linux-$arch"
  curl -fsSL "$base/$file" -o "$tmp/$file" || die "could not download $file"
  (cd "$tmp" && grep -F "  $file" sums | sha256sum -c --quiet -) || die "the Node.js download is damaged. Run this again"
  rm -rf "$NODE_HOME.new"
  mkdir -p "$NODE_HOME.new"
  tar -xzf "$tmp/$file" -C "$NODE_HOME.new" --strip-components=1 --no-same-owner || die "could not unpack Node.js"
  rm -rf "$NODE_HOME" "$tmp"
  mv "$NODE_HOME.new" "$NODE_HOME"
}

# The firewall that is on and may keep other devices out, if any.
active_firewall() {
  local ufw_state=""
  if command -v firewall-cmd >/dev/null 2>&1 && firewall-cmd --state >/dev/null 2>&1; then printf 'firewalld'
  elif command -v ufw >/dev/null 2>&1; then
    ufw_state="$(LC_ALL=C ufw status 2>/dev/null || true)"
    if [[ "$ufw_state" == "Status: active"* ]]; then printf 'ufw'; fi
  fi
}

# The address other devices reach this computer on ("hostname -I" is Debian's).
lan_ip() {
  { ip -4 route get 1.1.1.1 2>/dev/null || true; } | awk '{for (i = 1; i < NF; i++) if ($i == "src") {print $(i + 1); exit}}'
}

# A computer with a desktop to put a shortcut on: not a Raspberry Pi or similar
# board (those have a device-tree model), and a graphical session is installed.
is_desktop_pc() {
  [[ ! -e /proc/device-tree/model ]] || return 1
  compgen -G '/usr/share/xsessions/*.desktop' >/dev/null || compgen -G '/usr/share/wayland-sessions/*.desktop' >/dev/null
}

# "PAX" in the app menu and on the desktop, with the same icon as on Windows.
# Sets DESKTOP_ICON to the shortcut on the desktop, if there is one.
SHORTCUT_MENU=/usr/local/share/applications/pax.desktop
SHORTCUT_ICON=/usr/local/share/icons/pax.png
create_shortcut() {
  local url="http://localhost" dir="" file bus
  [[ "$APP_PORT" == "80" ]] || url="$url:$APP_PORT"
  # Copied, because other users of this computer may not read the checkout.
  install -D -m 644 "$APP_DIR/linux/pax.png" "$SHORTCUT_ICON" || return 1
  mkdir -p "$(dirname "$SHORTCUT_MENU")" || return 1
  cat > "$SHORTCUT_MENU" <<EOF || return 1
[Desktop Entry]
Type=Application
Version=1.0
Name=PAX
Comment=Paternoster Filament Manager
Exec=xdg-open $url
Icon=$SHORTCUT_ICON
Terminal=false
Categories=Utility;
EOF
  chmod 644 "$SHORTCUT_MENU"

  # Removed from the desktop by the user: an update does not bring it back.
  if [[ "$ACTION" == "update" && -n "$DESKTOP_ICON" && ! -e "$DESKTOP_ICON" ]]; then return 0; fi

  # The desktop folder has a translated name on most systems (Skrivbord, ...).
  if [[ -f "$RUN_HOME/.config/user-dirs.dirs" ]]; then
    dir="$(sed -n 's/^XDG_DESKTOP_DIR="\(.*\)"$/\1/p' "$RUN_HOME/.config/user-dirs.dirs" | tail -n 1)"
    dir="${dir/#\$HOME/$RUN_HOME}"
  fi
  dir="${dir:-$RUN_HOME/Desktop}"; dir="${dir%/}"
  if [[ "$dir" == "$RUN_HOME" || ! -d "$dir" ]]; then return 0; fi
  file="$dir/pax.desktop"
  # Written as the user, whose folder this is.
  sudo -u "$RUN_USER" install -m 755 "$SHORTCUT_MENU" "$file" || return 1
  DESKTOP_ICON="$file"
  # GNOME (Ubuntu) and Xfce ask before opening a shortcut that is not marked as
  # trusted. Only possible while the user is logged in, and harmless elsewhere.
  bus="/run/user/$(id -u "$RUN_USER")/bus"
  if [[ -S "$bus" ]] && command -v gio >/dev/null 2>&1; then
    sudo -u "$RUN_USER" env DBUS_SESSION_BUS_ADDRESS="unix:path=$bus" gio set "$file" metadata::trusted true >/dev/null 2>&1 || true
    sudo -u "$RUN_USER" env DBUS_SESSION_BUS_ADDRESS="unix:path=$bus" gio set -t string "$file" metadata::xfce-exe-checksum "$(sha256sum "$file" | cut -d' ' -f1)" >/dev/null 2>&1 || true
  fi
  return 0
}

# The human behind sudo owns the checkout and runs the services.
RUN_USER="${SUDO_USER:-${DOAS_USER:-}}"
if [[ -z "$RUN_USER" || "$RUN_USER" == "root" ]]; then
  RUN_USER="$(awk -F: '$3>=1000 && $3<65534 {print $1; exit}' /etc/passwd)"
  [[ -n "$RUN_USER" ]] || die "could not find a normal user account; run as  sudo ./setup.sh  from your own login"
fi
RUN_HOME="$(getent passwd "$RUN_USER" | cut -d: -f6)"
command -v sudo >/dev/null 2>&1 || need_packages sudo

if [[ -r /proc/device-tree/model ]]; then MODEL="$(tr -d '\0' < /proc/device-tree/model)"; else MODEL="unknown board"; fi
MEM_MB=$(( $(awk '/MemTotal/{print $2}' /proc/meminfo) / 1024 ))

printf '\n%s\n' "${BOLD}PAX Paternoster installer${RESET}"
note "system: $OS_NAME"
note "board: $MODEL, ${MEM_MB} MB RAM, user: $RUN_USER"
printf '\n'

# --------------------------------------------------------------------------
# What is already here? (saved answers from a previous run)
# --------------------------------------------------------------------------
OLD_ROLE=""; OLD_MOTOR=""; OLD_SHELVES=""; OLD_NUMBER=""; OLD_MASTER=""; OLD_APP_DIR=""; OLD_HOSTNAME=""
OLD_PULSE_DRIVE=""; OLD_SERVO_DRIVER=""; OLD_ESP32_LINK=""; OLD_ESP32_HOST=""
OLD_BRANCH=""; OLD_AUTO_UPDATE=""; OLD_APP_PORT=""; FIREWALL=""; DESKTOP_ICON=""
if [[ -f "$STATE_FILE" ]]; then
  # shellcheck disable=SC1090
  OLD_ROLE="$(awk -F= '$1=="role"{print $2}' "$STATE_FILE")"
  OLD_MOTOR="$(awk -F= '$1=="motor"{print $2}' "$STATE_FILE")"
  OLD_SHELVES="$(awk -F= '$1=="shelves"{print $2}' "$STATE_FILE")"
  OLD_NUMBER="$(awk -F= '$1=="number"{print $2}' "$STATE_FILE")"
  OLD_MASTER="$(awk -F= '$1=="master_host"{print $2}' "$STATE_FILE")"
  OLD_APP_DIR="$(awk -F= '$1=="app_dir"{print $2}' "$STATE_FILE")"
  OLD_HOSTNAME="$(awk -F= '$1=="hostname"{print $2}' "$STATE_FILE")"
  OLD_PULSE_DRIVE="$(awk -F= '$1=="pulse_drive"{print $2}' "$STATE_FILE")"
  OLD_SERVO_DRIVER="$(awk -F= '$1=="servo_driver"{print $2}' "$STATE_FILE")"
  OLD_ESP32_LINK="$(awk -F= '$1=="esp32_link"{print $2}' "$STATE_FILE")"
  OLD_ESP32_HOST="$(awk -F= '$1=="esp32_host"{print $2}' "$STATE_FILE")"
  OLD_BRANCH="$(awk -F= '$1=="branch"{print $2}' "$STATE_FILE")"
  OLD_AUTO_UPDATE="$(awk -F= '$1=="auto_update"{print $2}' "$STATE_FILE")"
  OLD_APP_PORT="$(awk -F= '$1=="app_port"{print $2}' "$STATE_FILE")"
  FIREWALL="$(awk -F= '$1=="firewall"{print $2}' "$STATE_FILE")"
  DESKTOP_ICON="$(awk -F= '$1=="desktop_icon"{print $2}' "$STATE_FILE")"
fi
# Installs from before app_port was saved: the service unit has the port.
if [[ -z "$OLD_APP_PORT" && -f /etc/systemd/system/pax-app.service ]]; then
  OLD_APP_PORT="$(awk -F= '$1=="Environment" && $2=="PORT"{print $3}' /etc/systemd/system/pax-app.service | tail -n1)"
fi
# A plain --update stays on the branch this Pi was installed from.
[[ -n "$PAX_BRANCH" ]] || PAX_BRANCH="${OLD_BRANCH:-main}"
[[ -n "$AUTO_UPDATE" ]] || AUTO_UPDATE="${OLD_AUTO_UPDATE:-0}"

# Web app port. Keep the one this Pi already uses (PAX itself holds it during
# an update). A new install takes 80 unless another program already listens
# there: a Klipper printer's Pi runs Mainsail or Fluidd on 80.
port_in_use() { ss -Hltn "sport = :$1" 2>/dev/null | grep -q .; }
PORT_MOVED=0
if [[ -z "$APP_PORT" ]]; then
  if [[ "$OLD_APP_PORT" =~ ^[0-9]+$ ]]; then
    APP_PORT="$OLD_APP_PORT"
  else
    APP_PORT=80
    if port_in_use 80; then
      APP_PORT=8080
      while port_in_use "$APP_PORT" && (( APP_PORT < 8099 )); do APP_PORT=$((APP_PORT + 1)); done
      PORT_MOVED=1
      say "Port 80 is already used by another program on this Pi - PAX will use port $APP_PORT"
    fi
  fi
fi
# Installs from before these questions existed: the agent's motor.json knows
# what the app picked, so show and default to that.
if [[ -f "$MOTOR_CONF" && -z "$OLD_PULSE_DRIVE$OLD_SERVO_DRIVER" ]]; then
  read -r OLD_PULSE_DRIVE OLD_SERVO_DRIVER OLD_ESP32_LINK < <(python3 -c '
import json, sys
c = json.load(open(sys.argv[1]))
print(c.get("pulseDrive") or "-", c.get("servoDriver") or "-", c.get("esp32Link") or "-")
' "$MOTOR_CONF" 2>/dev/null || echo "- - -")
  [[ "$OLD_PULSE_DRIVE" == "-" ]] && OLD_PULSE_DRIVE=""
  [[ "$OLD_SERVO_DRIVER" == "-" ]] && OLD_SERVO_DRIVER=""
  [[ "$OLD_ESP32_LINK" == "-" ]] && OLD_ESP32_LINK=""
fi
# Older installs (before the state file existed) can still be recognised by
# their services. Treat them as master/slave so we do not ask from scratch.
if [[ -z "$OLD_ROLE" ]]; then
  if systemctl list-unit-files 2>/dev/null | grep -q '^pax-app.service'; then
    if systemctl list-unit-files 2>/dev/null | grep -q '^paternoster-agent.service'; then OLD_ROLE=master; else OLD_ROLE=app; fi
  elif systemctl list-unit-files 2>/dev/null | grep -q '^paternoster-agent.service'; then
    OLD_ROLE=slave
  fi
  if [[ -n "$OLD_ROLE" && -f "$MOTOR_CONF" ]]; then
    OLD_MOTOR="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("mode",""))' "$MOTOR_CONF" 2>/dev/null || true)"
  fi
fi

# What the user is doing this run. "update" = same setup, no questions.
ACTION="install"
# -y on an existing install means "keep the saved setup" — never show the menu.
if [[ $ASSUME_YES -eq 1 && -n "$OLD_ROLE" && $RECONFIGURE -eq 0 && -z "$ROLE" ]]; then
  UPDATE_ONLY=1
fi
if [[ $UPDATE_ONLY -eq 1 ]]; then
  # An update must never turn into a silent fresh install with default answers.
  [[ -n "$OLD_ROLE" ]] || die "PAX is not installed on this Pi yet. Run the install command first (without --update)."
  ACTION="update"
  say "Updating: $(role_label "$OLD_ROLE")"
  [[ -f "$DATA_DIR/paternoster.db" ]] && note "data: $DATA_DIR/paternoster.db — kept, backed up first"
  printf '\n'
elif [[ -n "$OLD_ROLE" && $RECONFIGURE -eq 0 && -z "$ROLE" ]]; then
  tty_say "${GREEN}PAX is already installed on this Pi.${RESET}"
  tty_say "    setup   : $(role_label "$OLD_ROLE")"
  [[ "$OLD_ROLE" == "master" || "$OLD_ROLE" == "slave" ]] && tty_say "    motors  : $(motor_label "$OLD_MOTOR" "$OLD_PULSE_DRIVE" "$OLD_SERVO_DRIVER" "$OLD_ESP32_LINK")${OLD_SHELVES:+, $OLD_SHELVES shelves/sections}"
  [[ -f "$DATA_DIR/paternoster.db" ]] && tty_say "    data    : $DATA_DIR/paternoster.db ($(du -h "$DATA_DIR/paternoster.db" | cut -f1)) — will be kept"
  tty_say ""
  tty_say "What do you want to do?"
  tty_say "  ${BOLD}1${RESET}) Update to the latest version, keep this setup"
  case "$OLD_ROLE" in
    app)
      tty_say "  ${BOLD}2${RESET}) Make this the MASTER (as a SERVER, or with a carousel wired to it)"
      ;;
    server|pi-server)
      tty_say "  ${BOLD}2${RESET}) Wire a carousel to this computer too (becomes MASTER + CAROUSEL)"
      ;;
    master|slave)
      tty_say "  ${BOLD}2${RESET}) Change the motor type (currently $(motor_label "$OLD_MOTOR" "$OLD_PULSE_DRIVE" "$OLD_SERVO_DRIVER" "$OLD_ESP32_LINK"))"
      ;;
  esac
  tty_say "  ${BOLD}3${RESET}) Reconfigure from the start (asks every question again; data is still kept)"
  case "$(ask "Choose" "1")" in
    1) ACTION="update" ;;
    2) case "$OLD_ROLE" in
         app) ACTION="make-master" ;;
         server|pi-server) ACTION="add-hardware" ;;
         *) ACTION="change-motor" ;;
       esac ;;
    3) ACTION="reconfigure" ;;
    *) die "answer 1, 2 or 3" ;;
  esac
  printf '\n'
elif [[ -n "$OLD_ROLE" && $RECONFIGURE -eq 1 ]]; then
  ACTION="reconfigure"
elif [[ -n "$OLD_ROLE" && -n "$ROLE" ]]; then
  ACTION="reconfigure"   # flags given explicitly: honour them, fill gaps from saved answers
fi

case "$ACTION" in
  update)
    ROLE="$OLD_ROLE"; MOTOR="${MOTOR:-$OLD_MOTOR}"; SHELVES="${SHELVES:-$OLD_SHELVES}"
    NUMBER="${NUMBER:-$OLD_NUMBER}"; MASTER_HOST="${MASTER_HOST:-$OLD_MASTER}"
    # Only re-send drive choices the installer itself saved; otherwise leave
    # motor.json (what the app chose) untouched.
    PULSE_DRIVE="${PULSE_DRIVE:-$(awk -F= '$1=="pulse_drive"{print $2}' "$STATE_FILE" 2>/dev/null || true)}"
    SERVO_DRIVER="${SERVO_DRIVER:-$(awk -F= '$1=="servo_driver"{print $2}' "$STATE_FILE" 2>/dev/null || true)}"
    ESP32_LINK="${ESP32_LINK:-$(awk -F= '$1=="esp32_link"{print $2}' "$STATE_FILE" 2>/dev/null || true)}"
    ESP32_HOST="${ESP32_HOST:-$(awk -F= '$1=="esp32_host"{print $2}' "$STATE_FILE" 2>/dev/null || true)}"
    DRIVE_ASKED=1
    ;;
  add-hardware)
    ROLE="master"
    ;;
  make-master)
    ROLE="master-ask"
    ;;
  change-motor)
    ROLE="$OLD_ROLE"; SHELVES="${SHELVES:-$OLD_SHELVES}"; NUMBER="${NUMBER:-$OLD_NUMBER}"; MASTER_HOST="${MASTER_HOST:-$OLD_MASTER}"
    MOTOR=""; PULSE_DRIVE=""; SERVO_DRIVER=""; ESP32_LINK=""; ESP32_HOST=""   # force the questions
    ;;
  reconfigure)
    # Saved answers become defaults, not silent choices.
    ;;
esac

# --------------------------------------------------------------------------
# Question 1: what is this Pi?
# --------------------------------------------------------------------------
if [[ -z "$ROLE" && "$PKG" != "apt" ]]; then
  say "On $OS_NAME, PAX is installed as the MASTER server: web app and database."
  note "Carousels are driven by a Raspberry Pi with Raspberry Pi OS, linked to this server."
  ROLE=server
fi
if [[ -z "$ROLE" ]]; then
  tty_say "What should this device be?"
  tty_say "  ${BOLD}1${RESET}) MASTER – the host for the whole system: web app and database."
  tty_say "              Every slave signs in here. You need exactly ${BOLD}one${RESET}."
  tty_say "  ${BOLD}2${RESET}) SLAVE  – drives one carousel and follows the master."
  tty_say "              A Pi Zero 2 W is enough."
  DEFAULT_CHOICE=1
  [[ "$OLD_ROLE" == "slave" ]] && DEFAULT_CHOICE=2
  case "$(ask "Choose" "$DEFAULT_CHOICE")" in
    1|m|master|M) ROLE=master-ask ;;
    2|s|slave|S)  ROLE=slave ;;
    *) die "answer 1 or 2" ;;
  esac
fi

if [[ "$ROLE" == "master-ask" ]]; then
  tty_say ""
  tty_say "What kind of computer is this master?"
  tty_say "  ${BOLD}1${RESET}) PC – a Linux PC that is always on. SERVER only."
  tty_say "         No wiring, no GPIO; this computer's network is left alone."
  tty_say "         Install every carousel as a SLAVE pointing at this server."
  tty_say "  ${BOLD}2${RESET}) Raspberry Pi"
  DEFAULT_DEVICE=1
  [[ "$MODEL" == *"Raspberry Pi"* ]] && DEFAULT_DEVICE=2
  [[ "$OLD_ROLE" == "server" ]] && DEFAULT_DEVICE=1
  [[ "$OLD_ROLE" == "pi-server" || "$OLD_ROLE" == "master" ]] && DEFAULT_DEVICE=2
  case "$(ask "Choose" "$DEFAULT_DEVICE")" in
    1|pc|PC) ROLE=server ;;
    2|pi|Pi) ROLE=pi-ask ;;
    *) die "answer 1 or 2" ;;
  esac
fi

if [[ "$ROLE" == "pi-ask" ]]; then
  tty_say ""
  tty_say "Is a carousel wired to this Pi?"
  tty_say "  ${BOLD}1${RESET}) No  – PI SERVER: web app and slave sign-in only."
  tty_say "           No motors, no GPIO. Still opens the PAX-Setup hotspot"
  tty_say "           if the router disappears."
  tty_say "  ${BOLD}2${RESET}) Yes – this Pi also drives one carousel, and opens the"
  tty_say "           PAX-Setup hotspot if the router disappears."
  DEFAULT_KIND=1
  [[ "$OLD_ROLE" == "master" ]] && DEFAULT_KIND=2
  case "$(ask "Choose" "$DEFAULT_KIND")" in
    1|n|no|server) ROLE=pi-server ;;
    2|y|yes|carousel) ROLE=master ;;
    *) die "answer 1 or 2" ;;
  esac
fi
[[ "$ROLE" == "app" || "$ROLE" == "server" || "$ROLE" == "pi-server" || "$ROLE" == "master" || "$ROLE" == "slave" ]] \
  || die "--role must be server, pi-server, master or slave"
[[ "$PKG" == "apt" || "$ROLE" == "server" || "$ROLE" == "app" ]] \
  || die "on $OS_NAME only the server can be installed. Driving a carousel or the hotspot needs Raspberry Pi OS"

if [[ "$ROLE" != "slave" && "$MODEL" == *"Zero"* ]]; then
  warn "a Pi Zero cannot build or comfortably serve the web app; the web app belongs on a Pi 4/5 or a PC"
fi

# HAS_AGENT: runs the agent (slave sign-in / networking). HAS_CAROUSEL: has motors.
HAS_APP=0; HAS_AGENT=0; HAS_CAROUSEL=0
[[ "$ROLE" == "app" || "$ROLE" == "server" || "$ROLE" == "pi-server" || "$ROLE" == "master" ]] && HAS_APP=1
[[ "$ROLE" == "server" || "$ROLE" == "pi-server" || "$ROLE" == "master" || "$ROLE" == "slave" ]] && HAS_AGENT=1
[[ "$ROLE" == "master" || "$ROLE" == "slave" ]] && HAS_CAROUSEL=1
if [[ "$ROLE" == "server" || "$ROLE" == "pi-server" || "$ROLE" == "app" ]]; then
  MOTOR=""; PULSE_DRIVE=""; SERVO_DRIVER=""; ESP32_LINK=""; ESP32_HOST=""; SHELVES=""
fi

# --------------------------------------------------------------------------
# Question 2: motors (carousel roles only)
# --------------------------------------------------------------------------
if [[ -n "$PULSE_DRIVE" ]]; then
  case "$PULSE_DRIVE" in integrated-servo|closed-loop-stepper|ac-servo) ;; *) die "--pulse-drive must be integrated-servo, closed-loop-stepper or ac-servo" ;; esac
  [[ "$MOTOR" == "dc" ]] && die "--pulse-drive needs --motor servo"
  MOTOR=servo
fi
if [[ $HAS_CAROUSEL -eq 1 && -z "$MOTOR" ]]; then
  tty_say ""
  tty_say "Which motors turn this carousel?"
  tty_say "  ${BOLD}1${RESET}) Integrated servos    – iSV57T or similar, drive built into the motor,"
  tty_say "                            pulsed by an ESP32"
  tty_say "  ${BOLD}2${RESET}) Closed-loop steppers – CL57T / CL86Y or similar with a separate drive,"
  tty_say "                            pulsed by an ESP32"
  tty_say "  ${BOLD}3${RESET}) AC servos            – A6-RS or similar with a separate drive,"
  tty_say "                            pulsed by an ESP32"
  tty_say "  ${BOLD}4${RESET}) DC motors            – brushed motors on an H-bridge (L298N / BTS7960),"
  tty_say "                            PWM speed"
  DEFAULT_MOTOR=1
  if [[ "$OLD_MOTOR" == "dc" ]]; then DEFAULT_MOTOR=4
  elif [[ "$OLD_PULSE_DRIVE" == "closed-loop-stepper" ]]; then DEFAULT_MOTOR=2
  elif [[ "$OLD_PULSE_DRIVE" == "ac-servo" ]]; then DEFAULT_MOTOR=3
  fi
  case "$(ask "Choose" "$DEFAULT_MOTOR")" in
    1|s|servo|servos) MOTOR=servo; PULSE_DRIVE=integrated-servo ;;
    2|c|stepper|cl)   MOTOR=servo; PULSE_DRIVE=closed-loop-stepper ;;
    3|ac)             MOTOR=servo; PULSE_DRIVE=ac-servo ;;
    4|d|dc|DC)        MOTOR=dc ;;
    *) die "answer 1, 2, 3 or 4" ;;
  esac
fi
if [[ $HAS_CAROUSEL -eq 1 ]]; then
  [[ "$MOTOR" == "servo" || "$MOTOR" == "dc" ]] || die "--motor must be servo or dc"
fi

# Who makes the step pulses. Every pulse drive is driven by an ESP32 running
# pi-agent/esp32-servo; --servo-driver gpio still pulses from the Pi header.
if [[ $HAS_CAROUSEL -eq 1 && "$MOTOR" == "servo" && "${DRIVE_ASKED:-0}" -eq 0 ]]; then
  SERVO_DRIVER="${SERVO_DRIVER:-esp32}"
  [[ "$SERVO_DRIVER" == "gpio" || "$SERVO_DRIVER" == "esp32" ]] || die "--servo-driver must be gpio or esp32"
  if [[ "$SERVO_DRIVER" == "esp32" && -z "$ESP32_LINK" ]]; then
    tty_say ""
    tty_say "How is the ESP32 motor controller connected to this Pi?"
    tty_say "${DIM}(flash it first with pi-agent/esp32-servo — see its README)${RESET}"
    tty_say "  ${BOLD}1${RESET}) USB cable – DevKit micro-USB to a Pi USB port, also powers the ESP32"
    tty_say "  ${BOLD}2${RESET}) UART      – 3 wires on the Pi header (GPIO14/15 + GND), needs one reboot"
    tty_say "  ${BOLD}3${RESET}) Wi-Fi     – ESP32 on its own, no cable; you enter its hostname"
    DEFAULT_LINK=1
    case "$OLD_ESP32_LINK" in uart) DEFAULT_LINK=2 ;; wifi) DEFAULT_LINK=3 ;; esac
    case "$(ask "Choose" "$DEFAULT_LINK")" in
      1|usb)  ESP32_LINK=usb ;;
      2|uart) ESP32_LINK=uart ;;
      3|wifi) ESP32_LINK=wifi ;;
      *) die "answer 1, 2 or 3" ;;
    esac
  fi
  if [[ "$ESP32_LINK" == "wifi" && -z "$ESP32_HOST" ]]; then
    ESP32_HOST="$(ask "ESP32 hostname or IP (printed on its USB console)" "${OLD_ESP32_HOST:-pax-esp32-xxxx.local}")"
    [[ "$ESP32_HOST" == *xxxx* ]] && die "enter the ESP32's real hostname, e.g. pax-esp32-1a2b.local"
  fi
fi
[[ "$MOTOR" == "dc" ]] && { PULSE_DRIVE=""; SERVO_DRIVER=""; ESP32_LINK=""; ESP32_HOST=""; }

# --------------------------------------------------------------------------
# Question 3: shelves, and for a slave its number + master hotspot password
# --------------------------------------------------------------------------
if [[ $HAS_CAROUSEL -eq 1 ]]; then
  SHELVES="${SHELVES:-$(ask "How many shelves/sections does this carousel have?" "${OLD_SHELVES:-9}")}"
  [[ "$SHELVES" =~ ^[0-9]+$ && "$SHELVES" -ge 2 ]] || die "shelves/sections must be a number (2 or more)"
fi

CUR_HOST="$(uname -n 2>/dev/null || cat /etc/hostname 2>/dev/null || echo raspberrypi)"
if [[ "$ROLE" == "server" ]]; then
  # Slaves default to looking for pax-master.local, so offer that name. A PC
  # being renamed is a real change, hence the question; updates keep it.
  if [[ "$ACTION" == "update" && -n "$OLD_HOSTNAME" ]]; then
    HOSTNAME_NEW="$OLD_HOSTNAME"
  else
    # Port 80 taken (a Klipper printer's Pi runs Mainsail/Fluidd there): this
    # machine already has a job and a name people use, so offer to keep it.
    SUGGEST_HOST="pax-master"
    [[ $PORT_MOVED -eq 1 && -n "$CUR_HOST" ]] && SUGGEST_HOST="${CUR_HOST,,}"
    HOSTNAME_NEW="$(ask "Hostname for this server (slaves find it as <name>.local)" "${OLD_HOSTNAME:-$SUGGEST_HOST}")"
  fi
  [[ "$HOSTNAME_NEW" =~ ^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$ ]] \
    || die "hostname must be lowercase letters, digits and dashes (e.g. pax-master)"
  UNIT_NAME=""
elif [[ "$ROLE" == "app" ]]; then
  HOSTNAME_NEW="${OLD_HOSTNAME:-pax}"
  [[ "$CUR_HOST" != "raspberrypi" && -n "$CUR_HOST" ]] && HOSTNAME_NEW="$CUR_HOST"
  UNIT_NAME=""
elif [[ "$ROLE" == "pi-server" ]]; then
  HOSTNAME_NEW="pax-master"
  [[ "$ACTION" == "update" && -n "$OLD_HOSTNAME" ]] && HOSTNAME_NEW="$OLD_HOSTNAME"
  UNIT_NAME="PAX server"
elif [[ "$ROLE" == "master" ]]; then
  HOSTNAME_NEW="pax-master"
  # An update keeps whatever address slaves and phones already use.
  [[ "$ACTION" == "update" && -n "$OLD_HOSTNAME" ]] && HOSTNAME_NEW="$OLD_HOSTNAME"
  # A filament-only Pi being upgraded already has an address people use;
  # keep it unless they want the standard one.
  if [[ "$ACTION" == "add-hardware" && "$CUR_HOST" != "raspberrypi" && "$CUR_HOST" != "pax-master" ]]; then
    HOSTNAME_NEW="$(ask "Hostname for this master (slaves will look for it)" "$CUR_HOST")"
  fi
  UNIT_NAME="Paternoster 1"
else
  NUMBER="${NUMBER:-$(ask "Which slave is this? (1 for the first, 2 for the second …)" "${OLD_NUMBER:-1}")}"
  [[ "$NUMBER" =~ ^[0-9]+$ ]] || die "slave number must be a number"
  HOSTNAME_NEW="pax-slave-$NUMBER"
  UNIT_NAME="Paternoster $((NUMBER + 1))"
  MASTER_HOST="${MASTER_HOST:-$(ask "Master hostname" "${OLD_MASTER:-pax-master.local}")}"
  if [[ -z "$AP_PSK" && $ASSUME_YES -eq 0 && "$ACTION" != "update" && "$ACTION" != "change-motor" ]]; then
    tty_say "${DIM}A master on a Raspberry Pi printed a hotspot password when it was"
    tty_say "installed. Enter it so this slave can always find the master. Press"
    tty_say "Enter to skip if the master is a PC SERVER (it has no hotspot) or both"
    tty_say "are on the same Wi-Fi now.${RESET}"
    AP_PSK="$(ask_secret "Master hotspot password (optional)")"
  fi
  if [[ -n "$AP_PSK" && -z "$AP_SSID" ]]; then
    AP_SSID="$(ask "Master hotspot name" "PAX-Setup")"
  fi
fi

# A firewall that is on would keep phones and slaves out. Never changed without
# asking, and never during an update.
OPEN_FIREWALL=""
if [[ $HAS_APP -eq 1 && "$ACTION" != "update" ]]; then
  OPEN_FIREWALL="$(active_firewall)"
  if [[ -n "$OPEN_FIREWALL" ]]; then
    tty_say ""
    tty_say "The firewall ($OPEN_FIREWALL) on this computer is on. Phones and other devices can only"
    tty_say "open PAX if it lets them in (port $APP_PORT for the app, $AGENT_PORT for carousels)."
    case "$(ask "Open these ports in the firewall? y/n" "y")" in
      y|Y|yes) ;;
      *) OPEN_FIREWALL=""; note "firewall left as it is; PAX will only open on this computer" ;;
    esac
  fi
fi

printf '\n'
SUMMARY="$(role_label "$ROLE")"
MOTOR_TEXT="$(motor_label "$MOTOR" "$PULSE_DRIVE" "$SERVO_DRIVER" "$ESP32_LINK")"
[[ $HAS_CAROUSEL -eq 1 ]] && SUMMARY="$SUMMARY — $MOTOR_TEXT, $SHELVES shelves/sections"
say "Installing: ${BOLD}$SUMMARY${RESET}"
note "hostname $HOSTNAME_NEW.local"
[[ "$ACTION" == "add-hardware" ]] && note "your existing filament data stays exactly as it is"
printf '\n'

# --------------------------------------------------------------------------
# Get the code
# --------------------------------------------------------------------------
SELF_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-/dev/null}")" 2>/dev/null && pwd || true)"
if [[ -n "$SELF_DIR" && -f "$SELF_DIR/pi-agent/install.sh" && -f "$SELF_DIR/package.json" ]]; then
  APP_DIR="$SELF_DIR"
  say "Using this checkout: $APP_DIR"
else
  APP_DIR="${OLD_APP_DIR:-$RUN_HOME/pax}"
  say "Installing git"
  need_packages git
  if [[ -d "$APP_DIR/.git" ]]; then
    say "Updating $APP_DIR"
    # Explicit refspec: a --depth 1 -b main clone only tracks main, so a plain
    # A plain "fetch origin <branch>" would not create origin/<branch> when switching.
    sudo -u "$RUN_USER" git -C "$APP_DIR" fetch -q origin "+refs/heads/$PAX_BRANCH:refs/remotes/origin/$PAX_BRANCH"
    sudo -u "$RUN_USER" git -C "$APP_DIR" reset -q --hard "origin/$PAX_BRANCH"
  else
    say "Downloading to $APP_DIR"
    sudo -u "$RUN_USER" git clone -q --depth 1 -b "$PAX_BRANCH" "$PAX_REPO" "$APP_DIR"
  fi
fi
# "user:" = the user and their login group, which is not always named after them.
chown -R "$RUN_USER:" "$APP_DIR"

# --------------------------------------------------------------------------
# Data: keep it, back it up
# --------------------------------------------------------------------------
# Data lives outside the checkout so updates and re-clones never touch it.
mkdir -p "$DATA_DIR"
if [[ -f "$APP_DIR/paternoster.db" && ! -f "$DATA_DIR/paternoster.db" ]]; then
  say "Moving existing paternoster.db to $DATA_DIR"
  mv "$APP_DIR/paternoster.db" "$DATA_DIR/paternoster.db"
  for side in -wal -shm; do
    [[ -f "$APP_DIR/paternoster.db$side" ]] && mv "$APP_DIR/paternoster.db$side" "$DATA_DIR/paternoster.db$side"
  done
fi
if [[ -f "$DATA_DIR/paternoster.db" ]]; then
  # Stop the app first so the copy is consistent, then snapshot.
  systemctl stop pax-app >/dev/null 2>&1 || true
  mkdir -p "$DATA_DIR/backups"
  STAMP="$(date +%Y%m%d-%H%M%S)"
  cp -p "$DATA_DIR/paternoster.db" "$DATA_DIR/backups/paternoster-$STAMP.db"
  [[ -f "$DATA_DIR/paternoster.db-wal" ]] && cp -p "$DATA_DIR/paternoster.db-wal" "$DATA_DIR/backups/paternoster-$STAMP.db-wal"
  # Sort by the timestamp in the file name, not mtime: cp -p keeps the
  # database's old mtime, so `ls -t` would prune the backup just made.
  ls -1 "$DATA_DIR/backups"/paternoster-*.db 2>/dev/null | sort -r | tail -n +6 | while read -r old; do rm -f "$old" "$old-wal"; done
  say "Backed up your data to $DATA_DIR/backups/paternoster-$STAMP.db"
fi
chown -R "$RUN_USER:" "$DATA_DIR"

# --------------------------------------------------------------------------
# Web app (filament-only and master)
# --------------------------------------------------------------------------
if [[ $HAS_APP -eq 1 ]]; then
  say "Installing build tools"
  case "$PKG" in
    apt) need_packages build-essential python3 ca-certificates curl avahi-daemon ;;
    # The agent's Python package too, since pi-agent/install.sh only knows apt.
    pacman) need_packages base-devel python python-websockets ca-certificates avahi nss-mdns ;;
    dnf) need_packages gcc gcc-c++ make tar python3 python3-websockets ca-certificates avahi nss-mdns ;;
    zypper) need_packages gcc gcc-c++ make tar gzip curl python3 python3-websockets ca-certificates avahi nss-mdns ;;
  esac
  # Arch installs nss-mdns without switching it on, and without it this server
  # cannot find slaves by their .local names.
  if [[ "$PKG" == "pacman" ]] && grep -q '^hosts:' /etc/nsswitch.conf && ! grep -q '^hosts:.*mdns' /etc/nsswitch.conf; then
    cp -p /etc/nsswitch.conf /etc/nsswitch.conf.before-pax
    sed -i -E '/^hosts:/{s/ (resolve|dns)/ mdns_minimal [NOTFOUND=return] \1/}' /etc/nsswitch.conf
    note "turned on .local names in /etc/nsswitch.conf"
  fi
  systemctl enable --now avahi-daemon >/dev/null 2>&1 || true

  # Node 22 LTS from NodeSource; the Debian package is too old for Next 16.
  # Raspberry Pi OS ships its own nodejs package without npm, so a Node that
  # is new enough but has no npm still gets replaced by NodeSource (npm bundled).
  NEED_NODE=1
  if [[ "$PKG" != "apt" || -x "$NODE_HOME/bin/node" ]]; then
    install_private_node
    export PATH="$NODE_HOME/bin:$PATH"
    NEED_NODE=0
  elif command -v node >/dev/null 2>&1 && command -v npm >/dev/null 2>&1; then
    NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
    [[ "$NODE_MAJOR" -ge 20 ]] && NEED_NODE=0
  fi
  if [[ $NEED_NODE -eq 1 ]]; then
    say "Installing Node.js 22 (with npm)"
    if curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null 2>&1; then
      apt-get install -y -qq nodejs >/dev/null || true
    fi
    hash -r
    if ! command -v npm >/dev/null 2>&1; then
      note "NodeSource did not provide npm, installing the system npm package"
      apt-get install -y -qq nodejs npm >/dev/null || true
      hash -r
    fi
    # Too old for the app, or not available for this release of the system.
    if ! command -v npm >/dev/null 2>&1 || [[ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)" -lt 20 ]]; then
      install_private_node
      export PATH="$NODE_HOME/bin:$PATH"
      hash -r
    fi
  fi
  command -v node >/dev/null 2>&1 || die "Node.js could not be installed. Check the internet connection and re-run setup.sh"
  command -v npm >/dev/null 2>&1 || die "npm could not be installed. Check the internet connection and re-run setup.sh"
  note "node $(node -v), npm $(npm -v)"
  # With a Node of its own, PAX also needs pnpm beside it, not the system's.
  NPM_ARGS=(); UNIT_PATH=""; PNPM_READY=0
  if [[ "$(command -v node)" == "$NODE_HOME/bin/node" ]]; then
    NPM_ARGS=(--prefix "$NODE_HOME")
    UNIT_PATH="Environment=PATH=$NODE_HOME/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
    [[ -x "$NODE_HOME/bin/pnpm" ]] && PNPM_READY=1
  elif command -v pnpm >/dev/null 2>&1; then
    PNPM_READY=1
  fi
  if [[ $PNPM_READY -eq 0 ]]; then
    # Pinned to 10.x: newer pnpm majors drop Node 20, and an unpinned install
    # fails on Pis that already have Node 20.
    say "Installing pnpm"
    if ! PNPM_LOG="$(npm install -g "${NPM_ARGS[@]}" pnpm@10 2>&1)"; then
      printf '%s\n' "$PNPM_LOG" | tail -n 15 >&2
      die "could not install pnpm (see the npm output above). Check the internet connection and re-run setup.sh"
    fi
    hash -r
    command -v pnpm >/dev/null 2>&1 || die "pnpm was installed but is not on PATH ($(npm prefix -g)/bin)"
  fi
  note "pnpm $(pnpm -v)"

  # `next build` peaks at ~1.5 GB. On a 2 GB Pi that only survives with swap.
  if [[ $MEM_MB -lt 3000 ]]; then
    SWAP_MB=$(( $(awk '/SwapTotal/{print $2}' /proc/meminfo) / 1024 ))
    if [[ $SWAP_MB -lt 2000 ]] && command -v dphys-swapfile >/dev/null 2>&1; then
      say "Enlarging swap to 2 GB so the build fits (${MEM_MB} MB RAM, ${SWAP_MB} MB swap)"
      dphys-swapfile swapoff >/dev/null 2>&1 || true
      sed -i 's/^#\?CONF_SWAPSIZE=.*/CONF_SWAPSIZE=2048/' /etc/dphys-swapfile
      dphys-swapfile setup >/dev/null && dphys-swapfile swapon
    fi
  fi

  # Stop a running app before the build: it holds ~120 MB we need.
  systemctl stop pax-app >/dev/null 2>&1 || true

  say "Installing app dependencies (compiles the SQLite module — a few minutes on a Pi)"
  # pnpm can stop and ask "Proceed? (Y/n)" before rebuilding node_modules; with
  # its output piped the question is invisible and the install looks frozen.
  # CI=true + confirmModulesPurge=false + </dev/null makes it never ask.
  sudo -u "$RUN_USER" -H env CI=true PATH="$PATH" bash -c "cd '$APP_DIR' && pnpm install --frozen-lockfile --prod=false --config.confirmModulesPurge=false --reporter=append-only </dev/null 2>&1 | grep -vE '^Progress:' | tail -n 15"

  # Skip the expensive build when a build copied over from a PC is present and
  # newer than the source (README §4b).
  if [[ -d "$APP_DIR/.next/server" && -f "$APP_DIR/.next/BUILD_ID" ]] \
     && [[ -z "$(find "$APP_DIR/app" "$APP_DIR/components" "$APP_DIR/lib" -newer "$APP_DIR/.next/BUILD_ID" -name '*.ts*' -print -quit 2>/dev/null)" ]]; then
    say "Using the existing build in .next (newer than the source)"
  else
    say "Building the web app (this is the slow part; 5–15 minutes on a Pi 4)"
    # `next build` wipes .next before it starts, so a failed or OOM-killed build
    # used to leave no app at all and pax-app crash-looped on "Could not find a
    # production build". Park the working build and put it back on failure.
    rm -rf "$APP_DIR/.next.prev"
    [[ -f "$APP_DIR/.next/BUILD_ID" ]] && mv "$APP_DIR/.next" "$APP_DIR/.next.prev"
    BUILD_OK=1
    # pipefail inside the inner shell: without it the pipeline reports tail's
    # status and a failed build looked like a success.
    sudo -u "$RUN_USER" -H env PATH="$PATH" bash -c "set -o pipefail; cd '$APP_DIR' && pnpm build:pi 2>&1 | tail -n 25" || BUILD_OK=0
    [[ -f "$APP_DIR/.next/BUILD_ID" ]] || BUILD_OK=0
    if [[ $BUILD_OK -eq 0 ]]; then
      if [[ -d "$APP_DIR/.next.prev" ]]; then
        rm -rf "$APP_DIR/.next"
        mv "$APP_DIR/.next.prev" "$APP_DIR/.next"
        systemctl start pax-app >/dev/null 2>&1 || true
        die "build failed — the previous version is still running. If the Pi ran out of memory (dmesg | grep -i oom), build on a PC and copy .next over (README §4b), then re-run setup.sh"
      fi
      die "build failed and there was no earlier build to fall back to. On a 2 GB Pi build on a PC and copy .next over (README §4b), then re-run setup.sh"
    fi
    rm -rf "$APP_DIR/.next.prev"
  fi

  say "Installing the web app service (port $APP_PORT)"
  cat > /etc/systemd/system/pax-app.service <<EOF
[Unit]
Description=PAX Paternoster web app
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$RUN_USER
WorkingDirectory=$APP_DIR
Environment=NODE_ENV=production
Environment=UV_USE_IO_URING=0
Environment=PORT=$APP_PORT
Environment=PATERNOSTER_DB_PATH=$DATA_DIR/paternoster.db
Environment=PAX_DATA_DIR=$DATA_DIR
Environment=PAX_BRANCH=$PAX_BRANCH
$UNIT_PATH
ExecStart=$(command -v pnpm) start
Restart=always
RestartSec=3
# Lets a normal user bind port 80 so the address is just http://pax-master.local
AmbientCapabilities=CAP_NET_BIND_SERVICE
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable pax-app >/dev/null 2>&1
  systemctl restart pax-app

  # ---- Update from Settings -------------------------------------------------
  # The app runs unprivileged (NoNewPrivileges), so it cannot run this script
  # itself. Instead it drops a request file in DATA_DIR; a systemd path unit
  # sees it and starts pax-update.service as root, which pulls the newest
  # code and re-runs this installer non-interactively. Progress goes to
  # DATA_DIR/update.log, which the app tails for the user.
  say "Installing the in-app updater"
  mkdir -p /usr/local/sbin
  # This file is rewritten by the very update it runs. Write it to a temp file
  # and rename it over the old one (new inode, so the running copy is never
  # touched), and wrap the body in { ... } so bash parses it fully up front.
  cat > /usr/local/sbin/pax-update.new <<EOF
#!/usr/bin/env bash
# Started by pax-update.path when the app writes $DATA_DIR/update.request.
{
set -uo pipefail
DATA_DIR="$DATA_DIR"
APP_DIR="$APP_DIR"
RUN_USER="$RUN_USER"
BRANCH="\${PAX_BRANCH:-$PAX_BRANCH}"
LOG="\$DATA_DIR/update.log"
RESULT="\$DATA_DIR/update.result"
rm -f "\$DATA_DIR/update.request" "\$RESULT"
: > "\$LOG"
chown "\$RUN_USER:" "\$LOG"
exec >>"\$LOG" 2>&1
echo "==> Update started \$(date -Iseconds)"
finish() {
  local code=\$1
  if [[ \$code -eq 0 ]]; then echo "==> Update finished \$(date -Iseconds)"; echo "ok \$(date -Iseconds)" > "\$RESULT"
  else echo "==> Update FAILED (exit \$code) \$(date -Iseconds)"; echo "failed \$code \$(date -Iseconds)" > "\$RESULT"; fi
  chown "\$RUN_USER:" "\$RESULT"
  # The installer stops the app while building; make sure it is back either way.
  systemctl start pax-app >/dev/null 2>&1 || true
}
echo "==> Fetching origin/\$BRANCH"
sudo -u "\$RUN_USER" git -C "\$APP_DIR" fetch -q origin "+refs/heads/\$BRANCH:refs/remotes/origin/\$BRANCH" || { finish 10; exit 0; }
sudo -u "\$RUN_USER" git -C "\$APP_DIR" reset -q --hard "origin/\$BRANCH" || { finish 11; exit 0; }
echo "    now at \$(sudo -u "\$RUN_USER" git -C "\$APP_DIR" log -1 --format='%h %s')"
# Run the freshly pulled installer with the saved answers (no questions).
PAX_BRANCH="\$BRANCH" bash "\$APP_DIR/setup.sh" --update < /dev/null
finish \$?
exit 0
}
EOF
  chmod 755 /usr/local/sbin/pax-update.new
  mv -f /usr/local/sbin/pax-update.new /usr/local/sbin/pax-update

  cat > /etc/systemd/system/pax-update.service <<EOF
[Unit]
Description=PAX update requested from the web app
After=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/pax-update
TimeoutStartSec=3600
EOF

  cat > /etc/systemd/system/pax-update.path <<EOF
[Unit]
Description=Watch for a PAX update request from the web app

[Path]
PathExists=$DATA_DIR/update.request
Unit=pax-update.service

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable --now pax-update.path >/dev/null 2>&1

  # ---- Automatic updates (--auto-update) ------------------------------------
  # A timer asks the remote every 5 minutes whether the branch has moved. If it
  # has, it writes the same update.request the Settings button writes, so the
  # update runs and logs exactly like one started from the app.
  if [[ "$AUTO_UPDATE" == "1" ]]; then
    say "Turning on automatic updates from branch $PAX_BRANCH (checked every 5 minutes)"
    cat > /usr/local/sbin/pax-autoupdate <<EOF
#!/usr/bin/env bash
set -uo pipefail
DATA_DIR="$DATA_DIR"
APP_DIR="$APP_DIR"
RUN_USER="$RUN_USER"
BRANCH="$PAX_BRANCH"
# Never stack a second update on one that is running or already requested.
systemctl is-active --quiet pax-update.service && exit 0
[[ -e "\$DATA_DIR/update.request" ]] && exit 0
LOCAL="\$(sudo -u "\$RUN_USER" git -C "\$APP_DIR" rev-parse HEAD 2>/dev/null)" || exit 0
REMOTE="\$(sudo -u "\$RUN_USER" git -C "\$APP_DIR" ls-remote -q origin "refs/heads/\$BRANCH" 2>/dev/null | cut -f1)"
[[ -n "\$REMOTE" && "\$REMOTE" != "\$LOCAL" ]] || exit 0
echo "origin/\$BRANCH moved to \${REMOTE:0:7} (here \${LOCAL:0:7}), requesting an update"
touch "\$DATA_DIR/update.request"
EOF
    chmod 755 /usr/local/sbin/pax-autoupdate

    cat > /etc/systemd/system/pax-autoupdate.service <<EOF
[Unit]
Description=Check for new PAX commits on $PAX_BRANCH
After=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/pax-autoupdate
EOF

    cat > /etc/systemd/system/pax-autoupdate.timer <<EOF
[Unit]
Description=Check for new PAX commits every 5 minutes

[Timer]
OnBootSec=2min
OnUnitActiveSec=5min

[Install]
WantedBy=timers.target
EOF
    systemctl daemon-reload
    systemctl enable --now pax-autoupdate.timer >/dev/null 2>&1
  elif [[ -f /etc/systemd/system/pax-autoupdate.timer ]]; then
    say "Turning off automatic updates"
    systemctl disable --now pax-autoupdate.timer >/dev/null 2>&1 || true
    rm -f /etc/systemd/system/pax-autoupdate.timer /etc/systemd/system/pax-autoupdate.service /usr/local/sbin/pax-autoupdate
    systemctl daemon-reload
  fi
fi

# --------------------------------------------------------------------------
# Filament-only: a friendly .local name, nothing else touches the system
# --------------------------------------------------------------------------
if [[ "$ROLE" == "app" ]]; then
  if [[ "$HOSTNAME_NEW" != "$CUR_HOST" ]]; then
    say "Hostname → $HOSTNAME_NEW ($HOSTNAME_NEW.local)"
    hostnamectl set-hostname "$HOSTNAME_NEW"
    if grep -qE '^127\.0\.1\.1\s' /etc/hosts; then
      sed -i -E "s/^127\.0\.1\.1\s.*/127.0.1.1\t$HOSTNAME_NEW/" /etc/hosts
    else
      printf '127.0.1.1\t%s\n' "$HOSTNAME_NEW" >> /etc/hosts
    fi
  fi
  # A previous master/slave install being downgraded: stop driving motors.
  if systemctl list-unit-files 2>/dev/null | grep -q '^paternoster-agent.service'; then
    say "Disabling the carousel agent (filament-only setup)"
    systemctl disable --now paternoster-agent >/dev/null 2>&1 || true
  fi
fi

# --------------------------------------------------------------------------
# Carousel agent + networking (master and slave; delegates to pi-agent/install.sh)
# --------------------------------------------------------------------------
# The packages above already cover the agent where apt is not available.
if [[ "$PKG" != "apt" ]]; then export PAX_PACKAGES_READY=1; fi
if [[ "$ROLE" == "server" ]]; then
  say "Installing the master service (slave sign-in + Wi-Fi provisioning, no carousel)"
  chmod +x "$APP_DIR/pi-agent/install.sh"
  SUDO_USER="$RUN_USER" "$APP_DIR/pi-agent/install.sh" --server --hostname "$HOSTNAME_NEW" --name "PAX server" --port "$AGENT_PORT" \
    | grep -vE '^\[install\] (installing|detected|added|wrote|service is running|verify GPIO|           journalctl)' || die "master service installation failed"
elif [[ "$ROLE" == "pi-server" ]]; then
  say "Installing the master service (slave sign-in + hotspot fallback, no carousel)"
  chmod +x "$APP_DIR/pi-agent/install.sh"
  # install.sh prints its own networking summary (including the hotspot password).
  SUDO_USER="$RUN_USER" "$APP_DIR/pi-agent/install.sh" --no-carousel --role master --hostname "$HOSTNAME_NEW" --name "$UNIT_NAME" --port "$AGENT_PORT" \
    | grep -vE '^\[install\] (installing|detected|added|wrote|sudoers|hotspot profile|fallback profile|adopted|service is running|verify GPIO|           journalctl)' || die "master service installation failed"
elif [[ $HAS_AGENT -eq 1 ]]; then
  say "Installing the carousel agent ($MOTOR_TEXT) and network manager"
  AGENT_ARGS=(--role "$ROLE" --hostname "$HOSTNAME_NEW" --name "$UNIT_NAME" --shelves "$SHELVES" --port "$AGENT_PORT" --motor "$MOTOR")
  [[ -n "$PULSE_DRIVE" ]] && AGENT_ARGS+=(--pulse-drive "$PULSE_DRIVE")
  [[ -n "$SERVO_DRIVER" ]] && AGENT_ARGS+=(--servo-driver "$SERVO_DRIVER")
  [[ -n "$ESP32_LINK" ]] && AGENT_ARGS+=(--esp32-link "$ESP32_LINK")
  [[ -n "$ESP32_HOST" ]] && AGENT_ARGS+=(--esp32-host "$ESP32_HOST")
  if [[ "$ROLE" == "slave" ]]; then
    AGENT_ARGS+=(--master "$MASTER_HOST")
    [[ -n "$AP_SSID" ]] && AGENT_ARGS+=(--ap-ssid "$AP_SSID")
    [[ -n "$AP_PSK" ]] && AGENT_ARGS+=(--ap-psk "$AP_PSK")
  fi
  chmod +x "$APP_DIR/pi-agent/install.sh"
  # install.sh prints its own networking summary (including the hotspot password).
  SUDO_USER="$RUN_USER" "$APP_DIR/pi-agent/install.sh" "${AGENT_ARGS[@]}" | grep -vE '^\[install\] (installing|detected|added|wrote|sudoers|hotspot profile|fallback profile|adopted|service is running|verify GPIO|motor drive|           journalctl)' || die "agent installation failed"
fi

# --------------------------------------------------------------------------
# Firewall, when the user said yes above
# --------------------------------------------------------------------------
if [[ -n "$OPEN_FIREWALL" ]]; then
  say "Opening ports $APP_PORT and $AGENT_PORT in the firewall ($OPEN_FIREWALL)"
  FW_OK=1
  if [[ "$OPEN_FIREWALL" == "firewalld" ]]; then
    { firewall-cmd --permanent --add-port="$APP_PORT/tcp" --add-port="$AGENT_PORT/tcp" --add-service=mdns \
      && firewall-cmd --reload; } >/dev/null || FW_OK=0
  else
    { ufw allow "$APP_PORT/tcp" comment "PAX app" && ufw allow "$AGENT_PORT/tcp" comment "PAX carousels" \
      && ufw allow 5353/udp comment "PAX .local names"; } >/dev/null || FW_OK=0
  fi
  if [[ $FW_OK -eq 1 ]]; then FIREWALL="$OPEN_FIREWALL"; else warn "could not change the firewall; open the ports yourself if other devices can't reach PAX"; fi
fi

# --------------------------------------------------------------------------
# Shortcut, on a computer with a desktop
# --------------------------------------------------------------------------
HAS_SHORTCUT=0
if [[ $HAS_APP -eq 1 ]] && is_desktop_pc; then
  say "Creating the PAX shortcut"
  if create_shortcut; then HAS_SHORTCUT=1; else warn "could not create the shortcut; PAX itself is installed"; fi
fi

# --------------------------------------------------------------------------
# Remember the answers for next time
# --------------------------------------------------------------------------
cat > "$STATE_FILE" <<EOF
# Written by PAX setup.sh — re-running the installer reads this to offer an update.
role=$ROLE
motor=$MOTOR
pulse_drive=$PULSE_DRIVE
servo_driver=$SERVO_DRIVER
esp32_link=$ESP32_LINK
esp32_host=$ESP32_HOST
shelves=$SHELVES
number=$NUMBER
master_host=$MASTER_HOST
hostname=$HOSTNAME_NEW
app_dir=$APP_DIR
data_dir=$DATA_DIR
branch=$PAX_BRANCH
auto_update=$AUTO_UPDATE
app_port=$APP_PORT
firewall=$FIREWALL
desktop_icon=$DESKTOP_ICON
installed_at=$(date -Iseconds)
EOF
chmod 644 "$STATE_FILE"

# --------------------------------------------------------------------------
# Done
# --------------------------------------------------------------------------
printf '\n'
IP="$(lan_ip)"
if [[ $HAS_APP -eq 1 ]]; then
  sleep 2
  if systemctl is-active --quiet pax-app; then
    URL="http://$HOSTNAME_NEW.local"; [[ "$APP_PORT" != "80" ]] && URL="$URL:$APP_PORT"
    printf '%s\n' "${GREEN}${BOLD}Done.${RESET} Open the app from any device on the same Wi-Fi:"
    printf '\n    %s\n' "${BOLD}$URL${RESET}"
    PORT_SUFFIX=""; [[ "$APP_PORT" != "80" ]] && PORT_SUFFIX=":$APP_PORT"
    [[ -n "$IP" ]] && printf '    %s\n' "${DIM}or http://$IP$PORT_SUFFIX${RESET}"
    if [[ $HAS_SHORTCUT -eq 1 && -n "$DESKTOP_ICON" && -e "$DESKTOP_ICON" ]]; then
      printf '\n%s\n' "On this computer: double-click ${BOLD}PAX${RESET} on the desktop, or find it in the app menu."
    elif [[ $HAS_SHORTCUT -eq 1 ]]; then
      printf '\n%s\n' "On this computer: find ${BOLD}PAX${RESET} in the app menu."
    fi
    if [[ $PORT_MOVED -eq 1 ]]; then
      printf '\n%s\n' "Port 80 was already used by another program on this Pi (on a Klipper printer:"
      printf '%s\n' "Mainsail or Fluidd), so PAX uses port $APP_PORT. That program is left as it was."
    fi
    if [[ "$ROLE" == "server" ]]; then
      printf '\n%s\n' "This is the MASTER (server). No carousel is driven from here and its network is untouched."
      printf '%s\n' "Install each carousel as a SLAVE: run this same command on it, answer 2, and give"
      printf '%s\n' "${BOLD}$HOSTNAME_NEW.local${RESET} as the master hostname. Then link it in the app as"
      printf '%s\n' "${BOLD}pax-slave-1.local${RESET} (port $AGENT_PORT), …"
      printf '%s\n' "${DIM}Slaves appear under Settings → Network → Slave units; Wi-Fi changes are pushed to them.${RESET}"
    elif [[ "$ROLE" == "pi-server" ]]; then
      printf '\n%s\n' "This Pi is the MASTER (Pi server). No carousel is driven from here."
      printf '%s\n' "Install each carousel as a SLAVE: run this same command on it, answer 2, and give"
      printf '%s\n' "${BOLD}$HOSTNAME_NEW.local${RESET} as the master hostname. Then link it in the app as"
      printf '%s\n' "${BOLD}pax-slave-1.local${RESET} (port $AGENT_PORT), …"
      printf '\n%s\n' "Write down the hotspot password printed above. If the Wi-Fi ever disappears, this Pi"
      printf '%s\n' "opens that hotspot and the app is at ${BOLD}http://10.42.0.1${RESET}."
    elif [[ "$ROLE" == "master" ]]; then
      printf '\n%s\n' "In the app, under Settings → Storage units, set the master paternoster's address to"
      printf '%s\n' "${BOLD}127.0.0.1${RESET} (this Pi drives its own carousel) and pick ${BOLD}$MOTOR_TEXT${RESET}"
      printf '%s\n' "under Motor drive. Link slaves as ${BOLD}pax-slave-1.local${RESET}, …"
      printf '%s\n' "${DIM}A slave can also be an ESP32 with no Pi at all: see esp32-agent/README.md.${RESET}"
      printf '\n%s\n' "Write down the hotspot password printed above. If the Wi-Fi ever disappears, this Pi"
      printf '%s\n' "opens that hotspot and the app is at ${BOLD}http://10.42.0.1${RESET}."
      printf '\n%s\n' "${DIM}Install a slave: run this same command on it and answer 2.${RESET}"
    else
      printf '\n%s\n' "This Pi only runs the filament manager — no motors are driven from here."
      printf '%s\n' "${DIM}Want it to control a paternoster later? Run this same command again and choose"
      printf '%s\n' "\"Make this the MASTER\". Everything you have entered is kept.${RESET}"
    fi
  else
    warn "the web app did not start. Log:"
    journalctl -u pax-app -n 20 --no-pager >&2
    exit 1
  fi
else
  printf '%s\n' "${GREEN}${BOLD}Done.${RESET} This slave ($MOTOR_TEXT) is now following ${BOLD}$MASTER_HOST${RESET}."
  printf '%s\n' "It appears under Settings → Network → Slave units on the master within a minute."
  printf '%s\n' "Link it in the app as ${BOLD}$HOSTNAME_NEW.local${RESET} (port $AGENT_PORT) and pick"
  printf '%s\n' "${BOLD}$MOTOR_TEXT${RESET} under Motor drive for that unit."
fi
if [[ $HAS_CAROUSEL -eq 1 && "$SERVO_DRIVER" == "esp32" ]]; then
  printf '\n%s\n' "${BOLD}ESP32 motor controller:${RESET} flash pi-agent/esp32-servo onto the ESP32 if you have not yet,"
  printf '%s\n' "and wire the drives and both sensors to the ESP32, not to this Pi (pi-agent/esp32-servo/README.md)."
  [[ "$ESP32_LINK" == "uart" ]] && printf '%s\n' "${YELLOW}Reboot this Pi once${RESET} so the UART on GPIO14/15 is free for the ESP32:  sudo reboot"
fi
printf '\n%s\n' "${DIM}Update later from Settings → Update, or over SSH:  curl -fsSL <same URL>/setup.sh | sudo bash -s -- --update"
printf '%s\n' "${DIM} Logs: journalctl -u pax-app -f  /  journalctl -u paternoster-agent -f${RESET}"
