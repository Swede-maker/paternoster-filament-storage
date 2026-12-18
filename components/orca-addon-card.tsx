"use client"

import { useState } from "react"
import useSWR from "swr"
import { CircleAlert, Download, KeyRound, Trash2, Plug } from "lucide-react"
import { useStore } from "@/lib/store"
import { cn } from "@/lib/utils"
import type { OrcaAddon } from "@/lib/types"
import { ORCA_PLUGIN_FILENAME, buildOrcaPlugin } from "@/lib/orca-plugin"
import { Button } from "./ui/button"

/** 32 random bytes as hex. getRandomValues works on plain-http LAN pages too. */
function newAccessKey(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
}

function isLanUrl(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase()
    if (host.endsWith(".local")) return true
    const m = host.match(/^(\d+)\.(\d+)\.\d+\.\d+$/)
    if (!m) return false
    const [a, b] = [Number(m[1]), Number(m[2])]
    return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)
  } catch {
    return false
  }
}

function timeAgo(ms: number): string {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000))
  if (s < 60) return "just now"
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  return new Date(ms).toLocaleDateString()
}

interface SeenBody {
  lastSeenAt: number | null
  printer: string | null
}

const fetchSeen = (url: string) => fetch(url).then((r) => r.json() as Promise<SeenBody>)

export function OrcaAddonCard() {
  const { state, dispatch } = useStore()
  const addon = state.settings.addons?.orca
  const installed = addon?.installed === true

  const save = (patch: Partial<OrcaAddon>) => {
    const current: OrcaAddon = addon ?? { installed: false, token: "", allowPick: false }
    dispatch({
      type: "UPDATE_SETTINGS",
      settings: { addons: { ...state.settings.addons, orca: { ...current, ...patch } } },
    })
  }

  const install = () =>
    save({ installed: true, token: newAccessKey(), allowPick: false, baseUrl: addon?.baseUrl || window.location.origin })

  const remove = () => {
    if (!window.confirm("Remove the Orca addon? The plugin in Orca stops working. Your spools and settings are kept.")) return
    save({ installed: false, token: "", allowPick: false })
  }

  return (
    <article className="flex flex-col gap-4 rounded-xl border border-border bg-background p-4">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold">Orca Slicer link</h3>
          {installed && (
            <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary">Installed</span>
          )}
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground text-pretty">
          A plugin for Orca Slicer that shows what&apos;s loaded in each slot and finds the closest matching spools in your
          inventory. Works only on your home network. It never changes your Orca presets.
        </p>
      </div>

      {installed && addon ? (
        <InstalledOrca addon={addon} save={save} onRemove={remove} />
      ) : (
        <Button className="h-11 self-start" onClick={install}>
          <Download className="h-4 w-4" aria-hidden="true" /> Install
        </Button>
      )}
    </article>
  )
}

function InstalledOrca({
  addon,
  save,
  onRemove,
}: {
  addon: OrcaAddon
  save: (patch: Partial<OrcaAddon>) => void
  onRemove: () => void
}) {
  const { state } = useStore()
  const [address, setAddress] = useState(addon.baseUrl ?? "")
  const { data: seen } = useSWR<SeenBody>("/api/orca/seen", fetchSeen, { refreshInterval: 15000 })

  const commitAddress = () => {
    const clean = address.trim().replace(/\/+$/, "")
    setAddress(clean)
    if (clean !== addon.baseUrl) save({ baseUrl: clean })
  }

  const addressOk = /^https?:\/\/[^\s/]+/i.test(address.trim())
  const addressLan = addressOk && isLanUrl(address.trim())

  const download = () => {
    const source = buildOrcaPlugin(address.trim() || addon.baseUrl || "", addon.token)
    const url = URL.createObjectURL(new Blob([source], { type: "text/x-python" }))
    const a = document.createElement("a")
    a.href = url
    a.download = ORCA_PLUGIN_FILENAME
    a.click()
    URL.revokeObjectURL(url)
  }

  const rotateKey = () => {
    if (!window.confirm("Create a new key? The plugin you installed before stops working until you download it again.")) return
    save({ token: newAccessKey() })
  }

  const setOrcaName = (printerId: string, value: string) => {
    const next = { ...(addon.printerNames ?? {}) }
    const v = value.trim()
    if (v) next[printerId] = v
    else delete next[printerId]
    save({ printerNames: next })
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="flex items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
        <Plug className="h-4 w-4 shrink-0" aria-hidden="true" />
        {seen?.lastSeenAt
          ? `Orca last connected ${timeAgo(seen.lastSeenAt)}${seen.printer ? ` · ${seen.printer}` : ""}`
          : "Orca hasn't connected yet."}
      </p>

      <section className="flex flex-col gap-3" aria-labelledby="orca-setup">
        <h4 id="orca-setup" className="text-sm font-medium">
          Set up the plugin
        </h4>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="orca-address" className="text-xs font-medium">
            PAX address on your network
          </label>
          <input
            id="orca-address"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            onBlur={commitAddress}
            placeholder="http://192.168.1.20:3000"
            className="h-11 w-full rounded-lg border border-border bg-background px-3 font-mono text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          {!addressOk ? (
            <p className="text-xs text-destructive">Enter an address like http://192.168.1.20:3000</p>
          ) : !addressLan ? (
            <p className="flex items-start gap-1.5 text-xs text-muted-foreground text-pretty">
              <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              This doesn&apos;t look like a home-network address. Use the address of the Pi running PAX, as the computer
              with Orca would reach it.
            </p>
          ) : null}
        </div>

        <Button className="h-11 self-start" onClick={download} disabled={!addressOk}>
          <Download className="h-4 w-4" aria-hidden="true" /> Download Orca plugin
        </Button>

        <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-xs leading-relaxed text-muted-foreground">
          <li>
            In Orca, open <span className="font-medium text-foreground">Help → Show Configuration Folder</span>.
          </li>
          <li>
            Inside <span className="font-mono text-foreground">orca_plugins</span>, make a folder named{" "}
            <span className="font-mono text-foreground">pax_filament</span> and put{" "}
            <span className="font-mono text-foreground">{ORCA_PLUGIN_FILENAME}</span> in it.
          </li>
          <li>Restart Orca and allow the network permission it asks for.</li>
          <li>
            Open the Plugins dialog, choose <span className="font-medium text-foreground">PAX Filament</span> and run
            it. The panel docks on the right.
          </li>
        </ol>
      </section>

      {state.printers.length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="orca-printers">
          <div className="flex flex-col gap-1">
            <h4 id="orca-printers" className="text-sm font-medium">
              Printer names in Orca
            </h4>
            <p className="text-xs leading-relaxed text-muted-foreground text-pretty">
              Only needed when the printer preset in Orca has a different name than here.
            </p>
          </div>
          <ul className="flex flex-col gap-3">
            {state.printers.map((p) => (
              <li key={p.id} className="flex flex-col gap-1.5">
                <label htmlFor={`orca-name-${p.id}`} className="text-xs font-medium">
                  {p.name}
                </label>
                <input
                  id={`orca-name-${p.id}`}
                  defaultValue={addon.printerNames?.[p.id] ?? ""}
                  onBlur={(e) => setOrcaName(p.id, e.target.value)}
                  placeholder={`Same as here: ${p.name}`}
                  className="h-11 w-full rounded-lg border border-border bg-background px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-3" aria-labelledby="orca-features">
        <h4 id="orca-features" className="text-sm font-medium">
          Features
        </h4>
        <FeatureRow title="Show what's loaded" detail="Color, material, brand and grams left per slot." always />
        <FeatureRow title="Match colors from inventory" detail="Closest spools for the colors set in Orca." always />
        <FeatureRow title="Browse all filament" detail="Search the whole inventory by color, brand, material or place." always />
        <FeatureRow
          title="Allow pick orders"
          detail="Choose a spool for each tool or AMS slot in Orca and send it as an order. Nothing moves until someone presses Confirm order on a PAX screen."
          checked={addon.allowPick}
          onChange={(v) => save({ allowPick: v })}
        />
      </section>

      <div className="flex flex-col gap-2 border-t border-border pt-4 sm:flex-row">
        <Button variant="outline" className="h-11" onClick={rotateKey}>
          <KeyRound className="h-4 w-4" aria-hidden="true" /> Create new key
        </Button>
        <Button variant="outline" className="h-11 text-destructive" onClick={onRemove}>
          <Trash2 className="h-4 w-4" aria-hidden="true" /> Remove addon
        </Button>
      </div>
    </div>
  )
}

function FeatureRow({
  title,
  detail,
  checked = true,
  always = false,
  onChange,
}: {
  title: string
  detail: string
  checked?: boolean
  always?: boolean
  onChange?: (v: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm">{title}</p>
        <p className="text-xs leading-relaxed text-muted-foreground text-pretty">{detail}</p>
      </div>
      {always ? (
        <span className="shrink-0 rounded-md bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">On</span>
      ) : (
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-label={title}
          onClick={() => onChange?.(!checked)}
          className={cn(
            "relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border border-border transition-colors",
            checked ? "bg-primary" : "bg-secondary",
          )}
        >
          <span
            className={cn(
              "inline-block h-6 w-6 rounded-full shadow-sm transition-transform",
              checked ? "translate-x-7 bg-primary-foreground" : "translate-x-1 bg-muted-foreground",
            )}
          />
        </button>
      )}
    </div>
  )
}
