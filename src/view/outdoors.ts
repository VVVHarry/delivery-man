import * as T from 'three'
import { clamp, PI, seeded, type Point } from '../core/math'
import { network, WIDTH, DEPTH } from '../world/city'
import {
  BANK,
  fromNode,
  height,
  railPieces,
  river,
  roadDistance,
  slope,
  type Junction,
  type Road,
} from '../world/network'
import { facadesOn } from './blocks'
import { release, Shapes } from './shapes'
import { bridge, LAMP, PAINT, pagodaTower, railing, ROAD, roadSign, skyline, tree } from './streetscape'

function base() {
  const s = new Shapes(),
    rand = seeded(62)
  const edge = BANK - 13
  for (const k of [-1, 1]) {
    for (let i = 1; i < river.length; i++) {
      const a = river[i - 1],
        b = river[i]
      const x = a.x - (i === 1 ? 100 : 0),
        xx = b.x + (i === river.length - 1 ? 100 : 0)
      const z = a.z + k * edge,
        zz = b.z + k * edge,
        d = k * (DEPTH + 71)
      s.hull(0x85ac74, [
        [x, -0.18, z],
        [xx, -0.18, zz],
        [x, -0.18, d],
        [xx, -0.18, d],
        [x, -2.9, z],
        [xx, -2.9, zz],
        [x, -2.9, d],
        [xx, -2.9, d],
      ])
      s.box(
        0x739397,
        (x + xx) * 0.5,
        -1.49,
        (z + zz) * 0.5,
        Math.hypot(xx - x, zz - z) + 0.09,
        2.97,
        1.58,
        0,
        -Math.atan2(zz - z, xx - x)
      )
    }
    for (const side of [-1, 1])
      s.at((side * WIDTH) / 2, 0, k * (DEPTH + 91), k > 0 ? PI : 0, () => skyline(s, 6351, WIDTH + 96, 11, 59))
    s.at(k * (WIDTH + 90), 0, 0, (k * PI) / 2, () => skyline(s, 417, DEPTH * 2 + 33, 11, 57))
  }
  s.box(0x36a9d2, 0, -2.77, 0, WIDTH * 2 + 450, 0.23, 2 * BANK + 420)
  for (let i = 0; i < 825; i++)
    s.box(0x85cce6, (rand() * 2 - 1) * WIDTH, -2.635, (rand() * 2 - 1) * 268, rand() * 8 + 0.5, 0.022, 0.29)
  pagodaTower(s, 387, 94, 91)
  return s.finish(false, false)
}

function corner(n: Junction, r: Road, z: number) {
  for (let shift = 0; shift <= 18; shift++) {
    for (let sideways = shift; sideways >= 0; sideways--) {
      const x = r.half + 1.25 + sideways
      const pos = z + Math.sign(z) * (shift - sideways)
      const site = fromNode(r, n, pos, -x)
      if (n.roads.every((road) => roadDistance(road, site) > road.half + 0.82)) return { x, z: pos }
    }
  }
}

function intersection(s: Shapes, n: Junction) {
  s.cyl(ROAD, n.x, -0.16, n.z, n.radius + 0.45, 0.326, 20)
  if (!n.lights) return
  for (const r of n.roads) {
    const d = r.a === n ? 1 : -1
    s.at(n.x, 0, n.z, Math.atan2(r.ux * d, r.uz * d), () => {
      const z = -n.radius - 0.32
      const stand = corner(n, r, z)
      if (stand) {
        s.cyl(LAMP, stand.x, 2.795, stand.z, 0.116, 5.59, 8)
        s.rod(LAMP, [stand.x, 5.459, stand.z], [3.22, 5.459, z], 0.09)
        s.rod(LAMP, [stand.x, 4.62, stand.z], [stand.x * 0.72 + 0.902, 5.459, stand.z * 0.72 + 0.28 * z], 0.049)
      }
      s.box(0x182439, 3.24, 5.33, z, 2.69, 1.14, 0.39)
      for (let j = -1; j <= 1; j++) {
        s.cyl(0x37445a, 3.24 + j * 0.817, 5.33, z + 0.2, 0.328, 0.055, 12, 1, PI / 2)
        s.box(0x1c2635, 3.24 + j * 0.817, 5.776, z + 0.276, 0.693, 0.07, 0.481)
      }
      s.box(PAINT, r.half * 0.5, 0.019, n.stop, r.half - 0.12, 0.02, 0.276)
      for (let j = -Math.floor(r.half) + 1; j < r.half; j++)
        s.box(PAINT, j, 0.012, n.stop - 1.64, 0.48, 0.019, 2.12)
      const sign = corner(n, r, n.stop + 1.43)
      if (sign) roadSign(s, sign, -0.21, r.name)
    })
  }
}

function pavementStart(r: Road, n: Junction, k: number) {
  const side = n === r.a ? -k : k
  for (let t = n.stop; t < r.len / 2; t++) {
    const pos = fromNode(r, n, t, side * (r.half + 4.01))
    if (n.roads.every((other) => other === r || roadDistance(other, pos) > other.half + 1)) return t
  }
  return r.len / 2
}

/** Build the actual graded deck in short sections. The surface function is
 * shared with the navigation arrows, wheels, traffic and camera. */
function surface(s: Shapes, r: Road, detail: boolean) {
  const count = r.crest ? Math.ceil((r.len - r.a.stop - r.b.stop) / 3.7) : 1
  const shade = r.rough ? 0x7b7b83 : ROAD
  const start = r.a.stop,
    end = r.len - r.b.stop
  const pavement = [-1, 1].map((k) => ({
    side: k,
    from: pavementStart(r, r.a, k),
    to: r.len - pavementStart(r, r.b, k),
  }))
  s.box(ROAD, 0, -0.15, start / 2, r.half * 2, 0.3, start + 0.02)
  s.box(ROAD, 0, -0.15, (r.len + end) / 2, r.half * 2, 0.3, r.len - end + 0.02)
  const alley = r.kind === 'alley'
  for (let j = 0; j < count; j++) {
    const a = start + ((end - start) * j) / count,
      b = start + ((end - start) * (j + 1)) / count
    const y = height(r, a),
      dy = height(r, b) - y
    const len = Math.hypot(b - a, dy) + 0.02
    s.at(
      0,
      y + dy / 2,
      (a + b) / 2,
      0,
      () => {
        s.box(shade, 0, -0.164, 0, r.half * 2, 0.328, len)
        for (const { side, from, to } of pavement) {
          const left = Math.max(a, from),
            right = Math.min(b, to)
          if (right > left) {
            const mid = (left + right - a - b) * 0.5
            s.box(0xc1c6cb, side * (r.half + 2.05), -0.251, mid, 4.13, 0.76, right - left + 0.023)
            s.box(0xe4dfc6, side * (r.half + 0.11), 0.103, mid, 0.217, 0.096, right - left + 0.023)
          }
          if (!alley) {
            s.box(0xf5bc4b, side * 0.11, 0.011, 0, 0.107, 0.014, len)
            s.box(0x477979, (side * (r.separator + r.half)) / 2, 0.004, 0, r.half - r.separator - 0.5, 0.011, len)
            s.box(PAINT, side * r.separator, 0.015, 0, 0.107, 0.015, len)
          }
          s.box(PAINT, side * (r.half - 0.26), 0.014, 0, 0.101, 0.016, len)
        }
      },
      -Math.atan2(dy, b - a)
    )
  }
  if (!detail) return
  for (let t = start + 1; t < end - 1; t += 5.6) {
    const y = height(r, t),
      pitch = -Math.atan(slope(r, t))
    if (r.rough) {
      s.box(0x676b72, 0, y + 0.013, t, r.half * 1.86, 0.015, 0.082, pitch)
      s.box(0x8b898c, 1.41, y + 0.014, t, 2.29, 0.015, 0.48, pitch)
    }
    for (const k of [-1, 1]) {
      if (r.separator > 6) s.box(PAINT, k * 3.56, y + 0.018, t, 0.124, 0.021, 2.15, pitch)
      const verge = pavement[k > 0 ? 1 : 0]
      if (t > verge.from + 1 && t < verge.to - 1)
        s.box(0x747f88, k * (r.half + 0.1), y + 0.144, t, 0.236, 0.033, 2.62, pitch)
    }
  }
  for (const [lo, hi] of railPieces(r))
    for (const k of [-1, 1]) {
      const x = k * r.separator,
        a = height(r, lo),
        b = height(r, hi)
      s.box(0xdde6ed, x, a + 0.515, lo, 0.097, 1.03, 0.104)
      s.box(0xef9d2c, x, a + 0.93, lo, 0.111, 0.149, 0.131)
      s.box(0x3a4a5f, x, a + 0.089, lo, 0.26, 0.156, 0.345)
      for (const top of [0.32, 0.86])
        s.box(
          0xd6e4ea,
          x,
          top + (a + b) / 2,
          (lo + hi) / 2,
          0.078,
          0.076,
          hi - lo + 0.02,
          -Math.atan2(b - a, hi - lo)
        )
      for (let i = 1; i < 8; i++)
        s.box(0xadb9ca, x, 0.59 + a + ((b - a) * i) / 8, lo + ((hi - lo) * i) / 8, 0.034, 0.491, 0.044)
      s.box(0xe4edf8, x, b + 0.48, hi, 0.088, 0.96, 0.09)
    }
  if (!alley)
    for (const k of [-1, 1]) {
      const t = k === 1 ? start + 8 : end - 8
      const x = k * r.cycle
      s.at(
        x,
        height(r, t) + 0.035,
        t,
        k === 1 ? 0 : PI,
        () => {
          s.box(PAINT, 0, 0, 0.285, 0.136, 0.012, 1.74)
          for (const d of [-1, 1]) s.box(PAINT, d * 0.242, 0, -0.21, 0.148, 0.011, 0.869, 0, d * 0.611)
        },
        -k * Math.atan(slope(r, t))
      )
    }
}
function roadTile(r: Road, detail: boolean, lights: T.Material) {
  const s = new Shapes(),
    lit = new Shapes()
  s.at(r.a.x, 0, r.a.z, Math.atan2(r.ux, r.uz), () => {
    surface(s, r, detail)
    if (r.kind === 'bridge') {
      s.at(0, 0, r.len / 2, PI / 2, () =>
        bridge(s, r.len / 2 - 16, r.half + 4.5, 35, r.a.x < 0 ? 0xdc523c : 0x408ed5)
      )
      for (const k of [-1, 1])
        for (let t = 16; t < r.len - 17; t += 2) {
          const x = k * (r.half + 3.24),
            y = height(r, t)
          s.box(0xe5ece8, x, y + 0.653, t, 0.136, 1.29, 0.138)
          s.box(0xd7ece4, x, height(r, t + 1) + 1.221, t + 1, 0.14, 0.14, 2.1, -Math.atan(slope(r, t + 1)))
        }
    }
    if (Math.abs(r.a.j) === 1 && r.a.j === r.b.j) {
      s.at(r.a.j * 14, 0.015, r.len / 2, PI / 2, () => railing(s, Math.floor(r.len - 32)))
      for (let t = 22; t < r.len - 20; t += 14) tree(s, r.a.j * 12.47, 0.09, t, 6.77, t)
    }
  })
  for (const n of [r.a, r.b]) if (n.roads[0] === r) intersection(s, n)
  facadesOn(r, s, lit, detail)
  const result = s.finish(detail, detail)
  result.add(lit.finish(false, false, lights))
  return result
}
export class Outdoors {
  group = new T.Group()
  private lights = new T.MeshBasicMaterial({ transparent: true, opacity: 0 })
  private tiles = new Map<string, T.Group>()
  private last = ''
  constructor() {
    this.group.add(base())
  }
  update(p: Point, darkness: number, low: boolean) {
    this.lights.visible = darkness > 0.005
    this.lights.opacity = clamp(darkness * 1.8, 0, 1)
    const key = `${Math.round(p.x / 24)}:${Math.round(p.z / 24)}:${low}`
    if (key === this.last) return
    this.last = key
    const keep = new Set<string>()
    for (const r of network.roads) {
      const d = roadDistance(r, p)
      if (d > (low ? 189 : 294)) continue
      const detail = d < (low ? 85 : 129)
      const id = r.id + ':' + detail
      keep.add(id)
      if (!this.tiles.has(id)) {
        const obj = roadTile(r, detail, this.lights)
        this.group.add(obj)
        this.tiles.set(id, obj)
      }
    }
    for (const [id, mesh] of this.tiles)
      if (!keep.has(id)) {
        release(mesh)
        this.tiles.delete(id)
      }
  }
}
