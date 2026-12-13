import { seeded, type Point } from '../core/math'
import { districtAt, network, onRoad, type Place } from './city'
import { along, BANK, DEPTH, lateral, point, river, roadDistance, touchesRail, WIDTH, type Road } from './network'
import { isXuhui, xuhui } from './selection'
import { box, insideBox, localPoint, type Solid } from './solids'
import { pillars } from './viaduct'
import { directories, facadeAt, type Business } from './metropolis'

function facility(name: string) {
  if (/^邮筒$|邮政信箱|邮政信筒/.test(name)) return 'post'
  if (name === '油桶') return 'drum'
  if (/公交站$|(?:路|街).{1,6}(?:路|街)$/.test(name)) return 'bus'
  if (/加油站$/.test(name)) return 'fuel'
  if (/中学|小学|幼儿园|大学$|School$|Kindergarten$/i.test(name)) return 'school'
  if (/医院$/.test(name) && !/动物|宠物/.test(name)) return 'hospital'
  if (/龙华塔|龍華寺|龍華古寺/.test(name)) return 'direction'
  if (/寺(?:院)?$/.test(name)) return 'temple'
}
export interface Lot extends Point {
  t: number
  side: number
  yaw: number
  width: number
  depth: number
  floors: number
  venue?: Place
  frontage: boolean
  park: boolean
  seed: number
  signs: Business[]
  facility?: ReturnType<typeof facility>
  caption?: string
}
const lots = new Map<number, Lot[]>()
/** Storefronts and map footprints are generated from the same frontage line. */
export function lotsOn(r: Road) {
  const existing = lots.get(r.id)
  if (existing) return existing
  const result: Lot[] = []
  lots.set(r.id, result)
  if (r.kind === 'bridge') return result
  const area = districtAt(point(r, r.len / 2)).id
  const rnd = seeded((r.id + 4) * 31415)
  for (const side of [-1, 1]) {
    if (r.a.j === r.b.j && Math.abs(r.a.j) === 1 && r.a.j * side < 0) continue
    const venues = (onRoad.get(r.id) ?? []).filter((p) => p.side === side)
    const signs = (directories.get(r.id) ?? []).filter(
      (b) => b[6] === side && roadDistance(r, { x: b[0], z: b[1] }) < 105
    )
    const park = !isXuhui && !venues.length && rnd() < (area === 3 ? 0.15 : 0.06)
    const busy = !!venues.length || area === 1 || area === 2 || r.kind === 'avenue'
    const gap = busy ? 13 : 16
    const positions = venues.map((p) => p.position)
    if (isXuhui) {
      for (const business of signs) {
        const t = Math.max(23, Math.min(r.len - 23, business[5]))
        if (positions.every((other) => Math.abs(other - t) > 12.5)) positions.push(t)
      }
    } else
      for (let t = 21; t <= r.len - 21; t += gap)
        if (positions.every((other) => Math.abs(other - t) > 12.7)) positions.push(t)
    for (const t of positions) {
      const door = venues.find((p) => p.position === t)
      const width = busy || isXuhui ? 12.17 : 15.68
      const front = point(r, t, side * (r.half + 4.12))
      const yaw = Math.atan2(r.uz * side, -r.ux * side)
      const depth = isXuhui ? 6 : 12 + rnd() * 4
      // At a triangular parcel reserve a sight line instead of putting a
      // rectangular facade through a diagonal street.
      if (
        !door &&
        [-0.46, 0.46].some((k) => {
          const corner = point(r, t + width * k, side * (r.half + 4.12 + depth * 0.71))
          return network.nearby(corner).some((adj) => adj !== r && roadDistance(adj, corner) < adj.half + 4)
        })
      )
        continue
      const height = [6, 3, 12, 4, 9, 8][area]
      const directory = signs.filter((b) =>
        positions.every((other) => Math.abs(b[5] - other) >= Math.abs(b[5] - t))
      )
      const special = directory.find((b) => facility(b[2]))
      const fixture = special ? facility(special[2]) : undefined
      result.push({
        ...front,
        t,
        width,
        depth,
        side,
        yaw,
        floors: door?.kind === 'tower' ? 6 : 1 + Math.floor(rnd() * (door ? 2 : height)),
        frontage: !!door || rnd() < (busy ? 0.94 : 0.55),
        park,
        venue: door,
        seed: Math.floor(rnd() * 1e7),
        signs: directory.filter((b) => !facility(b[2])),
        facility: door ? undefined : fixture,
        caption: special?.[2],
      })
    }
  }
  return result
}

const props = new Map<number, Solid[]>()
const clearOfRoads = (p: Point) => network.nearby(p).every((link) => roadDistance(link, p) >= link.half + 0.15)
export const streetTree = (l: Lot) =>
  (districtAt(l).id !== 0 || seeded(l.seed)() > 0.44) && clearOfRoads(localPoint(l, l.yaw, l.width * 0.435, 3.12))
export const streetPost = (l: Lot) => clearOfRoads(localPoint(l, l.yaw, -7.42, 3.1))
// Use the same positions for rendering and physics. At acute junctions the
// unoccupied verge of one road can be another road's cycle lane.
export function vergeTrees(r: Road) {
  const result: (Point & { t: number })[] = []
  if (!isXuhui) return result
  const lots = lotsOn(r)
  for (let t = 25; t < r.len - 19; t += 14)
    for (const k of [-1, 1]) {
      if (lots.some((l) => l.side === k && Math.abs(l.t - t) < 8.3)) continue
      const p = point(r, t, k * (r.half + 2.76))
      if (clearOfRoads(p)) result.push({ ...p, t })
    }
  return result
}
const bins = new Map<number, Solid[]>()
const cell = (x: number, z: number) => Math.floor(x / 16) * 2048 + Math.floor(z / 16)
function insert(o: Solid) {
  for (const i of [-2, 2])
    for (const j of [-2, 2]) {
      const k = cell(o.x + i, o.z + j)
      if (!bins.has(k)) bins.set(k, [])
      const list = bins.get(k)!
      if (!list.includes(o)) list.push(o)
    }
}
for (const p of pillars) insert(box('post', p, 0, 0, 0, 2.18))
if (isXuhui)
  for (const [, ring] of xuhui.parks)
    if (Array.isArray(ring))
      for (const [x, z] of ring) {
        if (roadDistance(network.nearest({ x, z }), { x, z }) > 16) insert(box('tree', { x, z }, 0, 0, 0, 0.61))
      }
export function streetObjects(r: Road) {
  const found = props.get(r.id)
  if (found) return found
  const items: Solid[] = [],
    lots = lotsOn(r)
  const add = (o: Solid) => {
    // Do not place street furniture across a neighbouring cycle lane.
    if (!clearOfRoads(o)) return
    items.push(o)
  }
  for (const l of lots) {
    const addAt = (kind: Solid['kind'], x: number, z: number, w: number, d = w) =>
      add(box(kind, l, l.yaw, x, z, w, d))
    if (streetTree(l)) {
      addAt('tree', l.width * 0.435, 3.12, 0.54)
      addAt('planter', l.width * 0.435, 3.12, 1.81, 1.5)
    }
    if (l.park) {
      const rnd = seeded(l.seed)
      for (let i = -1; i <= 1; i++) {
        addAt('tree', i * 6, -6 - rnd() * 6, 0.63)
        rnd()
      }
      addAt('bench', -0.5, 0.5, 4.66, 0.64)
      addAt('hedge', 0, -0.75, 13.6, 1.27)
    }
    if (l.venue) addAt('planter', 4.61, 0.76, 0.91, 0.61)
    if (l.venue?.kind === 'shop') addAt('post', -3.446, 0.88, 1.02)
    if (l.venue?.id === 14) {
      addAt('bench', -3.49, 1.11, 1.62, 1.44)
      addAt('post', 2.65, 0.85, 0.96)
    }
    if (l.facility === 'bus') addAt('post', 4.71, 1.75, 0.18)
    if (!l.venue && !l.facility && districtAt(l).id === 0) addAt('wall', -3, 0.76, 3, 1.33)
    if (!l.venue && !l.facility && districtAt(l).id === 4) addAt('hedge', -1, 0.7, 8.36, 1.25)
    if (!l.venue && !l.park && districtAt(l).id !== 0 && l.seed % 8 === 2) addAt('bench', -4, 1.41, 2.96, 1.54)
    addAt('post', -7.42, 3.1, l.seed % 3 === 0 ? 0.31 : 0.86)
    if (l.venue?.kind === 'tower') {
      addAt('wall', -2.36, 1.64, 1.63, 1.04)
      addAt('post', 2.57, 2.214, 0.54)
    }
  }
  for (const p of vergeTrees(r)) items.push(box('tree', p, 0, 0, 0, 0.48))
  if (Math.abs(r.a.j) === 1 && r.a.j === r.b.j)
    for (let t = 22; t < r.len - 20; t += 14) add(box('tree', point(r, t, -r.a.j * 12.47), 0, 0, 0, 0.46))
  if (
    !isXuhui &&
    !r.crest &&
    r.len > 88 &&
    ((r.a.i === 0 && r.a.j === -5 && r.vertical) || (r.kind === 'avenue' && r.id % 7 === 2))
  ) {
    const pos = point(r, r.len * 0.69, r.half + 3.62),
      yaw = Math.atan2(r.uz, -r.ux)
    add(box('bench', pos, yaw, 0, 0.86, 6.77, 1.09))
    add(box('post', pos, yaw, 4.71, 1.75, 0.18))
  }
  props.set(r.id, items)
  return items
}
export function propAt(x: number, z: number, radius = 0.38) {
  const item = bins.get(cell(x, z))?.find((o) => insideBox(o, x, z, radius))
  if (item) return item
  const p = { x, z }
  for (const r of network.nearby(p)) {
    const s = Math.abs(lateral(r, p))
    if (s < r.half - 1 || s > r.half + 23) continue
    const o = streetObjects(r).find((o) => insideBox(o, x, z, radius))
    if (o) return o
  }
}

/** Sidewalks and grass are traversable. Test solid parcels and actual rail
 * runs separately; an asphalt boundary itself is not an obstacle. */
export function wallAt(x: number, z: number, radius = 0.43) {
  if (propAt(x, z, radius)) return true
  if (facadeAt(x, z, radius)) return true
  const p = { x, z }
  for (const r of network.nearby(p)) {
    const t = along(r, p),
      s = lateral(r, p)
    if (Math.abs(s) < r.half + 1 || Math.abs(s) > r.half + 22) continue
    for (const lot of lotsOn(r)) {
      if (lot.park) continue
      const across = Math.abs(t - lot.t),
        depth = lot.side * s - r.half - 4.12
      if (lot.facility === 'post' || lot.facility === 'drum' || lot.facility === 'direction') {
        if (Math.hypot(across, depth + 1.48) < radius + 0.32) return true
        continue
      }
      if (lot.facility === 'bus') {
        if (across < 3.43 + radius && depth >= -1.21 - radius && depth < -0.28 + radius) return true
        continue
      }
      if (lot.facility === 'fuel') {
        if (Math.abs(across - 3.14) < 0.48 + radius && Math.abs(depth - 2.25) < 0.61 + radius) return true
        continue
      }
      if (depth > lot.depth + 0.31 + radius) continue
      if (across <= lot.width / 2 + radius && depth >= -radius - 0.22) return true
      if (lot.venue?.kind === 'shop' && across < 1.92 + radius && depth >= -1 - radius) return true
      if (
        lot.venue?.kind === 'tower' &&
        across > 1.92 - radius &&
        across < 3.52 + radius &&
        depth >= -2.29 - radius
      )
        return true
    }
  }
  return false
}

export function passable(x: number, z: number) {
  const p = { x, z }
  if (wallAt(x, z)) return false
  if (network.open(p)) return true
  if (Math.abs(x) > WIDTH + 16 || Math.abs(z) > DEPTH + 16) return false
  if (!isXuhui) {
    let i = 1
    while (i < river.length - 1 && river[i].x < x) i++
    const a = river[i - 1],
      b = river[i]
    const bank = a.z + ((b.z - a.z) * (x - a.x)) / (b.x - a.x)
    if (Math.abs(z - bank) < BANK - 13 && !network.open(p, true)) return false
  }
  const roads = network.nearby(p)
  if (isXuhui && !roads.length && roadDistance(network.nearest(p), p) > 100) return false
  for (const r of roads) {
    const t = along(r, p),
      s = lateral(r, p)
    if (touchesRail(r, t, s)) return false
  }
  return true
}
export function groundAt(p: Point) {
  const r = network.nearest(p)
  const edge = roadDistance(r, p) - r.half
  return network.height(p) + (edge > 0 ? (edge < 4.2 ? 0.146 : -0.14) : 0)
}
