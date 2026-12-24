# PAX — Paternoster Filament Manager

<p align="center">
  <img src="docs/carousel.gif" width="340" alt="The PAX carousel in an IKEA PAX cabinet: shelves with filament spools going round on two chains, with the electrics box on top">
</p>

**Questions, ideas or improvements?** Join the **[Discord](https://discord.gg/tV7js5PB)**.

**PAX is an app for keeping track of your filament stock.** It knows every spool you
own, how much is left on it and where it is stored, and it deducts what your printers use
by itself. It runs on your own computer or Raspberry Pi, and every phone, tablet and
computer on your network opens it in a browser.

**You don't need the carousel.** PAX works just as well with the storage you already have:

| Storage | What PAX does |
|---|---|
| **Shelves, drawers, boxes** | *Shelf storage*: name each place, and PAX tracks which spool is where. No hardware. |
| **No fixed places** | *Library*: one list of everything you own, to filter and sort. |
| **The PAX carousel** | A motorized paternoster in an IKEA PAX cabinet: pick a spool and its shelf comes to you. |

You can mix them, with one tab for each storage unit.

What it does:

- **Spool inventory**: brand, material, colour and weight, with filament presets, barcodes,
  and QR and NFC tags for the shelves.
- **Live printer status** for Klipper (Moonraker), Prusa (PrusaLink) and Bambu Lab printers.
- **Background filament tracking**: the server keeps deducting the filament your printers
  use, even when no phone or computer has the app open. See
  [Background filament tracking](#background-filament-tracking).

Everything is stored in a **single local SQLite file** (`paternoster.db`) on the machine
that runs the app. There is **no cloud account, no external database and no required API key**.

**Install it** on Windows with the
**[Windows installer](https://github.com/Swede-maker/paternoster-filament-storage/releases/latest)**
(download *PAX-Windows-Installer*, unzip it and double-click `Install-PAX.cmd`), or on a
Raspberry Pi or Linux PC with one command. See [Install](#install).

Building the carousel? The **[Assembly Manual](https://swede-maker.github.io/paternoster-filament-storage/)** opens
in your browser, step by step with wiring diagrams, on a computer, tablet or phone.
The **[bill of materials](https://swede-maker.github.io/paternoster-filament-storage/#bom)** lists what to buy and
what to print for your cabinet, and downloads the STL files in one ZIP. The printed parts are also in
[3D-print-files](3D-print-files): STL files to print, and STEP files to change.
The same Assembly Manual is in the app, under **Settings → Assembly Manual**.

## What is in this repository

| Folder | Contents |
|---|---|
| `app`, `components`, `features`, `lib` | The web app (Next.js) |
| `pi-agent` | The carousel agent for a Raspberry Pi, and the ESP32 motor controller firmware (`esp32-servo`). See [`pi-agent/README.md`](pi-agent/README.md) |
| `esp32-agent` | Firmware that makes an ESP32 a slave carousel with no Pi. See [`esp32-agent/README.md`](esp32-agent/README.md) |
| `3D-print-files` | The printed parts: STL and STEP. See [`3D-print-files/README.md`](3D-print-files/README.md) |
| `scripts/manual-site` | The Assembly Manual and bill of materials as a web page, published to GitHub Pages |
| `windows`, `setup.sh`, `uninstall.sh` | The installers |

---

## Install

**Windows:** download **PAX-Windows-Installer** from the
[latest release](https://github.com/Swede-maker/paternoster-filament-storage/releases/latest),
unzip it and double-click `Install-PAX.cmd`. More in
[Download an installer instead](#download-an-installer-instead).

**Raspberry Pi or Linux:**

On a fresh Raspberry Pi OS (Bookworm or newer, Wi-Fi already set up by the imager) or
an always-on Linux PC, run:

```bash
curl -fsSL https://raw.githubusercontent.com/Swede-maker/paternoster-filament-storage/main/setup.sh | sudo bash
```

The installer detects the distribution and uses its own package manager:

| System | What can be installed |
|---|---|
| Raspberry Pi OS, Debian, Ubuntu, Mint | Everything below |
| Arch, Manjaro, EndeavourOS, CachyOS, Fedora, openSUSE Tumbleweed | **Master → PC**. Carousels are driven by a Raspberry Pi linked to it. |

On the systems in the second row PAX gets a Node.js of its own in `/opt/pax`, so your
own Node.js and system upgrades don't affect it. If a firewall (ufw or firewalld) is
on, the installer asks before it opens the ports PAX needs.

On a PC with a desktop it also adds a **PAX** shortcut to the desktop and the app menu
(plain GNOME has no desktop icons, so there it is only in the app menu).

It asks **what this device should be**. You need exactly one master; every
carousel beyond that is a slave.

| Choice | What gets installed | Address |
|---|---|---|
| **Master → PC** | Web app, database and slave sign-in. No motors, no GPIO, the PC's network is left alone. | You pick the hostname (default `pax-master.local`) |
| **Master → Raspberry Pi → no carousel** | Same as the PC server, plus the **PAX-Setup** hotspot if the router disappears. | `pax-master.local` |
| **Master → Raspberry Pi → with carousel** | Web app **and** this Pi drives one carousel, plus the hotspot fallback. | `pax-master.local` |
| **Slave** | Carousel agent only; signs in to the master. A Pi Zero 2 W is enough. | `pax-slave-<number>.local` |

For a carousel (master with carousel, or slave) it also asks **which motors** are
wired up and **how many shelves** the carousel has:

| Answer | Motors | Who makes the step pulses |
|---|---|---|
| `1` | **Integrated servos** — iSV57T or similar, drive built into the motor | An **ESP32** motor controller |
| `2` | **Closed-loop steppers** — CL57T / CL86Y or similar with a separate drive | An **ESP32** motor controller |
| `3` | **AC servos** — A6-RS or similar with a separate drive | An **ESP32** motor controller |
| `4` | **DC motors** — brushed motors on an H-bridge (L298N / BTS7960) | The Pi itself (PWM) |

For `1`, `2` and `3` it then asks **how the ESP32 is connected**: USB cable (default),
UART on GPIO14/15 (needs one reboot), or Wi-Fi (you enter its hostname). See
[ESP32 motor controller](#esp32-motor-controller-closed-loop-steppers-and-ac-servos).

A slave is additionally asked for its number, the master's hostname and,
optionally, the master's hotspot password (skip it if the master is a PC). Then it
installs everything — Node, the app as a service on port 80 (8080 if another
program already uses 80), the agent, mDNS, hotspot, sudoers — without further
questions. On a Pi with little RAM it enlarges
swap automatically so the build fits.

When it finishes it prints the app's address and, for a Raspberry Pi master, the
hotspot password — write that down.

### On a Klipper printer's Raspberry Pi

PAX can share the Pi that already runs Klipper. Answer **Master → PC**: that role
uses no GPIO and leaves the Pi's network and Wi-Fi alone, so Klipper, Moonraker and
the printer are not touched. When it asks for the hostname it suggests the Pi's
current name: keep it, or the printer's address changes too.

Mainsail or Fluidd already uses port 80 there, so the installer puts PAX on **8080**
(or the next free port) and says so. Open it at `http://<printer-name>.local:8080`
or `http://<ip>:8080`; the bottom-right corner of the app shows the address too. To
choose the port yourself, put it after `sudo`:

```bash
curl -fsSL https://raw.githubusercontent.com/Swede-maker/paternoster-filament-storage/main/setup.sh | sudo APP_PORT=8090 bash
```

Updates keep the port the app was installed on.

### Download an installer instead

Every [release](https://github.com/Swede-maker/paternoster-filament-storage/releases/latest)
has two downloads:

- **PAX-Windows-Installer-<version>.zip** — unzip and double-click `Install-PAX.cmd`.
  It asks whether to rename the PC to `pax-master`. **Yes** changes only the PC's
  network name (after a restart), so slaves and ESP32s find it with no changes.
  **No** keeps the name: then set every slave and ESP32 to `<pc-name>.local` or the
  PC's IP address instead of `pax-master.local` (on an ESP32: *Master Pi hostname*
  on its setup page). Answer **No** if a master Pi already uses `pax-master`.
- **PAX-Linux-Installer-<version>.tar.gz** — `tar xzf` it, then `sudo ./setup.sh`.

They run the same installers as the commands above. To publish a new release, push a
tag (`git tag v0.2.0 && git push origin v0.2.0`); `.github/workflows/release.yml`
packages the installers with `scripts/package-release.sh` and attaches them.

### Updating

**In the app: Settings → Update.** It checks GitHub, lists the new changes and has
an **Update now** button. It downloads the newest code, rebuilds and restarts the
app (5–15 minutes on a Pi 4) and shows the progress log; the page reconnects by
itself when the app is back.

**Over SSH:**

```bash
curl -fsSL https://raw.githubusercontent.com/Swede-maker/paternoster-filament-storage/main/setup.sh | sudo bash -s -- --update
```

It asks nothing: it pulls the newest code, backs up the database, rebuilds and
restarts with your saved setup. On a device where PAX is not installed yet it stops
instead of installing.

Running the plain install command again on an installed device shows what is
installed and offers to:

- **Update** — newest code, same setup, no questions.
- **Wire a carousel to this computer** (on a master without carousel) — only asks the motor questions.
- **Change the motor type** (on a master with carousel or a slave).
- **Reconfigure** — asks everything again.

### Uninstalling (Raspberry Pi / Linux)

Over SSH on the device you want to clean up:

```bash
curl -fsSL https://raw.githubusercontent.com/Swede-maker/paternoster-filament-storage/main/uninstall.sh | sudo bash
```

It lists what it will remove and asks `y/N` first. It removes the PAX services
(`pax-app`, `pax-update`, `paternoster-agent`, extra ESP32 agents, `pax-camera`),
the updater script, the PAX shortcut, the Wi-Fi sudoers rule, the app checkout (`~/pax`) and the
PAX hotspot profiles. Your own router Wi-Fi is **kept** (renamed back to its
network name), so the device stays online and SSH keeps working.

**Your data is kept** by default (`/var/lib/pax`, `/var/lib/pax-agent`,
`/etc/paxnet.conf`), so installing again later picks everything up. Options go
after `-s --`:

```bash
# also delete the database, backups, motor tuning and hotspot password (asks you to type "delete")
curl -fsSL https://raw.githubusercontent.com/Swede-maker/paternoster-filament-storage/main/uninstall.sh | sudo bash -s -- --purge

# no questions (scripts, or when there is no terminal)
curl -fsSL https://raw.githubusercontent.com/Swede-maker/paternoster-filament-storage/main/uninstall.sh | sudo bash -s -- -y
```

| Option | Effect |
|---|---|
| `--purge` | Also delete your data. Cannot be undone. |
| `--keep-code` | Leave the `~/pax` checkout in place. |
| `-y` | Do not ask for confirmation. |

The same thing works from a checkout (`sudo ./uninstall.sh`) or as
`setup.sh --uninstall`. Node.js, pnpm, avahi, the hostname and the swap size are
left alone because other software may use them. If you SSH in over the master's
PAX hotspot, the session drops at the very end when the hotspot is removed;
everything else is already done by then.

On Windows, use **Uninstall PAX** in the Start menu or *Settings → Apps*.

### Your data

Nothing above touches your data. It lives outside the code checkout:

| File | Contents |
|---|---|
| `/var/lib/pax/paternoster.db` | Filaments, shelves, storage units, printers, history |
| `/var/lib/pax-agent/motor.json` | Motor tuning |
| `/etc/paxnet.conf` | Hotspot name and password |
| `/etc/pax-install.conf` | Your installer answers |

A timestamped copy of the database is made in `/var/lib/pax/backups` before every
update (the five newest are kept).

### Scripted installs

```bash
sudo ./setup.sh --role server
sudo ./setup.sh --role pi-server
sudo ./setup.sh --role master --motor servo --shelves 9
sudo ./setup.sh --role master --pulse-drive closed-loop-stepper --esp32-link usb --shelves 9
sudo ./setup.sh --role slave --motor dc --number 1 --shelves 9 --master pax-master.local
```

`sudo ./setup.sh --help` lists every flag.

---

## First run

On first launch you'll see **"Set up your storage"** — pick your storage type, name it,
and click **Build machine**. From then on, all your printers, spools, usage totals, and
history are saved automatically.

For a motorised carousel the wizard also asks for the **Motor drive**:

| Option | Hardware | What the Pi agent does |
| --- | --- | --- |
| **Standard DC motors** (default) | Two brushed DC motors — one per chain, one on each side — each on its own BTS7960 / IBT-2 bridge | Same PWM duty on both bridges in lockstep, soft start, run/stop, per-motor **timed jog** (milliseconds) for chain alignment |
| **Integrated servo motors (PUL/DIR)** | Two StepperOnline **iSV57T** servos (e.g. iSV57T-090(S)) | Pulse/direction on both motors in lockstep, speed by pulse frequency, per-motor **micro-jog** (exact pulses) for chain alignment, drive alarm lamps |
| **Closed-loop stepper (PUL/DIR)** | Two closed-loop steppers on separate drives (StepperOnline **CL57T / CL86Y** or similar) + an **ESP32** | Same as servos, but the pulses come from the ESP32. Calibrate measures pulses per turn and the home flag, and zeroes on the flag's middle |
| **AC servo (PUL/DIR)** | Two AC servos on separate drives (StepperOnline **A6-RS** or similar) + an **ESP32** | Same as closed-loop steppers |

Every carousel has two motors; the drive option only decides *what kind*. The
choice is saved with the unit and pushed to the agent, which persists it and
boots straight into the matching control logic. You can change it later under
**Settings → Storage units → your carousel → Motor drive**, together with motor-B mirroring, the servo
pulses/rev and top pulse rate, and the jog step size (ms or pulses). The
pin-by-pin wiring is in [GPIO wiring](#gpio-wiring) below; deeper background is in
[`pi-agent/README.md`](pi-agent/README.md#hardware).

---

## GPIO wiring

> Using an **ESP32** as a slave controller instead of a Pi? Its pins and setup
> are in [`esp32-agent/README.md`](esp32-agent/README.md).

All numbers are **BCM GPIO numbers** (what `pinout` prints as `GPIOxx`), not the
physical header pin positions. The pins are set as constants at the top of
`pi-agent/paternoster_agent.py` if you need to move one.

**Three rules before you plug anything in:**

1. **Common ground.** The Pi's GND, every motor driver's GND, the servo supply's
   minus and every sensor's minus must all be connected together.
2. **Never feed more than 3.3 V into a GPIO.** Sensors on 12–24 V need an
   NPN/open-collector output (or an opto board) so the Pi only ever sees its own
   3.3 V pull-up.
3. **Motors get their own power supply**, never the Pi's 5 V pin.

### Sensors

| Sensor | Normal carousel / twin **Left** | Twin **Right** | Wire |
| --- | --- | --- | --- |
| Shelf sensor (one pulse per shelf) | **GPIO 23** | **GPIO 19** | Signal → GPIO, brown (+) → sensor supply, blue (−) → GND |
| Home / index sensor (only at shelf 1) | **GPIO 24** | **GPIO 4** | Signal → GPIO, brown (+) → sensor supply, blue (−) → GND |

Use **NPN (sinking) inductive sensors**: the agent turns on the Pi's internal
pull-up, so the input reads HIGH when idle and the sensor pulls it to GND when
metal is in front of it. If the lamp in the app is lit when nothing is there,
the sensor is the opposite type; set `SENSOR_INVERT` at the top of the agent.

**Servo carousels can skip the shelf sensor.** Choose *Settings → Storage units → your
carousel → Motor drive → Positioning → **Home only***, wire just the home sensor, and run
**Calibrate** once. The agent measures one full turn in servo pulses and spaces
the shelves evenly from home; every pass of the home flag corrects the position.
Leave GPIO 23 (or 19) unconnected. Until calibrated, shelf moves are refused,
but jogging and **Home** still work. DC motors always need the shelf sensor,
because they have no pulse count to measure distance with.

### Standard DC motors (two BTS7960 / IBT-2 bridges)

| Bridge pin | Bridge **A** (motor A) | Bridge **B** (motor B) |
| --- | --- | --- |
| RPWM | **GPIO 12** | **GPIO 20** |
| LPWM | **GPIO 13** | **GPIO 21** |
| R_EN + L_EN (tie both together) | **GPIO 22** | **GPIO 27** |
| VCC | Pi **3.3 V** (not 5 V) | Pi **3.3 V** |
| GND | Pi GND | Pi GND |
| R_IS / L_IS | leave unconnected | leave unconnected |
| B+ / B− (screw terminals) | motor power supply | motor power supply |
| M+ / M− (screw terminals) | motor A | motor B |

### Integrated servo motors (two iSV57T on PUL/DIR)

The iSV57T inputs want 5 V, so **PUL and DIR go through a 74AHCT125 (or
74HCT245) level shifter** powered from the Pi's 5 V pin. Tie its `/OE` pins to
GND.

| Pi | Through | Motor **A** | Motor **B** |
| --- | --- | --- | --- |
| **GPIO 12** | shifter 1A → 1Y | PUL+ | — |
| **GPIO 13** | shifter 2A → 2Y | — | PUL+ |
| **GPIO 5** | shifter 3A → 3Y | DIR+ | — |
| **GPIO 6** | shifter 4A → 4Y | — | DIR+ |
| **GPIO 16** | direct | ALM+ | — |
| **GPIO 26** | direct | — | ALM+ |
| **GPIO 17** *(optional)* | relay IN | relay in +Vdc lead | — |
| **GPIO 25** *(optional)* | relay IN | — | relay in +Vdc lead |
| **GND** | shifter GND + `/OE` | PUL−, DIR−, ALM− | PUL−, DIR−, ALM− |
| **5 V** | shifter VCC | — | — |

Servo power: `VDC` → +24…36 V, `GND` → supply minus, and supply minus → Pi GND.
The relays on GPIO 17/25 are only needed for the *Release* button / idle release;
without them, leave *Release servos after idle* on **Always on**.

### ESP32 motor controller (closed-loop steppers and AC servos)

Closed-loop steppers and AC servos are pulsed by an **ESP32 DevKit** that sits
between the Pi and the two drives. The Pi still makes every decision (which
shelf, speed, ramps, homing, calibration); the ESP32 only does the timing Linux
cannot do reliably: both pulse trains from one hardware timer, the shelf and home
sensors on interrupts, and an instant stop on the flag.

1. **Flash** `pi-agent/esp32-servo` onto the ESP32 (`cd pi-agent/esp32-servo && pio run -t upload`).
   One firmware covers closed-loop steppers, AC servos and integrated servos; the Pi
   tells it which drive is wired.
2. **Wire the drives and both sensors to the ESP32**, not to the Pi. In this setup
   the Pi's motor and sensor pins above are not used.
3. **Connect it to the Pi:** USB cable, UART (GPIO14 → ESP32 GPIO21, GPIO15 ← ESP32
   GPIO22, GND), or Wi-Fi. The installer asks which.

Pins, drive wiring (PUL / DIR / ENA / ALM) and the Wi-Fi option are in
[`pi-agent/esp32-servo/README.md`](pi-agent/esp32-servo/README.md).

> **Not the same as the ESP32 slave.** [`esp32-agent`](esp32-agent/README.md) is a
> different firmware that turns an ESP32 into a complete slave carousel with no Pi
> of its own (DC motors or integrated servos). `esp32-servo` is the motor controller
> for a Pi.

### Twin carousels (one Pi, two carousels)

After **Split into twin**, motor A drives the **Left** carousel and motor B the
**Right** one, on exactly the motor pins above. Each side needs its own sensors:

| | Left (motor A) | Right (motor B) |
| --- | --- | --- |
| Shelf sensor | GPIO 23 | GPIO 19 *(not needed with Home only)* |
| Home sensor | GPIO 24 | GPIO 4 |

If one side runs the wrong way, use **Reverse motor A/B direction** on that unit
instead of rewiring.

### Checking the wiring

After installing, open *Manual control*: the sensor lamps should light as you pass
a piece of metal in front of each sensor, and the jog arrows should turn each
motor. The agent also prints the pins it is using for every carousel at start-up
(`journalctl -u paternoster-agent -f` over SSH).

---

## Background filament tracking

Filament consumption is tracked by the **server**, not the browser. When the app starts,
it launches a background poller (every 5 seconds) that connects to each linked printer
over your LAN — Klipper (Moonraker), Prusa (PrusaLink), and Bambu Lab — and subtracts the
filament used from the spool that is currently printing.

- **You do not need the app open** on any phone or computer for weights to update.
- **A sleeping or powered-off viewing device does not stop tracking.** Only the printer
  needs to be reachable for its own consumption to be recorded.
- When a printer is **off or unreachable**, tracking resumes automatically the next time
  it comes online (usage counters are cumulative, so no data is lost).
- Any browser you open will catch up to the server's totals within a few seconds.

There is nothing to configure — it starts on its own with the app.

---

## Troubleshooting

**Logs.** Over SSH: `journalctl -u pax-app -f` (web app) and
`journalctl -u paternoster-agent -f` (carousel agent / slave sign-in).

**It shows the setup screen again after an update, or "Could not load your data".**
The compiled SQLite module got out of sync with your Node version. Run the update
command above, or rebuild just the module:

```bash
cd ~/pax && pnpm rebuild better-sqlite3 && sudo systemctl restart pax-app
```

Your data is safe — this only rebuilds the module.

**Another device can't reach it.**
Use the `.local` address or the machine's LAN IP (not `localhost`), and make sure its
firewall allows port 80.

**A printer shows "Not reachable".**
Confirm the printer's IP is correct and that the machine running PAX is on the same
network. Klipper needs Moonraker; Prusa needs PrusaLink enabled on the printer.

**The carousel stops randomly or "ESP32 not answering".**
Only one agent may run. Restart it with `sudo systemctl restart paternoster-agent`
and never start `paternoster_agent.py` by hand or under PM2 as well.

---

## License

PAX is licensed under the **[GNU Affero General Public License v3.0](LICENSE)** (AGPL-3.0),
the same license as PrusaSlicer. This covers everything in the repository: the app, the
agents and firmware, and the 3D print files.

You may use, copy, change and share it, also commercially. If you share it, or a changed
version of it, you must share it under the same license with its source code, and keep the
copyright notice. If you run a changed version as a service that others use over a network,
you must offer them its source code too.
