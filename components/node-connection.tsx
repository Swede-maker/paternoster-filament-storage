"use client"

import { useEffect, useRef } from "react"
import { useStore } from "@/lib/store"
import type { StorageNode } from "@/lib/types"
import { frameSide, parseEvent, type NodeCommand } from "@/lib/node-protocol"
import {
  moveDutyFor,
  homingDutyFor,
  approachDutyFor,
  loadBoostPctFor,
  boostDuty,
  DEFAULT_RAMP_PCT,
  servoPulsesPerRevFor,
  servoMaxPpsFor,
  servoMirrorBFor,
  servoSingleMotorFor,
  servoIgnoreAlarmFor,
  servoDriverFor,
  pulseDriveFor,
  pulseEnableActiveLowFor,
  pulseAlarmActiveLowFor,
  esp32LinkFor,
  esp32PortFor,
  esp32BaudFor,
  servoHoldTimeoutFor,
  sensorArmFor,
  homeTimeoutFor,
  shelfTimeoutFor,
} from "@/lib/filament"
import { nodeLoadGrams } from "@/lib/selectors"

/**
 * Owns the live connection to hardware nodes' Pi agents — via the app server.
 *
 * Rather than each browser opening its own `ws://<pi-ip>:<port>` socket (which
 * only works on devices that can reach the Pi's LAN IP and aren't blocked by
 * HTTPS mixed-content), every browser talks to THIS app's own origin:
 *   - downstream: an EventSource on `/api/pi/stream` (SSE) delivers Pi events
 *     and relay link-status.
 *   - upstream: `POST /api/pi/command` forwards commands.
 * The app server keeps the single WebSocket to the Pi and fans out to everyone,
 * so ANY device (phone on cellular, HTTPS, other subnet) can drive the carousel
 * as long as the server can reach the Pi.
 *
 * Renders nothing. Simulated nodes are ignored (they run on in-app timers).
 */

/** Send one command to a hardware node's agent through the app server's relay. */
export function sendNodeCommand(node: StorageNode, cmd: NodeCommand): Promise<boolean> {
  return fetch("/api/pi/command", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ip: node.ip,
      port: node.port,
      command: node.twinSide && node.system === "hardware" ? { ...cmd, side: node.twinSide } : cmd,
    }),
  })
    .then((res) => res.ok)
    .catch(() => false)
}

interface Conn {
  es: EventSource | null
  /** `${ip}:${port}#${connSeq}` — used to detect when a node changed. */
  key: string
  /** Whether the relay currently has a live socket to the Pi. */
  online: boolean
  // Command de-duplication so we don't spam the agent every render.
  homeSent: boolean
  gotoTarget: number | null
  /** True between sending a home/goto and receiving its arrived/homed. */
  commandActive: boolean
  /** True once an e-stop has been delivered for the current "stopped" state. */
  stopSent: boolean
}

export function NodeConnection() {
  const { state, dispatch } = useStore()
  const conns = useRef<Record<string, Conn>>({})
  // Keep the latest nodes list available to callbacks (which close over stale
  // state otherwise).
  const nodesRef = useRef<StorageNode[]>(state.nodes)
  nodesRef.current = state.nodes
  // Whole-state ref for the config push: the weight compensation needs the
  // spools (for grams) as well as the nodes.
  const stateRef = useRef(state)
  stateRef.current = state

  // --- Reconcile the set of open streams with the hardware nodes. ---
  const connectionSig = state.nodes
    .filter((n) => n.driver === "hardware")
    // Include connSeq so a manual "Reconnect" (which bumps it) re-opens the
    // stream for that node.
    .map((n) => `${n.id}@${n.ip}:${n.port}#${n.connSeq ?? 0}`)
    .join("|")

  useEffect(() => {
    const hardware = state.nodes.filter((n) => n.driver === "hardware")
    const wanted = new Map(hardware.map((n) => [n.id, `${n.ip}:${n.port}#${n.connSeq ?? 0}`]))

    const closeConn = (nodeId: string) => {
      const c = conns.current[nodeId]
      if (!c) return
      try {
        c.es?.close()
      } catch {
        // ignore
      }
      delete conns.current[nodeId]
    }

    const connect = (nodeId: string) => {
      const node = nodesRef.current.find((n) => n.id === nodeId)
      const c = conns.current[nodeId]
      if (!node || !c) return
      dispatch({ type: "NODE_LINK", nodeId, link: "checking" })

      const params = new URLSearchParams({
        ip: node.ip,
        port: String(node.port),
        shelves: String(node.storage.shelves),
      })
      let es: EventSource
      try {
        es = new EventSource(`/api/pi/stream?${params.toString()}`)
      } catch {
        dispatch({ type: "NODE_LINK", nodeId, link: "offline" })
        return
      }
      c.es = es

      // Relay link-status frames reflect the server↔Pi socket state.
      es.addEventListener("link", (e) => {
        const conn = conns.current[nodeId]
        if (!conn) return
        let status: string | undefined
        let reason: string | undefined
        try {
          const payload = JSON.parse((e as MessageEvent).data) as { status?: string; reason?: string }
          status = payload.status
          reason = payload.reason
        } catch {
          return
        }
        if (status === "online" || status === "checking" || status === "offline") {
          conn.online = status === "online"
          dispatch({ type: "NODE_LINK", nodeId, link: status, reason })
        }
      })

      // Pi event frames (raw agent JSON), forwarded verbatim by the relay.
      es.addEventListener("pi", (e) => {
        const conn = conns.current[nodeId]
        const raw = (e as MessageEvent).data as string
        const ev = parseEvent(raw)
        if (!ev) return
        // Twin carousels share one socket: motion frames carry `side` (none
        // means "left"). Skip the other half's frames; hello/net.* are global.
        const self = nodesRef.current.find((n) => n.id === nodeId)
        if (self?.twinSide && self.system === "hardware" && ev.type !== "hello" && !ev.type.startsWith("net")) {
          if ((frameSide(raw) ?? "left") !== self.twinSide) return
        }
        switch (ev.type) {
          case "hello":
            // The agent tells us here whether it is driving real GPIO. A
            // simulating agent reports perfect motion with idle motor pins, so
            // this is the only way to catch a carousel that "works" but never
            // physically moves.
            dispatch({
              type: "NODE_AGENT_MODE",
              nodeId,
              simulated: ev.simulated === true,
              reason: ev.simReason ?? undefined,
            })
            // The drive the Pi is physically wired for is decided at install
            // time (`install.sh --motor dc|servo` writes motor.json) and the
            // agent reports it here. The app used to push its own remembered
            // choice back on every connect, so a Pi reinstalled as DC was
            // silently flipped back to the servo backend by a stale setting.
            // The installer wins: adopt what the agent runs, and drop a
            // pulse-based positioning mode that a DC bridge cannot provide.
            if (ev.motorMode === "dc" || ev.motorMode === "servo") {
              const node = stateRef.current.nodes.find((n) => n.id === nodeId)
              const storedMode = node?.motorMode ?? "dc"
              const storedPos = node?.positionMode ?? "sensor"
              const needsPosReset = ev.motorMode === "dc" && storedPos !== "sensor"
              // Same rule for the PUL/DIR drive kind: `install.sh --pulse-drive`
              // writes it next to the mode, so a Pi reinstalled for a stepper
              // is not flipped back to "servo" wording by a stale node field.
              const agentDrive =
                ev.pulseDrive === "integrated-servo" ||
                ev.pulseDrive === "ac-servo" ||
                ev.pulseDrive === "closed-loop-stepper"
                  ? ev.pulseDrive
                  : undefined
              const driveDiffers = agentDrive !== undefined && node?.pulseDrive !== agentDrive
              if (node && (storedMode !== ev.motorMode || needsPosReset || driveDiffers)) {
                dispatch({
                  type: "UPDATE_NODE",
                  id: nodeId,
                  changes: {
                    motorMode: ev.motorMode,
                    ...(driveDiffers ? { pulseDrive: agentDrive } : {}),
                    ...(needsPosReset ? { positionMode: "sensor" as const } : {}),
                  },
                })
              }
            }
            // An agent without `role` predates paxnet: it will never send a
            // net.status and drops net.* on the floor. Say so instead of
            // leaving the network panel on "waiting" forever.
            if (ev.role === undefined) {
              dispatch({
                type: "NODE_NET_STATUS",
                nodeId,
                status: {
                  type: "net.status",
                  role: "master",
                  mode: "unknown",
                  error: `This Pi runs an older agent (${ev.firmware ?? "unversioned"}) without network support. Re-run pi-agent/install.sh on it to enable Wi-Fi management, hotspot fallback and slave provisioning.`,
                  at: Date.now(),
                },
              })
            }
            break
          // A `state` frame is the agent's opening summary on connect. It must
          // NOT be treated like a `pos` frame: the agent keeps position purely
          // in memory and resets to `current_shelf = 0, homed = False` on every
          // start, so a freshly (re)started agent reports a position it has not
          // actually verified. Adopting it overwrote the correct persisted shelf
          // on every browser refresh — and if the agent restarted mid-home the
          // number varied, which is why the jump looked random.
          //
          // An un-homed agent knows nothing about where the carousel is, so the
          // persisted position stays authoritative until it genuinely homes.
          case "state":
            if (ev.homed) {
              dispatch({ type: "NODE_POS", nodeId, currentShelf: ev.shelf })
            } else if (ev.positionKnown === false && ev.status === "idle") {
              // A freshly (re)started agent (e.g. after an update) assumes
              // shelf 0 and would plan its next move from there, so the
              // carousel stopped on the wrong shelf. Tell it the shelf this
              // app remembers. Software only: nothing moves. The agent takes
              // this once after start, and ignores it once it has moved,
              // homed or been corrected, so a late tab can't override it.
              const node = stateRef.current.nodes.find((n) => n.id === nodeId)
              if (node && node.machine.homed && node.machine.status === "idle" && !node.machine.fault) {
                void sendNodeCommand(node, { type: "setpos", shelf: node.machine.currentShelf, auto: true })
              }
            }
            break
          case "pos":
            // Real sensor crossing during motion — always authoritative.
            dispatch({ type: "NODE_POS", nodeId, currentShelf: ev.shelf })
            break
          case "sensor":
            // Live level of the physical shelf proximity sensor (GPIO), pushed
            // whenever it changes and once on connect. Drives the real-time
            // sensor lamp on the carousel.
            dispatch({ type: "NODE_SENSOR", nodeId, on: ev.on })
            break
          case "servo":
            // Servo drive status: ALM lines, agent-side tuning, jog progress.
            dispatch({ type: "NODE_SERVO", nodeId, servo: ev })
            break
          case "calibration":
            // Pulse calibration report: fresh run, or the agent's stored one
            // on connect. A run ends homed, so the `homed` frame that
            // accompanies a success clears the command state.
            dispatch({ type: "NODE_CALIBRATION", nodeId, calibration: ev })
            break
          case "sync":
            dispatch({ type: "NODE_SYNC", nodeId, driftPulses: ev.driftPulses })
            break
          case "arrived":
            if (conn) {
              conn.commandActive = false
              conn.gotoTarget = null
            }
            dispatch({ type: "NODE_ARRIVED", nodeId, shelf: ev.shelf })
            break
          case "homed":
            if (conn) {
              conn.commandActive = false
              conn.homeSent = false
            }
            dispatch({ type: "NODE_HOMED", nodeId, currentShelf: ev.shelf })
            break
          case "fault":
            if (conn) {
              conn.commandActive = false
              conn.gotoTarget = null
              conn.homeSent = false
            }
              dispatch({ type: "NODE_FAULT", nodeId, message: ev.message })
              break
            case "net.status":
              dispatch({ type: "NODE_NET_STATUS", nodeId, status: ev })
              break
            case "net.slaves":
              dispatch({ type: "NODE_NET_SLAVES", nodeId, slaves: ev.slaves })
              break
            case "net.result":
              dispatch({ type: "NODE_NET_RESULT", nodeId, result: ev })
              break
            case "net.scan":
              // Answered synchronously through POST /api/net/scan; nothing to store.
              break
          }
      })

      // SSE dropped (network blip). EventSource auto-reconnects; show "checking"
      // meanwhile and let the next `link` frame restore the true status.
      es.onerror = () => {
        const conn = conns.current[nodeId]
        if (!conn) return
        conn.online = false
        // This is the browser↔app-server hop failing, NOT the server↔Pi hop, so
        // it needs its own wording — the Pi may well be fine.
        dispatch({
          type: "NODE_LINK",
          nodeId,
          link: "checking",
          reason: "Lost the event stream from the app server — retrying…",
        })
      }
    }

    // Close streams for nodes that are gone or whose endpoint changed.
    for (const nodeId of Object.keys(conns.current)) {
      if (!wanted.has(nodeId) || wanted.get(nodeId) !== conns.current[nodeId].key) {
        closeConn(nodeId)
      }
    }

    // Open streams for new hardware nodes.
    for (const [nodeId, key] of wanted) {
      if (!conns.current[nodeId]) {
        conns.current[nodeId] = {
          es: null,
          key,
          online: false,
          homeSent: false,
          gotoTarget: null,
          commandActive: false,
          stopSent: false,
        }
        connect(nodeId)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionSig])

  // --- Translate machine intent into commands, sent via the relay. ---
  const intentSig = state.nodes
    .filter((n) => n.driver === "hardware")
    .map((n) => `${n.id}:${n.link}:${n.machine.status}:${n.machine.targetShelf}`)
    .join("|")

  useEffect(() => {
    // Delivery failure is surfaced by the lack of a resulting Pi event; the
    // relay keeps retrying its own socket independently.
    const post = (node: StorageNode, cmd: NodeCommand) => void sendNodeCommand(node, cmd)

    for (const node of state.nodes) {
      if (node.driver !== "hardware") continue
      const c = conns.current[node.id]
      if (!c) continue
      const m = node.machine

      // EMERGENCY STOP FIRST, and unconditionally.
      //
      // Checked BEFORE the `online` guard on purpose. A stop is a safety command,
      // so it must be attempted even when this client currently believes the link
      // is down: "we think it is offline" is not evidence the motor is off, and a
      // stale/flapping `online` flag must never be what swallows it. Every other
      // command still requires a live link (guard below).
      //
      // This branch did not exist. `EMERGENCY_STOP` puts the machine in the
      // dedicated "stopped" status, which is neither "homing", "moving" nor
      // "idle" — so it fell straight through this if/else chain and NO `stop`
      // was ever sent to the Pi. The browser showed the "Emergency stopped"
      // banner and froze its own animation while the real carousel carried on
      // turning, which is exactly what happens mid-homing: homing is a long
      // autonomous routine on the agent, so with no stop delivered it simply
      // ran to completion.
      //
      // Deliberately NOT gated on `c.commandActive`. That flag only tracks what
      // this app believes it started; an e-stop must also halt motion the app
      // did not initiate (a resumed routine, or an agent restarted mid-move).
      // Re-sending `stop` is idempotent and harmless.
      if (m.status === "stopped") {
        if (!c.stopSent) {
          post(node, { type: "stop" })
          c.stopSent = true
        }
        // Clear the command latches so RESUME re-issues home/goto rather than
        // assuming the in-flight command survived the stop.
        c.commandActive = false
        c.homeSent = false
        c.gotoTarget = null
        continue
      }
      c.stopSent = false

      // Everything past this point is a normal motion command, which is only
      // meaningful on a live link.
      if (!c.online) continue

      if (m.status === "homing") {
        if (!c.homeSent) {
          post(node, { type: "home" })
          c.homeSent = true
          c.commandActive = true
        }
      } else if (m.status === "moving") {
        if (m.targetShelf != null && c.gotoTarget !== m.targetShelf) {
          post(node, {
            type: "goto",
            shelf: m.targetShelf,
            ...(m.moveStep === 1 || m.moveStep === -1 ? { step: m.moveStep } : {}),
          })
          c.gotoTarget = m.targetShelf
          c.commandActive = true
        }
      } else if (m.status === "idle") {
        // Reached idle without an arrival/homed (e.g. the user cancelled a
        // job) — make sure the physical motor stops too.
        if (c.commandActive) {
          post(node, { type: "stop" })
          c.commandActive = false
        }
        c.homeSent = false
        c.gotoTarget = null
      }
      // awaiting-*-confirm: hold; nothing to send until the user proceeds.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intentSig])

  // --- Push machine settings (shelf count + motion tuning) to the agent. ---
  //
  // This effect did not exist, which is why the speed and soft-start sliders had
  // no effect on the hardware: they updated local state that only retimed the
  // on-screen animation, and no `config` command was ever sent. The agent kept
  // running on its built-in defaults.
  //
  // Keyed on the values themselves, so it re-sends whenever a slider moves and
  // also right after (re)connecting ��� a restarted Pi comes back on defaults and
  // must be told the current settings again.
  //
  // The link state MUST come from the store (`n.link`), not from
  // `conns.current[id].online`. `conns` is a ref: flipping `online` is a plain
  // mutation that triggers no re-render, so a signature built from it stays
  // frozen at whatever it was on mount ("off", since the map starts empty) and
  // this effect never re-fires on connect. Reading `n.link` — which is dispatched
  // to the store right beside that mutation — makes connect/disconnect a real
  // state change that recomputes the signature.
  //
  // The duties sent are the slider values PLUS the weight-compensation boost for
  // the carousel's current load, so the signature includes the boost: storing or
  // removing a spool changes the load, which changes the effective duty, which
  // must reach the Pi before the next move.
  const configSig = state.nodes
    .filter((n) => n.driver === "hardware")
    .map((n) => {
      const boost = loadBoostPctFor(n, nodeLoadGrams(state, n))
      return [
        n.id,
        n.link,
        n.storage.shelves,
        boostDuty(moveDutyFor(n), boost),
        boostDuty(homingDutyFor(n), boost),
        boostDuty(approachDutyFor(n), boost),
        n.rampPct ?? DEFAULT_RAMP_PCT,
        n.motorMode ?? "dc",
        servoPulsesPerRevFor(n),
        servoMaxPpsFor(n),
        servoMirrorBFor(n),
        servoSingleMotorFor(n),
        servoIgnoreAlarmFor(n),
        servoDriverFor(n),
        pulseDriveFor(n),
        pulseEnableActiveLowFor(n) ? 1 : 0,
        pulseAlarmActiveLowFor(n) ? 1 : 0,
        esp32LinkFor(n),
        esp32PortFor(n),
        esp32BaudFor(n),
        servoHoldTimeoutFor(n),
        sensorArmFor(n),
        homeTimeoutFor(n),
        shelfTimeoutFor(n),
        n.positionMode ?? "sensor",
        n.servoCarouselPulses ?? 0,
        n.servoIndexWindowPulses ?? 0,
        n.servoHomeResync === false ? 0 : 1,
        n.twinSide ?? "",
        n.twinReverse ? 1 : 0,
        state.settings.oneWayRotation ?? "off",
      ].join(":")
    })
    .join("|")

  useEffect(() => {
    // Debounced: dragging a slider fires a change per pixel, and each one would
    // otherwise be a POST to the Pi.
    const timer = setTimeout(() => {
      const snapshot = stateRef.current
      for (const node of snapshot.nodes) {
        if (node.driver !== "hardware") continue
        const boost = loadBoostPctFor(node, nodeLoadGrams(snapshot, node))
        // No ref-based online gate here either. The relay remembers motion
        // settings and replays them when the Pi reconnects, so sending while the
        // link is down is harmless (the route answers "Pi not connected") and
        // strictly better than dropping the operator's setting on the floor.
        void fetch("/api/pi/command", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ip: node.ip,
            port: node.port,
            command: {
              type: "config",
              shelves: node.storage.shelves,
              moveSpeed: boostDuty(moveDutyFor(node), boost),
              homingSpeed: boostDuty(homingDutyFor(node), boost),
              approachSpeed: boostDuty(approachDutyFor(node), boost),
              rampPct: node.rampPct ?? DEFAULT_RAMP_PCT,
              // Drive selection travels with every config so the agent can
              // initialise (or hot-swap to) the matching motor backend.
              motorMode: node.motorMode ?? "dc",
              servoPulsesPerRev: servoPulsesPerRevFor(node),
              servoMaxPps: servoMaxPpsFor(node),
              servoMirrorB: servoMirrorBFor(node),
              servoSingleMotor: servoSingleMotorFor(node),
              ...(node.twinSide ? { reverseDir: node.twinReverse ?? false } : {}),
              servoIgnoreAlarm: servoIgnoreAlarmFor(node),
              servoDriver: servoDriverFor(node),
              pulseDrive: pulseDriveFor(node),
              pulseEnableActiveLow: pulseEnableActiveLowFor(node),
              pulseAlarmActiveLow: pulseAlarmActiveLowFor(node),
              esp32Link: esp32LinkFor(node),
              esp32Port: esp32PortFor(node),
              esp32Baud: esp32BaudFor(node),
              servoHoldTimeoutS: servoHoldTimeoutFor(node),
              sensorArmS: sensorArmFor(node),
              homeTimeoutS: homeTimeoutFor(node),
              shelfTimeoutS: shelfTimeoutFor(node),
              positionMode: node.positionMode ?? "sensor",
              homeResync: node.servoHomeResync !== false,
              // Fixed travel direction for every goto; homing is never affected.
              oneWay: snapshot.settings.oneWayRotation ?? "off",
              // Our copy of the calibration, for an agent that lost its own.
              ...(node.servoCarouselPulses ? { servoCarouselPulses: node.servoCarouselPulses } : {}),
              ...(node.servoIndexWindowPulses ? { servoIndexWindowPulses: node.servoIndexWindowPulses } : {}),
              ...(node.twinSide && node.system === "hardware" ? { twin: true, side: node.twinSide } : {}),
            },
          }),
        }).catch(() => {
          // Settings are re-sent on the next change or reconnect.
        })
      }
    }, 250)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configSig])

  // Cleanup on unmount.
  useEffect(() => {
    const map = conns.current
    return () => {
      for (const id of Object.keys(map)) {
        try {
          map[id].es?.close()
        } catch {
          // ignore
        }
        delete map[id]
      }
    }
  }, [])

  return null
}
