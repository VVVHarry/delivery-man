import { hourOf, raining } from '../core/clock'
import { angleDiff, clamp, distance, PI, seeded, type Point } from '../core/math'
import { districtAt, network } from '../world/city'
import { wallAt } from '../world/land'
import { departure, fromNode, heading, other, roadDistance, type Junction, type Road } from '../world/network'
import { signalAt } from '../world/signals'
import type { Pose } from '../ride/controller'

export type Kind = 'car' | 'van' | 'truck' | 'courier' | 'cycle' | 'foot'
export type Impact = 'truck' | 'vehicle' | 'rider' | 'pedestrian' | 'kerb' | 'barrier' | 'wall' | 'tree'
export interface Collision {
  kind: Impact
  minor?: boolean
  speed: number
  side: number
  actorId?: number
  elderly?: boolean
  normal?: number
}
export interface Reaction {
  age: number
  fallen: boolean
  side: number
}
export interface Pedestrian extends Pose {
  id: number
  elderly: boolean
  pelican: boolean
  reaction?: Reaction
}
export interface Honk {
  x: number
  z: number
  heavy: boolean
}
interface Arc {
  start: Point
  handle: Point
  end: Point
  length: number
  at: number
}
export interface Agent extends Pedestrian {
  kind: Kind
  halfLength: number
  halfWidth: number
  road: Road
  dir: number
  s: number
  lane: number
  cruise: number
  desired: number
  next: Road
  arc?: Arc
  waiting: number
  jammed: number
  touching?: boolean
  blocked: boolean
  braking: boolean
  pass: number
  mergeAt: number
  offset: number
  flash: number
  nextHorn: number
}
export const motor = (a: Agent) => a.kind === 'car' || a.kind === 'van' || a.kind === 'truck'
const goal = (a: Agent) => (a.dir > 0 ? a.road.b : a.road.a)
const lane = (r: Road, kind: Kind, outer: boolean) => {
  if (kind === 'foot') return r.half + 1.51
  if (kind === 'courier' || kind === 'cycle') return r.cycle
  if (r.kind === 'alley') return 1.46
  if (outer && r.separator > 6) return 5.03
  return 1.93
}

// Cache a continuous path around planters, guard booths and street trees on
// each pavement. Start stepping towards the kerb before reaching an obstacle.
const sidewalks = new Map<number, Float32Array>()
function walkingOffset(r: Road, dir: number, s: number) {
  const key = (r.id + 1) * dir
  let path = sidewalks.get(key)
  if (!path) {
    path = new Float32Array(Math.ceil(r.len * 2) + 1)
    const start = dir > 0 ? r.a : r.b
    for (let i = 0; i < path.length; i++) {
      const p = fromNode(r, start, i * 0.5, lane(r, 'foot', false))
      if (wallAt(p.x, p.z, 0.54)) path[i] = -1.86
    }
    for (let i = 1; i < path.length; i++) path[i] = Math.min(path[i], path[i - 1] + 0.29)
    for (let i = path.length - 2; i >= 0; i--) path[i] = Math.min(path[i], path[i + 1] + 0.29)
    sidewalks.set(key, path)
  }
  const t = clamp(s * 2, 0, path.length - 1),
    i = Math.floor(t)
  return path[i] + ((path[i + 1] ?? path[i]) - path[i]) * (t - i)
}

export function agent(kind: Kind, road: Road, dir: number, s: number, id = 0, outer = false): Agent {
  const l = lane(road, kind, outer)
  const offset = kind === 'foot' ? walkingOffset(road, dir, s) : 0
  const p = fromNode(road, dir > 0 ? road.a : road.b, s, l + offset)
  const large = kind === 'truck',
    small = kind === 'courier' || kind === 'cycle',
    foot = kind === 'foot'
  const speed = foot ? 1.27 : small ? (kind === 'cycle' ? 4.19 : 6.8) : large ? 9.54 : 11.9
  return {
    ...p,
    id,
    kind,
    elderly: kind === 'foot' && id % 6 === 2,
    pelican: false,
    road,
    dir,
    s,
    yaw: heading(road, dir),
    speed,
    desired: speed,
    cruise: speed,
    lane: l,
    halfLength: large ? 3.61 : foot ? 0.24 : small ? 0.85 : 2.12,
    halfWidth: large ? 1.16 : foot ? 0.22 : small ? 0.34 : 0.95,
    next: road,
    waiting: 0,
    jammed: 0,
    blocked: false,
    braking: false,
    pass: 0,
    mergeAt: 0,
    offset,
    flash: 0,
    nextHorn: 0,
  }
}

function nextRoad(a: Agent, random: () => number) {
  const end = goal(a)
  let best = -Infinity
  for (const out of end.roads) {
    if (out === a.road) continue
    const turn = Math.abs(angleDiff(heading(out, departure(out, end)), a.yaw))
    const score =
      (PI - turn) * 0.39 +
      random() * (a.kind === 'foot' ? 1.2 : 1.64) -
      Number(out.kind === 'alley' && motor(a)) * 2.2 -
      Number(out.kind === 'bridge' && a.kind === 'foot') * 2
    if (score > best) {
      a.next = out
      best = score
    }
  }
}

function turnArc(a: Agent, n: Junction): Arc {
  const d = departure(a.next, n),
    out = heading(a.next, d)
  const lateral = lane(a.next, a.kind, a.lane > 3 && motor(a))
  const end = fromNode(a.next, n, n.stop, lateral + (a.kind === 'foot' ? walkingOffset(a.next, d, n.stop) : 0))
  const incoming = heading(a.road, a.dir)
  const bend = angleDiff(out, incoming)
  const tangent = clamp(n.stop - Math.tan(bend * 0.5) * (a.lane + lateral) * 0.5, 2, n.stop * 1.6)
  const start = fromNode(a.road, n, n.stop, -a.lane)
  const handle = { x: start.x + Math.sin(incoming) * tangent, z: start.z - Math.cos(incoming) * tangent }
  const length = (distance(start, end) + distance(start, handle) + distance(handle, end)) * 0.5
  return { start, handle, end, length: Math.max(2, length), at: 0 }
}
function arcPoint(arc: Arc, u: number) {
  const v = 1 - u
  return {
    x: v * v * arc.start.x + 2 * u * v * arc.handle.x + u * u * arc.end.x,
    z: v * v * arc.start.z + 2 * u * v * arc.handle.z + u * u * arc.end.z,
  }
}
function beginTurn(a: Agent, n: Junction) {
  a.arc = turnArc(a, n)
  if (!motor(a)) {
    a.arc.start = { x: a.x, z: a.z }
    const arc = a.arc
    for (let t = 0; t < 1; t += 0.32 / arc.length) {
      const p = arcPoint(arc, t)
      if (a.road === a.next || wallAt(p.x, p.z, 0.42)) {
        arc.handle = a.road === a.next ? fromNode(a.road, n, n.stop * 0.65) : { x: n.x, z: n.z }
        arc.length =
          (distance(arc.start, arc.handle) + distance(arc.handle, arc.end) + distance(arc.start, arc.end)) * 0.5
        break
      }
    }
  }
  a.pass = a.offset = a.mergeAt = 0
  a.lane = lane(a.next, a.kind, a.lane > 3 && motor(a))
}

function move(a: Agent, dt: number, random: () => number) {
  const n = goal(a),
    travel = dt * a.speed
  if (a.arc) {
    const arc = a.arc
    const u = clamp((arc.at += travel / arc.length), 0, 1)
    const { x, z } = arcPoint(arc, u)
    if (travel > 0.00001) a.yaw = Math.atan2(x - a.x, a.z - z)
    a.x = x
    a.z = z
    if (u >= 1) {
      a.road = a.next
      a.dir = departure(a.road, n)
      a.s = n.stop
      a.arc = undefined
      if (a.kind === 'foot') a.offset = walkingOffset(a.road, a.dir, a.s)
      a.yaw = heading(a.road, a.dir)
      nextRoad(a, random)
    }
    return
  }
  const next = a.s + travel
  if (next > a.mergeAt) a.pass = 0
  const clear = a.kind === 'foot' ? walkingOffset(a.road, a.dir, next) : 0
  const drift = clamp((clear < 0 ? Math.min(clear, a.pass) : a.pass) - a.offset, -dt * 1.33, dt * 1.33)
  const lat = (a.lane + a.offset + drift) * a.dir
  const t = a.dir > 0 ? next : a.road.len - next
  const x = a.road.a.x + a.road.ux * t - a.road.uz * lat
  const z = a.road.a.z + a.road.uz * t + a.road.ux * lat
  if (!motor(a) && (a.pass || Math.abs(a.offset - clear) > 0.05) && wallAt(x, z, a.halfWidth)) {
    // A sidestep to avoid another person can be obstructed even if the
    // normal route is clear. Yield sideways rather than walking through it.
    a.pass = 0
    const step = clamp(clear - a.offset, -dt * 1.33, dt * 1.33)
    const p = fromNode(a.road, a.dir > 0 ? a.road.a : a.road.b, a.s, a.lane + a.offset + step)
    if (!wallAt(p.x, p.z, a.halfWidth)) {
      a.x = p.x
      a.z = p.z
      a.offset += step
    }
    return
  }
  a.s = next
  a.offset += drift
  a.x = x
  a.z = z
  a.yaw = heading(a.road, a.dir) + clamp(Math.atan2(drift, travel + 0.02), -0.29, 0.29)
  if (a.s >= a.road.len - n.stop) beginTurn(a, n)
}

// Drivers look ahead along the curve they actually intend to take. A rider
// cutting in too late still cannot be avoided with finite braking distance.
function conflict(a: Agent, p: Pose, n: Junction, wet: boolean) {
  const reach = wet ? 1.53 : a.kind === 'truck' ? 1.84 : 2.35
  const vx = Math.sin(p.yaw) * p.speed,
    vz = -Math.cos(p.yaw) * p.speed
  const before = a.arc ? 0 : Math.max(0, a.road.len - a.s - n.stop)
  let arc = a.arc
  for (let t = 0.19; t < reach; t += 0.17) {
    const move = t * Math.max(2.5, a.speed)
    let q: Point
    if (move < before) q = { x: a.x + move * Math.sin(a.yaw), z: a.z - move * Math.cos(a.yaw) }
    else {
      arc ??= turnArc(a, n)
      const along = arc.at + (move - before) / arc.length
      if (along > 1.08) break
      q = arcPoint(arc, Math.min(1, along))
    }
    if (Math.hypot(p.x + t * vx - q.x, p.z + t * vz - q.z) < a.halfLength + 1.13) return true
  }
  return false
}

function bypass(a: Agent, actors: Agent[], ahead: number) {
  const n = goal(a)
  if (a.road.len - a.s < n.stop + ahead + 8 || a.arc) return
  const bike = !motor(a)
  const margin = a.road.rails.length && !bike ? a.road.separator : a.road.half
  const separation = bike ? 1.16 : a.halfWidth + 1.53
  // Check the whole passing corridor (including oncoming vehicles) before
  // moving sideways. No available gap means a queue, not a teleport.
  for (const shift of bike ? [separation, -separation] : [-separation, separation]) {
    if (Math.abs(a.lane + shift) > margin - a.halfWidth - 0.16) continue
    if (bike && a.road.rails.length && a.lane + shift < a.road.separator + 0.49) continue
    const safe = actors.every((b) => {
      if (b === a || b.road !== a.road || b.kind === 'foot') return true
      const same = a.dir === b.dir
      const offset = (same ? 1 : -1) * (b.lane + b.offset)
      const forward = (same ? b.s : a.road.len - b.s) - a.s
      if (same && forward < 0 && b.speed < 1.4 && Math.abs(offset - a.lane) < 0.75) return true
      return (
        Math.abs(a.lane + shift - offset) > a.halfWidth + b.halfWidth + 0.38 ||
        forward < (same ? -10 : -4) ||
        forward > ahead + (same ? 10 : 36)
      )
    })
    if (!safe) continue
    a.pass = shift
    a.mergeAt = a.s + ahead + a.halfLength + 4.4
    return
  }
}

export function pedestrianContact(a: Pedestrian, p: Pose): Collision | undefined {
  if (a.reaction || Math.abs(p.speed) < 0.22) return
  const x = p.x - a.x,
    z = p.z - a.z
  const r = Math.hypot(x, z)
  if (r > 0.49) return
  const vx = p.speed * Math.sin(p.yaw) - a.speed * Math.sin(a.yaw)
  const vz = -p.speed * Math.cos(p.yaw) + a.speed * Math.cos(a.yaw)
  const relative = Math.hypot(vx, vz)
  const normal = r < 0.06 ? relative : -(x * vx + z * vz) / r
  if (normal <= 0.08) return
  return {
    kind: 'pedestrian',
    actorId: a.id,
    elderly: a.elderly,
    speed: relative,
    normal,
    side: Math.sign(x * Math.cos(p.yaw) + z * Math.sin(p.yaw)) || 1,
  }
}

export function contact(a: Agent, p: Pose): Collision | undefined {
  if (a.reaction) return
  if (a.kind === 'foot') return pedestrianContact(a, p)
  const x = p.x - a.x,
    z = p.z - a.z
  if (Math.abs(x) > 5 || Math.abs(z) > 5) return
  const dx = Math.sin(a.yaw),
    dz = -Math.cos(a.yaw)
  const across = -x * dz + z * dx
  const forward = x * dx + z * dz
  // Rounded corners: passing a mirror or the loose edge of a rider's coat
  // is not the same as running into the centre of a car door.
  const width = a.halfWidth - (motor(a) ? 0.045 : 0.055)
  const length = a.halfLength + (motor(a) ? 0.13 : 0.07)
  const ax = across - clamp(across, -width, width)
  const az = forward - clamp(forward, -length, length)
  const gap = Math.hypot(ax, az)
  if (gap > 0.244) return
  const vx = p.speed * Math.sin(p.yaw) - a.speed * dx
  const vz = -p.speed * Math.cos(p.yaw) - a.speed * dz
  const relative = Math.hypot(vx, vz)
  const normal = gap < 0.001 ? relative : -(ax * (-vx * dz + vz * dx) + az * (vx * dx + vz * dz)) / gap
  if (relative < 0.1 || normal < 0.045) return
  return {
    minor: relative * 3.6 < 8,
    actorId: a.id,
    normal,
    kind: a.kind === 'truck' ? 'truck' : motor(a) ? 'vehicle' : 'rider',
    speed: relative,
    side: Math.sign(across) || 1,
  }
}

/** Physical traffic lives in the simulation, never in a render callback. */
export class TrafficFlow {
  actors: Agent[] = []
  honks: Honk[] = []
  private rand: () => number
  private center: Point = { x: Infinity, z: Infinity }
  private roads: Road[] = []
  private serial = 0
  private thinkIn = 0
  private honkCooldown = 0
  private populationIn = 0
  private pressure = 0
  constructor(
    private populate = true,
    seed = 78644
  ) {
    this.rand = seeded(seed)
  }

  reset() {
    this.actors = []
    this.center = { x: Infinity, z: Infinity }
    this.thinkIn = this.populationIn = 0
    this.honks = []
  }

  private fill(p: Pose, now: number) {
    const reset = distance(this.center, p) > 215
    if (distance(this.center, p) > 32) {
      this.center = { x: p.x, z: p.z }
      this.roads = network.roads.filter((r) => roadDistance(r, p) < 149)
    }
    this.actors = this.actors.filter((a) => distance(p, a) < 176)
    const area = districtAt(p).id
    const h = hourOf(now)
    const factor = h < 6 || h > 22 ? 0.59 : (h >= 11 && h < 14) || (h > 17 && h < 20) ? 1 : 0.82
    const goals = [[21, 18, 25, 14, 16, 27][area], [9, 13, 8, 15, 11, 9][area], [9, 18, 19, 22, 16, 20][area]]
    const road = network.nearest(p)
    const cross = [...road.a.roads, ...road.b.roads].filter((r) => r !== road)
    let spawned = 0
    for (let group = 0; group < 3; group++) {
      const have = this.actors.filter((a) => (motor(a) ? 0 : a.kind === 'foot' ? 2 : 1) === group).length
      let need = Math.round(goals[group] * factor) - have
      for (let tries = 0; need > 0 && tries < need * 7 + 16; tries++) {
        const pool = this.rand() < 0.23 ? [road] : this.rand() < 0.54 ? cross : this.roads
        const r = pool[Math.floor(this.rand() * pool.length)]
        if (!r || (r.kind === 'alley' && group === 0 && this.rand() > 0.2) || (r.kind === 'bridge' && group === 2))
          continue
        const dir = this.rand() < 0.5 ? 1 : -1
        const start = dir === 1 ? r.a : r.b
        const end = other(r, start)
        const s = start.stop + 3 + this.rand() * (r.len - start.stop - end.stop - 7)
        const truck = r.kind !== 'alley' && this.rand() < [0.29, 0.085, 0.16, 0.04, 0.095, 0.27][area]
        const kind: Kind =
          group === 2
            ? 'foot'
            : group === 1
              ? this.rand() < 0.52
                ? 'courier'
                : 'cycle'
              : truck
                ? 'truck'
                : this.rand() < 0.21
                  ? 'van'
                  : 'car'
        const a = agent(kind, r, dir, s, this.serial, this.rand() < 0.46)
        const dist = distance(p, a)
        if (dist > 146 || dist < (reset ? (group === 2 ? 6 : 18) : 48)) continue
        if (this.actors.some((b) => distance(a, b) < (group === 2 ? 2.1 : a.halfLength + b.halfLength + 3.1)))
          continue
        a.pelican =
          (kind === 'foot' || kind === 'cycle') &&
          this.rand() < (kind === 'foot' ? 0.026 : 0.055) &&
          !this.actors.some((b) => b.kind === kind && b.pelican)
        if (a.pelican) a.elderly = false
        a.cruise *= a.elderly ? 0.72 : 0.81 + this.rand() * 0.31
        a.speed = Math.min(a.cruise, Math.max(0, (r.len - s - end.stop - a.halfLength) * 0.62))
        nextRoad(a, this.rand)
        this.actors.push(a)
        this.serial++
        need--
        if (!reset && ++spawned >= 5) return
      }
    }
  }

  private think(a: Agent, p: Pose, dt: number, wet: boolean) {
    const n = goal(a)
    const driving = motor(a),
      truck = a.kind === 'truck'
    const dx = Math.sin(a.yaw),
      dz = -Math.cos(a.yaw)
    const brake = (truck ? 4.65 : driving ? 6.35 : 4.8) * (wet ? 0.79 : 1)
    const remaining = a.road.len - a.s
    let target = a.cruise * (wet ? 0.84 : 1)
    if (a.road.kind === 'alley') target = Math.min(target, 6.55)
    if (remaining < 28 && Math.abs(angleDiff(heading(a.next, departure(a.next, n)), a.yaw)) > 0.74)
      target = Math.min(target, truck ? 4.47 : 6.27)
    const ahead = (p.x - a.x) * dx + (p.z - a.z) * dz
    const side = -(p.x - a.x) * dz + (p.z - a.z) * dx
    if (a.kind === 'foot') {
      if (!a.arc && !a.offset && Math.abs(side) < 1.15 && Math.abs(ahead) < 9 && !a.pass) {
        a.pass = side > 0 ? -0.85 : 0.94
        a.mergeAt = Math.min(a.road.len - n.stop - 1, a.s + 10)
      }
      a.desired = ahead > 0 && ahead < 2.2 && Math.abs(side) < 0.59 ? 0.39 : target
      return
    }
    let jam = false,
      blockedByPlayer = false
    const separation = a.halfWidth + 0.76
    const close = ahead > -0.35 && ahead < 29 && Math.abs(side) < separation
    if (
      !driving &&
      !a.arc &&
      !a.pass &&
      ahead < 0 &&
      ahead > -17 &&
      Math.abs(side) < 0.98 &&
      Math.cos(a.yaw - p.yaw) > 0.84 &&
      p.speed > a.speed + 0.12 &&
      a.road.half - a.lane > 1.02
    ) {
      // A slower cyclist moves towards the kerb to let the rider through.
      a.pass = Math.min(1.18, a.road.half - a.lane - 0.28)
      a.mergeAt = Math.min(a.road.len - goal(a).stop - 2, a.s + 39)
    }
    if (
      ahead > 0 &&
      Math.abs(p.speed) > 0.9 &&
      distance(a, p) < 37 &&
      (a.arc || remaining < n.stop + 24 || Math.abs(side) > separation) &&
      conflict(a, p, n, wet)
    )
      target = 0
    if (close) {
      // A driver who already has a clear view yields. A last-second incursion
      // still has a finite braking distance, particularly for loaded trucks.
      const gap = ahead - a.halfLength - 0.92
      const lead = Math.max(0, p.speed * Math.cos(a.yaw - p.yaw))
      const allowed =
        lead + Math.min(Math.sqrt(2 * brake * 0.72 * Math.max(0, gap - 1)), Math.max(0, gap - 0.86) * 0.92)
      if (allowed < target) target = allowed
      blockedByPlayer = Math.abs(p.speed) < 0.7 && gap < 5.4
      jam = blockedByPlayer
    }
    for (const b of this.actors) {
      if (a === b || b.kind === 'foot') continue
      const x = b.x - a.x,
        z = b.z - a.z
      if (Math.abs(x) > 27 || Math.abs(z) > 27) continue
      const front = x * dx + z * dz
      if (front <= 0 || Math.abs(-x * dz + z * dx) > a.halfWidth + b.halfWidth + 0.2) continue
      const dot = Math.cos(b.yaw - a.yaw)
      if (dot < -0.25) continue
      if (dot < 0.58 && (front > 7 || (a.arc && a.id < b.id))) continue
      const gap = front - a.halfLength - b.halfLength
      const limit = Math.max(0, b.speed * dot + (gap - 1.7) * 0.94)
      if (limit < target) target = limit
      if (gap < 6 && b.blocked) jam = true
    }
    a.blocked = jam
    // At a skew junction the conservative following margins can form a
    // cycle: each turning vehicle waits for the next one to move. Cars which
    // already entered on green take turns easing out of the intersection.
    if (a.arc && !close && target < 0.42 && a.speed < 0.5 && distance(a, p) > a.halfLength + 1.45) {
      a.jammed += dt
      if (a.jammed > 2.2 + (a.id % 7) * 0.43) target = 1.17
    } else a.jammed = 0
    a.waiting = jam && a.speed < 1.4 ? a.waiting + dt : 0
    if (driving && a.waiting > 1.55 && a.nextHorn <= 0) {
      a.flash = 0.81
      a.nextHorn = 4.7 + this.rand() * 3.2
      if (this.honkCooldown <= 0 && distance(a, p) < 34) {
        this.honks.push({ x: a.x, z: a.z, heavy: truck })
        if (this.honks.length > 3) this.honks.shift()
        this.honkCooldown = 1.25
      }
    }
    if (blockedByPlayer && !a.pass && a.waiting > (driving ? 3.3 : 1.17)) bypass(a, this.actors, ahead)
    a.desired = target
  }

  /** dt is in nominal motion seconds. `now` is the matching game clock. */
  step(dt: number, now: number, p: Pose, collidable: boolean, wet = raining(now), realDt = dt) {
    this.thinkIn -= dt
    this.populationIn -= dt
    this.honkCooldown -= dt
    if (this.populate && this.populationIn <= 0) {
      this.fill(p, now)
      this.populationIn = 0.51
    }
    if (this.thinkIn <= 0) {
      const tick = 0.125 - Math.min(0, this.thinkIn)
      this.thinkIn = 0.125
      for (const a of this.actors) this.think(a, p, tick, wet)
    }
    let impact: Collision | undefined
    this.pressure = 0
    for (const a of this.actors) {
      if (a.reaction) {
        a.reaction.age += realDt
        if (a.reaction.age < (a.reaction.fallen ? 4.3 : 1.2)) continue
        a.reaction = undefined
      }
      let target = a.desired
      const n = goal(a)
      if (!a.arc && n.lights && signalAt(n, a.road.vertical, now).red) {
        const gap = a.road.len - a.s - n.stop - a.halfLength
        if (gap >= -0.05) target = Math.min(target, Math.sqrt(2 * 4.2 * Math.max(0, gap - 0.42)))
      }
      a.braking = target < a.speed - 0.21 || a.speed < 0.4
      const decel = (a.kind === 'truck' ? 4.65 : 6.35) * (wet ? 0.79 : 1)
      a.speed += clamp(target - a.speed, -decel * dt, (a.kind === 'truck' ? 2.28 : 3.28) * dt)
      a.flash = Math.max(0, a.flash - dt)
      a.nextHorn -= dt
      move(a, dt, this.rand)
      if (a.blocked) this.pressure++
      if (collidable) {
        const hit = contact(a, p)
        // One incident roll per encounter, not one per overlapping frame.
        if (hit && !a.touching && !impact) impact = hit
        a.touching = !!hit
      } else a.touching = false
    }
    return impact
  }
  get blockedCount() {
    return this.pressure
  }
}
