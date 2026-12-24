# Assembly & first-boot checklist

The order to follow when your parts arrive, from the empty cabinet to a carousel
the app drives. Each step points to where the detail is.

## 1. Print and buy the parts

The **[bill of materials](https://swede-maker.github.io/paternoster-filament-storage/#bom)**
lists everything to buy and to print for your cabinet, and downloads all the STL
files in one ZIP with the recommended print settings.

## 2. Build the carousel

Follow the **[Assembly Manual](https://swede-maker.github.io/paternoster-filament-storage/)**
step by step, in the browser or in the app under **Settings → Assembly Manual**. It
covers the cabinet, the chains, the motors, the shelves and the electrics box with
its wiring.

## 3. Install the software

On the Raspberry Pi (or the PC that is the master), run the installer from the
[main README](../README.md#install):

```bash
curl -fsSL https://raw.githubusercontent.com/Swede-maker/paternoster-filament-storage/main/setup.sh | sudo bash
```

It asks for the role (master or slave), the motors and the number of shelves.
With an ESP32 motor controller, flash it first: see
[`esp32-servo/README.md`](esp32-servo/README.md).

## 4. Check the wiring before the first move

Open *Manual control* in the app. The sensor lamps must light when you hold a
piece of metal in front of each sensor, and the jog arrows must turn each motor.
Keep a hand on the power switch the first time the motors run.

If nothing moves, see [Hardware test](README.md#hardware-test--start-here-when-the-carousel-does-not-move)
in this folder's README.

## 5. Home and calibrate

In **Settings → Storage units → your carousel → Motor drive**, check the drive
settings, then run **Home** (and **Calibrate** for servos and steppers). Level the
two chains with the per-motor jog if the shelves hang crooked.

## Troubleshooting quick table

| Symptom | Look at |
| --- | --- |
| App status stuck "Offline" | The app server must be on the Pi's LAN: [Where the web app must run](README.md#where-the-web-app-must-run) |
| App status "Connecting…" then offline | The agent is not running: `systemctl status paternoster-agent` |
| The carousel does not move | [Hardware test](README.md#hardware-test--start-here-when-the-carousel-does-not-move) |
| Sensor lamp lit with nothing in front | NPN or PNP: [Sensor type](README.md#sensor-type-npn-vs-pnp) |
| `.local` name won't resolve | avahi/mDNS; try the Pi's IP address to confirm it is reachable |
