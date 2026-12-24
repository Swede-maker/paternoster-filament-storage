# 3D print files

The printed parts of the PAX filament storage carousel. How many of each part you need, and where each one goes, is in the Assembly Manual in the PAX app (Settings > Assembly Manual). There the numbers follow the cabinet size you pick.

- `STL/` holds the files to slice and print.
- `STEP/` holds the CAD files of the parts that you may want to change.

## STL

| Folder | Parts |
| --- | --- |
| `Chain` | The chain: `Chain-Link` (outer plate), `Chain-Link-Chamfer` (inner plate), `Chain-Link-Heatinsert`, `Chain-Link-Heatinsert-Arm-Mount` and `Chain-Link-Bushing` |
| `Chain-Guides` | The guides on the side panels that the chain slides on (see below) |
| `Shelf` | The shelf ends (`Shelf frame outerL v2` and `outerR v2`), the shelf arms (`Shelf-Chain-Link-Arm-...`, L and R), `Bearing-Washer` and `Bearing-distance` |
| `NEMA34` | The motor mounts (`Motor-MountL` and `Motor-MountR`), `Motor-Backplate-Cover`, `Sprocket-Motor-Side`, the idle sprocket and its mount, the axle covers, `Hole-Guide` and `Shelf bottom holder` |
| `Electronics` | The electrics box: `Frame-Electronic`, `PCB-Rack`, `ESP32-Frame`, `RPI-Frame`, `Opto-Frame`, `Frame-Body`, `Front` and `Back` |
| `Tools` | `Tool` and `Motor-Axle-Aligment-Tool`, which help you set the parts in place while you build |

### Chain guides

A guide is printed lying on its flat base, the side that goes against the side panel. The files are already turned that way.

| File | 201 cm cabinet | 236 cm cabinet |
| --- | --- | --- |
| `Chain-Guide-Curve` | 4 | 4 |
| `Chain-Guide-Curve-Mirrored` | 4 | 4 |
| `Chain-Guide-Straight` | 4 | 8 |

Each run of the chain has a curved guide at the top and at the bottom, and straight guides in between. Half of the curved guides are mirror images, so each side gets two of each curved file.

### Hole-Guide and the axle covers

The Assembly Manual can make `Hole-Guide` and the axle cover to fit the hole saw you have. Use those if your hole saw is not the size these files are made for.

## STEP

`Back`, `Front`, `Frame-Body`, `Frame-Electronic`, `PCB-Rack`, `Sprocket-Motor-Side` and `Chain-Guides`, which has all six guides in their places on the left side panel.
