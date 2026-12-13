import { clamp, distance, type Point } from '../core/math'
import { buildings, businesses } from './metropolis'
import { network, places, visiblePlaces, START, START_YAW } from './city'
import { along, lateral, point, roadDistance, heading } from './network'
import { passable } from './land'
import { isXuhui, xuhui } from './selection'
import type { Pose } from '../ride/controller'

export interface Destination extends Point {
  name: string
  street?: string
}
export const highlights: Destination[] = isXuhui
  ? [
      { name: '美罗城', x: 608, z: -3678, street: '肇嘉浜路' },
      { name: '沪闵高架', x: 56, z: -713, street: '沪闵路' },
      { name: '衡山路', x: 1035, z: -4263, street: '衡山路' },
      { name: '内环高架', x: 425, z: -2051, street: '中山南二路' },
      { name: '上海南站', x: -380, z: 783 },
      { name: '龙华西岸', x: 2500, z: -485, street: '龙腾大道' },
    ]
  : [
      { ...START, name: '石板老街' },
      ...[0, 2, 3, 4, 5].map((i) => ({ ...places[i * 10].stop, name: places[i * 10].name })),
    ]

const index: Destination[] = [...highlights]
if (isXuhui) {
  for (const [x, z, name] of businesses) index.push({ x, z, name })
  for (const b of buildings) if (b.name) index.push(b)
  for (const [name, ring] of xuhui.parks)
    if (Array.isArray(ring)) index.push({ x: ring[0][0], z: ring[0][1], name: String(name) })
}
for (const p of visiblePlaces) index.push({ ...p.stop, name: p.name })
for (const name of new Set(network.roads.map((r) => r.name))) {
  const roads = network.roads.filter((r) => r.name === name)
  const r = roads[Math.floor(roads.length / 2)]
  index.push({ ...point(r, r.len / 2), name, street: r.name })
}
export function findPlaces(value: string) {
  const text = value.trim().toLowerCase()
  if (!text) return highlights
  return index
    .filter((site) => site.name.toLowerCase().includes(text))
    .sort((a, b) => a.name.length - b.name.length)
    .slice(0, 8)
}

/** Pick the nearest usable landing on the same side as the tapped location.
 * Elevated lanes are never in the surface routing graph. */
export function landing(pos: Destination) {
  const nearby = network.roads.filter((r) => !pos.street || r.name === pos.street)
  const options = nearby.length ? nearby : network.roads.slice()
  options.sort((a, b) => roadDistance(a, pos) - roadDistance(b, pos))
  for (const r of options) {
    const t = clamp(along(r, pos), r.a.stop + 1, r.len - r.b.stop - 1)
    const preferred = lateral(r, pos) >= 0 ? 1 : -1
    for (const d of [preferred, -preferred]) {
      const p = point(r, t, r.cycle * d)
      if (passable(p.x, p.z)) return { ...p, yaw: heading(r, d), speed: 0 }
    }
  }
  return { ...START, yaw: 0, speed: 0 }
}
export function destinationLabel(d: Destination) {
  const r = network.nearest(d)
  return d.name === r.name || distance(d, r.a) > 600 ? d.name : `${d.name} · ${r.name}`
}

/** Sample the full surface graph, including the outskirts, never a building
 * or an elevated carriageway. Dispatch centres itself on this position. */
export function randomStart(): Pose {
  const start = Math.floor(Math.random() * network.roads.length)
  for (let i = 0; i < network.roads.length; i++) {
    const r = network.roads[(start + i) % network.roads.length]
    const gap = r.len - r.a.stop - r.b.stop - 8
    if (gap < 2) continue
    const t = r.a.stop + 4 + Math.random() * gap
    const side = Math.random() < 0.5 ? 1 : -1
    const p = point(r, t, r.cycle * side)
    if (!passable(p.x, p.z)) continue
    return { ...p, yaw: heading(r, side), speed: 0 }
  }
  return { ...START, yaw: START_YAW, speed: 0 }
}
