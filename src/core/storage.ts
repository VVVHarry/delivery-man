import { speeds } from './clock'
import { clearRoadState, type Save } from '../sim/session'
import { network, places } from '../world/city'
import { along, point } from '../world/network'
import { clamp, type Point } from './math'
import { selected } from '../world/selection'

export interface Settings {
  sound: boolean
  volume: number
  rate: number
  motion: boolean
  low: boolean
  assist: boolean
  voice: boolean
  swapKeys: boolean
}

export const SAVE_KEY = `${selected}:delivery:2`
const OPTIONS_KEY = 'yuchuan:options:2'
// V0.3 starts every browser from a clean slate. Previous test runs used
// different time scales and map anchors, so their progress and settings are
// discarded once; later V0.3 saves keep working normally.
for (const key of ['xuhui:delivery:1', 'yuchuan:delivery:1', 'yuchuan:options:1']) {
  try {
    localStorage.removeItem(key)
  } catch {}
}

/** Map v1 street indices into the rebuilt network, preserving the shift,
 * active timers and old traces instead of spawning a saved bike in a wall. */
function migrate(d: Save) {
  function relocate(p: Point) {
    const x = p.x / 80,
      z = p.z / 75
    const i = clamp(Math.round(x), -15, 15),
      j = clamp(Math.round(z) || (z < 0 ? -1 : 1), -12, 12)
    const vertical = Math.abs(x - i) <= Math.abs(z - j)
    const row = Math.abs(z) < 1 ? -1 : clamp(Math.floor(z), -12, 11)
    const road = vertical ? network.edge(i, row, true) : network.edge(clamp(Math.floor(x), -15, 14), j, false)
    if (!road) {
      const n = network.node(i, j)
      const other = n.roads[0]
      Object.assign(p, point(other, along(other, n), 0))
      return
    }
    const fraction = vertical ? (road.kind === 'bridge' ? (z + 1) / 2 : z - row) : x - Math.floor(x)
    const side = Math.sign(vertical ? i - x : z - j) || 1
    Object.assign(p, point(road, clamp(fraction, 0, 1) * road.len, side * road.cycle))
  }
  relocate(d.person)
  if (d.bike) relocate(d.bike)
  for (const order of [...d.orders, ...d.history]) {
    order.times.incident = 0
    for (const sample of order.trace) relocate(sample)
  }
  Object.assign(d.stats, { fines: 0, violations: 0, falls: 0 })
  d.road = clearRoadState()
  d.version = 2
}

function parse(key: string) {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null')
  } catch {
    return null
  }
}

export function loadGame(): Save | undefined {
  const raw = parse(SAVE_KEY)
  const d: Save | null = raw
  if (
    !d ||
    (raw.version !== 1 && raw.version !== 2) ||
    !Number.isFinite(d.now) ||
    !d.person ||
    !d.stats ||
    !Array.isArray(d.orders) ||
    !Array.isArray(d.history)
  )
    return
  if (!d.orders.every((o) => places[o.shop]?.kind === 'shop' && places[o.home] && Array.isArray(o.trace))) return
  if (d.orders.length && !d.orders.some((o) => o.id === d.active)) return
  if (raw.version === 1) migrate(d)
  delete raw.offer
  delete raw.offerAt
  if (!d.road) return
  return d
}

export function loadSettings(): Settings {
  const d = parse(OPTIONS_KEY)
  return {
    sound: d?.sound ?? true,
    volume: [25, 50, 75, 100].includes(d?.volume) ? d.volume : 75,
    rate: speeds.includes(d?.rate) ? d.rate : 1,
    voice: d?.voice ?? true,
    swapKeys: d?.swapKeys === true,
    motion: d?.motion ?? !matchMedia('(prefers-reduced-motion: reduce)').matches,
    low: d?.low ?? matchMedia('(pointer: coarse)').matches,
    assist: d?.assist ?? false,
  }
}

export function save(value: Settings | Save) {
  try {
    localStorage.setItem('rate' in value ? OPTIONS_KEY : SAVE_KEY, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
