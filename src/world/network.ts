import { clamp, distance, PI, seeded, type Point } from '../core/math'
import { isXuhui, xuhui } from './selection'

// Indices only identify parcels. All movement, routing, scenery and map geometry
// work in metres along the same (not necessarily axis-aligned) road segments.
const columns = [
  -1870, -1700, -1607, -1448, -1312, -1163, -1040, -887, -793, -668, -551, -404, -286, -172, -85, 0, 114, 235, 389,
  563, 656, 786, 894, 1043, 1210, 1301, 1398, 1569, 1640, 1765, 1870,
]
const rows = [
  -1460, -1288, -1165, -965, -797, -654, -542, -440, -338, -258, -176, -94, 0, 94, 203, 314, 462, 579, 731, 828,
  985, 1094, 1241, 1374, 1460,
]
// Survey points for the waterfront. Nearby roads follow the river; the
// effect fades out towards the ring road, so the inland blocks fan out.
const bends = [
  -109, -82, -41, 52, 105, 146, 155, 134, 103, 30, -29, -61, -68, -48, -23, 0, 38, 98, 155, 187, 180, 139, 76, -12,
  -86, -113, -129, -125, -112, -74, -34,
]
export const river = columns.map((x, i) => ({ x, z: bends[i] }))
const avenues = [
  '西浦路',
  '船坞街',
  '北外滩路',
  '临港路',
  '汀兰路',
  '西港大道',
  '纺织路',
  '昌平坊',
  '华亭路',
  '红枫街',
  '虹桥路',
  '长乐路',
  '思南路',
  '老码头街',
  '复兴里',
  '石库门路',
  '杏花街',
  '江湾路',
  '东湖街',
  '惠民路',
  '安和大道',
  '仁安路',
  '桃源路',
  '东仓路',
  '昆明路',
  '新虹路',
  '远洋路',
  '广丰路',
  '金桥路',
  '东站路',
  '环东路',
]
const streets = [
  '北环路',
  '盐仓街',
  '中兴路',
  '天潼路',
  '昌里路',
  '吉安街',
  '长平路',
  '永安路',
  '梧桐路',
  '梦花街',
  '青浦街',
  '北滨江路',
  '',
  '南滨江路',
  '临水街',
  '桂林路',
  '瑞金路',
  '宛平路',
  '学府路',
  '康城路',
  '兰亭街',
  '南湖路',
  '龙华街',
  '春申路',
  '南环路',
]
const spans = new Map([
  [-5, '虹桥'],
  [2, '外卖大桥'],
  [8, '东大桥'],
])
export const WIDTH = isXuhui ? 4160 : columns.at(-1)!,
  DEPTH = isXuhui ? 6790 : rows.at(-1)!,
  BANK = 94
export const LANE = 5.35
export type RoadKind = 'alley' | 'street' | 'avenue' | 'bridge'
export interface Junction extends Point {
  id: number
  i: number
  j: number
  roads: Road[]
  radius: number
  stop: number
  lights: boolean
  police: 'officer' | 'patrol' | null
}
export interface Road {
  id: number
  a: Junction
  b: Junction
  kind: RoadKind
  vertical: boolean
  name: string
  len: number
  ux: number
  uz: number
  half: number
  cycle: number
  separator: number
  rails: [number, number][]
  crest: number
  rough: boolean
  diagonal: boolean
}
export const nodeKey = (i: number, j: number) => (j + 12) * 31 + i + 15
export const edgeKey = (i: number, j: number, vertical: boolean) => nodeKey(i, j) * 2 + Number(vertical)
export const other = (r: Road, n: Junction) => (r.a === n ? r.b : r.a)
export const departure = (r: Road, n: Junction) => (r.a === n ? 1 : -1)
export const along = (r: Road, p: Point) => (p.x - r.a.x) * r.ux + (p.z - r.a.z) * r.uz
export const lateral = (r: Road, p: Point) => r.ux * (p.z - r.a.z) - r.uz * (p.x - r.a.x)
export function point(r: Road, t: number, side = 0) {
  return { x: r.a.x + r.ux * t - r.uz * side, z: r.a.z + r.uz * t + r.ux * side }
}
export function fromNode(r: Road, n: Junction, t: number, side = 0) {
  return r.a === n ? point(r, t, side) : point(r, r.len - t, -side)
}
export function heading(r: Road, dir: number) {
  return Math.atan2(r.ux * dir, -r.uz * dir)
}
export function roadDistance(r: Road, p: Point) {
  const t = along(r, p)
  return t < 0 ? distance(p, r.a) : t > r.len ? distance(p, r.b) : Math.abs(lateral(r, p))
}
export function height(r: Road, t: number) {
  if (!r.crest) return 0
  const f = clamp((t - 17) / (r.len - 34), 0, 1)
  return r.crest * Math.sin(PI * f) ** 2
}
export function slope(r: Road, t: number) {
  return height(r, t + 0.5) - height(r, t - 0.5)
}
export function touchesRail(r: Road, t: number, s: number, radius = 0.38) {
  return (
    Math.abs(Math.abs(s) - r.separator) < radius && r.rails.some(([lo, hi]) => t > lo - radius && t < hi + radius)
  )
}
export function railPieces(r: Road) {
  const pieces: [number, number][] = []
  for (const [lo, hi] of r.rails) {
    const count = Math.ceil((hi - lo) / 3)
    for (let i = 0; i < count; i++) pieces.push([lo + ((hi - lo) * i) / count, lo + ((hi - lo) * (i + 1)) / count])
  }
  return pieces
}

const bin = (x: number, z: number) => Math.floor(z / 64) * 1000 + Math.floor(x / 64)
export class StreetNetwork {
  nodes: Junction[] = []
  roads: Road[] = []
  private byKey = new Map<number, Junction>()
  private byEdge = new Map<number, Road>()
  private buckets = new Map<number, Road[]>()
  node(i: number, j: number) {
    return this.byKey.get(nodeKey(i, j))!
  }
  edge(i: number, j: number, vertical: boolean) {
    return this.byEdge.get(edgeKey(i, j, vertical))!
  }
  constructor(doors: Map<number, number[]>) {
    const rand = seeded(85931)
    if (isXuhui) {
      this.nodes = xuhui.nodes.map(([x, z], id) => ({
        id,
        x,
        z,
        i: Math.round(x / 94),
        j: Math.round(z / 94) + 100,
        roads: [],
        radius: 0,
        stop: 0,
        lights: false,
        police: null,
      }))
      for (const [from, to, name, grade] of xuhui.roads) {
        const a = this.nodes[+from],
          b = this.nodes[+to]
        const kind: RoadKind = grade === 2 ? 'avenue' : grade === 1 ? 'street' : 'alley'
        this.link(a, b, Math.abs(b.z - a.z) > Math.abs(b.x - a.x), kind, String(name), false, new Map(), rand)
      }
    } else {
      for (let j = -12; j <= 12; j++)
        if (j)
          for (let i = -15; i <= 15; i++) {
            // Long avenues converge towards the two embankments. The first few
            // blocks of the tutorial remain straight, so the shop sign is in sight.
            const river = Math.abs(j) === 1
            const central = i === 0 && j >= -7 && j <= -4
            const bend = Math.sin(j * 0.56 + i * 0.22) * 42 + Math.cos(i * 0.35 + j * 0.29) * 26
            const x =
              columns[i + 15] +
              (central || river || Math.abs(i) === 15
                ? 0
                : Math.round(bend * (i === 0 || Math.abs(i) === 1 ? 0.44 : 1) + rand() * 21 - 10))
            const z =
              rows[j + 12] +
              Math.round((bends[i + 15] * (12 - Math.abs(j))) / 11) +
              (river || central || Math.abs(j) === 12
                ? 0
                : Math.round(
                    Math.sin(i * 0.51 + j * 0.37) * Math.min(48, (Math.abs(j) - 1) * 10) + rand() * 22 - 11
                  ))
            const n: Junction = {
              x,
              z,
              i,
              j,
              id: this.nodes.length,
              roads: [],
              radius: 0,
              stop: 0,
              lights: false,
              police: null,
            }
            this.nodes.push(n)
            this.byKey.set(nodeKey(i, j), n)
          }
      const candidates: {
        a: Junction
        b: Junction
        vertical: boolean
        kind: RoadKind
        name: string
        omit: boolean
        diagonal: boolean
      }[] = []
      for (const a of this.nodes)
        for (const vertical of [false, true]) {
          const { i, j } = a
          if (vertical ? j === 12 : i === 15) continue
          const bridge = vertical && j === -1
          if (bridge && !spans.has(i)) continue
          const b = this.node(i + Number(!vertical), j + (bridge ? 2 : Number(vertical)))
          const key = edgeKey(i, j, vertical)
          const protectedLink =
            doors.has(key) ||
            bridge ||
            (vertical ? i === 0 || i % 5 === 0 : Math.abs(j) === 1 || j % 4 === 0 || j === -5)
          const major = vertical ? [-10, -5, 5, 8, 12].includes(i) : [-9, -5, -1, 1, 5, 9].includes(j)
          const kind = bridge
            ? 'bridge'
            : major
              ? 'avenue'
              : (vertical && i === 0) || doors.has(key) || rand() > 0.36
                ? 'street'
                : 'alley'
          candidates.push({
            a,
            b,
            vertical,
            kind,
            name: bridge ? spans.get(i)! : vertical ? avenues[i + 15] : streets[j + 12],
            omit: !protectedLink && rand() < 0.32,
            diagonal: false,
          })
        }
      // Keep T junctions, courtyards and long uninterrupted blocks without
      // isolating a shop or creating a cul-de-sac at the edge of the world.
      const degree = new Int16Array(this.nodes.length)
      for (const c of candidates) {
        degree[c.a.id]++
        degree[c.b.id]++
      }
      for (const c of candidates) {
        if (c.omit && degree[c.a.id] > 2 && degree[c.b.id] > 2) {
          degree[c.a.id]--
          degree[c.b.id]--
          continue
        }
        this.link(c.a, c.b, c.vertical, c.kind, c.name, false, doors, rand)
      }
      for (const a of this.nodes) {
        const { i, j } = a
        if (i === 15 || j === 12 || j === -1 || rand() > 0.175) continue
        const b = this.node(i + 1, j + 1),
          c = this.node(i + 1, j),
          d = this.node(i, j + 1)
        if (
          [a, b, c, d].some((n) => n.roads.some((r) => r.diagonal || doors.has(edgeKey(r.a.i, r.a.j, r.vertical))))
        )
          continue
        if (Math.min(c.x - a.x, b.x - d.x, d.z - a.z, b.z - c.z) < 91) continue
        const [p, q] = rand() < 0.5 ? [a, b] : [c, d]
        this.link(p, q, false, 'alley', i < 0 ? '海棠弄' : '柳林斜路', true, doors, rand)
      }
    }
    for (const n of this.nodes) {
      n.radius = Math.max(...n.roads.map((r) => r.half)) + 0.7
      n.stop = n.radius + 3.2
      if (n.roads.length >= 3) {
        let extent = n.stop
        for (const a of n.roads)
          for (const b of n.roads)
            if (a !== b) {
              const cos = (a.ux * b.ux + a.uz * b.uz) * departure(a, n) * departure(b, n)
              if (cos > 0.08) extent = Math.max(extent, 3.14 + (b.half + cos * a.half) / Math.sqrt(1 - cos * cos))
            }
        n.stop = Math.min(extent, 25, ...n.roads.map((r) => r.len * 0.42))
      }
      const main = n.roads.some((r) => r.kind === 'avenue' || r.kind === 'bridge')
      n.lights = n.roads.length >= 3 && !n.roads.some((r) => r.diagonal) && (main || rand() < 0.49)
      const first = isXuhui ? n.x === 795 && n.z === -3544 : n.i === 0 && n.j === -5
      if (n.lights && (first || rand() < 0.17)) n.police = first || rand() < 0.52 ? 'patrol' : 'officer'
    }
    const more = seeded(61024)
    const extra = this.nodes.filter((n) => !!n.police).length
    this.nodes
      .filter((n) => n.lights && !n.police)
      .map((n) => ({ n, rank: more() }))
      .sort((a, b) => a.rank - b.rank)
      .slice(0, extra)
      .forEach(({ n }) => {
        n.police = more() < 0.44 ? 'patrol' : 'officer'
      })
    // At oblique junctions the next street can still overlap the bike lane
    // farther than the usual 18 m. Trim both physical and visible rail ends.
    for (const r of this.roads) {
      const throat = (node: Junction) => {
        let clear = 18
        for (const other of node.roads)
          if (other !== r) {
            const cos = (r.ux * other.ux + r.uz * other.uz) * departure(r, node) * departure(other, node)
            if (cos > 0) clear = Math.max(clear, (other.half + 1.8 + r.separator * cos) / Math.sqrt(1 - cos * cos))
          }
        return clear
      }
      const start = throat(r.a),
        finish = r.len - throat(r.b)
      r.rails = r.rails
        .map(([lo, hi]): [number, number] => [Math.max(start, lo), Math.min(finish, hi)])
        .filter(([lo, hi]) => hi - lo > 4)
      if (isXuhui) {
        // OSM can represent the two sides of a boulevard as distinct ways.
        // Don't put a generated separator through another carriageway.
        r.rails = r.rails.filter(([lo, hi]) => {
          for (let t = lo; t < hi + 2; t += 2)
            for (const side of [-1, 1]) {
              const pos = point(r, Math.min(hi, t), r.separator * side)
              if (this.nearby(pos).some((o) => o !== r && roadDistance(o, pos) < o.half + 2)) return false
            }
          return true
        })
      }
    }
  }

  private link(
    a: Junction,
    b: Junction,
    vertical: boolean,
    kind: RoadKind,
    name: string,
    diagonal: boolean,
    doors: Map<number, number[]>,
    rand: () => number
  ) {
    const len = distance(a, b),
      ux = (b.x - a.x) / len,
      uz = (b.z - a.z) / len
    const key = edgeKey(a.i, a.j, vertical)
    const entries = diagonal ? [] : (doors.get(key) ?? [])
    const wide = kind === 'avenue' || kind === 'bridge'
    const half = wide ? 10.86 : kind === 'street' ? 7.55 : 4.54
    const cycle = wide ? 9.04 : kind === 'street' ? LANE : 3.4
    const separator = wide ? 7.1 : 4.03
    const first = a.i === 0 && a.j === -5 && vertical
    const rails: [number, number][] = []
    if (kind !== 'alley' && (first || kind === 'bridge' || rand() < (wide ? 0.77 : 0.28))) {
      let lo = 18
      for (const t of [...entries].sort((m, n) => m - n)) {
        if (t * len - 13 - lo > 6) rails.push([lo, t * len - 13])
        lo = t * len + 13
      }
      if (len - 18 - lo > 6) rails.push([lo, len - 18])
    }
    const crest =
      kind === 'bridge' ? 5.15 : !entries.length && len > 105 && rand() < 0.13 ? rand() * 1.25 + 0.48 : 0
    const r: Road = {
      a,
      b,
      kind,
      id: this.roads.length,
      vertical,
      diagonal,
      name,
      len,
      ux,
      uz,
      half,
      cycle,
      separator,
      rails,
      crest,
      rough: kind === 'alley' || (kind === 'street' && rand() < 0.24),
    }
    a.roads.push(r)
    b.roads.push(r)
    this.roads.push(r)
    if (!diagonal) this.byEdge.set(key, r)
    for (let x = Math.floor((Math.min(a.x, b.x) - 42) / 64); x <= Math.floor((Math.max(a.x, b.x) + 42) / 64); x++)
      for (
        let z = Math.floor((Math.min(a.z, b.z) - 42) / 64);
        z <= Math.floor((Math.max(a.z, b.z) + 42) / 64);
        z++
      ) {
        const k = z * 1000 + x
        if (!this.buckets.has(k)) this.buckets.set(k, [])
        this.buckets.get(k)!.push(r)
      }
  }

  nearby(p: Point) {
    return this.buckets.get(bin(p.x, p.z)) ?? []
  }
  nearest(p: Point) {
    const options = this.nearby(p)
    let best = this.roads[0],
      score = Infinity
    for (const r of options.length ? options : this.roads) {
      // At a fork, a narrower road can have a closer centreline without
      // actually containing the rider.
      const radial = roadDistance(r, p)
      const d = radial + (radial > r.half - 0.38 ? 12 : 0)
      if (d < score) {
        best = r
        score = d
      }
    }
    return best
  }
  height(p: Point) {
    const r = this.nearest(p)
    return height(r, along(r, p))
  }
  open(p: Point, walking = false) {
    let ok = false
    for (const r of this.nearby(p)) {
      const t = along(r, p),
        s = Math.abs(lateral(r, p))
      if (t < 0 || t > r.len) {
        const end = t < 0 ? r.a : r.b
        if (distance(p, end) <= end.radius + (walking ? 2 : 0)) ok = true
      } else if (s <= r.half + (walking ? 2.91 : -0.4)) {
        if (touchesRail(r, t, s)) return false
        ok = true
      } else {
        // Flare the mouth of a lane where it meets a wider street.
        const n = t < r.len / 2 ? r.a : r.b
        const inset = Math.min(t, r.len - t)
        if (inset < n.stop && s < r.half + (n.radius - r.half) * (1 - inset / n.stop)) ok = true
      }
    }
    return ok
  }
}
