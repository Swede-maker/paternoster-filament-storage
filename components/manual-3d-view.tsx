"use client"

import { useEffect, useRef, useState } from "react"
import * as THREE from "three"
import { OrbitControls } from "three/addons/controls/OrbitControls.js"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { Box, Eye, EyeOff, Loader2, Play, Rotate3d } from "lucide-react"
import type { AssemblyManual, Direction } from "@/lib/assembly-manuals"
import { cn } from "@/lib/utils"

const SLIDE_MS = 1100
const DEFAULT_CAMERA: Direction = [0.5, 0.25, 1]
const NEW_PART = new THREE.Color("#4aa3ff")

type Part = {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  lines: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>
  color: THREE.Color
}

type Scene = {
  parts: Map<string, Part>
  show: (stepIndex: number, seeThrough: boolean, animate: boolean) => void
  /** From this direction, at these parts. The whole model without them. */
  look: (from: Direction, at?: string[]) => void
  dispose: () => void
}

/**
 * The manual's model as it stands after `step` (0 = first step): parts of
 * earlier steps in place, the step's own parts sliding in, later ones hidden.
 * Drag to rotate, scroll or pinch to zoom, right-drag or two fingers to move.
 */
export default function Manual3DView({
  manual,
  sizeId,
  step,
  className,
}: {
  manual: AssemblyManual
  sizeId: string
  step: number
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
  const seeThrough = override ?? (shell.length > 0 && !addsShell && !opened)
  const slides = Boolean(manual.steps[step].from && manual.steps[step].adds?.length)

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
    scene.current.show(step, seeThrough, newStep)
  }, [status, manual, step, seeThrough])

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
          <div className="absolute bottom-3 right-3 flex gap-2">
            {slides && (
              <ViewButton label="Show the step again" onClick={() => scene.current?.show(step, seeThrough, true)}>
                <Play className="h-5 w-5" />
              </ViewButton>
            )}
            {shell.length > 0 && (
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
  for (const mesh of meshes) {
    const lines = new THREE.LineSegments(
      new THREE.EdgesGeometry(mesh.geometry, 50),
      new THREE.LineBasicMaterial({ color: "#39424e", transparent: true }),
    )
    mesh.add(lines)
    parts.set(String(mesh.userData.part ?? mesh.name), { mesh, lines, color: mesh.material.color.clone() })
  }
  const box = new THREE.Box3().setFromObject(model)
  const sphere = box.getBoundingSphere(new THREE.Sphere())

  // Drawn only when something changes: an idle manual costs no battery.
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.minDistance = 0.1
  controls.maxDistance = sphere.radius * 8
  const draw = () => renderer.render(world, camera)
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

  return {
    parts,
    show(stepIndex, seeThrough, animate) {
      cancelAnimationFrame(frame)
      const current = manual.steps[stepIndex]
      const from = new THREE.Vector3(...(current.from ?? [0, 0, 0]))
      const moving: Part[] = []
      for (const [name, part] of parts) {
        const at = mountedIn.get(name)
        const isNew = at === stepIndex
        const glass = seeThrough && shell.has(name)
        const here = (at !== undefined && at <= stepIndex) || current.shows?.includes(name) === true
        part.mesh.visible = here && !current.hides?.includes(name)
        part.mesh.position.set(0, 0, 0)
        const m = part.mesh.material
        m.color.copy(part.color)
        // The cabinet is the starting point, not a part to look for.
        if (isNew && !shell.has(name)) m.color.lerp(NEW_PART, 0.65)
        m.transparent = glass
        m.opacity = glass ? 0.12 : 1
        // Glass must not hide what is drawn behind it.
        m.depthWrite = !glass
        m.needsUpdate = true
        part.lines.material.opacity = glass ? 0.25 : 1
        if (isNew && current.from) moving.push(part)
      }
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      if (!animate || still || moving.length === 0) return draw()
      const start = performance.now()
      const tick = (now: number) => {
        const t = Math.min(1, Math.max(0, now - start) / SLIDE_MS)
        const left = (1 - t) ** 3
        for (const part of moving) part.mesh.position.copy(from).multiplyScalar(left)
        draw()
        if (t < 1) frame = requestAnimationFrame(tick)
      }
      frame = requestAnimationFrame(tick)
    },
    look(from, at) {
      const aim = at ? new THREE.Box3() : box
      at?.forEach((name) => {
        const geometry = parts.get(name)?.mesh.geometry
        if (!geometry) return
        geometry.computeBoundingBox()
        if (geometry.boundingBox) aim.union(geometry.boundingBox)
      })
      const { center, radius } = aim.isEmpty() ? sphere : aim.getBoundingSphere(new THREE.Sphere())
      // Far enough to fit the whole model, on narrow phones too.
      const vertical = THREE.MathUtils.degToRad(camera.fov) / 2
      const angle = Math.min(vertical, Math.atan(Math.tan(vertical) * camera.aspect))
      controls.target.copy(center)
      camera.position
        .set(...from)
        .normalize()
        .multiplyScalar((radius / Math.sin(angle)) * 1.02)
        .add(center)
      controls.update()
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
    },
  }
}
