"use client"

import { useState } from "react"
import {
  ChevronDown,
  Lock,
  ShieldCheck,
  Network,
  Server,
  Package,
  Library,
  Plus,
  Radio,
  RotateCcw,
  Save,
  TriangleAlert,
  Cpu,
  Tags,
  MapPin,
  Pencil,
  Box,
  X,
  Layers,
  Sun,
  Moon,
  Barcode as BarcodeIcon,
  Nfc,
  QrCode as QrIcon,
  Printer as PrinterIcon,
  Link2Off,
  Package as PackageIcon,
  Wifi,
  DownloadCloud,
  Scale,
  Video,
  RotateCw,
  Crown,
  Puzzle,
  BookOpen,
  MessagesSquare,
  ExternalLink,
  FileText,
} from "lucide-react"
import { AddonsSection } from "./addons-section"
import { AssemblyManualSection } from "./assembly-manual-section"
import { DISCORD_URL, LICENSE_URL, REPO_URL } from "@/lib/community"
import { RotationDirectionSetting } from "./rotation-direction-setting"
import { balanceWarningSetting } from "@/lib/rebalance"
import { carouselOrientation, type CarouselOrientation } from "@/lib/orientation"
import { cameraSetting, DEFAULT_CAMERA_PORT, type CameraSetting } from "@/lib/camera"
import { useStore } from "@/lib/store"
import { useServerInfo } from "@/lib/use-server-info"
import { useTheme } from "@/lib/use-theme"
import { cn } from "@/lib/utils"
import { getStats, masterNode, nodeSlotCount, nodesForSystem, shelfLabel } from "@/lib/selectors"
import { NetworkPanel } from "./network/network-panel"
import { LocalMasterNetwork } from "./network/local-master-network"
import { UpdateSection } from "./update-section"
import { useUpdateAvailable } from "@/lib/use-update-available"
import { StartAreaToggle } from "./start-area-toggle"
import { newId, formatGrams, pulseDriveFor } from "@/lib/filament"
import { newQrTagId, qrPayload, allBindings, describeTarget } from "@/lib/tags"
import { QrPrintButton } from "./qr-print-button"
import type { Container, MotorMode, NodeType, PulseDrive, StorageNode, TagBinding } from "@/lib/types"
import { Button } from "./ui/button"
import { MotorDrivePicker, motorModeLabel } from "./motor-drive-picker"
import { MotorDriveEditor } from "./motor-drive-editor"
import { Field, Input, Select, Checkbox } from "./ui/field"
import { NumberInput } from "./ui/number-input"
import { SpoolDisc, discColor2 } from "./spool"
import { NumField } from "./spool-form"
import { QrCode } from "./qr-code"
import { BarcodeScanner } from "./barcode-scanner"
import { ReaderManager } from "./reader-manager"
import {
  draftFromNode,
  draftToConfig,
  makeDraft,
  StorageLayoutEditor,
  type StorageDraft,
} from "./storage-layout-editor"

export function SettingsView() {
  const { state, dispatch } = useStore()
  const stats = getStats(state)
  const updateCount = useUpdateAvailable()
  // Addons are not released yet: locked unless the server says otherwise,
  // and until it has answered, so they never flash open.
  const labs = useServerInfo()?.labs === true

  const [name, setName] = useState(state.settings.systemName)
  // Nullable so the field can be genuinely empty while editing (not a forced 0).
  const [weight, setWeight] = useState<number | null>(state.settings.defaultSpoolWeight)

  const nameDirty = name !== state.settings.systemName
  const weightDirty = weight != null && weight !== state.settings.defaultSpoolWeight

  const master = masterNode(state)
  const hardwareMaster = master?.driver === "hardware" ? master : null

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 overflow-y-auto p-4 scrollbar-thin">
      <h1 className="text-xl font-bold">Settings</h1>

      {/* Safety */}
      <Section icon={<ShieldCheck className="h-5 w-5 text-primary" />} title="Safety">
        <Checkbox
          checked={state.settings.confirmBeforeMove}
          onChange={(v) => dispatch({ type: "UPDATE_SETTINGS", settings: { confirmBeforeMove: v } })}
          label="Confirm before every movement"
          description="When on, the machine waits for a 'Confirm & rotate' tap before the carousel moves during a job. Turn off to let it move automatically."
        />
        <RotationDirectionSetting />
      </Section>

      {/* Carousel balance */}
      <BalanceWarningSection />

      {/* Webcam */}
      <CameraSection />

      {/* Appearance */}
      <Section icon={<Sun className="h-5 w-5 text-primary" />} title="Appearance">
        <ThemeToggle />
        <StartAreaToggle />
      </Section>

      {/* General */}
      <Section icon={<Cpu className="h-5 w-5 text-primary" />} title="General">
        <Field label="System name">
          <div className="flex gap-2">
            <Input value={name} onChange={(e) => setName(e.target.value)} />
            <Button
              disabled={!nameDirty || !name.trim()}
              onClick={() => dispatch({ type: "UPDATE_SETTINGS", settings: { systemName: name.trim() } })}
            >
              <Save className="h-4 w-4" /> Save
            </Button>
          </div>
        </Field>

        <Field label="Default full-spool weight (g)">
          <div className="flex gap-2">
            <NumField
              value={weight ?? undefined}
              min={0}
              max={5000}
              ariaLabel="Default full-spool weight in grams"
              onValue={setWeight}
            />
            <Button
              disabled={!weightDirty}
              onClick={() =>
                weight != null && dispatch({ type: "UPDATE_SETTINGS", settings: { defaultSpoolWeight: weight } })
              }
            >
              <Save className="h-4 w-4" /> Save
            </Button>
          </div>
        </Field>

        <Field label="Default filament diameter">
          <Select
            value={String(state.settings.defaultDiameter ?? 1.75)}
            onChange={(e) =>
              dispatch({
                type: "UPDATE_SETTINGS",
                settings: { defaultDiameter: Number.parseFloat(e.target.value) || 1.75 },
              })
            }
            aria-label="Default filament diameter"
          >
            <option value="1.75">1.75 mm (standard)</option>
            <option value="2.85">2.85 mm</option>
            <option value="3">3.0 mm</option>
          </Select>
          <p className="mt-1 text-xs text-muted-foreground">
            Pre-selected on new spools and used to convert print length into grams consumed.
          </p>
        </Field>

        <Checkbox
          checked={state.settings.showUsageCardOnHome !== false}
          onChange={(v) => dispatch({ type: "UPDATE_SETTINGS", settings: { showUsageCardOnHome: v } })}
          label={'Show "Total filament used" on Home'}
          description="When on, the running weight counter appears on the Paternoster, Shelf and Library views. When off, it lives only under the History tab."
        />
      </Section>

      {/* Filament presets */}
      <Section icon={<Tags className="h-5 w-5 text-primary" />} title="Filament presets">
        <p className="text-sm text-muted-foreground">
          Names you save while adding filament show up here. Remove the ones you no longer need. Built-in types and
          brands can&apos;t be deleted.
        </p>
        <PresetList
          label="Custom materials / types"
          values={state.settings.customMaterials ?? []}
          onRemove={(v) => dispatch({ type: "REMOVE_PRESET", kind: "material", value: v })}
        />
        <PresetList
          label="Custom brands"
          values={state.settings.customBrands ?? []}
          onRemove={(v) => dispatch({ type: "REMOVE_PRESET", kind: "brand", value: v })}
        />
      </Section>

      {/* Filament profiles + barcode mappings */}
      <Section icon={<Layers className="h-5 w-5 text-primary" />} title="Profiles & barcodes">
        <p className="text-sm text-muted-foreground">
          Profiles are reusable filament presets — save one from the &ldquo;Add filament&rdquo; form, then apply it in a
          tap. Link a barcode to a profile so scanning a spool auto-fills everything.
        </p>
        <ProfileManager />
        <BarcodeManager />
      </Section>

      {/* Storage containers / dry boxes */}
      <Section icon={<Box className="h-5 w-5 text-primary" />} title="Storage containers">
        <p className="text-sm text-muted-foreground">
          Set up dry boxes or containers and their empty weight. When you store a spool you can mark that it sits in one
          of these, and the system adds the container&apos;s weight when balancing the carousel.
        </p>
        <ContainerManager />
      </Section>

      {/* Storage units (nodes) */}
      <Section icon={<Network className="h-5 w-5 text-primary" />} title="Storage units">
        <p className="text-sm text-muted-foreground">
          Add as many storage units as you like — each becomes its own tab on the Home screen. A{" "}
          <span className="font-medium text-foreground">shelf</span> is plain manual storage; a{" "}
          <span className="font-medium text-foreground">paternoster</span> is an automated carousel driven by its own
          Raspberry Pi (one Pi per paternoster).
        </p>
        <NodeList />
        <AddNodeRow />
        <dl className="grid grid-cols-3 gap-3 text-center">
          <Stat label="Units" value={state.nodes.length} />
          <Stat label="Total slots" value={stats.totalSlots} />
          <Stat label="Printers" value={state.printers.length} />
        </dl>
      </Section>

      {/* Network — only meaningful once a real master Pi exists */}
      {hardwareMaster ? (
        <Section icon={<Wifi className="h-5 w-5 text-primary" />} title="Network">
          <p className="text-sm text-muted-foreground text-pretty">
            Wi-Fi for the master Raspberry Pi and every slave that follows it. Pick the workshop router here; if the
            router ever disappears, the master opens its own hotspot so you can still reach this app from a phone.
          </p>
          <NetworkPanel node={hardwareMaster} />
        </Section>
      ) : (
        <LocalMasterNetwork>
          {(panel) => (
            <Section icon={<Wifi className="h-5 w-5 text-primary" />} title="Network">
              <p className="text-sm text-muted-foreground text-pretty">
                Wi-Fi for the master Raspberry Pi and every slave that follows it. Pick the workshop router here; if the
                router ever disappears, the master opens its own hotspot so you can still reach this app from a phone.
              </p>
              {panel}
            </Section>
          )}
        </LocalMasterNetwork>
      )}

      {/* Addons — optional features, off until installed */}
 <Section
  icon={<Puzzle className="h-5 w-5 text-primary" />}
  title="Addons"
  badge="In development"
  locked={labs ? undefined : "Addons are still being developed and can't be opened yet. They will arrive in a later update."}
 >
  <p className="rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm leading-relaxed text-muted-foreground">
  Addons are still in development and may have bugs. Features and settings here can change between updates.
  </p>
  <AddonsSection />
      </Section>

      {/* Assembly Manual — build guides with a 3D view, downloaded when wanted */}
      <Section icon={<BookOpen className="h-5 w-5 text-primary" />} title="Assembly Manual">
        <AssemblyManualSection />
      </Section>

      {/* Update — pulls the newest code from GitHub on a Pi installation */}
      <Section
        icon={<DownloadCloud className="h-5 w-5 text-primary" />}
        title="Update"
        badge={updateCount > 0 ? "Update available" : undefined}
        badgeTone="warning"
      >
        <UpdateSection />
      </Section>

      {/* RFID / QR tags */}
      <Section icon={<Nfc className="h-5 w-5 text-primary" />} title="RFID / QR tags">
        <p className="text-sm text-muted-foreground">
          Print a QR code for each shelf so a phone camera can scan it (works on any phone). On Android you can also bind
          physical NFC tags. Manage every bound tag below — rebind, or erase to reuse a tag.
        </p>
        <LocationQrManager />
        <ReaderManager />
        <TagManager />
      </Section>

      {/* Community — the Discord server */}
      <Section icon={<MessagesSquare className="h-5 w-5 text-primary" />} title="Community">
        <p className="text-sm text-muted-foreground text-pretty">
          Questions about building or using PAX, ideas, or improvements you would like to see? Join the Discord.
        </p>
        <a
          href={DISCORD_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-11 items-center gap-2 self-start rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
        >
          <MessagesSquare className="h-4 w-4" aria-hidden="true" /> Join the Discord
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
        </a>
      </Section>

      {/* License — the same as PrusaSlicer */}
      <Section icon={<FileText className="h-5 w-5 text-primary" />} title="License">
        <p className="text-sm text-muted-foreground text-pretty">
          PAX is free software under the{" "}
          <span className="font-medium text-foreground">GNU Affero General Public License v3.0</span> (AGPL-3.0), the
          same license as PrusaSlicer. It covers the app, the carousel agents and firmware, and the 3D print files.
        </p>
        <p className="text-sm text-muted-foreground text-pretty">
          You may use, copy, change and share PAX, also commercially. If you share it or a changed version of it, share it
          under the same license with its source code. If others use a changed version over a network, offer them its
          source code too.
        </p>
        <div className="flex flex-wrap gap-2">
          <a
            href={LICENSE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-11 items-center gap-2 rounded-lg border border-border px-4 text-sm font-medium transition-colors hover:bg-muted/40"
          >
            Read the license <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-11 items-center gap-2 rounded-lg border border-border px-4 text-sm font-medium transition-colors hover:bg-muted/40"
          >
            Source code on GitHub <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </Section>

      {/* Danger zone */}
      <Section icon={<TriangleAlert className="h-5 w-5 text-destructive" />} title="Danger zone" danger>
        <p className="text-sm text-muted-foreground">
          Reset everything — machine layout, printers, and all stored filament. This cannot be undone.
        </p>
        <Button
          variant="destructive"
          onClick={() => {
            if (confirm("Reset the entire system? All spools, printers and layout will be erased.")) {
              dispatch({ type: "RESET_ALL" })
            }
          }}
        >
          <RotateCcw className="h-4 w-4" /> Reset system
        </Button>
      </Section>
    </div>
  )
}

/**
 * Light/dark slider. Per-device (localStorage), so each screen keeps its own
 * look. The track itself is the control — tap or click anywhere to flip.
 */
function ThemeToggle() {
  const { theme, toggle } = useTheme()
  const isDark = theme === "dark"
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-medium">{isDark ? "Dark" : "Light"} theme</p>
        <p className="text-xs text-muted-foreground">
          Applies to this device only. Each screen remembers its own choice.
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={isDark}
        aria-label="Toggle dark theme"
        onClick={toggle}
        className="relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border border-border bg-secondary transition-colors"
      >
        <span
          className={cn(
            "inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm transition-transform",
            isDark ? "translate-x-7" : "translate-x-1",
          )}
        >
          {isDark ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
        </span>
      </button>
    </div>
  )
}

/** Small colored connection indicator for a node. */
function LinkChip({ node }: { node: StorageNode }) {
  // Simulated nodes are always "online". Hardware reflects the real socket.
  const link = node.driver === "hardware" ? node.link : "online"
  const map = {
    online: { dot: "bg-success", text: "text-success", label: "online" },
    checking: { dot: "bg-warning animate-pulse", text: "text-warning", label: "connecting" },
    offline: { dot: "bg-destructive", text: "text-destructive", label: "offline" },
  } as const
  const s = map[link]
  return (
    <span className={`flex items-center gap-1 text-[10px] ${s.text}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} /> {s.label}
    </span>
  )
}

/** Lists every storage unit with its type, location, link state and slot count. */
function NodeList() {
  const { state, dispatch } = useStore()
  // Filament Settings manages filament units only — hardware units have their
  // own management screen in the Hardware area.
  // The master always leads the list, whatever its unit type; the rest keep
  // their creation order (Array.prototype.sort is stable).
  const filamentNodes = [...nodesForSystem(state, "filament")].sort(
    (a, b) => Number(b.role === "master") - Number(a.role === "master"),
  )
  const canRemove = filamentNodes.length > 1
  const [editingId, setEditingId] = useState<string | null>(null)

  return (
    <ul className="space-y-2">
      {filamentNodes.map((node) => {
        const nodeType = node.type ?? "paternoster"
        const isShelf = nodeType === "shelf"
        const isLibrary = nodeType === "library"
        // Manual units (shelf + library) have no controller, role, driver or
        // hardware endpoint, so all carousel-only chrome is hidden for them.
        const isManual = isShelf || isLibrary
        const isMaster = node.role === "master"
        const isActive = node.id === state.activeNodeId
        const total = nodeSlotCount(node)
        // Count only slots that resolve to a spool that still exists — the same
        // occupancy definition the Library view uses. The raw slot array keeps
        // its (now-empty) entries after a delete, so its length would report a
        // stale count (the "still says 5 spools after deleting them" bug).
        const librarySpools = (node.slots[0] ?? []).filter((id) => id && state.spools[id]).length
        return (
          <li
            key={node.id}
            className={
              "rounded-xl border p-3 " +
              (isActive ? "border-primary/60 bg-primary/5" : "border-border bg-background/50")
            }
          >
            <div className="flex items-center gap-3">
              <span
                className={
                  "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg " +
                  (isActive ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")
                }
                aria-hidden
              >
                {isLibrary ? (
                  <Library className="h-5 w-5" />
                ) : isShelf ? (
                  <Package className="h-5 w-5" />
                ) : (
                  <Server className="h-5 w-5" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-semibold text-foreground">{node.name}</span>
                  {isMaster && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-primary px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary-foreground">
                      <Crown className="h-3 w-3" aria-hidden /> Master
                    </span>
                  )}
                  <span className="rounded-md bg-secondary/70 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {isLibrary ? "library" : isShelf ? "shelf" : "carousel"}
                  </span>
                  {!isManual && (
                    <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                      {carouselOrientation(state, node)}
                    </span>
                  )}
                  {!isManual && (
                    <>
                      {!isMaster && (
                        <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          slave
                        </span>
                      )}
                      <span
                        className={
                          "rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide " +
                          (node.driver === "hardware"
                            ? "bg-accent/15 text-accent-foreground"
                            : "bg-muted text-muted-foreground")
                        }
                      >
                        {node.driver === "hardware" ? "hardware" : "simulated"}
                      </span>
                      <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {motorModeLabel(node.motorMode, pulseDriveFor(node))}
                      </span>
                      <LinkChip node={node} />
                    </>
                  )}
                </div>
                <p className="truncate text-xs text-muted-foreground">
                  {node.area && (
                    <span className="mr-1 inline-flex items-center gap-0.5 align-middle">
                      <MapPin className="h-3 w-3" /> {node.area} ·
                    </span>
                  )}
                  {!isManual && (
                    <span className="font-mono">
                      {node.driver === "hardware" ? `${node.ip}:${node.port}` : node.ip} ·{" "}
                    </span>
                  )}
                  <span className="font-mono">
                    {isLibrary
                      ? `${librarySpools} ${librarySpools === 1 ? "spool" : "spools"}`
                      : `${node.slots.length} shelves · ${total} slots`}
                  </span>
                </p>
              </div>
            </div>

            <div className="mt-2 flex flex-wrap gap-2">
              {!isActive && (
                <Button variant="outline" size="sm" onClick={() => dispatch({ type: "SET_ACTIVE_NODE", id: node.id })}>
                  View
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditingId(editingId === node.id ? null : node.id)}
              >
                <Pencil className="h-4 w-4" /> {editingId === node.id ? "Close" : "Edit layout"}
              </Button>
              {!isManual && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    dispatch({
                      type: "UPDATE_NODE",
                      id: node.id,
                      changes: { driver: node.driver === "hardware" ? "simulated" : "hardware" },
                    })
                  }
                >
                  {node.driver === "hardware" ? (
                    <>
                      <Cpu className="h-4 w-4" /> Use simulation
                    </>
                  ) : (
                    <>
                      <Radio className="h-4 w-4" /> Connect real Pi
                    </>
                  )}
                </Button>
              )}
              {!isManual && !isMaster && (
                <Button variant="outline" size="sm" onClick={() => dispatch({ type: "SET_MASTER", id: node.id })}>
                  Make master
                </Button>
              )}
              {canRemove && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    const handoff = isMaster ? " Another carousel will become the master." : ""
                    if (confirm(`Remove ${node.name}? Spools stored on it will be removed.${handoff}`)) {
                      dispatch({ type: "REMOVE_NODE", id: node.id })
                    }
                  }}
                >
                  <X className="h-4 w-4" /> Remove
                </Button>
              )}
            </div>

            <UnitTypePicker node={node} />
            {!isManual && <CarouselTypePicker node={node} />}

            {editingId === node.id && (
              <NodeLayoutEditor node={node} onDone={() => setEditingId(null)} />
            )}

            {!isManual && node.driver === "hardware" && <NodeEndpointEditor node={node} />}
            {!isManual && <MotorDriveEditor node={node} />}
          </li>
        )
      })}
    </ul>
  )
}

/** Inline editor to rename / relocate / reshape an existing storage unit. */
function NodeLayoutEditor({ node, onDone }: { node: StorageNode; onDone: () => void }) {
  const { state, dispatch } = useStore()
  const [draft, setDraft] = useState<StorageDraft>(() => ({
    ...draftFromNode(node),
    orientation: carouselOrientation(state, node),
  }))

  const save = () => {
    const { storage, shelfMeta } = draftToConfig(draft)
    dispatch({
      type: "UPDATE_NODE",
      id: node.id,
      changes: { name: draft.name.trim() || node.name, area: draft.area.trim() || undefined },
    })
    dispatch({ type: "RESHAPE_NODE", id: node.id, storage, shelfMeta })
    onDone()
  }

  return (
    <div className="mt-3 rounded-xl border border-border/70 bg-muted/20 p-3">
      <p className="mb-3 text-xs font-medium text-muted-foreground">
        {(node.type ?? "paternoster") === "library"
          ? "Rename or relocate this library. Its contents are never affected."
          : "Edit layout — removing shelves or slots discards any spools stored there."}
      </p>
      {/* Type is fixed once created; a paternoster can't become a shelf. */}
      <StorageLayoutEditor draft={draft} onChange={setDraft} allowTypeChange={false} />
      <div className="mt-3 flex gap-2">
        <Button variant="ghost" size="sm" onClick={onDone}>
          Cancel
        </Button>
        <Button size="sm" onClick={save}>
          <Save className="h-4 w-4" /> Save layout
        </Button>
      </div>
    </div>
  )
}

/** Inline editor for a hardware node's Pi address + agent port. */
function NodeEndpointEditor({ node }: { node: StorageNode }) {
  const { dispatch } = useStore()
  const [ip, setIp] = useState(node.ip)
  const [port, setPort] = useState(node.port)
  const ipValid = /^(\d{1,3}\.){3}\d{1,3}$/.test(ip.trim()) || /^[a-z0-9.-]+\.local$/i.test(ip.trim())
  const dirty = ip.trim() !== node.ip || port !== node.port

  return (
    <div className="mt-3 rounded-lg border border-border/70 bg-muted/30 p-3">
      <p className="mb-2 text-xs font-medium text-muted-foreground">Pi agent connection</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          className="sm:flex-1"
          value={ip}
          onChange={(e) => setIp(e.target.value)}
          placeholder="192.168.1.42"
          aria-label="Pi IP address"
        />
        <div className="sm:w-28">
          <NumberInput min={1} max={65535} value={port} onCommit={setPort} aria-label="Agent port" />
        </div>
        {dirty ? (
          <Button
            size="sm"
            disabled={!ipValid}
            onClick={() => dispatch({ type: "UPDATE_NODE", id: node.id, changes: { ip: ip.trim(), port } })}
          >
            Save & reconnect
          </Button>
        ) : (
          // No pending edits — offer a plain retry that reopens the socket
          // without needing to change (and change back) the IP/port.
          <Button size="sm" variant="secondary" onClick={() => dispatch({ type: "RECONNECT_NODE", id: node.id })}>
            <RotateCcw className="h-4 w-4" /> Reconnect
          </Button>
        )}
      </div>
      {/* Live link state so the retry gives visible feedback. */}
      <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
        <span
          className={cn(
            "h-1.5 w-1.5 rounded-full",
            node.link === "online" ? "bg-success" : node.link === "checking" ? "bg-warning" : "bg-destructive",
          )}
        />
        {node.link === "online" ? "Connected to Pi agent" : node.link === "checking" ? "Connecting…" : "Offline"}
      </p>
      {/*
        The specific failure reason reported by the relay. This is the difference
        between "offline" (useless) and "connection refused — nothing listening
        on that port" (actionable), so it's shown verbatim whenever present.
      */}
      {node.link !== "online" && node.linkError && (
        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground/80">{node.linkError}</p>
      )}
      {ip && !ipValid && <p className="mt-1 text-xs text-destructive">Enter an IPv4 address or a *.local hostname.</p>}
    </div>
  )
}

/** Add a new storage unit — a manual shelf or an automated paternoster. */
function AddNodeRow() {
  const { dispatch } = useStore()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<StorageDraft>(() => makeDraft("paternoster"))
  const [hardware, setHardware] = useState(false)
  const [motorMode, setMotorMode] = useState<MotorMode>("dc")
  const [pulseDrive, setPulseDrive] = useState<PulseDrive>("integrated-servo")
  const [ip, setIp] = useState("")
  const [port, setPort] = useState(8765)
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))

  const isShelf = draft.nodeType === "shelf"
  // Shelf and library units have no controller/hardware — only a paternoster does.
  const isManual = draft.nodeType === "shelf" || draft.nodeType === "library"
  const reset = () => {
    setOpen(false)
    setDraft(makeDraft("paternoster"))
    setHardware(false)
    setMotorMode("dc")
    setPulseDrive("integrated-servo")
    setIp("")
    setPort(8765)
  }

  const ipValid = /^(\d{1,3}\.){3}\d{1,3}$/.test(ip.trim()) || /^[a-z0-9.-]+\.local$/i.test(ip.trim())
  // Manual units have no controller, so IP validity only matters for a
  // hardware paternoster. Simulated paternosters get an auto-assigned address.
  const canAdd = draft.name.trim().length > 0 && (isManual || !hardware || ipValid)

  if (!open) {
    return (
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" /> Add storage unit
      </Button>
    )
  }

  return (
    <div className="space-y-4 rounded-xl border border-border bg-background/50 p-3">
      <StorageLayoutEditor draft={draft} onChange={setDraft} />

      {/* Controller settings only apply to the automated paternoster. */}
      {!isManual && (
        <>
          <div>
            <p className="mb-1.5 text-sm font-medium text-muted-foreground">Motor drive</p>
            <MotorDrivePicker
              value={motorMode}
              onChange={setMotorMode}
              pulseDrive={pulseDrive}
              onPulseDriveChange={setPulseDrive}
              compact
            />
          </div>

          <div>
            <p className="mb-1.5 text-sm font-medium text-muted-foreground">Controller</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setHardware(false)}
                className={
                  "flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors " +
                  (!hardware
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border bg-background/50 text-muted-foreground hover:border-primary/50")
                }
              >
                <Cpu className="h-4 w-4" /> Simulated
              </button>
              <button
                type="button"
                onClick={() => setHardware(true)}
                className={
                  "flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors " +
                  (hardware
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border bg-background/50 text-muted-foreground hover:border-primary/50")
                }
              >
                <Radio className="h-4 w-4" /> Real Pi
              </button>
            </div>
          </div>

          {hardware && (
            <>
              <Field label="Pi IP address / hostname">
                <Input value={ip} onChange={(e) => setIp(e.target.value)} placeholder="192.168.1.42" />
                {ip && !ipValid && (
                  <p className="mt-1 text-xs text-destructive">Enter an IPv4 address or a *.local hostname.</p>
                )}
              </Field>
              <Field label="Agent WebSocket port">
                <NumberInput min={1} max={65535} value={port} onCommit={setPort} aria-label="Agent WebSocket port" />
                <p className="mt-1 text-xs text-muted-foreground">
                  Each paternoster needs its own Pi — this address must be unique. Default agent port is 8765.
                </p>
              </Field>
            </>
          )}
        </>
      )}

      <div className="flex gap-2">
        <Button variant="ghost" onClick={reset}>
          Cancel
        </Button>
        <Button
          disabled={!canAdd}
          onClick={() => {
            const { storage, shelfMeta } = draftToConfig(draft)
            dispatch({
              type: "ADD_NODE",
              name: draft.name.trim(),
              nodeType: draft.nodeType,
              area: draft.area.trim() || undefined,
              storage,
              shelfMeta,
              ip: !isManual && hardware ? ip.trim() : undefined,
              driver: !isManual && hardware ? "hardware" : "simulated",
              port: !isManual && hardware ? port : undefined,
              motorMode: !isManual ? motorMode : undefined,
              pulseDrive: !isManual && motorMode === "servo" ? pulseDrive : undefined,
              orientation: !isManual ? (draft.orientation ?? "horizontal") : undefined,
            })
            reset()
          }}
        >
          <Plus className="h-4 w-4" />{" "}
          {draft.nodeType === "library" ? "Add library" : isShelf ? "Add shelf storage" : "Add carousel"}
        </Button>
      </div>
    </div>
  )
}

/**
 * Manage storage containers / dry boxes: list existing ones with their weight,
 * and add new ones. Container weight is factored into carousel balance when a
 * spool is marked as living in one. Persisted in `settings.containers`.
 */
function ContainerManager() {
  const { state, dispatch } = useStore()
  const containers = state.settings.containers ?? []
  const [name, setName] = useState("")
  // Nullable so the field can be blank instead of a forced 0 while editing.
  const [weight, setWeight] = useState<number | null>(null)

  const nameValid = name.trim().length > 0
  const weightValid = weight != null && weight > 0
  const duplicate = containers.some((c) => c.name.toLowerCase() === name.trim().toLowerCase())
  const canAdd = nameValid && weightValid && !duplicate

  const save = (next: Container[]) => dispatch({ type: "UPDATE_SETTINGS", settings: { containers: next } })

  const add = () => {
    if (!canAdd || weight == null) return
    save([...containers, { id: newId("box"), name: name.trim(), weightGrams: Math.round(weight) }])
    setName("")
    setWeight(null)
  }

  return (
    <div className="space-y-3">
      {containers.length === 0 ? (
        <p className="text-sm text-muted-foreground/70">No containers yet. Add a dry box below.</p>
      ) : (
        <ul className="space-y-2">
          {containers.map((c) => (
            <li
              key={c.id}
              className="flex items-center gap-3 rounded-xl border border-border bg-background/50 p-3"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground" aria-hidden>
                <Box className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-foreground">{c.name}</p>
                <p className="font-mono text-xs text-muted-foreground">{formatGrams(c.weightGrams)} empty</p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Remove ${c.name}`}
                onClick={() => save(containers.filter((x) => x.id !== c.id))}
              >
                <X className="h-4 w-4" /> Remove
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div className="rounded-xl border border-border bg-background/50 p-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Field label="Container name" className="sm:flex-1">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Polymaker dry box"
              aria-label="Container name"
            />
          </Field>
          <Field label="Empty weight (g)" className="sm:w-40">
            <NumField
              value={weight ?? undefined}
              min={0}
              max={10000}
              placeholder="e.g. 850"
              ariaLabel="Container empty weight in grams"
              onValue={setWeight}
            />
          </Field>
        </div>
        {duplicate && <p className="mt-1 text-xs text-warning">A container with that name already exists.</p>}
        <Button className="mt-2" disabled={!canAdd} onClick={add}>
          <Plus className="h-4 w-4" /> Add container
        </Button>
      </div>
    </div>
  )
}

/** Lists saved filament profiles with a color preview and a remove action. */
function ProfileManager() {
  const { state, dispatch } = useStore()
  const profiles = state.settings.filamentProfiles ?? []

  return (
    <div>
      <p className="mb-2 text-sm font-medium text-muted-foreground">Saved profiles</p>
      {profiles.length === 0 ? (
        <p className="text-sm text-muted-foreground/70">
          No profiles yet. Fill in the &ldquo;Add filament&rdquo; form and tap Save to create one.
        </p>
      ) : (
        <ul className="space-y-2">
          {profiles.map((p) => (
            <li
              key={p.id}
              className="flex items-center gap-3 rounded-xl border border-border bg-background/50 p-3"
            >
              <SpoolDisc color={p.color} color2={discColor2(p)} size={40} fill={1} boxed={!!p.containerId} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-foreground">{p.name}</p>
                <p className="truncate font-mono text-xs text-muted-foreground">
                  {p.material} · {p.brand} · {formatGrams(p.capacity)}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Remove ${p.name}`}
                onClick={() => dispatch({ type: "REMOVE_PROFILE", id: p.id })}
              >
                <X className="h-4 w-4" /> Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Map scanned/entered barcodes to saved profiles; scan-to-fill uses these. */
function BarcodeManager() {
  const { state, dispatch } = useStore()
  const profiles = state.settings.filamentProfiles ?? []
  const barcodes = state.settings.barcodes ?? []
  const [code, setCode] = useState("")
  const [profileId, setProfileId] = useState("")
  const [scannerOpen, setScannerOpen] = useState(false)

  const trimmed = code.trim()
  const canAdd = trimmed !== "" && profileId !== ""
  const nameFor = (id: string) => profiles.find((p) => p.id === id)?.name ?? "Unknown profile"

  function add() {
    if (!canAdd) return
    dispatch({ type: "ADD_BARCODE", code: trimmed, profileId })
    setCode("")
    setProfileId("")
  }

  return (
    <div className="space-y-3">
      <p className="mb-1 text-sm font-medium text-muted-foreground">Barcode links</p>
      {barcodes.length === 0 ? (
        <p className="text-sm text-muted-foreground/70">No barcodes linked yet.</p>
      ) : (
        <ul className="space-y-2">
          {barcodes.map((b) => (
            <li
              key={b.code}
              className="flex items-center gap-3 rounded-xl border border-border bg-background/50 p-3"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground" aria-hidden>
                <BarcodeIcon className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-mono text-sm font-semibold text-foreground">{b.code}</p>
                <p className="truncate text-xs text-muted-foreground">→ {nameFor(b.profileId)}</p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Remove barcode ${b.code}`}
                onClick={() => dispatch({ type: "REMOVE_BARCODE", code: b.code })}
              >
                <X className="h-4 w-4" /> Remove
              </Button>
            </li>
          ))}
        </ul>
      )}

      {profiles.length === 0 ? (
        <p className="text-xs text-muted-foreground/70">Save a profile first, then link a barcode to it.</p>
      ) : (
        <div className="rounded-xl border border-border bg-background/50 p-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <Field label="Barcode" className="sm:flex-1">
              <div className="flex gap-2">
                <Input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="Scan or type a code"
                  spellCheck={false}
                  className="font-mono"
                  aria-label="Barcode value"
                />
                <Button variant="outline" onClick={() => setScannerOpen(true)} aria-label="Scan barcode">
                  <BarcodeIcon className="h-4 w-4" />
                </Button>
              </div>
            </Field>
            <Field label="Profile" className="sm:w-48">
              <Select value={profileId} onChange={(e) => setProfileId(e.target.value)} aria-label="Profile to link">
                <option value="">Choose a profile…</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Button className="mt-2" disabled={!canAdd} onClick={add}>
            <Plus className="h-4 w-4" /> Link barcode
          </Button>
        </div>
      )}

      <BarcodeScanner
        open={scannerOpen}
        title="Scan to link"
        description="Scan the spool barcode you want to map to a profile."
        onDetected={(c) => {
          setCode(c)
          setScannerOpen(false)
        }}
        onClose={() => setScannerOpen(false)}
      />
    </div>
  )
}

/** Lists user-saved presets as removable chips. */
function PresetList({
  label,
  values,
  onRemove,
}: {
  label: string
  values: string[]
  onRemove: (v: string) => void
}) {
  return (
    <div>
      <p className="mb-2 text-sm font-medium text-muted-foreground">{label}</p>
      {values.length === 0 ? (
        <p className="text-sm text-muted-foreground/70">None saved yet.</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {values.map((v) => (
            <li key={v}>
              <span className="flex items-center gap-1.5 rounded-lg border border-border bg-background/50 py-1 pl-3 pr-1.5 text-sm">
                <span className="text-foreground">{v}</span>
                <button
                  type="button"
                  aria-label={`Remove ${v}`}
                  onClick={() => onRemove(v)}
                  className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-destructive"
                >
                  <X className="h-4 w-4" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/**
 * Generate + print a QR code for a storage shelf. Picking a unit and shelf mints
 * (or reuses) a stable tag id bound to that shelf and shows its printable QR.
 */
function LocationQrManager() {
  const { state, dispatch } = useStore()
  // Location QR codes are a filament-area feature, so only filament units.
  const qrNodes = nodesForSystem(state, "filament")
  const [nodeId, setNodeId] = useState(qrNodes[0]?.id ?? "")
  const [shelf, setShelf] = useState(0)

  const node = qrNodes.find((n) => n.id === nodeId) ?? qrNodes[0]
  const shelfCount = node?.slots.length ?? 0

  // Reuse an existing shelf binding if one exists, else mint a fresh id.
  const existing = allBindings(state).find(
    (b) => b.target.kind === "shelf" && b.target.nodeId === node?.id && b.target.shelf === shelf,
  )
  const [minted, setMinted] = useState<string | null>(null)
  const id = existing?.id ?? minted

  function makeCode() {
    if (!node) return
    if (existing) return // already bound; QR shown below
    const newIdVal = newQrTagId()
    setMinted(newIdVal)
    dispatch({
      type: "BIND_TAG",
      binding: { id: newIdVal, target: { kind: "shelf", nodeId: node.id, shelf }, boundAt: Date.now(), via: "qr" },
    })
  }

  if (!node) {
    return <p className="text-sm text-muted-foreground">Add a storage unit first to create location QR codes.</p>
  }

  const label = `${node.name} · ${shelfLabel(node, shelf)}`

  return (
    <div className="rounded-xl border border-border bg-background/50 p-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <MapPin className="h-4 w-4 text-muted-foreground" /> Location QR codes
      </h3>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Storage unit">
          <Select
            value={node.id}
            onChange={(e) => {
              setNodeId(e.target.value)
              setShelf(0)
              setMinted(null)
            }}
          >
            {qrNodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Shelf">
          <Select
            value={shelf}
            onChange={(e) => {
              setShelf(Number(e.target.value))
              setMinted(null)
            }}
          >
            {Array.from({ length: shelfCount }, (_, i) => (
              <option key={i} value={i}>
                {shelfLabel(node, i)}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      {id ? (
        <div className="mt-4 flex flex-col items-center gap-3">
          <QrCode id={id} size={168} />
          <p className="text-xs font-medium text-foreground">{label}</p>
          <QrPrintButton labels={[{ contents: qrPayload(id), caption: label, sub: "Storage location" }]} />
        </div>
      ) : (
        <Button size="sm" variant="outline" className="mt-3" onClick={makeCode}>
          <QrIcon className="h-4 w-4" /> Create QR for {shelfLabel(node, shelf)}
        </Button>
      )}
    </div>
  )
}

/** List every bound tag with what it points at, plus per-tag erase (rebind is
 *  done by scanning). Erasing frees the id so the physical tag can be reused. */
function TagManager() {
  const { state, dispatch } = useStore()
  const bindings = allBindings(state)

  if (bindings.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-background/50 p-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Tags className="h-4 w-4 text-muted-foreground" /> Bound tags
        </h3>
        <p className="mt-2 text-xs text-muted-foreground">
          No tags bound yet. Bind one from a spool&apos;s Edit dialog, the Scan tab, or create a location QR above.
        </p>
      </div>
    )
  }

  return (
    <div className="rounded-xl border border-border bg-background/50 p-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <Tags className="h-4 w-4 text-muted-foreground" /> Bound tags
        <span className="ml-auto text-xs font-normal text-muted-foreground">{bindings.length}</span>
      </h3>
      <ul className="mt-3 space-y-2">
        {[...bindings]
          .sort((a, b) => b.boundAt - a.boundAt)
          .map((b) => (
            <TagRow key={b.id} binding={b} onErase={() => dispatch({ type: "UNBIND_TAG", id: b.id })} />
          ))}
      </ul>
    </div>
  )
}

function TagRow({ binding, onErase }: { binding: TagBinding; onErase: () => void }) {
  const { state } = useStore()
  const info = describeTarget(state, binding.target)
  const Icon = binding.target.kind === "spool" ? PackageIcon : binding.target.kind === "shelf" ? MapPin : PrinterIcon
  return (
    <li className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2">
      <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground">{info.title}</p>
        <p className="truncate text-xs text-muted-foreground">
          {info.subtitle ? info.subtitle + " · " : ""}
          <span className="font-mono">{binding.via === "nfc" ? "NFC" : "QR"}</span>
        </p>
      </div>
      <button
        type="button"
        onClick={onErase}
        aria-label="Erase tag binding"
        title="Erase — frees the tag to be reused"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-destructive"
      >
        <Link2Off className="h-4 w-4" />
      </button>
    </li>
  )
}

function CameraSection() {
  const { state, dispatch } = useStore()
  const camera = cameraSetting(state)
  const [port, setPort] = useState<number | null>(camera.port)
  const [host, setHost] = useState(camera.host ?? "")
  const save = (changes: Partial<CameraSetting>) =>
    dispatch({ type: "UPDATE_SETTINGS", settings: { camera: { ...camera, ...changes } } })
  const dirty =
    (port != null && port > 0 && port <= 65535 && port !== camera.port) || host.trim() !== (camera.host ?? "")

  return (
    <Section icon={<Video className="h-5 w-5 text-primary" />} title="Webcam">
      <Checkbox
        checked={camera.enabled}
        onChange={(v) => save({ enabled: v })}
        label="Use a webcam on the Pi"
        description="Adds a Camera button to the bottom-left corner of Home. Tap it to watch the carousel live; tap X to turn the camera off again."
      />
      {camera.enabled && (
        <>
          <Checkbox
            checked={camera.popupOnMove}
            onChange={(v) => save({ popupOnMove: v })}
            label="Pop up while the carousel moves"
            description="The live view opens by itself when a carousel starts moving and closes a few seconds after it stops."
          />
          <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
            <Field label="Camera address (optional)">
              <Input
                value={host}
                onChange={(e) => setHost(e.target.value)}
                placeholder="Same as the carousel's Pi"
                aria-label="Camera address"
              />
            </Field>
            <Field label="Port">
              <NumField
                value={port ?? undefined}
                min={1}
                max={65535}
                ariaLabel="Camera port"
                onValue={setPort}
              />
            </Field>
          </div>
          <Button
            disabled={!dirty}
            onClick={() =>
              save({
                port: port != null && port > 0 ? port : DEFAULT_CAMERA_PORT,
                host: host.trim() || undefined,
              })
            }
          >
            <Save className="h-4 w-4" /> Save
          </Button>
          <div className="rounded-xl border border-border bg-background p-3 text-xs leading-relaxed text-muted-foreground">
            <p className="font-medium text-foreground">Setting up the Pi</p>
            <p className="mt-1 text-pretty">
              Plug a USB webcam into the Pi, then run once on the Pi:
            </p>
            <code className="mt-1.5 block overflow-x-auto whitespace-nowrap rounded-lg bg-secondary px-2 py-1.5 font-mono text-foreground">
              sudo ./pi-agent/camera/install-camera.sh
            </code>
            <p className="mt-1.5 text-pretty">
              The camera only runs while someone is watching. Nothing is recorded.
            </p>
          </div>
        </>
      )}
    </Section>
  )
}

/** Switch a unit between carousel, shelf storage and library. Role and spools are kept. */
export function UnitTypePicker({ node }: { node: StorageNode }) {
  const { state, dispatch } = useStore()
  const current: NodeType = node.type ?? "paternoster"
  const busy = !!state.job?.items.some((it) => !it.done && it.nodeId === node.id)
  const locked = !!node.twinSide || busy
  const options: { id: NodeType; title: string; description: string; icon: React.ReactNode }[] = [
    { id: "paternoster", title: "Carousel", description: "Motor-driven.", icon: <Server className="h-4 w-4" aria-hidden /> },
    { id: "shelf", title: "Shelf storage", description: "Manual, fixed slots.", icon: <Package className="h-4 w-4" aria-hidden /> },
    { id: "library", title: "Library", description: "Manual, one open row.", icon: <Library className="h-4 w-4" aria-hidden /> },
  ]
  const change = (to: NodeType) => {
    if (to === current || locked) return
    const label = options.find((o) => o.id === to)!.title.toLowerCase()
    const motorNote =
      current === "paternoster" ? " Its motor and Pi agent settings are cleared." : ""
    const roleNote = node.role === "master" ? " It stays the master." : ""
    if (confirm(`Change ${node.name} to ${label}? All spools are kept.${motorNote}${roleNote}`)) {
      dispatch({ type: "CHANGE_NODE_TYPE", id: node.id, nodeType: to })
    }
  }
  return (
    <div className="mt-3 flex flex-col gap-2">
      <span className="text-xs font-medium text-muted-foreground">Unit type</span>
      <div role="radiogroup" aria-label={`Unit type for ${node.name}`} className="grid grid-cols-3 gap-2">
        {options.map((o) => {
          const active = current === o.id
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={locked && !active}
              onClick={() => change(o.id)}
              className={cn(
                "flex flex-col items-start gap-0.5 rounded-lg border px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                active ? "border-primary bg-primary/10" : "border-border bg-background/50 hover:border-primary/50",
              )}
            >
              <span
                className={cn(
                  "flex items-center gap-1.5 text-sm font-semibold",
                  active ? "text-primary" : "text-foreground",
                )}
              >
                {o.icon} {o.title}
              </span>
              <span className="text-xs leading-relaxed text-muted-foreground">{o.description}</span>
            </button>
          )
        })}
      </div>
      {node.twinSide && (
        <p className="text-xs text-muted-foreground">Split the twin pair to change this unit&apos;s type.</p>
      )}
      {busy && <p className="text-xs text-muted-foreground">Finish the running job to change this unit&apos;s type.</p>}
    </div>
  )
}

/** Per-unit carousel type: each paternoster picks horizontal or vertical. */
export function CarouselTypePicker({ node }: { node: StorageNode }) {
  const { state, dispatch } = useStore()
  const orientation = carouselOrientation(state, node)
  const options: { id: CarouselOrientation; title: string; description: string }[] = [
    {
      id: "horizontal",
      title: "Horizontal carousel",
      description: "Shelves move up and down.",
    },
    {
      id: "vertical",
      title: "Vertical carousel",
      description: "Sections rotate CW / CCW.",
    },
  ]
  return (
    <div className="mt-3 flex flex-col gap-2">
      <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <RotateCw className="h-3.5 w-3.5" aria-hidden /> Carousel type
      </span>
      <div role="radiogroup" aria-label={`Carousel type for ${node.name}`} className="grid grid-cols-2 gap-2">
        {options.map((o) => {
          const active = orientation === o.id
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => dispatch({ type: "UPDATE_NODE", id: node.id, changes: { orientation: o.id } })}
              className={cn(
                "flex flex-col items-start gap-0.5 rounded-lg border px-3 py-2 text-left transition-colors",
                active ? "border-primary bg-primary/10" : "border-border bg-background/50 hover:border-primary/50",
              )}
            >
              <span className={cn("text-sm font-semibold", active ? "text-primary" : "text-foreground")}>
                {o.title}
              </span>
              <span className="text-xs leading-relaxed text-muted-foreground">{o.description}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function BalanceWarningSection() {
  const { state, dispatch } = useStore()
  const balance = balanceWarningSetting(state)
  const [threshold, setThreshold] = useState<number | null>(balance.thresholdGrams)
  const dirty = threshold != null && threshold > 0 && threshold !== balance.thresholdGrams
  const save = (changes: Partial<{ enabled: boolean; thresholdGrams: number }>) =>
    dispatch({ type: "UPDATE_SETTINGS", settings: { balanceWarning: { ...balance, ...changes } } })

  return (
    <Section icon={<Scale className="h-5 w-5 text-primary" />} title="Carousel balance">
      <Checkbox
        checked={balance.enabled}
        onChange={(v) => save({ enabled: v })}
        label="Warn when a shelf is out of balance"
        description="Shelves heavier or lighter than the average shelf by more than the limit turn red in the Shelf Overview, and a Rebalance button plans spool moves to even the load."
      />
      {balance.enabled && (
        <Field label="Allowed difference per shelf (g)">
          <div className="flex gap-2">
            <NumField
              value={threshold ?? undefined}
              min={1}
              max={20000}
              ariaLabel="Allowed weight difference per shelf in grams"
              onValue={setThreshold}
            />
            <Button disabled={!dirty} onClick={() => threshold != null && save({ thresholdGrams: threshold })}>
              <Save className="h-4 w-4" /> Save
            </Button>
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground text-pretty">
            Compared with the average shelf weight of the carousel. Example: 500 g flags a shelf more than half a
            spool heavier or lighter than the rest.
          </p>
        </Field>
      )}
    </Section>
  )
}

function Section({
  icon,
  title,
  children,
  danger,
  badge,
  badgeTone = "primary",
  locked,
  }: {
  icon: React.ReactNode
  title: string
  children: React.ReactNode
  danger?: boolean
  badge?: string
  badgeTone?: "primary" | "warning"
  /** Shown instead of the content: the section is visible but can't be opened. */
  locked?: string
  }) {
  if (locked) {
    return (
      <div className="rounded-2xl border border-border bg-card opacity-70" aria-disabled="true">
        <div className="flex items-center gap-2 p-4">
          {icon}
          <h2 className="flex flex-1 items-center gap-2 text-base font-semibold">
            {title}
            {badge && (
              <span className="rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                {badge}
              </span>
            )}
          </h2>
          <Lock className="h-5 w-5 text-muted-foreground" aria-label="Locked" />
        </div>
        <p className="px-4 pb-4 -mt-2 text-sm text-muted-foreground text-pretty">{locked}</p>
      </div>
    )
  }
  return (
    <details
      className={
        "group rounded-2xl border " +
        (danger ? "border-destructive/40 bg-destructive/5" : "border-border bg-card")
      }
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-2xl p-4 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        {icon}
        <h2 className="flex flex-1 items-center gap-2 text-base font-semibold">
  {title}
  {badge && (
  <span
  className={
  "rounded-full border px-2 py-0.5 text-xs font-medium " +
  (badgeTone === "warning"
  ? "border-warning/40 bg-warning/10 text-warning"
  : "border-primary/40 bg-primary/10 text-primary")
  }
  >
  {badge}
  </span>
  )}
  </h2>
        <ChevronDown
          className="h-5 w-5 text-muted-foreground transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div className="flex flex-col gap-4 px-4 pb-4">{children}</div>
    </details>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-border bg-background/50 p-3">
      <dt className="text-xs uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-mono text-2xl font-bold text-primary">{value}</dd>
    </div>
  )
}
