"use client"

import { useEffect, useState } from "react"
import { Eye, EyeOff, Printer as PrinterIcon, Plus, X } from "lucide-react"
import { useStore } from "@/lib/store"
import { Dialog, DialogHeader, DialogBody, DialogFooter } from "./ui/dialog"
import { Button } from "./ui/button"
import { Field, Input, Segmented, NumberChips } from "./ui/field"
import {
  newId,
  printerSlotCount,
  printerAmsUnits,
  MAX_PRINTERS,
  AMS_MODEL_SLOTS,
  DUAL_NOZZLE_BAMBU_MODELS,
  externalHolderUnits,
} from "@/lib/filament"
import type { AmsModel, AmsUnit, BambuModel, Printer, PrinterKind, PrinterFirmware } from "@/lib/types"
import { BambuCloudSignIn, type BambuCloudLink } from "./bambu-cloud-sign-in"

const MAX_AMS_UNITS = 8
const MAX_TOOLHEADS = 10
const MAX_MMU_SLOTS = 12

/**
 * The cloud sign-in already stored on a printer, so editing it doesn't force a
 * fresh sign-in (and saving doesn't wipe the tokens).
 */
function savedCloudLink(p: Printer): BambuCloudLink | null {
  if (p.bambuMode !== "cloud" || !p.bambuToken || !p.serial) return null
  return {
    region: p.bambuRegion ?? "global",
    email: p.bambuAccountEmail ?? "Bambu account",
    token: p.bambuToken,
    uid: p.bambuUid ?? "",
    refreshToken: p.bambuRefreshToken,
    expiresAt: p.bambuTokenExpiresAt,
    serial: p.serial,
    deviceName: p.serial,
  }
}

/** Units saved before the model picker existed: 9 trays means AMS 3. */
function amsModelOf(unit: AmsUnit): AmsModel {
  return (
    unit.model ??
    (unit.slots >= AMS_MODEL_SLOTS.ams3 ? "ams3" : unit.slots === AMS_MODEL_SLOTS.ams3p ? "ams3p" : "ams")
  )
}

/**
 * Add / edit a printer. When `printer` is supplied the dialog opens in EDIT mode
 * — fields are prefilled and saving dispatches UPDATE_PRINTER (which re-maps the
 * loaded spools to the new slot layout) instead of ADD_PRINTER. This is what
 * lets users change a printer in place rather than deleting and recreating it.
 */
export function AddPrinterDialog({
  open,
  onClose,
  printer: editing,
}: {
  open: boolean
  onClose: () => void
  printer?: Printer
}) {
  const { state, dispatch } = useStore()
  const isEdit = !!editing
  const [name, setName] = useState("")
  const [kind, setKind] = useState<PrinterKind>("single")
  // Mixed AMS units: each has a custom name and its own slot count.
  const [ams, setAms] = useState<AmsUnit[]>([{ id: newId("ams"), name: "MMU 1", slots: 4 }])
  const [toolheads, setToolheads] = useState(4)
  const [firmware, setFirmware] = useState<PrinterFirmware>("klipper")
  const [ip, setIp] = useState("")
  const [port, setPort] = useState("7125")
  const [apiKey, setApiKey] = useState("")
  // Optional address of the printer's own web UI (Mainsail/Fluidd/vendor) to
  // embed in PAX's Printers section. Blank = fall back to http://<ip>.
  const [webUrl, setWebUrl] = useState("")
  // Bambu Lab link (MQTT): serial + LAN access code, or cloud mode.
  const [serial, setSerial] = useState("")
  const [accessCode, setAccessCode] = useState("")
  const [bambuMode, setBambuMode] = useState<"lan" | "cloud">("lan")
  // Result of a completed Bambu cloud sign-in (cloud mode only).
  const [cloudLink, setCloudLink] = useState<BambuCloudLink | null>(null)
  // Bambu LAN camera (cloud printers need their own IP + code for it).
  const [cameraIp, setCameraIp] = useState("")
  const [cameraCode, setCameraCode] = useState("")
  const [cameraKind, setCameraKind] = useState<"auto" | "rtsps" | "jpeg">("auto")
  // Bambu dual-nozzle model ("" = any other Bambu printer) and which of its
  // two external spool holders the user has hidden.
  const [bambuModel, setBambuModel] = useState<BambuModel | "">("")
  const [extHidden, setExtHidden] = useState({ left: false, right: false })

  // Prefill the form whenever the dialog opens (or the target printer changes).
  // Add mode resets to defaults; edit mode mirrors the existing printer.
  useEffect(() => {
    if (!open) return
    if (editing) {
      setName(editing.name)
      setKind(editing.kind)
      const units = printerAmsUnits(editing)
      // External holders are edited separately (show / hide), not as AMS units.
      setAms(units.filter((u) => !u.external))
      setBambuModel(editing.bambuModel ?? "")
      setExtHidden({
        left: !!units.find((u) => u.external === "left")?.hidden,
        right: !!units.find((u) => u.external === "right")?.hidden,
      })
      setToolheads(Math.max(1, editing.toolheads || 4))
      setFirmware(editing.firmware ?? "klipper")
      setIp(editing.ip ?? "")
      setPort(editing.port ? String(editing.port) : editing.firmware === "prusalink" ? "80" : "7125")
      setApiKey(editing.apiKey ?? "")
      setWebUrl(editing.webUrl ?? "")
      setSerial(editing.serial ?? "")
      setAccessCode(editing.accessCode ?? "")
      setBambuMode(editing.bambuMode ?? "lan")
      setCloudLink(savedCloudLink(editing))
      setCameraIp(editing.cameraIp ?? "")
      setCameraCode(editing.cameraAccessCode ?? "")
      setCameraKind(editing.bambuCamera ?? "auto")
    } else {
      reset()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing])

  const atLimit = !isEdit && state.printers.length >= MAX_PRINTERS
  const isBambu = firmware === "bambu"
  const isPrusa = firmware === "prusalink"
  const unitLabel = isBambu ? "AMS" : "MMU"
  // H2D / H2C / X2D: AMS units are optional and each nozzle has an external holder.
  const isDual = isBambu && bambuModel !== ""

  // Leaving dual-nozzle mode (another model or firmware) with no AMS units
  // would leave an AMS printer without slots: give it one default unit back.
  useEffect(() => {
    if (!isDual && ams.length === 0)
      setAms([
        isBambu
          ? { id: newId("ams"), name: "AMS 1", model: "ams", slots: AMS_MODEL_SLOTS.ams }
          : { id: newId("ams"), name: "MMU 1", slots: 4 },
      ])
  }, [isDual, isBambu, ams.length])

  function reset() {
    setName("")
    setKind("single")
    setAms([{ id: newId("ams"), name: "MMU 1", slots: 4 }])
    setToolheads(4)
    setFirmware("klipper")
    setIp("")
    setPort("7125")
    setApiKey("")
    setWebUrl("")
    setSerial("")
    setAccessCode("")
    setBambuMode("lan")
    setCloudLink(null)
    setCameraIp("")
    setCameraCode("")
    setCameraKind("auto")
    setBambuModel("")
    setExtHidden({ left: false, right: false })
  }

  // --- AMS unit editing helpers ---
  function addAmsUnit() {
    setAms((prev) =>
      prev.length >= MAX_AMS_UNITS
        ? prev
        : [
            ...prev,
            isBambu
              ? { id: newId("ams"), name: `AMS ${prev.length + 1}`, model: "ams", slots: AMS_MODEL_SLOTS.ams }
              : { id: newId("ams"), name: `MMU ${prev.length + 1}`, slots: 4 },
          ],
    )
  }
  function removeAmsUnit(id: string) {
    // Dual-nozzle printers may have no AMS at all (external holders only).
    setAms((prev) => (prev.length <= (isDual ? 0 : 1) ? prev : prev.filter((u) => u.id !== id)))
  }
  function updateAmsUnit(id: string, changes: Partial<AmsUnit>) {
    setAms((prev) => prev.map((u) => (u.id === id ? { ...u, ...changes } : u)))
  }

  // Cloud Bambu printers are only ready once the user has signed in and picked
  // a device; LAN printers just need their fields filled as before.
  const isBambuCloud = isBambu && bambuMode === "cloud"
  const canSubmit = !atLimit && (!isBambuCloud || !!cloudLink)

  function submit() {
    // For a cloud Bambu printer the serial comes from the chosen cloud device.
    const bambuSerial = isBambuCloud ? cloudLink?.serial : serial.trim() || undefined
    // Sanitise the AMS units the reducer will normalise anyway (names + slots).
    // Bambu units take their slot count from the AMS model; other firmware
    // (Klipper MMUs etc.) keeps the user's own slot count.
    const cleanAms: AmsUnit[] = ams.map((u, i) => {
      if (isBambu) {
        const model = amsModelOf(u)
        return { id: u.id, name: u.name.trim() || `AMS ${i + 1}`, model, slots: AMS_MODEL_SLOTS[model] }
      }
      const slots = Math.min(MAX_MMU_SLOTS, Math.max(1, Math.floor(u.slots || 1)))
      return { id: u.id, name: u.name.trim() || `MMU ${i + 1}`, slots }
    })
    // Dual-nozzle printers: the two external holders come first, so adding an
    // AMS later (or an auto-detected one) never shifts the holders' slots.
    const units: AmsUnit[] = isDual ? [...externalHolderUnits(extHidden, editing ? printerAmsUnits(editing) : []), ...cleanAms] : cleanAms
    // A dual-nozzle printer may have no AMS at all, but always has a layout.
    const effectiveKind: PrinterKind = isDual ? "ams" : kind

    const common = {
      name: name.trim() || `Printer ${state.printers.length + 1}`,
      kind: effectiveKind,
      ams: effectiveKind === "ams" ? units : undefined,
      bambuModel: isDual ? (bambuModel as BambuModel) : undefined,
      toolheads,
      // Firmware selects the live-read transport (Klipper heater names over
      // Moonraker, or Bambu AMS/RFID over MQTT). Store it for toolchangers, any
      // linked Klipper/Marlin printer, and any Bambu printer.
      firmware: (kind === "toolchanger" || ip.trim() || isBambu ? firmware : undefined) as
        | PrinterFirmware
        | undefined,
      // Bambu LAN also uses the IP; cloud mode doesn't require it.
      ip: isBambuCloud ? undefined : ip.trim() || undefined,
      port: !isBambu && ip.trim() ? Number.parseInt(port) || (isPrusa ? 80 : 7125) : undefined,
      apiKey: !isBambu && ip.trim() && apiKey.trim() ? apiKey.trim() : undefined,
      // Web UI address for the embedded Printers view (any firmware).
      webUrl: webUrl.trim() || undefined,
      serial: isBambu ? bambuSerial : undefined,
      accessCode: isBambu && !isBambuCloud && accessCode.trim() ? accessCode.trim() : undefined,
      bambuMode: (isBambu ? bambuMode : undefined) as "lan" | "cloud" | undefined,
      // LAN printers reuse ip/accessCode for the camera; cloud printers store their own.
      cameraIp: isBambuCloud ? cameraIp.trim() || undefined : undefined,
      cameraAccessCode: isBambuCloud ? cameraCode.trim() || undefined : undefined,
      bambuCamera: isBambu && cameraKind !== "auto" ? cameraKind : undefined,
      // Cloud account link (tokens only — never the password).
      bambuRegion: isBambuCloud ? cloudLink?.region : undefined,
      bambuToken: isBambuCloud ? cloudLink?.token : undefined,
      bambuUid: isBambuCloud ? cloudLink?.uid : undefined,
      bambuAccountEmail: isBambuCloud ? cloudLink?.email : undefined,
      bambuRefreshToken: isBambuCloud ? cloudLink?.refreshToken : undefined,
      bambuTokenExpiresAt: isBambuCloud ? cloudLink?.expiresAt : undefined,
    }

    if (isEdit && editing) {
      // AMS layouts: carry each unit's spools over by unit id, so adding or
      // removing a unit (or the external holders) never moves a spool into a
      // different unit. A spool in a holder that is now hidden goes to "In my hand".
      let loaded: (string | null)[] | undefined
      if (editing.kind === "ams" && effectiveKind === "ams") {
        const oldStart = new Map<string, number>()
        let at = 0
        for (const u of printerAmsUnits(editing)) {
          oldStart.set(u.id, at)
          at += u.slots
        }
        const toHand: string[] = []
        loaded = []
        for (const u of units) {
          const start = oldStart.get(u.id)
          for (let s = 0; s < u.slots; s++) {
            const id = start === undefined ? null : (editing.loaded[start + s] ?? null)
            if (id && u.hidden) toHand.push(id)
            loaded.push(id && !u.hidden ? id : null)
          }
        }
        // Spools of removed units (or slots that no longer exist) also go to hand.
        const kept = new Set(loaded.filter(Boolean))
        for (const id of editing.loaded) if (id && !kept.has(id) && !toHand.includes(id)) toHand.push(id)
        const now = Date.now()
        for (const id of toHand) dispatch({ type: "UPDATE_SPOOL", id, changes: { inHandSince: now } })
      }
      // UPDATE_PRINTER re-normalises the layout and keeps the spools that fit.
      dispatch({ type: "UPDATE_PRINTER", id: editing.id, changes: loaded ? { ...common, loaded } : common })
    } else {
      const count = printerSlotCount({ kind: effectiveKind, ams: common.ams, amsUnits: units.length, slotsPerAms: units[0]?.slots ?? 1, toolheads })
      const printer: Printer = {
        id: newId("printer"),
        ...common,
        // Legacy uniform fields (kept in sync by the reducer's normalizePrinter).
        amsUnits: units.length,
        slotsPerAms: units[0]?.slots ?? 4,
        loaded: Array.from({ length: count }, () => null),
        link: "offline",
      }
      dispatch({ type: "ADD_PRINTER", printer })
    }
    reset()
    onClose()
  }

  const preview =
    isDual || kind === "ams"
      ? ams.reduce(
          (sum, u) =>
            sum + (isBambu ? AMS_MODEL_SLOTS[amsModelOf(u)] : Math.min(MAX_MMU_SLOTS, Math.max(1, u.slots || 1))),
          0,
        ) + (isDual ? Number(!extHidden.left) + Number(!extHidden.right) : 0)
      : printerSlotCount({ kind, amsUnits: 1, slotsPerAms: 1, toolheads })

  return (
    <Dialog open={open} onClose={onClose}>
      <DialogHeader
        icon={<PrinterIcon className="h-5 w-5" />}
        title={isEdit ? "Edit printer" : "Add a printer"}
        description={
          isEdit
            ? "Change this printer's setup. Loaded spools that still fit are kept."
            : "Tell the system what kind of machine this is."
        }
      />
      <DialogBody>
        {atLimit ? (
          <p className="rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm text-warning">
            You have reached the maximum of {MAX_PRINTERS} printers. Remove one before adding another.
          </p>
        ) : (
          <div className="space-y-5">
            <Field label="Printer name">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Workshop X1" autoFocus />
            </Field>

            {isBambu && (
              <Field label="Printer model">
                <Segmented
                  className="w-full [&>button]:flex-1"
                  value={bambuModel || "other"}
                  onChange={(v) => {
                    const next = v === "other" ? "" : (v as BambuModel)
                    setBambuModel(next)
                    if (next) {
                      // Dual-nozzle printers always use the AMS layout (it holds
                      // the external holders too); start without AMS units.
                      setKind("ams")
                      // A new printer starts with no AMS: connected units are
                      // detected and added automatically. An edited printer keeps its own.
                      if (!bambuModel && !isEdit) setAms([])
                    } else if (ams.length === 0) {
                      setAms([{ id: newId("ams"), name: "AMS 1", model: "ams", slots: AMS_MODEL_SLOTS.ams }])
                    }
                  }}
                  options={[
                    { value: "other", label: "Other" },
                    ...DUAL_NOZZLE_BAMBU_MODELS.map((m) => ({ value: m.value, label: m.label })),
                  ]}
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  {isDual
                    ? "Two nozzles: each has its own external spool holder. Add any AMS units below; they are also detected automatically."
                    : "Pick H2D, H2C or X2D for a dual-nozzle printer."}
                </p>
              </Field>
            )}

            {isDual && (
              <div className="space-y-2">
                <span className="text-sm font-medium text-muted-foreground">External spool holders</span>
                {(["left", "right"] as const).map((side) => {
                  const shown = !extHidden[side]
                  const label = side === "left" ? "External (Left)" : "External (Right)"
                  return (
                    <div
                      key={side}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background/40 p-3"
                    >
                      <div className="min-w-0">
                        <span className={shown ? "text-sm font-medium" : "text-sm font-medium text-muted-foreground line-through"}>
                          {label}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {shown ? "1 slot, read from the printer" : "Hidden: not shown or synced"}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setExtHidden((prev) => ({ ...prev, [side]: !prev[side] }))}
                        aria-pressed={!shown}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
                      >
                        {shown ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        {shown ? "Hide" : "Show"}
                      </button>
                    </div>
                  )
                })}
              </div>
            )}

            {!isDual && (
            <Field label="Filament system">
              <Segmented
                className="w-full [&>button]:flex-1"
                value={kind}
                onChange={(v) => setKind(v as PrinterKind)}
                options={[
                  { value: "single", label: "Single Spool" },
                  { value: "ams", label: unitLabel },
                  // Bambu printers feed their tools from the AMS, so they have
                  // no toolchanger option. A saved Bambu printer that is already
                  // a toolchanger keeps showing it so its setting stays visible.
                  ...(!isBambu || kind === "toolchanger" ? [{ value: "toolchanger", label: "Toolchanger" }] : []),
                ]}
              />
            </Field>
            )}

            {!isDual && kind === "single" && (
              <p className="rounded-lg border border-border bg-background/50 p-3 text-sm text-muted-foreground">
                A single-spool printer holds one spool right next to the printer.
              </p>
            )}

            {(isDual || kind === "ams") && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-muted-foreground">{unitLabel} units</span>
                  <button
                    type="button"
                    onClick={addAmsUnit}
                    disabled={ams.length >= MAX_AMS_UNITS}
                    className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/5 px-2.5 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary/10 disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add unit
                  </button>
                </div>
                {/* One row per unit. Bambu AMS units pick a model (fixed slot
                    count); other firmware MMUs set their own slot count. */}
                {ams.map((unit, i) => (
                  <div key={unit.id} className="rounded-lg border border-border bg-background/40 p-3">
                    <div className="flex items-center gap-2">
                      <Input
                        aria-label={`${unitLabel} unit ${i + 1} name`}
                        value={unit.name}
                        onChange={(e) => updateAmsUnit(unit.id, { name: e.target.value })}
                        placeholder={`${unitLabel} ${i + 1}`}
                        className="h-9 flex-1"
                      />
                      <button
                        type="button"
                        onClick={() => removeAmsUnit(unit.id)}
                        disabled={ams.length <= (isDual ? 0 : 1)}
                        aria-label={`Remove ${unit.name || `${unitLabel} ${i + 1}`}`}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:border-destructive/50 hover:text-destructive disabled:opacity-30"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    {isBambu ? (
                      <div className="mt-2">
                        <span className="mb-1.5 block text-xs text-muted-foreground">AMS model</span>
                        <Segmented
                          className="w-full [&>button]:flex-1"
                          value={amsModelOf(unit)}
                          onChange={(v) => {
                            const model = v as AmsModel
                            // An auto-named unit follows the model ("AMS 2" <-> "AMS-HT");
                            // a name the user typed is left alone.
                            const trimmed = unit.name.trim()
                            const autoNamed = trimmed === "" || trimmed === "AMS-HT" || /^AMS \d+$/.test(trimmed)
                            const nextName = model === "amsht" ? "AMS-HT" : `AMS ${i + 1}`
                            updateAmsUnit(unit.id, {
                              model,
                              slots: AMS_MODEL_SLOTS[model],
                              ...(autoNamed ? { name: nextName } : {}),
                            })
                          }}
                          options={[
                            { value: "ams", label: "AMS 1 / 2 · 4" },
                            { value: "ams3p", label: "P3C · 7" },
                            { value: "ams3", label: "H3C · 9" },
                            { value: "amsht", label: "AMS-HT · 1" },
                          ]}
                        />
                      </div>
                    ) : (
                      <div className="mt-2">
                        <span className="mb-1.5 block text-xs text-muted-foreground">Slots in this MMU</span>
                        <NumberChips
                          min={1}
                          max={MAX_MMU_SLOTS}
                          value={Math.min(MAX_MMU_SLOTS, Math.max(1, unit.slots || 1))}
                          onChange={(slots) => updateAmsUnit(unit.id, { slots, model: undefined })}
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {kind === "toolchanger" && (
              <Field label="Number of toolheads">
                <NumberChips min={1} max={MAX_TOOLHEADS} value={toolheads} onChange={setToolheads} />
              </Field>
            )}

            <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
              <span className="text-muted-foreground">Total loadable slots: </span>
              <span className="font-mono font-semibold text-primary">{preview}</span>
            </div>

            <Field label="Controller firmware (optional)">
              <Segmented
                className="w-full [&>button]:flex-1"
                value={firmware}
                onChange={(v) => {
  const next = v as PrinterFirmware
  setFirmware(next)
  // Bambu has no toolchanger option; switch to AMS instead.
  if (next === "bambu" && kind === "toolchanger") setKind("ams")
  // Rename units that still carry an auto-generated "AMS n"/"MMU n"
  // name so they follow the firmware; custom names are left alone.
  const nextLabel = next === "bambu" ? "AMS" : "MMU"
  setAms((prev) =>
  prev.map((u) => {
  const m = /^(AMS|MMU) (\d+)$/.exec(u.name.trim())
  return m ? { ...u, name: `${nextLabel} ${m[2]}` } : u
  }),
  )
                  // Keep the port sensible for the chosen firmware's default,
                  // unless the user already typed a custom one.
                  if (next === "prusalink" && (port === "7125" || port === "")) setPort("80")
                  if (next === "klipper" && (port === "80" || port === "")) setPort("7125")
                }}
                options={[
                  { value: "klipper", label: "Klipper" },
                  { value: "prusalink", label: "PrusaLink" },
                  { value: "marlin", label: "Marlin" },
                  { value: "bambu", label: "Bambu Lab" },
                ]}
              />
              <p className="mt-1 text-xs text-muted-foreground">
                {isBambu
                  ? "Bambu printers link over MQTT to read live AMS spools and RFID tags."
                  : isPrusa
                    ? "PrusaLink links to Prusa printers (MINI, MK4, XL…) for live nozzle temperatures and filament usage."
                    : "Klipper links over Moonraker for live nozzle temperatures. Leave the fields blank to skip linking."}
              </p>
            </Field>

            {!isBambu && (
              <Field label="Web UI address (optional)">
                <Input
                  value={webUrl}
                  onChange={(e) => setWebUrl(e.target.value)}
                  placeholder="e.g. http://192.168.1.50 or http://mainsail.local"
                  inputMode="url"
                  spellCheck={false}
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  The printer&apos;s own interface (Mainsail, Fluidd, or a vendor UI). PAX embeds it in the Printers tab
                  so you don&apos;t switch browser tabs. Leave blank to use <span className="font-mono">http://</span>{" "}
                  plus the IP above.
                </p>
              </Field>
            )}

            {isBambu ? (
              <div className="space-y-4 rounded-lg border border-border bg-background/40 p-3">
                <Field label="Connection">
                  <Segmented
                    className="w-full [&>button]:flex-1"
                    value={bambuMode}
                    onChange={(v) => {
                      const next = v as "lan" | "cloud"
                      setBambuMode(next)
                      // Drop a stale cloud sign-in when switching back to LAN.
                      if (next === "lan") setCloudLink(null)
                      else if (!cloudLink && editing) setCloudLink(savedCloudLink(editing))
                    }}
                    options={[
                      { value: "lan", label: "LAN (local)" },
                      { value: "cloud", label: "Cloud" },
                    ]}
                  />
                </Field>

                {bambuMode === "lan" ? (
                  <>
                    <Field label="Serial number">
                      <Input
                        value={serial}
                        onChange={(e) => setSerial(e.target.value)}
                        placeholder="e.g. 01P00A1234567890"
                        spellCheck={false}
                        className="font-mono"
                      />
                    </Field>
                    <Field label="Access code">
                      <Input
                        value={accessCode}
                        onChange={(e) => setAccessCode(e.target.value)}
                        placeholder="8-digit code from the printer screen"
                        spellCheck={false}
                        className="font-mono"
                      />
                    </Field>
                    <Field label="Printer IP address">
                      <Input
                        value={ip}
                        onChange={(e) => setIp(e.target.value)}
                        placeholder="e.g. 192.168.1.50"
                        inputMode="decimal"
                      />
                    </Field>
                    <p className="text-xs text-muted-foreground">
                      Find the access code and serial under Settings → WLAN / Device on the printer. Real AMS reads work
                      when the app is self-hosted on the printer&apos;s network; the preview shows simulated trays.
                    </p>
                  </>
                ) : (
                  <>
                    <BambuCloudSignIn
                      linkedEmail={cloudLink ? `${cloudLink.email} · ${cloudLink.deviceName}` : undefined}
                      onLinked={setCloudLink}
                      onSignOut={() => setCloudLink(null)}
                    />
                    <p className="text-xs text-muted-foreground">
                      Sign in with your Bambu account to link a printer over the cloud — no LAN Mode required, and you
                      keep Bambu&apos;s cloud features. Only an access token is stored, never your password.
                    </p>
                  </>
                )}

                <div className="space-y-3 border-t border-border pt-4">
                  <div>
                    <span className="block text-sm font-medium text-foreground">Camera (optional)</span>
                    <p className="mt-1 text-xs text-muted-foreground">
                      The live view is read over your home network. On the printer, turn on{" "}
                      <span className="font-medium text-foreground">LAN Mode Liveview</span> (not LAN Only Mode), so
                      the cloud and Bambu Handy keep working.
                      {bambuMode === "lan" && " Uses the IP and access code above."}
                    </p>
                  </div>
                  {bambuMode === "cloud" && (
                    <>
                      <Field label="Printer IP address">
                        <Input
                          value={cameraIp}
                          onChange={(e) => setCameraIp(e.target.value)}
                          placeholder="e.g. 192.168.1.50"
                          inputMode="decimal"
                        />
                      </Field>
                      <Field label="LAN access code">
                        <Input
                          value={cameraCode}
                          onChange={(e) => setCameraCode(e.target.value)}
                          placeholder="8-digit code from the printer screen"
                          spellCheck={false}
                          className="font-mono"
                        />
                      </Field>
                    </>
                  )}
                  <Field label="Camera type">
                    <Segmented
                      className="w-full [&>button]:flex-1"
                      value={cameraKind}
                      onChange={(v) => setCameraKind(v as "auto" | "rtsps" | "jpeg")}
                      options={[
                        { value: "auto", label: "Auto-detect" },
                        { value: "rtsps", label: "X1 / H2 / H3" },
                        { value: "jpeg", label: "P1 / A1" },
                      ]}
                    />
                  </Field>
                </div>
              </div>
            ) : (
              <>
                <Field label="Printer IP address (optional)">
                  <Input
                    value={ip}
                    onChange={(e) => setIp(e.target.value)}
                    placeholder="e.g. 192.168.1.50"
                    inputMode="decimal"
                  />
                  <p className="mt-1 text-xs text-muted-foreground">
                    Link the printer to read its live nozzle temperature. You can add or change this later. Leave blank
                    if your printer can&apos;t be linked.
                  </p>
                </Field>

                {ip.trim() && (
                  <div className="grid grid-cols-2 gap-4 rounded-lg border border-border bg-background/40 p-3">
                    <Field label={isPrusa ? "PrusaLink port" : "Moonraker port"}>
                      <Input
                        value={port}
                        onChange={(e) => setPort(e.target.value)}
                        placeholder={isPrusa ? "80" : "7125"}
                        inputMode="numeric"
                      />
                    </Field>
                    <Field label={isPrusa ? "PrusaLink password" : "API key (optional)"}>
                      <Input
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder={isPrusa ? "From printer's PrusaLink screen" : "Only if required"}
                      />
                    </Field>
                    <p className="col-span-2 text-xs text-muted-foreground">
                      {isPrusa
                        ? "Enter the PrusaLink password shown under Settings → Network → PrusaLink (older firmware uses an API key). Default port is 80."
                        : "For Klipper/Mainsail the default port is 7125 and no key is needed on a trusted LAN."}
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </DialogBody>
      <DialogFooter>
        {!atLimit && isBambuCloud && !cloudLink && (
          <p className="mr-auto text-xs text-muted-foreground text-pretty">
            Sign in to your Bambu account above to save, or switch to LAN.
          </p>
        )}
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={submit} disabled={!canSubmit}>
          {isEdit ? "Save changes" : "Add printer"}
        </Button>
      </DialogFooter>
    </Dialog>
  )
}
