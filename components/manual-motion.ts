import * as THREE from "three"
import type { Direction, MotionKey, StepMotion } from "@/lib/assembly-manuals"

const ease = (t: number) => t * t * (3 - 2 * t)
const X = new THREE.Vector3(1, 0, 0)
const Y = new THREE.Vector3(0, 1, 0)
const AXES = { x: X, y: Y, z: new THREE.Vector3(0, 0, 1) }

/** Where a moving part is at a moment: how far from its place, and how it is turned. */
export function poseAt(keys: MotionKey[], time: number, offset: THREE.Vector3, turn: THREE.Quaternion, spinAxis: keyof typeof AXES = "x") {
  const next = keys.findIndex((key) => key.at > time)
  const b = keys[next === -1 ? keys.length - 1 : next]
  const a = next === -1 ? b : keys[Math.max(0, next - 1)]
  const t = a === b ? 0 : (time - a.at) / (b.at - a.at)
  const mix = (from = 0, to = 0, amount = t) => from + (to - from) * amount

  offset.set(...a.offset).lerp(new THREE.Vector3(...b.offset), ease(t))
  // Leans away from the x axis in a direction that goes round: a pencil drawn along the edge of a hole.
  const round = mix(a.swirl, b.swirl) * 2 * Math.PI
  turn.setFromAxisAngle(new THREE.Vector3(0, Math.cos(round), Math.sin(round)), THREE.MathUtils.degToRad(mix(a.lean, b.lean, ease(t))))
  if (a.fromOutside) turn.premultiply(new THREE.Quaternion().setFromAxisAngle(Y, Math.PI))
  turn.multiply(new THREE.Quaternion().setFromAxisAngle(AXES[spinAxis], mix(a.spin, b.spin) * 2 * Math.PI))
}

export type Aim = { target: THREE.Vector3; radius: number; from: THREE.Vector3 }

/** Where the camera is at a moment. `aim` works out a view; the first one is where it starts. */
export function aimAt(views: StepMotion["views"], time: number, aim: (from: Direction, at?: string[], span?: number, shift?: Direction) => Aim): Aim {
  const [first, ...rest] = views
  let now = aim(first.camera, first.focus, first.span, first.shift)
  for (const view of rest) {
    const t = Math.min(1, (time - (view.at - view.glide)) / view.glide)
    if (t <= 0) break
    const to = aim(view.camera, view.focus, view.span, view.shift)
    now = {
      target: now.target.clone().lerp(to.target, ease(t)),
      radius: THREE.MathUtils.lerp(now.radius, to.radius, ease(t)),
      from: now.from.clone().lerp(to.from, ease(t)).normalize(),
    }
  }
  return now
}
