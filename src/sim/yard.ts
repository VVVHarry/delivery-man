import { angleDiff, bearing, clamp, damp, distance, PI, seeded, type Point } from '../core/math'
import { controls, slide, type Rider, type Keys, type Pose } from '../ride/controller'
import { insideBox, localOffset, localPoint } from '../world/solids'
import type { Order } from './dispatch'
import { blockAt, entrance, estate, type Estate } from './estate'
import { pedestrianContact, type Collision, type Pedestrian } from './traffic'

export interface Resident extends Pedestrian {
  segment: number
  direction: number
}
export interface Yard {
  home: number
  building: number
  person: Pose
  returning: boolean
  mounted: boolean
  bike?: Pose
  residents: Resident[]
  backing: number
  parkedAtDoor?: boolean
}

export function enterYard(job: Order, riding = false, seed = 0): Yard {
  const site = estate(job.home),
    rnd = seeded(Math.imul(job.home + seed, 73571))
  const residents: Resident[] = []
  for (let id = 0; id < site.buildings.length * 0.62 + 4; id++) {
    const segment = 1 + Math.floor(rnd() * (site.paths.length - 1))
    const [a, b] = site.paths[segment],
      u = rnd()
    const elderly = rnd() < 0.26
    const yaw = bearing(a, b),
      offset = id % 2 ? 1.36 : -1.36
    const x = a.x + (b.x - a.x) * u + Math.cos(yaw) * offset,
      z = a.z + (b.z - a.z) * u + Math.sin(yaw) * offset
    const pelican = !elderly && rnd() < 0.018
    if (yardOpen(site, x, z, 0.22))
      residents.push({ id, segment, direction: 1, x, z, yaw, elderly, pelican, speed: elderly ? 0.86 : 1.3 })
  }
  return {
    home: job.home,
    building: job.building,
    person: { ...site.gate, yaw: 0, speed: 0 },
    mounted: riding && site.rideIn,
    returning: false,
    residents,
    backing: 0,
  }
}
export const yardBlock = (y: Yard) => blockAt(y.home, y.building)
export function yardDoor(y: Yard) {
  if (y.returning) return y.bike ?? estate(y.home).gate
  const b = yardBlock(y)
  return y.mounted ? localPoint(b, b.yaw, 0, b.depth / 2 + 2.32) : entrance(b)
}
export function atYardDoor(y: Yard) {
  if (y.returning || y.mounted)
    return !!y.parkedAtDoor || distance(y.person, yardDoor(y)) < (y.bike ? 2.35 : y.mounted ? 1.58 : 1.02)
  const b = yardBlock(y),
    off = localOffset(entrance(b), b.yaw, y.person)
  return Math.abs(off.x) < 1.09 && Math.abs(off.z) < 0.33
}
export function yardOpen(site: Estate, x: number, z: number, radius = 0.38) {
  const b = site.bounds
  if (x < b.left + 0.65 || x > b.right - 0.65 || z > b.front - 0.58 || z < b.back + 0.62) return false
  if (z > site.gate.z - 2 && Math.abs(x - site.gate.x) > 2.95) return false
  return !site.objects.some((o) => insideBox(o, x, z, radius))
}
function clear(site: Estate, a: Point, b: Point) {
  for (const o of site.objects) {
    const c = Math.cos(o.yaw),
      s = Math.sin(o.yaw)
    const dx = b.x - a.x,
      dz = b.z - a.z
    const x = (a.x - o.x) * c - (a.z - o.z) * s,
      z = (a.z - o.z) * c + (a.x - o.x) * s
    const u = dx * c - dz * s || 1e-9,
      v = dz * c + dx * s || 1e-9
    const w = o.width / 2 + 0.49,
      h = o.depth / 2 + 0.49
    const x0 = (-w - x) / u,
      x1 = (w - x) / u,
      z0 = (-h - z) / v,
      z1 = (h - z) / v
    if (Math.max(0, Math.min(x0, x1), Math.min(z0, z1)) <= Math.min(1, Math.max(x0, x1), Math.max(z0, z1)))
      return false
  }
  return true
}
const paths = new WeakMap<Yard, { from: Point; to: Point; points: Point[] }>()
export function yardPath(y: Yard): Point[] {
  const p = y.person,
    d = yardDoor(y),
    site = estate(y.home),
    cached = paths.get(y)
  if (cached && distance(cached.to, d) < 0.04 && cached.points.length) {
    const q = cached.points[0],
      a = cached.from
    if (distance(p, q) < 0.64 && cached.points.length > 1) {
      cached.from = cached.points.shift()!
      return cached.points
    }
    const cross = Math.abs((p.x - a.x) * (q.z - a.z) - (q.x - a.x) * (p.z - a.z))
    if (cross < 0.8 * Math.max(1, distance(a, q)) && distance(p, q) <= distance(a, q) + 0.85) return cached.points
  }
  const points: Point[] = [d]
  if (distance(p, d) > 8 || !clear(site, p, d)) {
    const nodes = [p, ...new Set(site.paths.flat()), d]
    const adj = nodes.map(() => new Map<number, number>())
    function link(a: number, b: number, w = 1) {
      const length = distance(nodes[a], nodes[b]) * w
      adj[a].set(b, length)
      adj[b].set(a, length)
    }
    const goal = nodes.length - 1
    for (const [a, b] of site.paths) if (clear(site, a, b)) link(nodes.indexOf(a), nodes.indexOf(b))
    for (const index of [0, goal]) {
      let linked = 0
      for (const i of nodes
        .map((_, i) => i)
        .slice(1, goal)
        .sort((i, j) => distance(nodes[i], nodes[index]) - distance(nodes[j], nodes[index]))) {
        if (!clear(site, nodes[index], nodes[i])) continue
        link(index, i, 1.6)
        if (++linked >= 6) break
      }
    }
    const cost = nodes.map(() => Infinity),
      via = nodes.map(() => -1),
      queue = new Set([0])
    cost[0] = 0
    while (queue.size) {
      const i = [...queue].reduce((a, b) => (cost[a] < cost[b] ? a : b))
      queue.delete(i)
      if (i === goal) break
      for (const [j, length] of adj[i])
        if (cost[i] + length < cost[j]) {
          cost[j] = cost[i] + length
          via[j] = i
          queue.add(j)
        }
    }
    for (let i = via[goal]; i > 0; i = via[i])
      if (distance(nodes[i], points[0]) > 0.7 && distance(p, nodes[i]) > 0.65) points.unshift(nodes[i])
  }
  paths.set(y, { from: { ...p }, to: { ...d }, points })
  return points
}
function stroll(y: Yard, dt: number, realDt: number) {
  const site = estate(y.home)
  let hit: Collision | undefined
  for (const a of y.residents) {
    if (a.reaction) {
      a.reaction.age += realDt
      if (a.reaction.age < (a.reaction.fallen ? 4.3 : 1.2)) continue
      a.reaction = undefined
    }
    const edge = site.paths[a.segment]
    const junction = edge[a.direction === 1 ? 1 : 0]
    const other = edge[a.direction === 1 ? 0 : 1]
    const heading = bearing(other, junction)
    const offset = a.id % 2 ? 1.36 : -1.36
    const next = { x: junction.x + Math.cos(heading) * offset, z: junction.z + Math.sin(heading) * offset }
    if (distance(next, a) < 0.18) {
      const exits = site.paths.map((_, i) => i).filter((i) => i !== a.segment && site.paths[i].includes(junction))
      a.segment = exits[(a.id + a.segment) % exits.length] ?? a.segment
      a.direction = site.paths[a.segment][0] === junction ? 1 : -1
      continue
    }
    a.yaw = bearing(a, next)
    const x = a.x + Math.sin(a.yaw) * dt * a.speed,
      z = a.z - Math.cos(a.yaw) * dt * a.speed
    if (yardOpen(site, x, z, 0.22)) {
      a.x = x
      a.z = z
    } else a.direction *= -1
    if (y.mounted && !hit) hit = pedestrianContact(a, y.person)
  }
  return hit
}

export function walkYard(y: Yard, keys: Keys, dt: number, assist: boolean, realDt = dt, rider?: Rider) {
  const { steer, throttle, reverse, brake } = controls(keys)
  const p = y.person,
    site = estate(y.home)
  const guided = assist && throttle && !steer && !brake
  const effort = y.mounted && rider ? rider.power(keys, dt, realDt) : 0
  let speed = (throttle - reverse) * (y.mounted ? Math.min(50, 25 + effort) / 3.6 : 3.06)
  if (y.mounted) {
    y.backing = reverse && p.speed <= 0.02 && !keys.has('Space') ? y.backing + realDt : 0
    if (brake) speed = y.backing > 1.25 && !keys.has('Space') ? -2.05 : 0
  }
  if (guided) {
    const aim = yardPath(y)[0]
    const turn = angleDiff(bearing(p, aim), p.yaw)
    if (atYardDoor(y)) speed = 0
    else {
      const gain = y.mounted ? clamp(Math.abs(p.speed) / 0.14, 0, 1) : 1
      p.yaw += clamp(turn, -realDt * PI * gain, realDt * PI * gain)
      speed = Math.abs(turn) > 0.16 ? (y.mounted ? 0.14 : 0) : Math.min(speed, 0.72 + distance(p, aim) * 0.92)
    }
  } else p.yaw += steer * realDt * 2.22 * (y.mounted && p.speed < -0.02 ? -1 : 1)
  p.speed = y.mounted
    ? p.speed + clamp(speed - p.speed, -dt * 9.4, dt * (p.speed < 6.6 ? 3.34 : 0.56))
    : damp(p.speed, speed, 17, dt)
  const dx = Math.sin(p.yaw) * p.speed * dt,
    dz = -Math.cos(p.yaw) * p.speed * dt
  const moving = Math.abs(p.speed),
    b = yardBlock(y)
  const gate = entrance(b)
  const door = y.mounted && !y.returning && distance(p, gate) < 1.83
  if (door && distance({ x: p.x + dx, z: p.z + dz }, gate) < distance(p, gate)) {
    p.speed = 0
    y.parkedAtDoor = true
  } else y.parkedAtDoor = false
  const nextX = p.x + dx,
    nextZ = p.z + dz
  const travel = y.parkedAtDoor ? 0 : slide(p, dx, dz, (x, z) => yardOpen(site, x, z))
  if (rider) rider.rushing = y.mounted && p.speed * 3.6 > 30
  const impact = Math.hypot(nextX - p.x, nextZ - p.z) / dt
  let hit = stroll(y, dt, realDt)
  if (!hit && y.mounted && !y.parkedAtDoor && impact > 1) {
    const object = site.objects.find((o) => insideBox(o, nextX, nextZ, 0.39))
    hit = { kind: object?.kind === 'tree' ? 'tree' : 'wall', speed: moving, normal: impact, side: steer || 1 }
  }
  return { travel, hit }
}
