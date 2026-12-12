import { angleDiff, mod, type Point } from '../core/math'
import { network } from './city'
import { along, departure, heading, lateral, type Junction, type Road } from './network'

const PHASE = 77
export function signalAt(node: Junction, vertical: boolean, now: number) {
  // An all-red interval lets the tail of the previous queue clear.
  const phase = mod(now + node.i * 41 + node.j * 23 - 34 + (vertical ? 0 : PHASE), PHASE * 2)
  const green = PHASE - 12
  return { node, vertical, red: phase >= green, left: phase < green ? green - phase : PHASE * 2 - phase }
}
export function approaching(p: Point, angle: number, now: number) {
  for (const road of network.nearby(p)) {
    if (Math.abs(lateral(road, p)) > road.half + 0.2) continue
    const dir = Math.sin(angle) * road.ux - Math.cos(angle) * road.uz
    if (Math.abs(dir) < 0.55) continue
    const node = dir > 0 ? road.b : road.a
    if (!node.lights) continue
    const t = along(road, p)
    const gap = (dir > 0 ? road.len - t : t) - node.stop
    if (gap >= -0.001 && gap < 43) return { ...signalAt(node, road.vertical, now), gap, road }
  }
}

export interface Crossing {
  node: number
  road: number
  entered: number
  rightSide: boolean
}

/** Remember the entry light until the rider's actual path establishes the
 * manoeuvre. Turning the handlebar after crossing the junction doesn't undo it. */
export function crossingResult(entry: Crossing, p: Point): 'pending' | 'clear' | 'violation' {
  const node = network.nodes[entry.node],
    r = network.roads[entry.road]
  const dir = -departure(r, node)
  const forward = dir * (along(r, p) - (dir === 1 ? r.len : 0))
  const right = dir * lateral(r, p)
  if (forward < -node.stop - 0.12) return 'clear'
  if (forward > 0 || right < -r.half) return 'violation'
  if (entry.rightSide && right > r.half - 0.02) {
    const yaw = heading(r, dir)
    for (const out of node.roads) {
      const d = departure(out, node)
      const turn = angleDiff(heading(out, d), yaw)
      if (turn > 0.53 && turn < 2.75 && d * lateral(out, p) > 0.1 && Math.abs(lateral(out, p)) <= out.half + 0.4)
        return 'clear'
    }
  }
  if (right > node.radius + 0.8) return 'violation'
  return 'pending'
}
export function redEntry(p: Point, next: Point, r: Road, node: Junction, now: number): Crossing | undefined {
  const dir = -departure(r, node)
  const gap = (dir === 1 ? r.len - along(r, next) : along(r, next)) - node.stop
  if (gap < 0 && node.lights && signalAt(node, r.vertical, now).red)
    return { node: node.id, road: r.id, entered: now, rightSide: dir * lateral(r, p) > 0 }
}
