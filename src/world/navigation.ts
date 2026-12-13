import { angleDiff, bearing, clamp, distance, type Point } from '../core/math'
import { network, type Place } from './city'
import { along, departure, heading, lateral, other, point, type Junction, type Road } from './network'

interface Leg {
  road: Road
  start: number
  end: number
}
export interface Waypoint extends Point {
  street: number
  action?: 'left' | 'right' | 'arrive' | 'reverse'
  lane?: number
  turnArc?: boolean
}
interface Tree {
  dist: Float64Array
  via: Int16Array
}
const cache = new Map<number, Tree>()
export interface Restriction extends Point {
  street: number
  yaw: number
  reason: 'closure' | 'oneway'
  target: number
  extra: number
}
// Keep at most the two destination trees for the current temporary closure.
const alternatives = new Map<number, Tree>()
let avoiding = -1

/** Shortest path trees are rooted at the destination, not the moving player. */
function routesTo(end: Junction, avoid = -1) {
  if (avoid >= 0 && avoiding !== avoid) {
    alternatives.clear()
    avoiding = avoid
  }
  const trees = avoid < 0 ? cache : alternatives
  const cached = trees.get(end.id)
  if (cached) return cached
  const size = network.nodes.length
  const dist = new Float64Array(size).fill(Infinity)
  const via = new Int16Array(size).fill(-1)
  const frontier = new Set([end.id])
  dist[end.id] = 0
  while (frontier.size) {
    let u = -1,
      best = Infinity
    for (const n of frontier)
      if (dist[n] < best) {
        u = n
        best = dist[n]
      }
    frontier.delete(u)
    const node = network.nodes[u]
    for (const road of node.roads) {
      if (road.id === avoid) continue
      const v = other(road, node).id,
        length = best + road.len
      if (length >= dist[v]) continue
      dist[v] = length
      via[v] = road.id
      frontier.add(v)
    }
  }
  const tree = { dist, via }
  if (trees === alternatives && trees.size >= 2) trees.clear()
  trees.set(end.id, tree)
  return tree
}
function path(from: Point, to: Point, legs?: Leg[], avoid = -1) {
  const first = network.nearest(from),
    last = network.nearest(to)
  const t = clamp(along(first, from), 0, first.len),
    u = clamp(along(last, to), 0, last.len)
  if (first === last) {
    legs?.push({ road: first, start: t, end: u })
    return Math.abs(t - u)
  }
  let start = first.a,
    end = last.a,
    best = Infinity
  for (const b of [last.a, last.b]) {
    const { dist } = routesTo(b, avoid)
    for (const a of [first.a, first.b]) {
      const len = (a === first.a ? t : first.len - t) + dist[a.id] + (b === last.a ? u : last.len - u)
      if (len < best) {
        best = len
        start = a
        end = b
      }
    }
  }
  if (legs && Number.isFinite(best)) {
    legs.push({ road: first, start: t, end: start === first.a ? 0 : first.len })
    const { via } = routesTo(end, avoid)
    while (start !== end) {
      const road = network.roads[via[start.id]]
      const forward = departure(road, start) > 0
      legs.push({ road, start: forward ? 0 : road.len, end: forward ? road.len : 0 })
      start = other(road, start)
    }
    legs.push({ road: last, start: end === last.a ? 0 : last.len, end: u })
  }
  return best
}
export function roadLength(from: Point, to: Point) {
  return path(from, to)
}
export function routeLength(path: Point[]) {
  let length = 0
  for (let i = 1; i < path.length; i++) length += distance(path[i - 1], path[i])
  return length
}

// Do not draw a diagonal across a divider. Keep the current corridor until
// the next gate, including when rerouting from the middle of a divided road.
function alignStart(from: Point, leg: Leg, dir: number, steps: Waypoint[]) {
  const { road, start, end } = leg
  const len = Math.abs(end - start)
  let side = lateral(road, from)
  const lane = dir * road.cycle
  // Leave a recessed entrance at right angles. A diagonal merge from the
  // doorway cuts through the guard booth beside it.
  if (side * dir > road.half + 0.55) {
    steps.push({ ...point(road, start, lane), street: road.id })
    return
  }
  if (Math.abs(side - lane) < 0.75 || len < 10) return
  let offset = 0
  for (const [lo, hi] of road.rails) {
    const before = dir > 0 ? lo - start : start - hi
    const after = dir > 0 ? hi - start : start - lo
    if (after < -0.45 || before > 9.5 || before >= len) continue
    if (Math.abs(Math.abs(side) - road.separator) < 0.38) {
      side = Math.sign(side) * (road.separator + 0.76)
      steps.push({ ...point(road, start, side), street: road.id })
    }
    offset = after + 1
    if (offset < len - 2) steps.push({ ...point(road, start + dir * offset, side), street: road.id })
  }
  if (offset + 2 < len)
    steps.push({
      ...point(road, start + dir * (offset + Math.min(8, (len - offset) * 0.65)), lane),
      street: road.id,
    })
}

/** Enter and leave the graph from the correct carriageways. Passing the
 * pin on the opposite side is not an arrival or a licence to cut across. */
function laneLegs(from: Point, to: Place, avoid: number) {
  const first = network.nearest(from),
    last = network.roads[to.street]
  const s = clamp(along(first, from), 0, first.len)
  const side = lateral(first, from)
  const dir = Math.abs(side) > 0.8 ? Math.sign(side) : Math.sign(to.position - s) || to.side
  if (first === last && dir === to.side && (to.position - s) * dir >= 0)
    return [{ road: first, start: s, end: to.position }]
  let a = dir > 0 ? first.b : first.a
  const b = to.side > 0 ? last.a : last.b
  const legs: Leg[] = [{ road: first, start: s, end: dir > 0 ? first.len : 0 }]
  const tree = routesTo(b, avoid)
  if (!Number.isFinite(tree.dist[a.id])) return laneLegs(from, to, -1)
  while (a !== b) {
    const road = network.roads[tree.via[a.id]],
      forward = road.a === a
    legs.push({ road, start: forward ? 0 : road.len, end: forward ? road.len : 0 })
    a = other(road, a)
  }
  legs.push({ road: last, start: to.side > 0 ? 0 : last.len, end: to.position })
  // OSM polyline subdivisions are not junctions. Continue to the next
  // intersection or end of the street before turning back.
  for (let i = 0; i + 1 < legs.length; i++) {
    const leg = legs[i]
    if (leg.road !== legs[i + 1].road) continue
    let node = leg.end === 0 ? leg.road.a : leg.road.b,
      prior = leg.road
    const extension: Leg[] = []
    while (node.roads.length === 2 && extension.length < 40) {
      const road = node.roads.find((r) => r !== prior)!
      if (road.id === avoid || road === leg.road) break
      const f = road.a === node
      extension.push({ road, start: f ? 0 : road.len, end: f ? road.len : 0 })
      prior = road
      node = other(road, node)
    }
    legs.splice(
      i + 1,
      0,
      ...extension,
      ...extension
        .slice()
        .reverse()
        .map(({ road, start, end }) => ({ road, start: end, end: start }))
    )
    i += 2 * extension.length
  }
  return legs
}
export function waypoints(from: Point, to: Place, avoid = -1): Waypoint[] {
  // Parking and stepping off move the player a metre along the kerb. They
  // have already arrived on this side; do not start a second lap.
  if (distance(from, to.stop) < 5.6 && lateral(network.roads[to.street], from) * to.side > 0)
    return [{ ...to.stop, action: 'arrive', street: to.street }]
  const legs = laneLegs(from, to, avoid)
  const points: Waypoint[] = []
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i],
      { road, start, end } = leg
    const dir = end > start || (start === end && end === road.len) ? 1 : -1
    const len = Math.abs(end - start)
    const at = (s: number, lat = dir * road.cycle): Waypoint => ({
      ...point(road, s, lat),
      street: road.id,
      lane: road.id,
    })
    if (i === 0) alignStart(from, leg, dir, points)
    else if (len > 13) points.push(at(start + dir * (dir === 1 ? road.a : road.b).radius * 0.71))
    const next = legs[i + 1]
    if (next) {
      const junction = dir === 1 ? road.b : road.a
      if (next.road === road) {
        const center = end - dir * Math.min(junction.radius * 0.78, len)
        for (let k = 0; k <= 8; k++) {
          const angle = (k * Math.PI) / 8
          points.push({
            ...at(center + dir * road.cycle * Math.sin(angle), dir * road.cycle * Math.cos(angle)),
            turnArc: k !== 0,
            action: k === 0 ? 'reverse' : undefined,
          })
        }
        continue
      }
      const bend = angleDiff(heading(next.road, next.end - next.start), heading(road, dir))
      if (len > junction.radius * 0.72 + 1) {
        const p = at(end - dir * junction.radius * 0.71)
        if (Math.abs(bend) > 0.57) {
          p.action = bend > 0 ? 'right' : 'left'
          p.street = next.road.id
        }
        points.push(p)
      }
    } else {
      points.push({ ...to.stop, action: 'arrive', street: road.id })
    }
  }
  return points
}
function offRoute(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x,
    dz = b.z - a.z
  const f = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1)
  return distance(p, { x: a.x + dx * f, z: a.z + dz * f })
}
export class Navigation {
  reroutes = 0
  restriction?: Restriction
  turns: Waypoint[] = []
  destination?: Place
  private last: Point = { x: 0, z: 0 }
  /** Discover the temporary sign only when it is in view. Dead ends and
   * bridges without a usable alternative are never selected for this event. */
  detour(p: Point, target: Place, reason: Restriction['reason']) {
    const legs: Leg[] = []
    const length = path(p, target.center, legs)
    if (legs.length < 3 || legs[0].road === legs[1].road) return
    const leg = legs[1],
      r = leg.road,
      dir = leg.end > leg.start ? 1 : -1
    const node = dir === 1 ? r.a : r.b
    if (node.roads.length < 3 || distance(p, node) > 46 || distance(p, node) < node.radius + 1) return
    const extra = path(p, target.center, undefined, r.id) - length
    if (extra < 5 || extra > 1000) return
    this.restriction = {
      ...point(r, leg.start + dir * (node.stop + 1), dir * r.cycle),
      street: r.id,
      yaw: heading(r, dir),
      reason,
      target: target.id,
      extra: Math.round(extra),
    }
    this.reroutes++
    this.update(p, target, true)
    return this.restriction
  }
  update(p: Point, target?: Place, force = false) {
    if (this.restriction && target && target.id !== this.restriction.target) this.restriction = undefined
    if (!target) {
      this.turns = []
      this.destination = undefined
      return
    }
    const first = this.turns[0]
    const road = first && network.roads[first.lane ?? first.street]
    const inCorridor =
      road &&
      !first.turnArc &&
      Math.abs(lateral(road, p)) <= road.half + 2.75 &&
      along(road, p) > -road.a.stop &&
      along(road, p) < road.len + road.b.stop &&
      (along(road, first) - along(road, this.last)) * (along(road, p) - along(road, this.last)) >= -10
    if (
      force ||
      target !== this.destination ||
      !this.turns.length ||
      (!inCorridor && offRoute(p, this.last, first) > Math.max(10, road.half + 3))
    ) {
      if (!force && this.destination === target && this.turns.length) this.reroutes++
      this.destination = target
      this.last = { x: p.x, z: p.z }
      this.turns = waypoints(p, target, this.restriction?.street)
    }
    while (this.turns.length > 1) {
      const q = this.turns[0]
      const link = network.roads[q.lane ?? q.street]
      const delta = along(link, q) - along(link, this.last)
      const passed =
        !q.turnArc &&
        Math.abs(delta) > 5 &&
        Math.abs(lateral(link, p)) <= link.half + 2.2 &&
        (along(link, p) - along(link, q)) * Math.sign(delta) >= 0
      if (!passed && distance(p, q) > (q.turnArc ? 1.14 : q.action ? 1.42 : 0.92)) break
      this.last = this.turns.shift()!
    }
  }
  instruction(p: Point) {
    let last = p,
      len = 0
    for (const waypoint of this.turns) {
      len += distance(last, waypoint)
      if (waypoint.action) return { waypoint, len, road: network.roads[waypoint.street] }
      last = waypoint
    }
  }
  direction(p: Point) {
    return this.turns.length ? bearing(p, this.turns[0]) : 0
  }
  remaining(p: Point) {
    return this.turns.length ? distance(p, this.turns[0]) + routeLength(this.turns) : 0
  }
}
