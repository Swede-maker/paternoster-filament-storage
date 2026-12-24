"use client"

import { useEffect, useRef, useState } from "react"
import * as THREE from "three"
import { OrbitControls } from "three/addons/controls/OrbitControls.js"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { Box, Eye, EyeOff, Loader2, Pause, Play, Rotate3d } from "lucide-react"
import type { AssemblyManual, Bend, Direction, ManualStep, StepMotion } from "@/lib/assembly-manuals"
import { cn } from "@/lib/utils"
import { aimAt, poseAt, type Aim } from "./manual-motion"

const SLIDE_MS = 1100
const DEFAULT_CAMERA: Direction = [0.5, 0.25, 1]
const NEW_PART = new THREE.Color("#4aa3ff")

type Part = {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  lines: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>
  color: THREE.Color
  /** Its place in the finished build. */
  home: THREE.Vector3
  /** Where the step being shown has it, and turned how: its home, unless the step bends it somewhere else. */
  place: THREE.Vector3
  turn: THREE.Quaternion
  /** Where a bend moves it from: its home, unless the step says it starts bent somewhere else. */
  start: THREE.Vector3
  startTurn: THREE.Quaternion
  /** Where a bend with frames has it in each frame, in order. */
  frames?: { place: THREE.Vector3; turn: THREE.Quaternion }[]
}

type Scene = {
  parts: Map<string, Part>
  /** `play`: "auto" when a step is opened, "asked" when the user wants to see it again. */
  show: (stepIndex: number, seeThrough: boolean, play: "auto" | "asked" | null, shelves: number) => void
  /** From this direction, at these parts. The whole model without them. */
  look: (from: Direction, at?: string[]) => void
  /** The step's animation: stop it where it is, go on, or go to a moment of it, in seconds. */
  pause: () => void
  resume: () => void
  seek: (time: number) => void
  /** Told where the animation is, as it plays and when it is stopped or moved; null when the step has none. */
  watch: (listener: (now: Timeline | null) => void) => () => void
  dispose: () => void
}

type Timeline = { step: number; time: number; seconds: number; paused: boolean }

/**
 * The manual's model as it stands after `step` (0 = first step): parts of
 * earlier steps in place, the step's own parts sliding in, later ones hidden.
 * Drag to rotate, scroll or pinch to zoom, right-drag or two fingers to move.
 */
export default function Manual3DView({
  manual,
  sizeId,
  step,
  shelves,
  className,
}: {
  manual: AssemblyManual
  sizeId: string
  step: number
  /** Parts there once for each shelf are shown this many times. */
  shelves: number
  className?: string
}) {
  const holder = useRef<HTMLDivElement>(null)
  const scene = useRef<Scene | null>(null)
  const [status, setStatus] = useState<"loading" | "ready" | "missing" | "failed">("loading")
  // null = automatic: see-through once there is something inside to look at.
  const [override, setOverride] = useState<boolean | null>(null)
  const shell = manual.shell ?? []
  const addsShell = manual.steps[step].adds?.some((name) => shell.includes(name)) ?? false
  // A step that hides part of the cabinet has made its own way to look in.
  const opened = manual.steps[step].hides?.some((name) => shell.includes(name)) ?? false
  const cabinetAway = shell.every((name) => manual.steps[step].hides?.includes(name))
  const seeThrough = override ?? (shell.length > 0 && !addsShell && !opened)
  const moves = Boolean(manual.steps[step].motion || (manual.steps[step].from && manual.steps[step].adds?.length))

  useEffect(() => {
    const el = holder.current
    if (!el) return
    let cancelled = false
    setStatus("loading")
    fetch(`/api/manuals/${manual.id}/${sizeId}`)
      .then(async (res) => {
        if (res.status === 404) return null
        if (!res.ok) throw new Error(`Server answered ${res.status}`)
        return new GLTFLoader().parseAsync(await res.arrayBuffer(), "")
      })
      .then((gltf) => {
        if (cancelled) return
        if (!gltf) return setStatus("missing")
        scene.current = createScene(el, gltf.scene, manual)
        setStatus("ready")
      })
      .catch(() => {
        // Also where a browser without WebGL ends up.
        if (!cancelled) setStatus("failed")
      })
    return () => {
      cancelled = true
      scene.current?.dispose()
      scene.current = null
    }
  }, [manual, sizeId])

  const shownStep = useRef(-1)
  useEffect(() => {
    if (status !== "ready" || !scene.current) {
      shownStep.current = -1
      return
    }
    const newStep = shownStep.current !== step
    if (newStep) {
      const camera = manual.steps[step].camera ?? (shownStep.current === -1 ? DEFAULT_CAMERA : null)
      if (camera) scene.current.look(camera, manual.steps[step].focus)
    }
    shownStep.current = step
    scene.current.show(step, seeThrough, newStep ? "auto" : null, shelves)
  }, [status, manual, step, seeThrough, shelves])

  return (
    <div className={cn("relative overflow-hidden rounded-xl border border-border bg-[#e9edf2] text-slate-700", className)}>
      <div
        ref={holder}
        role="img"
        aria-label={`3D view of step ${step + 1}: ${manual.steps[step].title}`}
        className="absolute inset-0 touch-none"
      />
      {status === "ready" ? (
        <>
          <p className="pointer-events-none absolute left-3 top-3 text-xs">Drag to rotate, pinch or scroll to zoom</p>
          {moves && scene.current && <TimelineBar scene={scene.current} step={step} />}
          <div className="absolute bottom-3 right-3 flex gap-2">
            {moves && (
              <ViewButton label="Show the step again" onClick={() => scene.current?.show(step, seeThrough, "asked", shelves)}>
                <Play className="h-5 w-5" />
              </ViewButton>
            )}
            {!cabinetAway && (
              <ViewButton
                label={seeThrough ? "Make the cabinet solid" : "Make the cabinet see-through"}
                pressed={seeThrough}
                onClick={() => setOverride(!seeThrough)}
              >
                {seeThrough ? <Eye className="h-5 w-5" /> : <EyeOff className="h-5 w-5" />}
              </ViewButton>
            )}
            <ViewButton
              label="Reset the view"
              onClick={() => {
                const last = manual.steps.slice(0, step + 1).findLast((s) => s.camera)
                scene.current?.look(last?.camera ?? DEFAULT_CAMERA, last?.focus)
              }}
            >
              <Rotate3d className="h-5 w-5" />
            </ViewButton>
          </div>
        </>
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center text-sm" role="status">
          {status === "loading" ? <Loader2 className="h-6 w-6 animate-spin" /> : <Box className="h-6 w-6" />}
          {status === "loading" && "Loading the 3D model…"}
          {status === "missing" && "This manual is not downloaded. Open Settings → Assembly Manual in PAX and download it, then reload this page."}
          {status === "failed" && "The 3D model could not be shown in this browser. The instructions still work."}
        </div>
      )}
    </div>
  )
}

/** Play or stop the step's animation, and drag along it to any moment. */
function TimelineBar({ scene, step }: { scene: Scene; step: number }) {
  const [now, setNow] = useState<Timeline | null>(null)
  const dragging = useRef<{ wasPaused: boolean } | null>(null)
  useEffect(() => scene.watch(setNow), [scene])
  if (!now || now.step !== step) return null
  const ended = now.paused && now.time >= now.seconds
  const label = now.paused ? (ended ? "Play the animation again" : "Play the animation") : "Pause the animation"
  const release = () => {
    if (!dragging.current) return
    if (!dragging.current.wasPaused) scene.resume()
    dragging.current = null
  }
  return (
    <div className="absolute bottom-3 left-3 right-[10.5rem] flex h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white/90 pl-1 pr-3 shadow-sm">
      <button
        type="button"
        title={label}
        aria-label={label}
        onClick={() => (now.paused ? scene.resume() : scene.pause())}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600"
      >
        {now.paused ? <Play className="h-5 w-5" /> : <Pause className="h-5 w-5" />}
      </button>
      <input
        type="range"
        aria-label="Where the animation is"
        min={0}
        max={now.seconds}
        step={0.01}
        value={now.time}
        // Stopped while it is dragged, and going on afterwards if it was playing.
        onPointerDown={() => {
          dragging.current = { wasPaused: now.paused }
          scene.pause()
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onChange={(e) => scene.seek(Number(e.target.value))}
        className="h-2 min-w-0 flex-1 cursor-pointer accent-sky-600"
      />
      <span className="shrink-0 whitespace-nowrap text-right text-xs tabular-nums">
        {now.time.toFixed(1)} / {now.seconds.toFixed(0)} s
      </span>
    </div>
  )
}

function ViewButton({
  label,
  pressed,
  onClick,
  children,
}: {
  label: string
  pressed?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "flex h-11 w-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600",
        pressed && "border-sky-500 bg-sky-50 text-sky-700",
      )}
    >
      {children}
    </button>
  )
}

function createScene(el: HTMLElement, model: THREE.Object3D, manual: AssemblyManual): Scene {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.domElement.style.display = "block"
  el.append(renderer.domElement)

  const world = new THREE.Scene()
  world.add(new THREE.HemisphereLight("#ffffff", "#8a94a3", 2))
  const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 100)
  // The light follows the viewer, so no side ever ends up in the dark.
  const lamp = new THREE.DirectionalLight("#ffffff", 1.8)
  lamp.position.set(0.6, 0.8, 1)
  camera.add(lamp)
  world.add(camera, model)

  const parts = new Map<string, Part>()
  const meshes: Part["mesh"][] = []
  model.traverse((o) => {
    if (o instanceof THREE.Mesh) meshes.push(o as Part["mesh"])
  })
  // The same part can be there more than once: the shape is shared, the colour is not.
  const edges = new Map<THREE.BufferGeometry, THREE.EdgesGeometry>()
  for (const mesh of meshes) {
    mesh.material = mesh.material.clone()
    const outline = edges.get(mesh.geometry) ?? new THREE.EdgesGeometry(mesh.geometry, 50)
    edges.set(mesh.geometry, outline)
    const lines = new THREE.LineSegments(
      outline,
      new THREE.LineBasicMaterial({ color: "#39424e", transparent: true }),
    )
    mesh.add(lines)
    parts.set(String(mesh.userData.part ?? mesh.name), { mesh, lines, color: mesh.material.color.clone(), home: mesh.position.clone(), place: mesh.position.clone(), turn: new THREE.Quaternion(), start: mesh.position.clone(), startTurn: new THREE.Quaternion() })
  }
  const box = new THREE.Box3().setFromObject(model)
  const sphere = box.getBoundingSphere(new THREE.Sphere())

  // Drawn only when something changes: an idle manual costs no battery.
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.minDistance = 0.1
  controls.maxDistance = sphere.radius * 8
  // Names on parts: HTML over the picture, moved to where their part is drawn.
  const layer = document.createElement("div")
  layer.className = "pointer-events-none absolute inset-0 overflow-hidden"
  el.append(layer)
  let labels: { tag: HTMLDivElement; part: Part; centre: THREE.Vector3; above?: boolean }[] = []
  const placeLabels = () => {
    const { clientWidth: w, clientHeight: h } = el
    for (const { tag, part, centre, above } of labels) {
      const at = centre.clone().applyMatrix4(part.mesh.matrixWorld).project(camera)
      const shown = part.mesh.visible && at.z < 1
      tag.style.display = shown ? "" : "none"
      if (shown) tag.style.transform = `translate(${((at.x + 1) / 2) * w}px, ${((1 - at.y) / 2) * h}px) translate(-50%, ${above ? "calc(-100% - 12px)" : "-50%"})`
    }
  }
  const draw = () => {
    renderer.render(world, camera)
    placeLabels()
  }
  controls.addEventListener("change", draw)

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = el
    if (!w || !h) return
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    draw()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(el)
  resize()

  let frame = 0
  const shell = new Set(manual.shell)
  // The step that mounts each part. Parts no step mentions stay hidden.
  const mountedIn = new Map<string, number>()
  manual.steps.forEach((s, i) => s.adds?.forEach((name) => mountedIn.set(name, i)))

  // Parts there once for each shelf, more of them than the user wants, are left out.
  let inModel = (name: string) => true

  /** Works out a view of some parts, or of the whole model. */
  const aim = (from: Direction, at?: string[], span = 0, shift?: Direction): Aim => {
    const around = new THREE.Box3()
    at?.forEach((name) => {
      const part = parts.get(name)
      if (!part || !inModel(name)) return
      part.mesh.geometry.computeBoundingBox()
      const own = part.mesh.geometry.boundingBox
      // Its scale is -1 in x for a mirrored part.
      if (own) around.union(own.clone().applyMatrix4(new THREE.Matrix4().compose(part.place, part.turn, part.mesh.scale)))
    })
    const { center, radius } = around.isEmpty() ? sphere : around.getBoundingSphere(new THREE.Sphere())
    const target = center.clone()
    if (shift) target.add(new THREE.Vector3(...shift))
    return { target, radius: Math.max(radius, span), from: new THREE.Vector3(...from).normalize() }
  }
  const place = ({ target, radius, from }: Aim) => {
    // Far enough to fit all of it, on narrow phones too.
    const vertical = THREE.MathUtils.degToRad(camera.fov) / 2
    const angle = Math.min(vertical, Math.atan(Math.tan(vertical) * camera.aspect))
    controls.target.copy(target)
    camera.position.copy(from).multiplyScalar((radius / Math.sin(angle)) * 1.02).add(target)
    controls.update()
  }

  /** The animation of the step shown: `start` is when it would have begun, had it played without a pause. */
  let player: {
    step: number
    seconds: number
    start: number
    /** Where it is stopped, in seconds; null while it plays. */
    pausedAt: number | null
    render: (time: number) => void
  } | null = null
  const listeners = new Set<(now: Timeline | null) => void>()
  const timeNow = () => (player ? (player.pausedAt ?? Math.min(player.seconds, (performance.now() - player.start) / 1000)) : 0)
  const tell = () => {
    const now = player && { step: player.step, time: timeNow(), seconds: player.seconds, paused: player.pausedAt !== null }
    for (const listener of listeners) listener(now)
  }
  const loop = () => {
    if (!player || player.pausedAt !== null) return
    const time = (performance.now() - player.start) / 1000
    player.render(time)
    if (time >= player.seconds) player.pausedAt = player.seconds
    else frame = requestAnimationFrame(loop)
    tell()
  }
  // Once the user takes hold of the view it is theirs; the animation goes on without moving it.
  let steered = false
  controls.addEventListener("start", () => {
    steered = true
  })

  /** Shows the first part of a wire: its triangles are in order along it. */
  const grow = ({ mesh, lines }: Part, drawn: number) => {
    const all = mesh.geometry.index?.count ?? 0
    mesh.geometry.setDrawRange(0, drawn >= 1 ? Infinity : Math.floor((all * drawn) / 3) * 3)
    lines.visible = drawn >= 1
  }

  /** Gets the step's animation ready, at `time` seconds, playing or stopped there. */
  const run = (step: number, motion: StepMotion, time: number, paused: boolean, resumed: boolean, bend?: ManualStep["bend"]) => {
    const bent = [...parts.values()].filter((part) => !part.place.equals(part.start) || !part.turn.equals(part.startTurn))
    const framed = [...parts.values()].filter((part) => part.frames)
    if (!resumed) steered = false
    const moving = new Set(motion.tracks.flatMap((track) => track.parts))
    // What the finished step looks like, to return to at the end.
    const finished = [...parts].map(([name, part]) => ({ name, part, visible: part.mesh.visible }))
    // Everything as it is at a moment: it can be asked for any moment, in any order.
    const render = (time: number) => {
      const done = time >= motion.seconds
      for (const { name, part, visible } of finished) {
        if (done) {
          // Also the place: a tab in the background skips frames, perhaps the last ones of a move.
          part.mesh.visible = visible
          part.mesh.position.copy(part.place)
          part.mesh.quaternion.copy(part.turn)
        } else if (moving.has(name)) part.mesh.visible = false
      }
      if (!done && bend?.frames) {
        // Straight through the frames, one after the other, at an even speed.
        const at = THREE.MathUtils.clamp((time - bend.from) / (bend.to - bend.from), 0, 1)
        for (const part of framed) {
          const all = part.frames!
          const k = at * (all.length - 1)
          const i = Math.min(Math.floor(k), all.length - 2)
          part.mesh.position.lerpVectors(all[i].place, all[i + 1].place, k - i)
          part.mesh.quaternion.slerpQuaternions(all[i].turn, all[i + 1].turn, k - i)
        }
      } else if (!done && bend) {
        const t = THREE.MathUtils.smoothstep(time, bend.from, bend.to)
        for (const part of bent) {
          part.mesh.position.lerpVectors(part.start, part.place, t)
          part.mesh.quaternion.slerpQuaternions(part.startTurn, part.turn, t)
        }
      }
      if (!done) {
        for (const { part } of motion.reveals) {
          const shown = parts.get(part)
          if (shown) shown.mesh.visible = motion.reveals.some((r) => r.part === part && time >= r.from && time < (r.to ?? Infinity))
        }
      }
      for (const { parts: names, from, to } of motion.grows ?? []) {
        const drawn = done ? 1 : THREE.MathUtils.clamp((time - from) / (to - from), 0, 1)
        for (const name of names) {
          const part = parts.get(name)
          if (part) grow(part, drawn)
        }
      }
      const revealed = new Set((motion.reveals ?? []).map((reveal) => reveal.part))
      for (const { parts: names, keys, spinAxis } of motion.tracks) {
        // Not there before its first key; after its last one it stays where that put it.
        if (done || time < keys[0].at) continue
        for (const name of names) {
          const part = parts.get(name)
          if (!part || !inModel(name)) continue
          poseAt(keys, time, part.mesh.position, part.mesh.quaternion, spinAxis)
          part.mesh.position.add(part.place)
          part.mesh.quaternion.multiply(part.turn)
          // A part that appears and disappears is there only when its reveals say so.
          if (!revealed.has(name)) part.mesh.visible = true
        }
      }
      if (!steered) place(aimAt(motion.views, time, aim))
      draw()
    }
    player = { step, seconds: motion.seconds, start: performance.now() - time * 1000, pausedAt: paused ? time : null, render }
    render(time)
    if (!paused) frame = requestAnimationFrame(loop)
    tell()
  }

  return {
    parts,
    show(stepIndex, seeThrough, play, shelves) {
      const current = manual.steps[stepIndex]
      inModel = (name) => manual.inModel?.(name, shelves, current) ?? true
      for (const part of parts.values()) {
        part.place.copy(part.home)
        part.turn.identity()
        part.start.copy(part.home)
        part.startTurn.identity()
        part.frames = undefined
      }
      const rise = current.bend?.rise
      const lift = rise ? (parts.get(rise.part)?.home.y ?? rise.y) - rise.y : 0
      const bendTo = (groups: Bend[], at: "place" | "start", turned: "turn" | "startTurn") => {
        for (const { parts: names, pivot, turn, move, axis = [1, 0, 0] } of groups) {
          const round = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...axis).normalize(), turn)
          const centre = new THREE.Vector3(...pivot)
          for (const name of names) {
            const part = parts.get(name)
            if (!part) continue
            part[at].copy(part.home).sub(centre).applyQuaternion(round).add(centre).add(new THREE.Vector3(move[0], move[1] + lift, move[2]))
            part[turned].copy(round)
          }
        }
      }
      bendTo(current.bend?.groups(shelves) ?? [], "place", "turn")
      bendTo(current.bend?.before?.(shelves) ?? [], "start", "startTurn")
      // A bend with frames: each part's place and turn in every frame, for the motion to go through.
      for (const [i, groups] of (current.bend?.frames?.(shelves) ?? []).entries()) {
        for (const { parts: names, pivot, turn, move, axis = [1, 0, 0] } of groups) {
          const round = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...axis).normalize(), turn)
          const centre = new THREE.Vector3(...pivot)
          for (const name of names) {
            const part = parts.get(name)
            if (!part) continue
            part.frames ??= []
            const place = part.home.clone().sub(centre).applyQuaternion(round).add(centre).add(new THREE.Vector3(move[0], move[1] + lift, move[2]))
            part.frames[i] = { place, turn: round }
          }
        }
      }
      const motion = typeof current.motion === "function" ? current.motion(shelves) : current.motion
      cancelAnimationFrame(frame)
      // Wires that were being drawn when the step was left.
      for (const step of manual.steps) {
        if (typeof step.motion !== "object") continue
        for (const name of step.motion.grows?.flatMap((g) => g.parts) ?? []) {
          const part = parts.get(name)
          if (part) grow(part, 1)
        }
      }
      // Changing how the cabinet looks must not stop what is playing, nor start what is stopped.
      const resume = play === null && player?.step === stepIndex ? { time: timeNow(), paused: player.pausedAt !== null } : null
      player = null
      layer.replaceChildren()
      labels = (current.labels ?? []).flatMap(({ part: name, text, above }) => {
        const part = parts.get(name)
        if (!part) return []
        const tag = document.createElement("div")
        tag.className = "absolute left-0 top-0 whitespace-nowrap rounded-md bg-white/90 px-2 py-0.5 text-xs font-semibold text-slate-800 shadow"
        tag.textContent = text
        layer.append(tag)
        part.mesh.geometry.computeBoundingBox()
        const box = part.mesh.geometry.boundingBox
        const centre = box?.getCenter(new THREE.Vector3()) ?? new THREE.Vector3()
        // Over its top, so that it hides nothing of the part.
        if (above && box) centre.y = box.max.y
        return [{ tag, part, above, centre }]
      })
      const from = new THREE.Vector3(...(current.from ?? [0, 0, 0]))
      const moving: Part[] = []
      for (const [name, part] of parts) {
        const at = mountedIn.get(name)
        const isNew = at === stepIndex
        const glass = seeThrough && shell.has(name)
        // A panel in front of the work: its edges stay clear, so it is still seen where it is.
        const pane = !glass && current.glass?.includes(name) === true
        const here = (at !== undefined && at <= stepIndex) || current.shows?.includes(name) === true
        part.mesh.visible = here && !current.hides?.includes(name) && inModel(name)
        part.mesh.position.copy(part.place)
        part.mesh.quaternion.copy(part.turn)
        const m = part.mesh.material
        m.color.copy(part.color)
        // A light shines by itself, whatever way it is turned.
        if (name.includes("-light-")) m.emissive.copy(part.color)
        // The cabinet is the starting point, not a part to look for, and an
        // animation already shows what is new.
        if (isNew && !shell.has(name) && !current.motion) m.color.lerp(NEW_PART, 0.65)
        m.transparent = glass || pane
        m.opacity = glass ? 0.12 : pane ? 0.3 : 1
        // Glass must not hide what is drawn behind it.
        m.depthWrite = !glass && !pane
        m.needsUpdate = true
        part.lines.material.opacity = glass ? 0.25 : pane ? 0.9 : 1
        if (isNew && current.from) moving.push(part)
      }
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      if (motion && resume) return run(stepIndex, motion, resume.time, resume.paused, true, current.bend)
      if (motion && (play === "asked" || (play === "auto" && !still))) return run(stepIndex, motion, 0, false, false, current.bend)
      // Not played: stopped at its end, where it can be played back from.
      if (motion) {
        run(stepIndex, motion, motion.seconds, true, false, current.bend)
        return
      }
      tell()
      if (play === null || (still && play === "auto") || moving.length === 0) return draw()
      const start = performance.now()
      const tick = (now: number) => {
        const t = Math.min(1, Math.max(0, now - start) / SLIDE_MS)
        const left = (1 - t) ** 3
        for (const part of moving) part.mesh.position.copy(from).multiplyScalar(left).add(part.place)
        draw()
        if (t < 1) frame = requestAnimationFrame(tick)
      }
      frame = requestAnimationFrame(tick)
    },
    pause() {
      if (!player || player.pausedAt !== null) return
      cancelAnimationFrame(frame)
      player.pausedAt = timeNow()
      tell()
    },
    resume() {
      if (!player || player.pausedAt === null) return
      // From the start again once it has played to its end.
      const from = player.pausedAt >= player.seconds ? 0 : player.pausedAt
      player.start = performance.now() - from * 1000
      player.pausedAt = null
      if (from === 0) player.render(0)
      frame = requestAnimationFrame(loop)
      tell()
    },
    seek(time) {
      if (!player) return
      const at = THREE.MathUtils.clamp(time, 0, player.seconds)
      if (player.pausedAt !== null) player.pausedAt = at
      else player.start = performance.now() - at * 1000
      player.render(at)
      tell()
    },
    watch(listener) {
      listeners.add(listener)
      tell()
      return () => listeners.delete(listener)
    },
    look(from, at) {
      steered = false
      place(aim(from, at))
      draw()
    },
    dispose() {
      cancelAnimationFrame(frame)
      observer.disconnect()
      controls.dispose()
      for (const { mesh, lines } of parts.values()) {
        mesh.geometry.dispose()
        mesh.material.dispose()
        lines.geometry.dispose()
        lines.material.dispose()
      }
      renderer.dispose()
      // Phones allow only a few of these at once; free it now, not eventually.
      renderer.forceContextLoss()
      renderer.domElement.remove()
      layer.remove()
    },
  }
}
