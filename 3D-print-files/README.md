# 3D print files

The printed parts of the PAX filament storage carousel.

Questions about printing or building? Ask in the **[Discord](https://discord.gg/tV7js5PB)**.

The **[bill of materials](https://swede-maker.github.io/paternoster-filament-storage/#bom)** lists how many of each part to print for your cabinet, and everything to buy. It downloads all the STL files you need in one ZIP, with the shelf ends made for your shelf tubes (18 to 22 mm) and Hole-Guide and Axle-Cover made for your hole saw. Where each part goes is in the Assembly Manual.

- `STL/` holds the files to slice and print.
- `STEP/` holds the CAD files of the parts that you may want to change.

## STL

| Folder | Parts |
| --- | --- |
| `Chain` | The chain: `Chain-Link` (outer plate), `Chain-Link-Chamfer` (inner plate), `Chain-Link-Heatinsert`, `Chain-Link-Heatinsert-Arm-Mount` and `Chain-Link-Bushing` |
| `Chain-Guides` | The guides on the side panels that the chain slides on (see below) |
| `Shelf` | The shelf ends (`Shelf frame outerL v2` and `outerR v2`), the shelf arms (`Shelf-Chain-Link-Arm-...`, L and R), `Bearing-Washer` and `Bearing-distance` |
| `NEMA34` | The motor mounts (`Motor-MountL` and `Motor-MountR`), `Motor-Backplate-Cover`, `Sprocket-Motor-Side`, the idle sprocket and its mount, the axle covers and `Shelf bottom holder` |
| `Electronics` | The electrics box: `Frame-Electronic`, `PCB-Rack`, `ESP32-Frame`, `RPI-Frame`, `Opto-Frame`, `Frame-Body`, `Front` and `Back` |
| `Tools` | `Tool`, `Motor-Axle-Aligment-Tool` and `Hole-Guide`, which help you set the parts in place while you build |

## Recommended print settings

| Parts | Material | Nozzle | Layer height |
| --- | --- | --- | --- |
| Chain links (`Chain-Link`, `-Chamfer`, `-Heatinsert`, `-Heatinsert-Arm-Mount`), shelf arms, sprockets (`Sprocket-Motor-Side`, `Idle-sprocket`), motor mounts and `Idle-Axle mountLower` | PET-CF, PC-CF or PA-CF | 0.6 mm | 0.3 mm |
| Shelf ends (`Shelf frame outerL/R v2`) and chain guides | PETG or ABS | 0.4 mm | 0.25 mm |
| The electrics box: `Frame-Electronic`, `Frame-Body`, `Front` and `Back` | PETG-GF or ABS-GF | 0.6 mm | 0.3 mm |
| The board holders (`PCB-Rack`, `ESP32-Frame`, `RPI-Frame`, `Opto-Frame`) and `Shelf bottom holder` | PETG | 0.4 mm | 0.25 mm |
| `Motor-Backplate-Cover` | PLA, PETG, ABS, PET-CF or PC-CF | 0.4 mm | 0.25 mm |
| The tools (`Tool`, `Motor-Axle-Aligment-Tool`, `Hole-Guide`), the axle covers, `Bearing-Washer`, `Bearing-distance` and `Chain-Link-Bushing` | PLA, PETG or ABS | 0.4 mm | 0.25 mm |

The ZIP from the bill of materials has the same table in its README.txt, with the files for your cabinet under each row.

### Chain guides

A guide is printed lying on its flat base, the side that goes against the side panel. The files are already turned that way.

| File | 201 cm cabinet | 236 cm cabinet |
| --- | --- | --- |
| `Chain-Guide-Curve` | 4 | 4 |
| `Chain-Guide-Curve-Mirrored` | 4 | 4 |
| `Chain-Guide-Straight` | 4 | 8 |

Each run of the chain has a curved guide at the top and at the bottom, and straight guides in between. Half of the curved guides are mirror images, so each side gets two of each curved file.

### Shelf ends, Hole-Guide and the axle covers

The shelf ends here are for 20 mm shelf tubes. The bill of materials can make them for 18 to 22 mm tubes, and `Hole-Guide` and the axle cover for the hole saw you have.

## STEP

`Back`, `Front`, `Frame-Body`, `Frame-Electronic`, `PCB-Rack`, `Sprocket-Motor-Side` and `Chain-Guides`, which has all six guides in their places on the left side panel.

## License

These files are under the same license as the rest of the repository, the
[GNU AGPL v3.0](../LICENSE).
