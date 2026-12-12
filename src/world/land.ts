import { seeded, type Point } from '../core/math'
import { districtAt, network, places, type Place } from './city'
import { point, roadDistance, type Road } from './network'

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
    const venue = places.find((p) => p.street === r.id && p.side === side)
    const center = venue?.position ?? r.len * 0.5
    const gap = 19.95
    const park = !venue && rnd() < (area === 3 ? 0.22 : 0.09)
    const width = 19.38
    for (let i = -Math.floor((center - 21) / gap); i <= Math.floor((r.len - center - 21) / gap); i++) {
      const t = center + i * gap
      const door = i === 0 ? venue : undefined
      const front = point(r, t, side * (r.half + 4.12))
      const yaw = Math.atan2(r.uz * side, -r.ux * side)
      const depth = 12 + rnd() * 4
      // At a triangular parcel reserve a sight line instead of putting a
      // rectangular facade through a diagonal street.
      if (
        !door &&
        [-0.46, 0.46].some((k) => {
          const corner = point(r, t + width * k, side * (r.half + 4.12 + depth * 0.71))
          return network.nearby(corner).some((adj) => adj !== r && roadDistance(adj, corner) < adj.half + 8)
        })
      )
        continue
      const height = [6, 3, 12, 4, 9, 8][area]
      result.push({
        ...front,
        t,
        width,
        depth,
        side,
        yaw,
        floors: door?.kind === 'tower' ? 6 : 1 + Math.floor(rnd() * (door ? 2 : height)),
        frontage: !!door || i === 0 || rnd() < (area === 1 ? 0.72 : 0.19),
        park,
        venue: door,
        seed: Math.floor(rnd() * 1e7),
      })
    }
  }
  return result
}
