"use client"

import {
  ArrowUp,
  ArrowDown,
  Home,
  Loader2,
  OctagonX,
  Play,
  SlidersHorizontal,
  ChevronDown,
  AlertTriangle,
  RotateCw,
  RotateCcw,
} from "lucide-react"
import { isVerticalCarousel } from "@/lib/orientation"
import { useStore, type Action } from "@/lib/store"
import { activeNode, nodeLoadGrams } from "@/lib/selectors"
import {
  DEFAULT_RAMP_PCT,
  HOMING_DUTY_RATIO,
  MIN_LOAD_COMP_KG,
  MAX_LOAD_COMP_KG,
  MIN_LOAD_COMP_PCT,
  MAX_LOAD_COMP_PCT,
  DEFAULT_LOAD_COMP_PCT,
  homingDutyFor,
  moveDutyFor,
  approachDutyFor,
  loadBoostPctFor,
  boostDuty,
  formatGrams,
  isServoNode,
  servoGearRatioFor,
  servoSprocketRpmFor,
  formatRpm,
  } from "@/lib/filament"
import { Button } from "./ui/button"
import { cn } from "@/lib/utils"
import { usePersistentBoolean } from "@/lib/use-persistent"
import type { StorageNode } from "@/lib/types"
import { ServoJogPanel } from "./servo-jog-panel"
import { sendNodeCommand } from "./node-connection"
import { useState } from "react"

/**
 * "This is the shelf that is really at the window." Corrects the position in
 * the app and in the Pi agent WITHOUT moving the carousel, so a carousel that
 * lost track (e.g. one shelf off after an update) can be put right without a
 * full Home.
 */
function CorrectPosition({ node, vertical, disabled }: { node: StorageNode; vertical: boolean; disabled: boolean }) {
  const { dispatch } = useStore()
  const [open, setOpen] = useState(false)
  const [shelf, setShelf] = useState(node.machine.currentShelf)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const unit = vertical ? "section" : "shelf"
  const count = node.storage.shelves

  async function apply() {
    setError(null)
    if (node.driver === "hardware") {
      setSaving(true)
      const ok = await sendNodeCommand(node, { type: "setpos", shelf })
      setSaving(false)
      if (!ok) {
        setError("The Pi didn't get the correction. Nothing was changed; try again.")
        return
      }
    }
    dispatch({ type: "SET_NODE_POSITION", nodeId: node.id, shelf })
    setOpen(false)
  }

  if (!open) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          setShelf(node.machine.currentShelf)
          setError(null)
          setOpen(true)
        }}
        className="mt-2 text-xs text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground disabled:opacity-40"
      >
        Wrong {unit}? Correct it
      </button>
    )
  }

  return (
    <div className="mt-3 rounded-lg border border-border bg-card/60 p-2">
      <label className="block text-xs text-muted-foreground" htmlFor={`correct-${node.id}`}>
        Which {unit} is at the window right now?
      </label>
      <div className="mt-1.5 flex items-center gap-2">
        <select
          id={`correct-${node.id}`}
          value={shelf}
          onChange={(e) => setShelf(Number(e.target.value))}
          className="h-9 flex-1 rounded-md border border-border bg-background px-2 text-sm"
        >
          {Array.from({ length: count }, (_, i) => (
            <option key={i} value={i}>
              {vertical ? "Section" : "Shelf"} {i + 1}
            </option>
          ))}
        </select>
        <Button size="sm" disabled={disabled || saving} onClick={() => void apply()}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Set
        </Button>
        <Button size="sm" variant="ghost" disabled={saving} onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
      <p className="mt-1.5 text-[10px] leading-relaxed text-muted-foreground">
        Only updates where the app and the Pi think the carousel is. The carousel does not move. The next Home sets
        the position from the home sensor again.
      </p>
      {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
    </div>
  )
}

export function ManualControl({
  node: nodeProp,
  twin,
}: {
  node?: StorageNode
  /**
   * Twin "Both" view: every command issued from this panel (stop, jog, home,
   * resume, speed changes) is repeated for this second carousel as well.
   */
  twin?: StorageNode
} = {}) {
  const { state, dispatch: storeDispatch } = useStore()
  // Defaults to the shared active node (filament sidebar). The hardware sidebar
  // passes its own unit explicitly so the controls always match the carousel
  // shown, even if the shared active node briefly points elsewhere.
  const node = nodeProp ?? activeNode(state)
  const dispatch = (action: Action) => {
    storeDispatch(action)
    if (twin && "nodeId" in action && action.nodeId === node.id) {
      storeDispatch({ ...action, nodeId: twin.id } as Action)
    }
  }
  // Speed sliders start expanded; collapsing them frees sidebar space. The
  // choice is remembered per device.
  const [speedsOpen, setSpeedsOpen] = usePersistentBoolean("pax:manual:speedsOpen", true)
  const { currentShelf, homed, status } = node.machine
  const idle = status === "idle" && !state.job
  // A hardware unit whose Pi agent isn't connected cannot be commanded at all:
  // the store refuses the action, so the controls must say so rather than look
  // live and do nothing.
  const offline = node.driver === "hardware" && node.link !== "online"
  // "checking" (handshake still hanging) and "offline" (socket rejected/closed)
  // have OPPOSITE causes — dropped packets or a wrong address vs. nothing
  // listening — so they must never look the same while diagnosing.
  const checking = node.driver === "hardware" && node.link === "checking"
  // Jogging is RELATIVE ("one shelf up/down"), so unlike absolute shelf
  // navigation it does not need a home reference. Requiring `homed` here left a
  // carousel with a failed home completely immobile from the UI — the operator
  // could not nudge the motor to diagnose the very sensor fault that blocked
  // homing. The agent allows relative moves un-homed; the UI must not veto them.
  // In the "Both" view the other carousel must be ready too, or the jog would
  // silently move only one side.
  const twinIdle = !twin || (twin.machine.status === "idle" && twin.link === "online")
  const canJog = idle && !offline && twinIdle

  // Speed controls only apply to a motorized carousel, not manual shelf storage.
  const isCarousel = node.type !== "shelf"
  // Vertical carousels only exist in the filament area; hardware passes a twin
  // or its own node, but still follows the filament setting only when it is a
  // filament unit.
  const vertical = isCarousel && isVerticalCarousel(state, node)
  // Servo (PUL/DIR) drive: the same 0..1 speed fraction becomes a pulse rate
  // instead of a PWM duty, so the sliders are relabelled and the jog panel
  // appears. The motion commands themselves are identical in both modes.
  const servo = isCarousel && isServoNode(node)
  const speedUnit = servo ? "speed" : "PWM"
  // With a gearbox the sprocket speed is what the user can relate to the
  // carousel; without one it equals the motor speed, so the label just says rpm.
  const geared = servoGearRatioFor(node) !== 1
  const rpm = (fraction: number) =>
    `${formatRpm(servoSprocketRpmFor(node, fraction))} rpm${geared ? " sprocket" : ""}`
  const rampPct = node.rampPct ?? DEFAULT_RAMP_PCT
  // Resolved through the same helper the Pi is configured from, so the slider
  // shows the duty homing will actually use — including while it is tracking the
  // move duty, rather than sitting at a placeholder.
  const homingDuty = homingDutyFor(node)
  // Same helper the Pi is configured from, so the slider shows the duty the
  // final approach will actually use — including the default crawl.
  const approachDuty = approachDutyFor(node)
  // Weight compensation: live load in the carousel and the boost it earns at
  // the current kg-per-percent setting. Same helpers the Pi is configured from.
  const loadGrams = nodeLoadGrams(state, node)
  const loadCompOn = node.loadCompKg !== undefined
  const loadCompKg = node.loadCompKg ?? 3
  const loadCompPct = node.loadCompPct ?? DEFAULT_LOAD_COMP_PCT
  const boostPct = loadBoostPctFor(node, loadGrams)

  const statusLabel = (() => {
    switch (status) {
      case "homing":
        return "Homing…"
      case "moving":
        return "Moving…"
      case "awaiting-move-confirm":
        return "Waiting for confirm"
      case "awaiting-pick-confirm":
        return "Ready to pick"
      case "awaiting-store-confirm":
        return "Ready to store"
      case "stopped":
        return "Emergency stopped"
      default:
        if (node.machine.fault) return "Position lost — home required"
        return homed ? "Positioning OK" : "Not homed"
    }
  })()

  const busy =
    status === "homing" ||
    status === "moving" ||
    (!!twin && (twin.machine.status === "homing" || twin.machine.status === "moving"))
  // Emergency-stopped: frozen in place until the operator resumes or re-homes.
  const stopped = isCarousel && status === "stopped"
  // What "Continue task" will pick back up, so we can label it meaningfully.
  const resume = node.machine.resumeStatus
  const canResume =
    resume === "moving" ||
    resume === "homing" ||
    resume === "awaiting-move-confirm" ||
    resume === "awaiting-pick-confirm" ||
    resume === "awaiting-store-confirm"
  const resumeLabel =
    resume === "homing" ? "Resume homing" : resume === "moving" ? "Continue moving" : "Continue task"

  return (
    <section aria-label="Manual control" className="border-t border-border px-4 py-4">
      <h2 className="pb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Manual Control</h2>

      {/* Explain up front why the motion controls are dead, so a disconnected
          unit can't be mistaken for a broken one. */}
      {offline && (
        <div className="mb-3 rounded-xl border border-warning/40 bg-warning/10 p-3">
          <p className="text-sm font-semibold text-foreground">
            {checking ? "Connecting to Pi agent…" : "Pi agent not connected"}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {checking
              ? "The handshake has not completed. If it stays here, the packets are being dropped (firewall) or the address is wrong — a Pi that is up but idle refuses instantly instead."
              : (node.linkError ??
                "This unit is offline, so the motor cannot be commanded. Check the agent in Settings.")}
          </p>
          {/* The address the server is actually dialling — the fastest way to
              spot a unit still pointing at the wrong host. */}
          <p className="mt-2 font-mono text-[11px] text-muted-foreground/80">
            {`ws://${node.ip}:${node.port}`}
          </p>
        </div>
      )}

      {/* Connected but faking it. This is the dangerous case: everything looks
          healthy and motion animates normally while the motor never turns. */}
      {node.driver === "hardware" && node.link === "online" && node.agentSimulated && (
        <div className="mb-3 rounded-xl border border-destructive/50 bg-destructive/10 p-3">
          <p className="text-sm font-semibold text-foreground">Agent is simulating — motor will not move</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            The Pi agent is connected but reporting fake motion, so the app animates while the GPIO pins stay idle.
            {node.agentSimReason ? ` Reason: ${node.agentSimReason}` : ""}
          </p>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Remove <span className="font-mono">--simulate</span> from the service, or install the Pi 5 pin factory with{" "}
            <span className="font-mono">sudo apt install -y python3-lgpio</span>, then restart the agent.
          </p>
        </div>
      )}

      {/* Position lost after a fault and the operator chose "Not now" in the
          dialog. Keep the warning visible until they home: the carousel is
          parked with an unknown position and absolute moves are refused. */}
      {isCarousel && node.machine.fault && !busy && (
        <div className="mb-3 rounded-xl border-2 border-destructive bg-destructive/10 p-3">
          <div className="flex items-center gap-2 text-destructive">
            <OctagonX className="h-5 w-5 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-bold uppercase tracking-wider">Position lost</p>
              <p className="text-xs text-destructive/80 text-pretty">
                Stopped for safety and not moved since. Home the carousel to continue.
              </p>
            </div>
          </div>
          <p className="mt-2 font-mono text-[11px] leading-relaxed text-muted-foreground break-words">
            {node.machine.fault.message}
          </p>
          <Button
            size="md"
            className="mt-3 w-full"
            disabled={offline}
            onClick={() => {
              dispatch({ type: "HOME_START", nodeId: node.id })
            }}
          >
            <Home className="h-4 w-4" />
            Home Carousel
          </Button>
        </div>
      )}

      {/* First-time homing declined with "Not now". The unit is connected but
          does not know its position, so absolute moves are refused until the
          operator homes it from here. */}
      {isCarousel && !node.machine.fault && node.machine.homingRequest?.acknowledged && !homed && !busy && (
        <div className="mb-3 rounded-xl border-2 border-warning/60 bg-warning/10 p-3">
          <div className="flex items-center gap-2 text-warning">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-bold uppercase tracking-wider">Not homed yet</p>
              <p className="text-xs text-foreground/80 text-pretty">
                The carousel does not know which shelf is at the window. Clear the shelves, then home it to start
                using it.
              </p>
            </div>
          </div>
          <Button
            size="md"
            className="mt-3 w-full"
            disabled={offline}
            onClick={() => {
              dispatch({ type: "HOME_START", nodeId: node.id })
            }}
          >
            <Home className="h-4 w-4" />
            Home Carousel
          </Button>
        </div>
      )}

      {stopped ? (
        /* Frozen after an emergency stop: the carousel stays put until the
           operator explicitly resumes the task or re-homes. */
        <div className="rounded-xl border-2 border-destructive bg-destructive/10 p-3">
          <div className="flex items-center gap-2 text-destructive">
            <OctagonX className="h-5 w-5 shrink-0" />
            <div>
              <p className="text-sm font-bold uppercase tracking-wider">Emergency stopped</p>
              <p className="text-xs text-destructive/80">Carousel held at shelf {currentShelf + 1}. It won&apos;t move until you choose below.</p>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2">
            {canResume && (
              <Button size="md" className="w-full" onClick={() => dispatch({ type: "RESUME_MOVE", nodeId: node.id })}>
                <Play className="h-4 w-4" />
                {resumeLabel}
              </Button>
            )}
            <Button
              variant="outline"
              size="md"
              className="w-full"
              disabled={offline}
              onClick={() => {
                // The queued task is kept; it picks up again once homing finishes.
                dispatch({ type: "HOME_START", nodeId: node.id })
              }}
            >
              <Home className="h-4 w-4" />
              Home Carousel
            </Button>
          </div>
        </div>
      ) : (
        <>
          {/* Emergency stop — paternoster only. Always available so it can halt
              the carousel the instant something goes wrong; the carousel then
              freezes in place until resumed or re-homed. Sticky, so it stays in
              view when a low sidebar scrolls. */}
          {isCarousel && (
            <div className="mb-1 pb-2 lg:sticky lg:top-0 lg:bottom-0 lg:z-10 lg:-mt-2 lg:bg-panel lg:pt-2">
              <button
                type="button"
                onClick={() => dispatch({ type: "EMERGENCY_STOP", nodeId: node.id })}
                aria-label="Emergency stop carousel"
                className={cn(
                  "flex w-full items-center justify-center gap-2 rounded-xl border-2 border-destructive py-3 text-sm font-bold uppercase tracking-wider text-destructive transition-colors",
                  "bg-destructive/10 hover:bg-destructive hover:text-destructive-foreground active:scale-[0.99]",
                  busy && "animate-pulse",
                )}
              >
                <OctagonX className="h-5 w-5" />
                Emergency Stop
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={!canJog}
              onClick={() => dispatch({ type: "MANUAL_MOVE", nodeId: node.id, direction: "up" })}
              className="flex h-20 flex-col items-center justify-center gap-1 rounded-xl border border-border bg-secondary/40 text-foreground transition-colors hover:border-primary/50 hover:bg-secondary/70 disabled:opacity-40"
            >
              {vertical ? (
                <>
                  <RotateCcw className="h-6 w-6 text-primary" aria-hidden />
                  <span className="text-xs font-medium">Move CCW</span>
                  <span className="text-[10px] leading-none text-muted-foreground">CCW = CounterClockWise</span>
                </>
              ) : (
                <>
                  <ArrowUp className="h-6 w-6 text-primary" />
                  <span className="text-xs font-medium">Move Up</span>
                </>
              )}
            </button>
            <button
              type="button"
              disabled={!canJog}
              onClick={() => dispatch({ type: "MANUAL_MOVE", nodeId: node.id, direction: "down" })}
              className="flex h-20 flex-col items-center justify-center gap-1 rounded-xl border border-border bg-secondary/40 text-foreground transition-colors hover:border-primary/50 hover:bg-secondary/70 disabled:opacity-40"
            >
              {vertical ? (
                <>
                  <RotateCw className="h-6 w-6 text-primary" aria-hidden />
                  <span className="text-xs font-medium">Move CW</span>
                  <span className="text-[10px] leading-none text-muted-foreground">CW = ClockWise</span>
                </>
              ) : (
                <>
                  <ArrowDown className="h-6 w-6 text-primary" />
                  <span className="text-xs font-medium">Move Down</span>
                </>
              )}
            </button>
          </div>

          <Button
            variant="outline"
            size="md"
            className="mt-3 w-full"
            disabled={busy || offline}
            onClick={() => dispatch({ type: "HOME_START", nodeId: node.id })}
          >
            {status === "homing" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Home className="h-4 w-4" />}
            Home Carousel
          </Button>
        </>
      )}

      {isCarousel && (
        <div className="mt-4 rounded-xl border border-border bg-background/50 p-3">
          {/* Collapsible header: hides the four motor-speed sliders when you
              don't need to tune them, freeing sidebar space. */}
          <button
            type="button"
            onClick={() => setSpeedsOpen((v) => !v)}
            aria-expanded={speedsOpen}
            className="flex w-full items-center justify-between gap-2 text-left"
          >
            <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Motor Speed Settings
            </span>
            <ChevronDown
              className={cn(
                "h-4 w-4 text-muted-foreground transition-transform",
                speedsOpen ? "rotate-180" : "rotate-0",
              )}
            />
          </button>

          {!speedsOpen && (
            <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">
              Soft start, motor, homing, approach &amp; weight compensation hidden. Tap to adjust.
            </p>
          )}

          {speedsOpen && (
          <>
          {/* The "Carousel Speed" (seconds-per-shelf) slider used to sit here. It
              is gone: speed is set directly by the PWM duty slider, which is the
              single source of truth for how fast the motor turns. Two controls for
              one physical quantity meant the seconds-per-shelf value silently
              fought the duty the operator had actually dialled in. Position is
              known from homing plus shelf-sensor counting — never from elapsed
              time — so nothing here needs a seconds-per-shelf figure. */}

          {/* Acceleration ramp only — how gently the carousel gets moving, plus
              how gently it eases to the slower approach duty for the final shelf.
              It deliberately does NOT soften the stop: arrival cuts power the
              instant the shelf sensor triggers, because any ramp there keeps the
              motor driving after the flag is detected and carries it straight
              back out of the sensor window. */}
          <div className="mt-4 flex items-center justify-between">
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Soft start</p>
            <span className="font-mono text-xs text-foreground">
              {rampPct === 0 ? "Off" : `${rampPct}%`}
            </span>
          </div>
          <input
            type="range"
            aria-label="Soft start ramp intensity (percent)"
            min={0}
            max={100}
            step={5}
            value={rampPct}
            disabled={busy}
            onChange={(e) => dispatch({ type: "SET_NODE_RAMP", nodeId: node.id, rampPct: Number(e.target.value) })}
            className="mt-2 w-full accent-[var(--color-primary)] disabled:opacity-40"
          />
          <div className="flex justify-between text-[10px] uppercase tracking-wide text-muted-foreground">
            <span>Sharp</span>
            <span>Gentle</span>
          </div>
          <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
            {servo
              ? "Ramps the pulse rate up from standstill so the servos never jerk the chains. Stopping is always immediate — the pulse train halts the moment the shelf sensor triggers and the servos hold position."
              : "Affects starting only. Stopping is always immediate — the motor cuts the moment the shelf sensor triggers."}
          </p>

          {/* Direct PWM duty. The speed slider above is in seconds-per-shelf and
              its duty curve is clamped to 25–100%, which cannot express the very
              low duties a heavy carousel needs to stop coasting past the sensor
              flag. This sends the duty to the motor as-is. In servo mode the same
              fraction scales the pulse frequency instead. */}
          <div className="mt-4 flex items-center justify-between">
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Motor {speedUnit}</p>
            <span className="font-mono text-xs text-foreground">
              {node.pwmDuty === undefined ? "Auto" : `${Math.round(node.pwmDuty * 100)}%`}
              {servo && ` · ${rpm(moveDutyFor(node))}`}
            </span>
          </div>
          <input
            type="range"
            aria-label={servo ? "Motor speed as percent of the top pulse rate" : "Direct motor PWM duty (percent)"}
            min={5}
            max={100}
            step={1}
            value={Math.round((node.pwmDuty ?? moveDutyFor(node)) * 100)}
            disabled={busy}
            onChange={(e) =>
              dispatch({ type: "SET_NODE_PWM", nodeId: node.id, pwmDuty: Number(e.target.value) / 100 })
            }
            className="mt-2 w-full accent-[var(--color-primary)] disabled:opacity-40"
          />
          <div className="flex justify-between text-[10px] uppercase tracking-wide text-muted-foreground">
            <span>5%</span>
            <span>100%</span>
          </div>
          <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
            {servo
              ? "Scales the pulse rate the servos follow. Servos brake hard, so overshoot is rare; raise this until the chains start to skip, then back off. Set the top rate in Settings → Motor drive."
              : "Sets the motor speed directly. Lower it until the carousel stops overshooting the shelf sensor."}
          </p>

          {/* Homing duty, separate from the move duty above. Homing hunts a
              single index flag from an unknown start, so it is the move most
              likely to sail past its target — and the costliest to get wrong,
              because every later shelf position is measured from where homing
              decided "zero" is. Left untouched it tracks the move duty. */}
          <div className="mt-4 flex items-center justify-between">
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Homing {speedUnit}</p>
            <span className="font-mono text-xs text-foreground">
              {node.homingDuty === undefined
                ? `Auto · ${Math.round(homingDuty * 100)}%`
                : `${Math.round(homingDuty * 100)}%`}
              {servo && ` · ${rpm(homingDuty)}`}
            </span>
          </div>
          <input
            type="range"
            aria-label={servo ? "Homing speed as percent of the top pulse rate" : "Homing motor PWM duty (percent)"}
            min={5}
            max={100}
            step={1}
            value={Math.round(homingDuty * 100)}
            disabled={busy}
            onChange={(e) =>
              dispatch({
                type: "SET_NODE_HOMING_PWM",
                nodeId: node.id,
                homingDuty: Number(e.target.value) / 100,
              })
            }
            className="mt-2 w-full accent-[var(--color-primary)] disabled:opacity-40"
          />
          <div className="flex justify-between text-[10px] uppercase tracking-wide text-muted-foreground">
            <span>5%</span>
            <span>100%</span>
          </div>
          <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
            {node.homingDuty === undefined ? (
              <>Following Motor {speedUnit} at {Math.round(HOMING_DUTY_RATIO * 100)}%. Drag to set it yourself.</>
            ) : (
              <>
                Set manually.{" "}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    dispatch({ type: "SET_NODE_HOMING_PWM", nodeId: node.id, homingDuty: undefined })
                  }
                  className="underline underline-offset-2 transition-colors hover:text-foreground disabled:opacity-40"
                >
                  Follow Motor {speedUnit}
                </button>{" "}
                instead.
              </>
            )}
          </p>

          {/* Slow approach duty for the FINAL shelf. The carousel eases down to
              this speed just before the target so the shelf flag is caught gently
              instead of overshot. Separate from Motor PWM (the cruise between
              shelves): a heavy carousel wants a brisk cruise but a slow arrival. */}
          <div className="mt-4 flex items-center justify-between">
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Approach speed</p>
            <span className="font-mono text-xs text-foreground">
              {node.approachDuty === undefined
                ? `Auto · ${Math.round(approachDuty * 100)}%`
                : `${Math.round(approachDuty * 100)}%`}
              {servo && ` · ${rpm(approachDuty)}`}
            </span>
          </div>
          <input
            type="range"
            aria-label={servo ? "Slow approach speed for the final shelf (percent of top pulse rate)" : "Slow approach PWM duty for the final shelf (percent)"}
            min={5}
            max={100}
            step={1}
            value={Math.round(approachDuty * 100)}
            disabled={busy}
            onChange={(e) =>
              dispatch({
                type: "SET_NODE_APPROACH_PWM",
                nodeId: node.id,
                approachDuty: Number(e.target.value) / 100,
              })
            }
            className="mt-2 w-full accent-[var(--color-primary)] disabled:opacity-40"
          />
          <div className="flex justify-between text-[10px] uppercase tracking-wide text-muted-foreground">
            <span>Gentle</span>
            <span>Fast</span>
          </div>
          <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
            {node.approachDuty === undefined ? (
              <>Default gentle crawl. Drag to set the speed the carousel slows to before the target shelf.</>
            ) : (
              <>
                Set manually.{" "}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    dispatch({ type: "SET_NODE_APPROACH_PWM", nodeId: node.id, approachDuty: undefined })
                  }
                  className="underline underline-offset-2 transition-colors hover:text-foreground disabled:opacity-40"
                >
                  Reset to default
                </button>{" "}
                crawl.
              </>
            )}
          </p>

          {/* Weight compensation. The three duty sliders above are BASE values.
              A fuller carousel turns slower at the same duty, so this adds a
              boost to all three: every N kg of spools currently in the carousel
              earns +M% — and it is taken away again as spools are removed. The
              sliders keep showing the base; the boosted duties are what the Pi
              receives. */}
          <div className="mt-4 flex items-center justify-between">
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Weight compensation</p>
            <span className="font-mono text-xs text-foreground">
              {loadCompOn ? `+${loadCompPct}% per ${loadCompKg.toFixed(1)} kg` : "Off"}
            </span>
          </div>

          <div className="mt-2 flex items-center justify-between text-[10px] uppercase tracking-wide text-muted-foreground">
            <span>Every</span>
            <span className="font-mono text-foreground">{loadCompKg.toFixed(1)} kg</span>
          </div>
          <input
            type="range"
            aria-label="Weight compensation step: kilograms of load per boost step"
            min={MIN_LOAD_COMP_KG}
            max={MAX_LOAD_COMP_KG}
            step={0.1}
            value={loadCompKg}
            disabled={busy || !loadCompOn}
            onChange={(e) =>
              dispatch({ type: "SET_NODE_LOAD_COMP", nodeId: node.id, loadCompKg: Number(e.target.value) })
            }
            className="mt-1 w-full accent-[var(--color-primary)] disabled:opacity-40"
          />
          <div className="flex justify-between text-[10px] uppercase tracking-wide text-muted-foreground">
            <span>500 g</span>
            <span>10 kg</span>
          </div>

          <div className="mt-2 flex items-center justify-between text-[10px] uppercase tracking-wide text-muted-foreground">
            <span>Adds</span>
            <span className="font-mono text-foreground">+{loadCompPct}%</span>
          </div>
          <input
            type="range"
            aria-label="Weight compensation amount: percent of speed added per step"
            min={MIN_LOAD_COMP_PCT}
            max={MAX_LOAD_COMP_PCT}
            step={1}
            value={loadCompPct}
            disabled={busy || !loadCompOn}
            onChange={(e) =>
              dispatch({ type: "SET_NODE_LOAD_COMP_PCT", nodeId: node.id, loadCompPct: Number(e.target.value) })
            }
            className="mt-1 w-full accent-[var(--color-primary)] disabled:opacity-40"
          />
          <div className="flex justify-between text-[10px] uppercase tracking-wide text-muted-foreground">
            <span>1%</span>
            <span>10%</span>
          </div>
          {loadCompOn ? (
            <div className="mt-2 rounded-lg border border-border bg-card/60 p-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-muted-foreground">Load in carousel</span>
                <span className="font-mono text-foreground">{formatGrams(loadGrams)}</span>
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px]">
                <span className="text-muted-foreground">Speed boost</span>
                <span className={cn("font-mono", boostPct > 0 ? "text-primary" : "text-foreground")}>
                  +{boostPct}%
                </span>
              </div>
              <p className="mt-1.5 font-mono text-[10px] leading-relaxed text-muted-foreground">
                Sent to motor: move {Math.round(boostDuty(moveDutyFor(node), boostPct) * 100)}% · homing{" "}
                {Math.round(boostDuty(homingDuty, boostPct) * 100)}% · approach{" "}
                {Math.round(boostDuty(approachDuty, boostPct) * 100)}%
              </p>
            </div>
          ) : null}
          <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
            {loadCompOn ? (
              <>
                Adds +{loadCompPct}% to Motor, Homing and Approach for every {loadCompKg.toFixed(1)} kg of spools
                in the carousel, and lowers it again as spools are removed.{" "}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => dispatch({ type: "SET_NODE_LOAD_COMP", nodeId: node.id, loadCompKg: undefined })}
                  className="underline underline-offset-2 transition-colors hover:text-foreground disabled:opacity-40"
                >
                  Turn off
                </button>
                .
              </>
            ) : (
              <>
                Off — speeds are sent exactly as set above.{" "}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => dispatch({ type: "SET_NODE_LOAD_COMP", nodeId: node.id, loadCompKg: 3 })}
                  className="underline underline-offset-2 transition-colors hover:text-foreground disabled:opacity-40"
                >
                  Turn on
                </button>{" "}
                to speed the motor up as the carousel gets heavier.
              </>
            )}
          </p>
          </>
          )}
        </div>
      )}

          {/* Jog: per-motor chain alignment in exact pulses on the servo pair
              (plus ALM lamps); timed milliseconds on the DC carousel's one
              motor. */}
          {isCarousel && !stopped && <ServoJogPanel node={node} />}

      <div className="mt-4 rounded-xl border border-border bg-background/50 p-3">
        <p className="text-xs uppercase tracking-wider text-muted-foreground">Current Position</p>
        <p className="mt-0.5 font-mono text-2xl font-bold text-primary">
          {homed ? `${vertical ? "Section" : "Shelf"} ${currentShelf + 1}` : "—"}
        </p>
        <p className="mt-1 flex items-center gap-2 text-xs">
          <span
            className={cn(
              "h-2 w-2 rounded-full",
              busy ? "bg-warning animate-pulse" : homed ? "bg-success" : "bg-muted-foreground",
            )}
          />
          <span className={cn(busy ? "text-warning" : homed ? "text-success" : "text-muted-foreground")}>
            {statusLabel}
          </span>
        </p>
        {isCarousel && !twin && (
          <CorrectPosition node={node} vertical={vertical} disabled={!idle || offline || stopped} />
        )}
      </div>
    </section>
  )
}
