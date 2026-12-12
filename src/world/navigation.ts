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
  action?: 'left' | 'right' | 'arrive'
}
interface Tree {
  dist: Float64Array
  via: Int16Array
}
const cache = new Map<number, Tree>()

/** Shortest path trees are rooted at the destination, not the moving player. */
function routesTo(end: Junction) {
  const cached = cache.get(end.id)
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
      const v = other(road, node).id,
        length = best + road.len
      if (length >= dist[v]) continue
      dist[v] = length
      via[v] = road.id
      frontier.add(v)
    }
  }
  const tree = { dist, via }
  cache.set(end.id, tree)
  return tree
}
function path(from: Point, to: Point, legs?: Leg[]) {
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
    const { dist } = routesTo(b)
    for (const a of [first.a, first.b]) {
      const len = (a === first.a ? t : first.len - t) + dist[a.id] + (b === last.a ? u : last.len - u)
      if (len < best) {
        best = len
        start = a
        end = b
      }
    }
  }
  if (legs) {
    legs.push({ road: first, start: t, end: start === first.a ? 0 : first.len })
    const { via } = routesTo(end)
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

export function waypoints(from: Point, to: Place) {
  const legs: Leg[] = []
  path(from, to.center, legs)
  const points: Waypoint[] = []
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i],
      { road, start, end } = leg
    const dir = end > start ? 1 : -1
    const len = Math.abs(end - start)
    const at = (s: number, lat = dir * road.cycle): Waypoint => ({ ...point(road, s, lat), street: road.id })
    if (i === 0) alignStart(from, leg, dir, points)
    else if (len > 13) points.push(at(start + dir * (dir === 1 ? road.a : road.b).radius * 0.71))
    const next = legs[i + 1]
    if (next) {
      const junction = dir === 1 ? road.b : road.a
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
      if (dir !== to.side && len > 26) points.push(at(end - dir * 11))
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
  reroutes=0
  turns: Waypoint[] = []
  destination?: Place
  private last: Point = { x: 0, z: 0 }
  update(p: Point, target?: Place, force = false) {
    if (!target) {
      this.turns = []
      this.destination = undefined
      return
    }
    if (
      force ||
      target !== this.destination ||
      !this.turns.length ||
      offRoute(p, this.last, this.turns[0]) > 6.4
    ) {
      if(!force&&this.destination===target&&this.turns.length)this.reroutes++
      this.destination = target
      this.last = { x: p.x, z: p.z }
      this.turns = waypoints(p, target)
    }
    while (this.turns.length > 1 && distance(p, this.turns[0]) < (this.turns[0].action ? 1.1 : 0.67))
      this.last = this.turns.shift()!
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
