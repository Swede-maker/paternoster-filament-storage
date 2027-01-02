// Core domain types for the PAX paternoster filament storage system.

import type {
  ServoDriver,
  Esp32Link,
  CalibrationEvent,
  MotorMode,
  NetResultEvent,
  NetSlave,
  NetStatusEvent,
  PositionMode,
  PulseDrive,
  ServoEvent,
} from "@/lib/node-protocol"

export type { MotorMode, PulseDrive }

/**
 * Filament material type. Common presets are listed in `MATERIALS`
 * (see lib/filament), but any custom string is allowed so users can
 * add their own filament types.
 */
export type FilamentMaterial = string

/** A physical spool of filament. */
export interface Spool {
  id: string
  material: FilamentMaterial
  brand: string
  /** Hex color used for rendering the spool. */
  color: string
  /**
   * Optional second hex color for dual-color / co-extruded / gradient spools.
   * Only meaningful when `dualColor` is true; ignored otherwise.
   */
  color2?: string
  /** Whether this spool is a two-tone spool that should render `color2` too. */
  dualColor?: boolean
  /** Human readable color name, e.g. "Galaxy Red". */
  colorName: string
  /** Grams of filament remaining. */
  grams: number
  /**
   * An empty spool kept in storage (see lib/empty-spools): no filament on it, and
   * `grams` is the weight of the spool itself.
   */
  empty?: boolean
  /** Full-spool weight (grams) when new — used as the 100% reference for the
   *  remaining-filament fill indicator. Falls back to `grams` when absent. */
  capacity?: number
  /**
   * Recommended nozzle/hotend temperature (°C) for this filament. Optional.
   * When set, a toolchanger printer running Marlin/Klipper can auto-preheat the
   * tool this spool is loaded onto.
   */
  nozzleTemp?: number
  /**
   * Id of the storage container / dry box this spool sits in (see
   * `Settings.containers`). When set, the container's own weight is added to the
   * spool's filament weight for paternoster balance calculations. Absent = the
   * bare spool with no container.
   */
  containerId?: string
  /**
   * Material density (g/cm³) used to convert firmware-reported filament length
   * into consumed mass for live weight tracking. Defaults from the material
   * (see `densityFor`) when absent.
   */
  density?: number
  /**
   * Filament diameter (mm). Affects the length→mass conversion. Defaults to
   * 1.75mm (see `Settings.defaultDiameter`) when absent.
   */
  diameter?: number
  /**
   * RFID tag UID (e.g. a Bambu AMS `tray_uuid`). Used to recognise a spool that
   * has already been auto-created from an AMS tray so it isn't duplicated.
   */
  rfidUid?: string
  /**
   * AMS tray setup ("MATERIAL|#HEX") the user confirmed is this same spool even
   * though it differs from the app's material/color, so Sync stops asking.
   */
  amsAck?: string
  /** Scanned barcode string associated with this spool, if any. */
  barcode?: string
  /**
   * Stable id of the RFID/QR tag bound to this spool (see `Settings.tagBindings`
   * and `TagBinding`). For an NFC tag this is the hardware serial number; for a
   * printable QR it is the generated `PAX:<uuid>` value encoded in the code.
   * Absent = no tag/QR is linked to this spool yet.
   */
  tagId?: string
  /**
   * Epoch ms when this spool was taken out of storage into the user's hand
   * (no printer/dryer target). It only counts as "in hand" while the spool has
   * no other location, so a stale value after re-placing is harmless.
   */
  inHandSince?: number
  /**
   * Set when the spool's place was cleared without it getting a new one, and
   * removed once it has a place again. Explains it under "Error spools".
   */
  lostFrom?: { at: number; place: string; action: string }
  /**
   * Optional "dry this filament" reminder. When set, an alert surfaces once
   * `setAt + days` has passed. The user can reset it (restart the countdown from
   * now) or clear it entirely. Absent = no reminder.
   */
  dryReminder?: DryReminder
  createdAt: number
}

/** A per-spool reminder to dry the filament after a number of days. */
export interface DryReminder {
  /** When the countdown started (ms epoch). Reset updates this to "now". */
  setAt: number
  /** Number of days after `setAt` before the dry alert becomes due. */
  days: number
}

/**
 * A reusable filament profile: a saved bundle of spool attributes the user can
 * quickly apply when creating a new spool or preparing an incoming order. Stored
 * on `Settings.filamentProfiles`.
 */
export interface FilamentProfile {
  id: string
  name: string
  material: FilamentMaterial
  brand: string
  color: string
  /** Optional second color for a dual-color spool. */
  color2?: string
  /** Whether this profile describes a two-tone spool. */
  dualColor?: boolean
  colorName: string
  /** Full-spool weight (g) to seed a new spool with. */
  capacity: number
  nozzleTemp?: number
  density?: number
  diameter?: number
  containerId?: string
}

/** A single line item in an incoming filament order / cart. */
export interface OrderItem {
  id: string
  material: FilamentMaterial
  brand: string
  color: string
  /** Optional second color for a dual-color spool. */
  color2?: string
  /** Whether this item describes a two-tone spool. */
  dualColor?: boolean
  colorName: string
  capacity: number
  nozzleTemp?: number
  density?: number
  diameter?: number
  containerId?: string
  /** How many spools of this item are in the order. */
  quantity: number
}

/** A named incoming order / shopping cart of filament to receive into storage. */
export interface FilamentOrder {
  id: string
  /** Cart name, e.g. "Amazon", "Prusa restock". */
  name: string
  createdAt: number
  items: OrderItem[]
  /** Optional link to a saved store this order was/should be placed with. */
  storeId?: string
}

/**
 * A saved shop the user buys filament from. Rendered as a quick-launch button in
 * the Orders tab that opens `url` in a new browser tab (e.g. "Amazon").
 */
export interface OrderStore {
  id: string
  name: string
  /** Absolute URL (normalised to include a scheme before saving). */
  url: string
}

/**
 * One day's aggregated filament consumption, keyed (in the log) by
 * `day|printerId|material|color`. Written going forward as printers extrude, so
 * the Statistik charts are built from real usage rather than estimates.
 */
export interface ConsumptionBucket {
  /** Local calendar day, YYYY-MM-DD. */
  day: string
  printerId: string
  printerName: string
  material: string
  /** Hex color of the filament. */
  color: string
  colorName: string
  /** Grams consumed that day for this printer/material/color. */
  grams: number
}

/**
 * A once-per-day snapshot of overall storage fullness, powering the
 * "storage usage over time" line chart. Deduped by `day`.
 */
export interface StorageSnapshot {
  /** Local calendar day, YYYY-MM-DD. */
  day: string
  usedSlots: number
  totalSlots: number
  totalGrams: number
}

/**
 * A reusable storage container or dry box (e.g. a Polymaker dry box) that a
 * spool can sit inside. Its empty weight is factored into balance math so the
 * carousel stays balanced around the real stored mass, not just the filament.
 */
export interface Container {
  id: string
  name: string
  /** Empty weight of the container/dry box in grams. */
  weightGrams: number
}

/** A single storage location in the carousel: shelf index + slot index. */
export interface StorageLocation {
  shelf: number
  slot: number
}

/**
 * What a scanned RFID/QR tag points at. A tag is bound to exactly one of:
 * - a spool (follows the physical spool as it moves around),
 * - a shelf in a storage unit (scanning it shows that shelf's contents),
 * - a printer slot / toolhead / AMS tray (a fixed spot on a machine).
 *
 * A whole single-shelf unit (a plain shelf or a library) is represented as its
 * shelf 0, so "bind to this unit" and "bind to a shelf" share one kind.
 */
export type TagTarget =
  | { kind: "spool"; spoolId: string }
  | { kind: "shelf"; nodeId: string; shelf: number }
  | { kind: "printerSlot"; printerId: string; slot: number }

export type TagBindingVia = "nfc" | "qr" | "manual"

/**
 * A binding from a stable tag id to what it represents. Stored on
 * `Settings.tagBindings` so it syncs across every device (the wall display sees
 * a phone's scan immediately). The `id` is the NFC hardware serial number, or
 * the `PAX:<uuid>` value encoded in a printable QR code.
 */
export interface TagBinding {
  id: string
  target: TagTarget
  /** When the binding was created (ms epoch). */
  boundAt: number
  /** How the tag was first written, for display in the tag manager. */
  via?: TagBindingVia
}

/**
 * A paired wireless RFID/NFC reader (ESP32, Raspberry Pi, or similar). The
 * `token` is a high-entropy shared secret the device is flashed with; the app
 * subscribes to it to receive scans. Bindings themselves live in `tagBindings`,
 * so a reader only ever reports a tag uid �� no per-reader data model beyond this.
 */
export interface RfidReader {
  id: string
  /** Friendly name shown in the UI, e.g. "Workbench reader". */
  name: string
  /** Pairing token / channel id the device posts with. Treat as a secret. */
  token: string
  /** What kind of device it is, for the setup instructions shown in the app. */
  kind: "esp32" | "pi" | "other"
  createdAt: number
}

/** Where a spool currently lives. */
export type SpoolPlacement =
  | { type: "storage"; shelf: number; slot: number }
  | { type: "printer"; printerId: string; slot: number }

export type PrinterKind = "single" | "ams" | "toolchanger"

/** Lifecycle of an external dispense/load request queued via the printer API. */
/**
 * "awaiting": part of a pick order from Orca that someone has to confirm in
 * PAX first; nothing moves and the dispense runner skips it until then.
 */
export type DispenseStatus = "awaiting" | "pending" | "running" | "done" | "error" | "canceled"

/**
 * A filament-dispense request submitted by an external printer UI through the
 * PAX printer API. It is written into the shared document as `pending`; an open
 * PAX screen then runs the normal guided pick and advances the status. The slot
 * is addressed exactly the way PAX models storage internally — node + shelf +
 * slot — so it is unambiguous across multiple paternosters.
 */
export interface DispenseRequest {
  id: string
  /** Which storage node (paternoster/shelf) holds the spool. */
  nodeId: string
  /** 0-based shelf index within the node. */
  shelf: number
  /** 0-based slot index within the shelf. */
  slot: number
  /** Spool id resolved when the request was accepted (audit/display only). */
  spoolId?: string | null
  /** Printer that asked for it, when known — for display in the queue. */
  printerId?: string | null
  /** Optional free-form note from the requester, e.g. "T0 reload". */
  note?: string
  status: DispenseStatus
  /** Epoch-ms timestamps. */
  createdAt: number
  updatedAt: number
  /** Human-readable reason, populated when `status` is "error". */
  error?: string
  /** How the request arrived, for display. Defaults to "api". */
  source?: "api" | "manual" | "orca"
  /** Requests sent together from Orca as one pick order share this id. */
  orderId?: string
  /** Printer slot (tool / AMS slot, 0-based) the spool is for; absent = to hand. */
  printerSlot?: number | null
}

/**
 * Orca Slicer link addon. The Orca plugin reaches PAX only from the home
 * network and only with `token`; removing the addon clears the token so an
 * installed plugin stops working at once.
 */
export interface OrcaAddon {
  installed: boolean
  /** Access key baked into the downloaded plugin. Empty when removed. */
  token: string
  /** Allow the plugin to queue carousel picks ("Pick these spools"). */
  allowPick: boolean
  /** LAN address of PAX written into the plugin, e.g. "http://192.168.1.20:3000". */
  baseUrl?: string
  /** PAX printer id -> the printer preset name used in Orca, when they differ. */
  printerNames?: Record<string, string>
}

/**
 * A single AMS unit attached to a printer. Units can differ in size (e.g. a
 * 4-slot AMS alongside a 1-slot AMS Lite / external spool) and carry a custom
 * name the user can rename freely.
 */
/**
 * Bambu AMS hardware generation. `ams` covers AMS / AMS 2 Pro / AMS Lite
 * (4 trays per unit); `ams3` is the H3C's AMS 3 (9 trays per unit); `ams3p`
 * is the P3C's AMS (7 trays per unit). On the H3C and P3C each tray feeds its
 * own tool, so a tool fed from an external spool is read into that slot.
 * `amsht` is the AMS HT (1 tray per unit); the printer reports it with an
 * AMS id of 128 and up, separately from the regular AMS units (0–3).
 */
export type AmsModel = "ams" | "ams3" | "ams3p" | "amsht"

export interface AmsUnit {
  id: string
  /** User-facing name, e.g. "AMS", "AMS Lite", "External". */
  name: string
  /** Hardware generation; decides the slot count. Absent on older saves. */
  model?: AmsModel
  /** Number of filament slots in this unit (>= 1). */
  slots: number
  /**
   * Dual-nozzle Bambu printers (H2D / H2C / X2D): this "unit" is the external
   * spool holder of the left or right nozzle, one slot. Not an AMS.
   */
  external?: "left" | "right"
  /**
   * Hidden by the user (e.g. an external holder that isn't used). It keeps its
   * slot so the other slots never shift, but is not shown, loaded or synced.
   */
  hidden?: boolean
}

/** Bambu printers with two nozzles on one head, each with its own external spool holder. */
export type BambuModel = "h2d" | "h2c" | "x2d"

export interface Printer {
  id: string
  name: string
  kind: PrinterKind
  /**
   * AMS printers: the connected AMS units, each with its own slot count and
   * custom name. When present this is the source of truth for slot layout; the
   * legacy `amsUnits`/`slotsPerAms` fields are kept in sync (derived) so older
   * call sites keep working. `migrate()` synthesises this for printers saved
   * before mixed AMS support existed.
   */
  ams?: AmsUnit[]
  /** AMS only: number of AMS units connected. Derived from `ams` when present. */
  amsUnits: number
  /** AMS only: spools per AMS unit (legacy uniform value; see `ams`). */
  slotsPerAms: number
  /** Toolchanger only: number of toolheads. */
  toolheads: number
  /** Loaded spool ids per printer slot index (null = empty). */
  loaded: (string | null)[]
  /**
   * Controller firmware. For Klipper printers with an IP we read live nozzle
   * temperatures from Moonraker (heater names `extruder`, `extruder1`, …).
   * Optional for backwards-compat and for non-toolchanger printers.
   */
  firmware?: PrinterFirmware
  /** Optional network link: the printer's IP address / hostname. */
  ip?: string
  /**
   * Moonraker HTTP port. Defaults to 7125 (standard Klipper/Mainsail). Only used
   * for Klipper printers linked over the network.
   */
  port?: number
  /**
   * Optional URL of the printer's own web UI (Mainsail / Fluidd / vendor UI) to
   * embed in PAX's Printers section. When omitted, PAX falls back to
   * `http://<ip>` so a plain IP is enough to get an embedded view.
   */
  webUrl?: string
  /** Optional Moonraker API key (X-Api-Key) when the instance requires one. */
  apiKey?: string
  /**
   * Bambu Lab only: printer serial number. Required (with `accessCode`) to read
   * AMS / RFID data over MQTT.
   */
  serial?: string
  /** Bambu Lab only: LAN access code shown on the printer screen. */
  accessCode?: string
  /**
   * Bambu Lab only: a dual-nozzle model (H2D / H2C / X2D). These get an
   * external spool holder slot per nozzle (in `ams`, marked `external`) next
   * to any AMS units. Absent = any other Bambu printer.
   */
  bambuModel?: BambuModel
  /** Bambu Lab only: connect over the local network ("lan") or cloud ("cloud"). */
  bambuMode?: "lan" | "cloud"
  /**
   * Bambu Lab only: LAN camera. The live view is always read locally (needs
   * "LAN Mode Liveview" on the printer, which keeps cloud + Bambu Handy working).
   * LAN printers reuse `ip` / `accessCode`; cloud printers set these instead.
   */
  cameraIp?: string
  cameraAccessCode?: string
  /**
   * Bambu Lab only: camera protocol. "rtsps" = X1 / H2 / H3 series (port 322,
   * needs ffmpeg on the server), "jpeg" = P1 / A1 series (port 6000).
   * "auto" (default) detects it by probing both ports.
   */
  bambuCamera?: "auto" | "rtsps" | "jpeg"
  /**
   * Bambu Lab cloud only: which Bambu account region the token belongs to.
   * "global" → api.bambulab.com / us.mqtt.bambulab.com,
   * "china"  → api.bambulab.cn  / cn.mqtt.bambulab.com.
   */
  bambuRegion?: "global" | "china"
  /**
   * Bambu Lab cloud only: the account access token obtained from signing in.
   * The user's password is never stored — only this token, used to connect to
   * the cloud MQTT broker. Synced like the LAN access code.
   */
  bambuToken?: string
  /** Bambu Lab cloud only: account user id, used as the MQTT username `u_<uid>`. */
  bambuUid?: string
  /** Bambu Lab cloud only: the signed-in account email, shown in the UI. */
  bambuAccountEmail?: string
  /**
   * Bambu Lab cloud only: refresh token used to silently mint a new access
   * token before the current one expires — so the printer stays linked without
   * re-entering the password. Never the password itself.
   */
  bambuRefreshToken?: string
  /** Bambu Lab cloud only: epoch-ms hint of when `bambuToken` stops working. */
  bambuTokenExpiresAt?: number
  /** Live connection state for the optional printer link. */
  link?: PrinterLinkStatus
}

/**
 * 3D-printer controller firmware families. Marlin/Klipper get generated preheat
 * commands; Klipper (Moonraker) and Bambu (MQTT) additionally support live reads
 * of temperature, filament usage, and — for Bambu — AMS tray / RFID data.
 */
export type PrinterFirmware = "marlin" | "klipper" | "bambu" | "prusalink"

export type PrinterLinkStatus = "offline" | "checking" | "online"

export type MachineStatus =
  | "idle"
  | "homing"
  | "moving"
  | "awaiting-move-confirm" // safety confirm before any motion
  | "awaiting-pick-confirm" // stopped at a shelf, waiting for "confirm pick"
  | "awaiting-store-confirm" // stopped at a shelf, waiting to place a spool
  | "stopped" // emergency-stopped: frozen in place until resumed or homed

export type RotationDirection = "up" | "down"

export interface Machine {
  /** Index of the shelf currently at the access window. */
  currentShelf: number
  /** Whether the machine knows its position. */
  homed: boolean
  status: MachineStatus
  /** Shelf the machine is travelling toward, if any. */
  targetShelf: number | null
  direction: RotationDirection | null
  /**
   * Shelf the current move STARTED from. Used to compute how far along a
   * multi-shelf rotation we are so the soft start/stop ramp can ease the speed
   * in at the beginning and out at the end. Null when idle.
   */
  moveFrom?: number | null
  /**
   * Shelf-index step (+1 / -1) the current move must travel, decided by the app
   * and sent with the goto so the carousel cannot pick its own way round:
   * one-way rotation for Go to shelf and queue moves, the pressed arrow for a
   * manual one-shelf move.
   */
  moveStep?: 1 | -1 | null
  /**
   * When emergency-stopped, the status the machine was in at the moment of the
   * stop, so "Continue task" can pick up exactly where it left off. Undefined
   * whenever `status` is not "stopped".
   */
  resumeStatus?: MachineStatus | null
  /**
   * Live level of the physical shelf proximity sensor, as last reported by the
   * Pi agent over the wire (the `sensor` event). `true` = a shelf's metal flag
   * is in the sensor window, `false` = nothing detected, `null`/undefined =
   * unknown (no hardware link, or a simulated node). The carousel indicator
   * shows this real reading when known and falls back to an inferred state
   * otherwise.
   */
  sensor?: boolean | null
  /**
   * Set when the Pi agent reported a fault (e.g. a shelf passed without the
   * sensor confirming it, or a pulse timeout) and the carousel stopped as a
   * safety measure. While set, the position is UNKNOWN and the machine must not
   * move by itself: the app shows a blocking "position lost" dialog and waits
   * for the operator to explicitly home or dismiss. Cleared when homing starts.
   * `acknowledged` = the operator dismissed the dialog without homing; the
   * warning then stays in the sidebar until they home. Runtime-only — never
   * persisted or synced (a fault on one device's link is not a command to
   * peers).
   */
  fault?: MachineFault | null
  /**
   * Set when a REAL carousel needs its first homing sweep (never homed and its
   * Pi just came online) and the app is waiting for the operator to say go.
   * Homing spins the carousel — possibly a full revolution — so it must never
   * start by surprise on a unit that was just wired up. The app shows a
   * blocking dialog; "Home now" starts the sweep, "Not now" leaves the unit
   * parked un-homed with a sidebar reminder. Runtime-only, never persisted.
   * `acknowledged` = dismissed with "Not now".
   */
  homingRequest?: { at: number; acknowledged: boolean } | null
}

/** A safety stop reported by the Pi agent. See {@link Machine.fault}. */
export interface MachineFault {
  /** The agent's own message, e.g. "Shelf pulse timeout (8.0s)". */
  message: string
  /** Epoch-ms when the fault arrived. */
  at: number
  /** Operator dismissed the blocking dialog without homing. */
  acknowledged: boolean
}

/**
 * A job in the active queue. `mode` describes the whole operation:
 * - "pick": move spools from storage onto a printer
 * - "store": move spools from a printer into storage
 * - "place": place brand new spools into storage
 * - "rebalance": relocate spools inside one paternoster to even out its load.
 *   Items come in take/put pairs (see `QueueItem.rebalanceStep`) so the operator
 *   handles exactly one spool at a time: pick it, then place it, then the next.
 */
export type QueueMode = "pick" | "store" | "place" | "rebalance"

export interface QueueItem {
  /**
   * Id of the occupant being moved. For a filament job this is a spool id; for a
   * hardware job (`occupantKind: "part"`) it is a {@link HardwarePart} id. The
   * field name is kept for backwards-compat with the existing motion engine.
   */
  spoolId: string
  /**
   * What kind of occupant `spoolId` refers to. Absent/`"spool"` = a filament
   * spool (default, so every existing job keeps working); `"part"` = a hardware
   * part box. The store/confirm steps branch on this to write the right slot and
   * skip filament-only fields (grams edits, history logging).
   */
  occupantKind?: OccupantKind
  /** Storage node (paternoster unit) this item belongs to. */
  nodeId: string
  /** Storage destination/source. */
  shelf: number
  slot: number
  /** Printer destination/source (pick & store). */
  printerId?: string
  printerSlot?: number
  /** Pick stops headed for a filament dryer: the spool goes into this dryer chamber once picked. */
  dryerId?: string
  dryerChamberId?: string
  /** Take-out stop where the user chose "take out and delete": the spool record is removed once it's out. */
  deleteAfter?: boolean
  /**
   * Hardware pick stops started from a picking list: the row this stop fulfils,
   * so the confirmed take count is recorded back onto the list.
   */
  pickListRef?: { listId: string; lineId: string }
  /**
   * Source storage slot to clear on confirm. Set only for a "move" (relocating a
   * stored spool to another unit): the store item both empties `from` and fills
   * the destination slot, so the spool is never duplicated or lost.
   */
  from?: { nodeId: string; shelf: number; slot: number }
  /** Remaining-weight override (grams) captured while assembling a store/place. */
  grams?: number
  /**
   * Hardware count change applied at the moment the carousel reaches this slot
   * (only set for `occupantKind: "part"` jobs). `"add"` grows the box (store
   * more), `"take"` removes pieces (take out); a take that empties the box also
   * frees the slot and deletes the part. Absent for a plain new-box placement,
   * whose count is already set on the part when it is created.
   */
  partOp?: { kind: "add" | "take"; count: number }
  /**
   * Slots the operator has already turned down for this item at the placing
   * prompt ("too tight, find another"). Every re-pick excludes all of them, so
   * the system never offers the same slot twice for the same spool.
   */
  rejectedSlots?: { nodeId: string; shelf: number; slot: number }[]
  /**
   * Rebalance jobs only. "take" = stop at the spool's current slot and have the
   * operator lift it out. "put" = stop at the new slot; confirming moves the
   * spool from `from` to this slot in one step, and cancelling sends it to
   * "In my hand", since the operator is holding it.
   */
  rebalanceStep?: "take" | "put"
  /** Rebalance jobs only: this spool leaves its slot so a heavier one can take it in the next move. */
  makesRoom?: boolean
  done: boolean
}

export interface ActiveJob {
  mode: QueueMode
  items: QueueItem[]
  /** Index of the item currently being serviced. */
  currentIndex: number
  /**
   * Twin carousels: index of the item the current unit's twin sibling is
   * servicing at the same time. Each side is confirmed independently.
   */
  twinIndex?: number
}

/** One spool in a {@link FilamentJob}. */
export type FilamentJobItem = Omit<QueueItem, "done" | "occupantKind" | "pickListRef"> & {
  /** Created for this job and not in storage yet. */
  isNew?: boolean
  fromOrder?: boolean
}

/**
 * A filament queue saved under Jobs: assembled on one device, started from any.
 * It stays here while it runs, so a run that is stopped halfway keeps the rest.
 */
export interface FilamentJob {
  id: string
  createdAt: number
  /** Taken out first… */
  outItems: FilamentJobItem[]
  /** …then placed in. */
  inItems: FilamentJobItem[]
  /** Set while it runs, with the browser tab that runs it. */
  startedAt?: number
  startedBy?: string
}

export interface Settings {
  systemName: string
  /** Ask the user to confirm before every carousel movement (filament units). */
  confirmBeforeMove: boolean
  /**
   * Same safety gate, but for hardware units. Kept separate so each area toggles
   * independently. Optional for backwards-compat with saves made before the
   * hardware area existed; falls back to `confirmBeforeMove` when absent.
   */
  confirmBeforeMoveHardware?: boolean
  /**
   * Force every carousel move to turn the same way. "home" = the direction the
   * homing sweep runs, "reverse" = the opposite. Homing itself never changes.
   * Absent/"off" = take the shortest way round.
   */
  oneWayRotation?: "off" | "home" | "reverse"
  /**
   * Which area opens when the app loads or refreshes. Shared by the filament and
   * hardware Settings tabs. Only read on startup, so changing it never moves the
   * user mid-session. Optional for older saves; defaults to "filament".
   */
  startArea?: "filament" | "hardware"
  /** Weight (g) last given to an empty spool, by lower-case brand. */
  emptySpoolWeights?: Record<string, number>
  /**
   * Carousel balance warning (filament paternosters). When enabled, a shelf whose
   * weight differs from the unit's average shelf weight by more than
   * `thresholdGrams` is flagged red in the Shelf Overview, and a Rebalance button
   * offers a guided one-spool-at-a-time relocation queue.
   */
  balanceWarning?: { enabled: boolean; thresholdGrams: number }
  /**
   * Filament carousel layout. "horizontal" (default) = paternoster, shelves move
   * up/down. "vertical" = rotating carousel, sections move CW/CCW and are drawn
   * as side-by-side columns. Optional for older saves.
   */
  carouselOrientation?: "horizontal" | "vertical"
  /**
   * USB webcam on the Pi (served by pi-agent/camera/pax_camera.py). `enabled`
   * shows the live view in the Home sidebar; `popupOnMove` opens it by itself
   * while a carousel is moving. `host` overrides the address (defaults to the
   * shown carousel's Pi). Optional for older saves (= off).
   */
  camera?: { enabled: boolean; popupOnMove: boolean; port: number; host?: string }
  /**
   * Optional features the user installs from Settings → Addons. Nothing here is
   * on by default. `prusaFilament` = show what PrusaLink printers report as
   * loaded per tool next to what this app has loaded.
   */
  addons?: { prusaFilament?: boolean; orca?: OrcaAddon }
  /** Full spool weight assumption (g) used for new spools. */
  defaultSpoolWeight: number
  /** User-saved material/type names (in addition to the built-in list). */
  customMaterials: string[]
  /** User-saved brand names (in addition to the built-in list). */
  customBrands: string[]
  /**
   * Per-material nozzle temp / density the user saved with "Set as default".
   * Only user-added materials get entries; built-ins keep their presets.
   */
  materialDefaults?: Record<string, { nozzleTemp?: number; density?: number }>
  /**
   * Storage containers / dry boxes the user has set up. A spool can reference
   * one by id (`Spool.containerId`); its weight is added to the spool's weight
   * during balance calculations. Optional for backwards-compat with old saves.
   */
  containers?: Container[]
  /**
   * Default filament diameter (mm) for new spools. Defaults to 1.75 when absent.
   * Affects the length→mass conversion used for live weight tracking.
   */
  defaultDiameter?: number
  /** Saved filament profiles the user can quickly apply. */
  filamentProfiles?: FilamentProfile[]
  /** Filament dryers spools can be sent to (Filament Drying tab). */
  dryers?: Dryer[]
  /** Scanned-barcode → saved-profile mappings, so a scan can prefill a spool. */
  barcodes?: { code: string; profileId: string }[]
  /**
   * RFID/QR tag bindings: each maps a stable tag id to the spool, shelf, or
   * printer slot it represents. Synced across devices so a scan on a phone is
   * reflected everywhere. Optional for backwards-compat with old saves.
   */
  tagBindings?: TagBinding[]
  /**
   * Paired wireless RFID/NFC readers (ESP32 / Raspberry Pi). Each holds a
   * pairing token the physical device is flashed with; the app listens on that
   * token so any browser — including iPhones, which can't read NFC on the web —
   * can receive scans from the hardware reader.
   */
  readers?: RfidReader[]
  /** Incoming filament orders / carts waiting to be received into storage. */
  orders?: FilamentOrder[]
  /** Saved shops (name + URL) shown as quick-launch buttons in the Orders tab. */
  stores?: OrderStore[]
  /**
   * User-saved custom colors (name + hex) that appear as reusable swatches in
   * the spool editor, alongside the built-in presets. Optional for
   * backwards-compat with old saves.
   */
  customColors?: { name: string; hex: string }[]
  /**
   * Whether the "Total filament used" card is shown on the Home storage views
   * (paternoster / shelf / library). When false it lives only under the
   * Filament Drying/History tabs. Chosen during first-time setup and editable
   * here. Defaults to true when absent.
   */
  showUsageCardOnHome?: boolean
  /**
   * Which tracking area the app is currently showing. Persisted so the choice
   * survives reloads. Defaults to "filament" when absent.
   */
  activeArea?: SystemKind
  /** Saved hardware categories the user can pick when adding a part. */
  hardwareCategories?: HardwareCategory[]
  /** Saved hardware color presets (name + hex) for the part color picker. */
  hardwareColorPresets?: { name: string; hex: string }[]
  /** Saved shops (name + URL) shown as quick-launch buttons in Hardware Orders. */
  hardwareStores?: OrderStore[]
}

export interface StorageConfig {
  shelves: number
  /** Uniform slots-per-shelf. Used when `slotCounts` is absent. */
  slotsPerShelf: number
  /**
   * Optional per-shelf slot counts (jagged storage). When present its length
   * equals `shelves` and it overrides `slotsPerShelf` on a per-shelf basis, so
   * shelves of different sizes can live in one unit.
   */
  slotCounts?: number[]
}

/**
 * What kind of physical storage a node represents:
 * - "paternoster": an automated vertical carousel driven by a controller.
 * - "shelf": a plain manual shelving unit with no hardware/automation — the
 *   user retrieves spools by hand; the app just tracks what's where.
 * - "library": an unbounded, manual inventory of spools with no fixed grid.
 *   Spools accumulate in a single auto-growing row and are surfaced through a
 *   filterable/sortable list rather than physical shelf/slot positions. Used to
 *   catalog what filament the user owns; has no hardware/automation.
 */
export type NodeType = "paternoster" | "shelf" | "library"

/** Per-shelf metadata (name + physical area). Index-aligned to the shelves. */
export interface ShelfMeta {
  /** Custom shelf name. Falls back to "Shelf N" when empty. */
  name?: string
  /** Physical area / location of this shelf (e.g. "Garage", "Office"). */
  area?: string
}

/** How a networked node participates in the linked system. */
export type NodeRole = "master" | "slave"

/**
 * How a node's carousel is actually driven:
 * - "simulated": motion is faked with in-app timers (default; good for demos).
 * - "hardware": the app connects to a real Raspberry Pi agent over WebSocket
 *   and the agent drives the GPIO (motor + sensors); the app only reflects the
 *   position the Pi reports.
 */
export type NodeDriver = "simulated" | "hardware"

/**
 * A single paternoster storage unit, typically one Raspberry Pi / controller.
 * Multiple nodes can be linked together (one master, the rest slaves) so
 * several paternosters act as one combined storage pool.
 */
export interface StorageNode {
  id: string
  name: string
  /**
   * Which tracking area this unit belongs to. "filament" stores spools;
   * "hardware" stores {@link HardwarePart} boxes (bolts, nuts, …). The two areas
   * never mix in the UI — every node list is filtered by the active area's
   * system. Optional for backwards-compat with older saves (treated as
   * "filament", so existing paternosters stay in the filament area).
   */
  system?: SystemKind
  /**
   * The kind of storage this node is. Paternoster nodes are driven by a
   * controller; shelf nodes are plain manual shelving with no hardware.
   * Optional for backwards-compat with older saves (treated as "paternoster").
   */
  type?: NodeType
  /** Physical area / location label for the whole unit (e.g. "Garage"). */
  area?: string
  /** Per-shelf metadata (custom names + areas), index-aligned to shelves. */
  shelfMeta?: ShelfMeta[]
  /**
   * Carousel layout for a filament paternoster: "horizontal" (shelves move
   * up/down) or "vertical" (sections rotate CW/CCW). Absent on older saves.
   */
  orientation?: "horizontal" | "vertical"
  /** IP address / hostname of the controller (RPi, microcontroller, …). */
  ip: string
  role: NodeRole
  /**
   * Pairing state for a real slave unit linked by a PAIRING CODE instead of an
   * IP address. A slave never has a fixed, known address (DHCP), so it connects
   * OUT to the master and presents this code ("phone-home"); the master then
   * binds that physical unit to this record. No IP is ever typed by hand.
   *
   * - "unpaired": created as a real slave, waiting to be linked.
   * - "pairing":  a code has been issued and we're waiting for the slave to check in.
   * - "paired":   a slave has claimed the code and is linked.
   *
   * Absent on manual units (shelf/library) and on legacy nodes configured the
   * old IP way, which keep using {@link link}.
   */
  pairStatus?: "unpaired" | "pairing" | "paired"
  /** Short human code shown while waiting for the slave to check in (pairing). */
  pairingCode?: string
  /** Stable id the paired slave reports once linked (mock: generated locally). */
  deviceId?: string
  /** Whether this node is simulated or backed by a real Pi agent. */
  driver: NodeDriver
  /** WebSocket port the Pi agent listens on (hardware driver). Default 8765. */
  port: number
  /**
   * Link state. For simulated nodes this stays "online". For hardware nodes it
   * reflects the live WebSocket connection to the Pi agent.
   */
  link: PrinterLinkStatus
  /**
   * Human-readable reason the link is offline (e.g. "Connection refused …"),
   * reported by the server-side relay. Ephemeral and never persisted — it
   * describes this session's connection attempt, not saved configuration.
   */
  linkError?: string
  /**
   * Ephemeral, per-session counter bumped by a manual "Reconnect" action to
   * force the live WebSocket to close and reopen without changing ip/port. Not
   * persisted (stripped in toPersisted) so it never syncs between devices.
   */
  connSeq?: number
  /**
   * True when the connected agent reported it is faking motion rather than
   * driving GPIO (`--simulate`, or gpiozero failed to initialise). Such an agent
   * connects and reports flawless motion while the motor never turns, so this
   * must be shown prominently. Ephemeral: it describes the live agent, so it is
   * stripped from the persisted document like `link`.
   */
  agentSimulated?: boolean
  /** Agent-reported cause of simulation, e.g. the gpiozero pin-factory error. */
  agentSimReason?: string
  /**
   * Live Wi-Fi / hotspot picture of this node's Pi (`net.status` frames from
   * paxnet). Runtime-only, never persisted or synced: it describes the radio
   * of the Pi THIS device's relay is talking to right now.
   */
  net?: NetStatusEvent | null
  /** Master only: slaves that have registered with it (`net.slaves`). */
  netSlaves?: NetSlave[]
  /**
   * Most recent `net.result` for this node, for the network panel to show
   * "Connected to X" / "Wrong password" / "Pushed to 2 slaves". Runtime-only.
   */
  netResult?: NetResultEvent | null
  /**
   * Soft START ramp intensity, 0–100%. 0 = no easing; higher values ease the
   * carousel in at the start of a rotation. It deliberately does NOT soften the
   * stop: arrival cuts power the instant the shelf sensor triggers, because any
   * ramp there keeps driving past the flag that was just detected.
   */
  rampPct?: number
  /**
   * PWM duty for moves, 0.05–1 (5–100%). This IS the carousel speed and is sent
   * to the motor as-is.
   *
   * There is deliberately no seconds-per-shelf setting any more. Position is
   * established by homing plus shelf-sensor counting, never from elapsed time,
   * so a second control expressing "speed" as a duration only fought this one.
   */
  pwmDuty?: number
  /**
   * PWM duty for HOMING, 0.05–1 (5–100%). Undefined = track the move duty
   * (`homingDutyFor` derives a gentler fraction of it).
   *
   * Separate from `pwmDuty` because the two searches are not the same problem.
   * A move counts shelf flags it already knows the spacing of; homing hunts for
   * a single index flag from an unknown start, so it is the move most likely to
   * coast past its target — and the one whose overshoot is worst, since every
   * later position is measured from it.
   */
  homingDuty?: number
  /**
   * PWM duty for the slow APPROACH onto the target shelf, 0.05–1 (5–100%).
   * Undefined = the default crawl (`approachDutyFor` falls back to 0.25).
   *
   * This is the "slow speed" the carousel eases down to just before the final
   * shelf so the target flag is caught gently instead of overshot. Separate from
   * `pwmDuty` (the cruise speed between shelves): a heavy carousel needs a brisk
   * cruise but a very slow arrival, and one control cannot serve both.
   */
  approachDuty?: number
  /**
   * Weight compensation: kilograms of carousel load per +1% of motor speed.
   * 0.5–10 kg; undefined = off.
   *
   * A loaded carousel turns slower at the same PWM duty because the motor has
   * more mass to drag. This setting adds a boost on top of Motor PWM, Homing PWM
   * and Approach speed proportional to the weight currently in the carousel
   * (`loadBoostPctFor`): every `loadCompKg` of load adds `loadCompPct` percent,
   * so at 3 kg per 2%, 9 kg of spools adds +6% to each. The boost follows the
   * live load in both directions, so removing spools lowers it again. The
   * sliders keep showing the operator's base values; the boosted duties are
   * what actually go to the Pi.
   */
  loadCompKg?: number
  /**
   * Weight compensation, boost per step in percent (1–10). Defaults to 1 when
   * unset so nodes saved before this field existed keep their "+1% per step".
   */
  loadCompPct?: number
  /**
   * How the carousel is driven on the Pi. "dc" (default, and what every node
   * saved before this field existed runs) is one brushed motor on a BTS7960
   * bridge; "servo" is two iSV57T integrated servos (one per chain) on
   * PUL/DIR. The agent persists the choice and
   * initialises the matching backend; the jog panel switches its unit
   * (milliseconds vs. pulses) and the servo alarm lamps appear only for servos.
   */
  motorMode?: MotorMode
  /** Servo only: command pulses per motor revolution (DIP S1–S3 / Pr0.08). */
  servoPulsesPerRev?: number
  /** Servo only: pulse rate at 100 % speed, pulses/s. */
  servoMaxPps?: number
  /**
   * Servo only: motor revolutions per one revolution of the chain sprocket
   * (a 1:50 gearbox = 50). Display only — turns pulse rates into sprocket rpm
   * and jog steps into sprocket degrees. The agent moves until the shelf
   * sensor triggers, so it never needs the ratio.
   */
  servoGearRatio?: number
  /** Servo only: how many pulses one micro-jog tap sends. */
  servoJogPulses?: number
  /** DC only: how many milliseconds one jog tap runs the motor. */
  dcJogMs?: number
  /** Servo only: invert motor B's direction (servos mounted facing each other). */
  servoMirrorB?: boolean
  /**
   * Servo + HARDWARE carousels only: the carousel is driven by a single servo
   * on channel A. Motor B's pulses and alarm are ignored and the jog panel
   * offers one motor. Never applied to filament units (`servoSingleMotorFor`).
   */
  servoSingleMotor?: boolean
  /**
   * HARDWARE units only: this carousel is one half of a twin pair sharing a
   * single Pi. "left" = motor A + the standard sensors, "right" = motor B + the
   * second sensor pair. Its sibling is the other unit with the same ip:port.
   */
  twinSide?: "left" | "right"
  /** Twin units only: run this carousel's one motor the other way round. */
  twinReverse?: boolean
  /**
   * Servo only: ignore the drives' ALM inputs. The pins have a pull-up, so an
   * unwired ALM+/ALM− reads as a permanent alarm and blocks every move.
   */
  servoIgnoreAlarm?: boolean
  /**
   * Servo only: who generates the PUL/DIR trains. "gpio" = the Pi header
   * (iSV57T wiring). "esp32" = an ESP32 running pi-agent/esp32-servo, which
   * also reads both sensors, talking to the Pi over a serial link (A6-RS
   * wiring). Default gpio.
   */
  servoDriver?: ServoDriver
  /**
   * Servo only: which drive is on the PUL/DIR lines — integrated servo
   * (iSV57T), AC servo (A6-RS) or closed-loop stepper (CL86Y). Decides the
   * enable/alarm polarity the controller uses and the wording in Settings.
   * Default: "integrated-servo" on Pi GPIO, "ac-servo" on the ESP32.
   */
  pulseDrive?: PulseDrive
  /** Servo only: override the profile's enable polarity (true = GPIO LOW engages). */
  pulseEnableActiveLow?: boolean
  /** Servo only: override the profile's alarm polarity (true = pin LOW is a fault). */
  pulseAlarmActiveLow?: boolean
  /** ESP32 controller: "usb" = USB cable (/dev/ttyUSB0), "uart" = GPIO14/15 (/dev/serial0). */
  esp32Link?: Esp32Link
  /** ESP32 controller: explicit serial device; empty = auto by link type. */
  esp32Port?: string
  /** ESP32 controller: link baud (must match the firmware build, default 460800). */
  esp32Baud?: number
  /**
   * Servo only: idle seconds before the agent releases the servos so the
   * carousel can be moved by hand. 0 = hold always (until the supply is off).
   */
  servoHoldTimeoutS?: number
  /**
   * Safe move time: seconds after a move or homing run starts during which the
   * shelf and home sensors are ignored. 0 = off.
   */
  sensorArmS?: number
  /**
   * Homing time: seconds a homing run may hunt for the index flag before the
   * agent gives up and faults. Unset = the drive default (30 s on DC, 60 s on
   * servo, which turns through a gearbox and is slower between flags).
   */
  homeTimeoutS?: number
  /**
   * Shelf timeout: seconds a move may run without the shelf sensor counting
   * a flag before the agent stops with "Jam? No shelf pulse". Unset = the
   * drive default (8 s on DC, 16 s on servo). Safe move time is added on top
   * of this, never subtracted from it.
   */
  shelfTimeoutS?: number
  /**
   * How `goto` finds a shelf: "sensor" counts shelf-flag edges (default, and
   * the only option on DC); "pulses" (servo) drives a calibrated distance from
   * the home datum and re-syncs on every index pass.
   */
  positionMode?: PositionMode
  /**
   * The app's copy of the servo pulse calibration: pulses per carousel turn and
   * the index window width. Written from the agent's `calibration` frame and
   * re-sent in `config` so a re-installed agent gets it back.
   */
  servoCarouselPulses?: number
  servoIndexWindowPulses?: number
  /**
   * Pulse positioning: re-zero the odometer every time the home flag passes
   * during a move (default true). Off = only Home / Calibrate set zero.
   */
  servoHomeResync?: boolean
  /** Epoch ms of the calibration above. */
  servoCalibratedAt?: number
  /**
   * Live drive status (`servo` frames: backend mode, alarm lines, agent-side
   * tuning). Runtime only, never persisted — like `net`, it describes the
   * agent THIS device's relay is talking to.
   */
  servo?: ServoEvent | null
  /** Last `calibration` frame from the agent (message, flags seen, last drift). Runtime only. */
  calibration?: CalibrationEvent | null
  /** True from pressing Calibrate until the agent answers. Runtime only. */
  calibrating?: boolean
  storage: StorageConfig
  /** shelf -> slot -> spoolId | null */
  slots: (string | null)[][]
  machine: Machine
}

/**
 * A single filament-history event. Every load, unload, placement, move,
 * removal, and dry-reminder change is logged here. Identity fields (material,
 * brand, color, colorName) are SNAPSHOTTED at log time so the entry stays
 * readable even after the spool is edited or deleted.
 */
export type HistoryEventKind =
  | "load" // spool loaded onto a printer
  | "unload" // spool removed from a printer
  | "placed" // spool placed into a storage location (place / move / store)
  | "removed" // spool deleted from the system
  | "dry-set" // a dry reminder was created
  | "dry-reset" // a dry reminder countdown was restarted
  | "dry-cleared" // a dry reminder was deleted

export interface HistoryEvent {
  id: string
  /** When it happened (ms epoch). */
  at: number
  kind: HistoryEventKind
  spoolId: string
  /** Snapshot of the spool identity at the time of the event. */
  material: string
  brand: string
  color: string
  colorName: string
  /** Printer context (load / unload). */
  printerId?: string
  printerName?: string
  /** Slot label on the printer, e.g. "T1" or "1-2". */
  slotLabel?: string
  /** Storage context (placed). */
  nodeId?: string
  nodeName?: string
  /** Human location within the unit, e.g. "Shelf 2 · Slot 3" or "Library". */
  locationLabel?: string
  /** Days configured (dry-set / dry-reset). */
  days?: number
}

/**
 * A saved filament-usage tally, archived whenever the running total is reset.
 * Resetting the counter never loses data — the finished tally is preserved here
 * (shown under History) so the lifetime record is complete.
 */
export interface FilamentUsageArchive {
  id: string
  /** Grams consumed during this tally. */
  grams: number
  /** When the tally started (ms epoch). */
  from: number
  /** When it was reset/archived (ms epoch). */
  to: number
}

/**
 * Lifetime filament-consumption tracking. Every gram the printers extrude is
 * added to `currentG`; the user can reset it (which archives the current tally)
 * without losing the historical totals.
 */
export interface FilamentUsage {
  /** Grams consumed since the current tally began (resettable). */
  currentG: number
  /** When the current tally started (ms epoch). */
  since: number
  /** Previous tallies, preserved on reset — the lifetime record. */
  archived: FilamentUsageArchive[]
}

// ---------------------------------------------------------------------------
// Hardware tracking (parallel area to filament)
// ---------------------------------------------------------------------------

/** Which tracking area something belongs to. */
export type SystemKind = "filament" | "hardware"

/**
 * The top-level dashboard area. Extends the two storage systems with a
 * self-contained "printers" area (3D-printer management + embedded UIs). Kept
 * separate from `SystemKind` so node/storage logic — which only knows filament
 * vs hardware — stays exhaustive and unaffected.
 */
export type TopArea = SystemKind | "printers"

/** What a storage slot / queue item holds. */
export type OccupantKind = "spool" | "part"

/**
 * A batch of identical hardware pieces stored in a single carousel slot — e.g.
 * "25× M5×40 bolts". The slot's balance weight is `count * perPieceWeightGrams`,
 * so the shared paternoster balance engine places a box exactly as it would a
 * spool of that total mass. One part type occupies one slot; "store more" grows
 * `count`, taking all of it out frees the slot.
 */
export interface HardwarePart {
  id: string
  /** Display name, e.g. "M5×40 socket screw". */
  name: string
  /** Category name (matches a saved {@link HardwareCategory}); free-form. */
  category: string
  /** How many pieces are in this box right now. */
  count: number
  /** Weight of a single piece in grams (used for carousel balance). */
  perPieceWeightGrams: number
  /** Free-text search tags (e.g. "steel", "M5", "hex"). */
  tags: string[]
  /** Hex color the slot/box is rendered in. */
  color: string
  /** Human-readable color name, e.g. "Steel Blue". */
  colorName: string
  /**
   * Low-stock threshold. When `count <= lowStockThreshold` a notice surfaces on
   * the Hardware nav + list. `null`/absent = never notify for this part.
   */
  lowStockThreshold?: number | null
  /**
   * Optional photo of the part (a data URL or remote URL). Shown in the Home
   * carousel tote and the "All Hardware" list so a part is recognizable at a
   * glance. Absent/null falls back to the colored tote graphic.
   */
  imageUrl?: string | null
  /**
   * When true the slot this box sits in is reserved for this part: taking the
   * last piece out leaves the (now empty) box in place instead of freeing the
   * slot, and new stock of the same part is routed back into it first. Shown
   * and released from the "Locked slots" tab.
   */
  lockedSlot?: boolean
  createdAt: number
}

/** A saved hardware category the user can pick/create when adding parts. */
export interface HardwareCategory {
  id: string
  name: string
}

/** A single line item in an incoming hardware order / cart. */
export interface HardwareOrderItem {
  id: string
  name: string
  category: string
  /** How many pieces of this item are on order. */
  quantity: number
}

/** A named incoming hardware order / shopping cart. */
export interface HardwareOrder {
  id: string
  name: string
  createdAt: number
  items: HardwareOrderItem[]
  /** Optional link to a saved store this order was/should be placed with. */
  storeId?: string
}

/** One row of a hardware picking list. */
export interface PickListLine {
  id: string
  /** The stored part to pick. The box may be gone if the part was removed. */
  partId: string
  /** Snapshot of the part name so the row still reads well if the part is deleted. */
  name: string
  /** How many pieces the list asks for. */
  requested: number
  /** How many have been taken out against this row so far (may exceed requested). */
  picked: number
}

/**
 * A named hardware picking list. The user assembles it from the parts search,
 * ticks the rows to pick, and runs one carousel job; each stop records what
 * was actually taken so the list always shows picked vs. remaining.
 */
export interface PickList {
  id: string
  name: string
  lines: PickListLine[]
  createdAt: number
  updatedAt: number
  /**
   * Set once every row is fully picked and the user has chosen to keep the list
   * (instead of deleting it) in the completion prompt, so we don't ask again.
   */
  keptAfterDone?: boolean
  /** True right after the final piece is picked until the user answers keep/remove. */
  donePromptPending?: boolean
}

export interface AppState {
  /** Whether first-run setup has been completed. */
  configured: boolean
  settings: Settings
  /** spoolId -> Spool */
  spools: Record<string, Spool>
  /** partId -> HardwarePart (hardware-area occupants) */
  parts: Record<string, HardwarePart>
  /** Linked storage units. Always has at least one (the master). */
  nodes: StorageNode[]
  /** Which node the storage UI is currently focused on. */
  activeNodeId: string
  printers: Printer[]
  activePrinterId: string | null
  /**
   * Filament-dispense requests queued by external printer UIs (via the printer
   * API). Shared + synced so any open PAX screen can pick one up and run the
   * guided pick. Newest last; capped in the reducer.
   */
  dispenseRequests: DispenseRequest[]
  /**
   * Optional shared token that printer-facing API calls must present in the
   * `x-pax-token` header. When empty/undefined the endpoints are open on the
   * LAN. Shared + synced so every device agrees on the same token.
   */
  apiToken?: string
  job: ActiveJob | null
  /**
   * Jobs waiting to run after the current `job` finishes. Lets the user assemble
   * a take-out queue and a place-in queue together; they execute one WHOLE job
   * at a time (take-out first, then place-in) with no interleaving. Ephemeral,
   * like `job` — never persisted.
   */
  pendingJobs: ActiveJob[]
  /** Filament usage/movement log, newest first, capped in the reducer. */
  history: HistoryEvent[]
  /** Lifetime + resettable filament-consumption tracking. */
  usage: FilamentUsage
  /** Per-day, per-printer/material/color consumption for the Statistik charts. */
  consumptionLog: ConsumptionBucket[]
  /** Once-per-day storage fullness snapshots for the storage-over-time chart. */
  storageSnapshots: StorageSnapshot[]
  /** Incoming hardware orders / carts waiting to be received into storage. */
  hardwareOrders: HardwareOrder[]
  /**
   * Hardware parts the operator has queued to take out, as part ids. The user
   * assembles this list first, then presses "Ready to take out" to run one pick
   * job that visits each part in turn — the take quantity for each is entered at
   * the stop, not here. Ephemeral runtime state, never persisted.
   */
  hwPickQueue: string[]
  /** Saved hardware picking lists (shared + synced). */
  hwPickLists: PickList[]
  /** Filament queues saved to run later from any device (shared + synced), by id. */
  filamentJobs: Record<string, FilamentJob>
}

/**
 * The durable, shared subset of the system that is stored in the database and
 * synced across every device. Ephemeral runtime state (the in-flight `job`,
 * live carousel motion, live network `link` status) is intentionally excluded
 * so devices agree on the setup + inventory without fighting over live motion.
 */
export interface PersistedState {
  configured: boolean
  settings: Settings
  spools: Record<string, Spool>
  /** partId -> HardwarePart (hardware-area occupants; shared + synced). */
  parts: Record<string, HardwarePart>
  /** Incoming hardware orders / carts (shared + synced). */
  hardwareOrders: HardwareOrder[]
  /** Hardware picking lists (shared + synced). */
  hwPickLists?: PickList[]
  /** Filament queues saved to run later from any device (shared + synced), by id. */
  filamentJobs?: Record<string, FilamentJob>
  nodes: StorageNode[]
  activeNodeId: string
  printers: Printer[]
  activePrinterId: string | null
  /** Queued external dispense requests (shared + synced). */
  dispenseRequests: DispenseRequest[]
  /** Optional shared API token for printer-facing endpoints (shared + synced). */
  apiToken?: string
  /** Filament usage/movement log (shared + synced across devices). */
  history: HistoryEvent[]
  /** Lifetime + resettable filament-consumption tracking (shared + synced). */
  usage: FilamentUsage
  /** Per-day consumption buckets for statistics (shared + synced). */
  consumptionLog: ConsumptionBucket[]
  /** Daily storage snapshots for statistics (shared + synced). */
  storageSnapshots: StorageSnapshot[]
}

/**
 * Filament dryer layouts:
 * - `single`: holds one spool.
 * - `shared`: one chamber holding several spools in no particular spot.
 * - `chambers`: separate chambers, each with its own capacity.
 */
export type DryerKind = "single" | "shared" | "chambers"

/** A drying timer. Active while `startedAt + durationMin` is in the future. */
export interface DryerTimer {
  startedAt: number
  durationMin: number
}

export interface DryerChamber {
  id: string
  capacity: number
  spoolIds: string[]
  timer?: DryerTimer
}

export interface Dryer {
  id: string
  name: string
  kind: DryerKind
  /** `single` and `shared` dryers always have exactly one chamber. */
  chambers: DryerChamber[]
  /** Spools picked for this dryer that the operator hasn't put inside yet. */
  awaitingLoad?: string[]
  createdAt: number
}
