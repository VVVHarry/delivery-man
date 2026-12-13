import { distance, seeded, type Point } from '../core/math'
import { places } from '../world/city'
import { businesses } from '../world/metropolis'
import { box, localPoint, type Solid } from '../world/solids'

export type Style = 'lane' | 'garden' | 'tower' | 'clinic' | 'studio'
export const estateNames: Record<Style, string> = {
  lane: '里弄',
  garden: '花园社区',
  tower: '高层住宅',
  clinic: '医疗园区',
  studio: '工作室园区',
}
export interface Block extends Point {
  yaw: number
  numbers: number[]
  units: number[]
  basement: boolean
  bend: number
  approach: Point
  no: number
  width: number
  depth: number
  floors: number
  rooms: number
}
export interface Estate {
  style: Style
  colour: number
  rideIn: boolean
  xs: number[]
  zs: number[]
  gate: Point
  plots: Point[]
  buildings: Block[]
  paths: [Point, Point][]
  objects: Solid[]
  bounds: { left: number; right: number; front: number; back: number }
}

const estates = new Map<number, Estate>()
const hospitals = businesses.filter((b) => /医院$/.test(b[2]) && !/动物|宠物/.test(b[2]))

// The address, never the order or the requested floor, determines the built space.
export function estate(home: number): Estate {
  const existing = estates.get(home)
  if (existing) return existing
  const site = places[home]
  const rnd = seeded(Math.imul(home + 51, 0x9e3779b1))
  const choice = rnd()
  const hospital =
    /病区|门诊|住院|医院/.test(site.name) || hospitals.some(([x, z]) => distance({ x, z }, site.center) < 210)
  const style: Style = hospital
    ? 'clinic'
    : /大厦|广场|工作室|中心/.test(site.name) || choice < 0.14
      ? 'studio'
      : /里$|新村$/.test(site.name) || choice < 0.37
        ? 'lane'
        : choice < 0.72
          ? 'garden'
          : 'tower'
  const compact = style === 'lane'
  const business = style === 'clinic' || style === 'studio'
  const columns = 3 + Math.floor(rnd() * (business ? 2 : 4))
  const rows = 3 + Math.floor(rnd() * (business ? 2 : 4))
  const streets = (n: number, gap: number) => {
    const a = [0]
    for (let i = 0; i < n; i++) a.push(a[i] + gap + Math.floor(rnd() * 12))
    return a.map((q) => q - a[n] / 2)
  }
  const xs = streets(columns, compact ? 33 : business ? 49 : 42)
  const zs = streets(rows, compact ? 31 : business ? 42 : 37)
  const tilt = seeded(home * 359813 + 674)
  const skew = (tilt() > 0.5 ? 1 : -1) * (0.12 + tilt() * 0.24)
  const grid = zs.map((z, j) =>
    xs.map((x) => ({
      x: x + z * skew + (tilt() - 0.5) * 8 + 4 * Math.sin(j * 1.49),
      z: z + Math.sin(x * 0.039 + home) * 9 + (tilt() - 0.5) * 6,
    }))
  )
  const entry = 1 + Math.floor(rnd() * (columns - 1))
  const mouth = grid[rows][entry]
  const edge = Math.max(...grid[rows].map((q) => q.z))
  const gate = { x: mouth.x, z: edge + 12 }
  const paths: [Point, Point][] = [[mouth, gate]]
  const objects: Solid[] = []
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= columns; i++) {
      const a = grid[j][i]
      if (i < columns) paths.push([a, grid[j][i + 1]])
      if (j < rows && (i === entry || i === 0 || i === columns || tilt() > 0.24)) paths.push([a, grid[j + 1][i]])
    }
  const buildings: Block[] = []
  const plots: Point[] = []
  const reverse = rnd() > 0.5
  const base = compact ? 6 : style === 'garden' ? 10 : style === 'clinic' ? 16 : style === 'studio' ? 28 : 23
  const plaza = 1 + Math.floor(rnd() * (rows - 2))
  for (let j = 0; j < rows; j++) {
    const row = reverse ? j : rows - j - 1
    for (let k = 0; k < columns; k++) {
      const col = j % 2 ? columns - k - 1 : k
      const a = grid[row][col],
        b = grid[row][col + 1],
        c = grid[row + 1][col],
        d = grid[row + 1][col + 1]
      const x = (a.x + b.x + c.x + d.x) / 4 + (rnd() - 0.5) * 1.5
      const z = (a.z + b.z + c.z + d.z) / 4 + (rnd() - 0.5) * 1.5
      const yaw = -Math.atan2(d.z - c.z, d.x - c.x) + (tilt() - 0.5) * 0.14
      const approach = { x: (c.x + d.x) / 2, z: (c.z + d.z) / 2 }
      if ((row === plaza && col === Math.floor(columns / 2)) || (buildings.length >= 6 && rnd() < 0.08)) {
        plots.push({ x, z })
        const corner = localPoint({ x, z }, yaw, 10, -9)
        paths.push([a, corner], [corner, d])
        objects.push(box('wall', { x, z }, 0, 0, 0, 9, 9))
        for (const k of [-1, 1])
          objects.push(
            box('bench', { x, z }, 0, 0, k * 6.21, 3.33, 0.65),
            box('tree', { x, z }, 0, k * 6.15, 0.21, 0.52)
          )
        continue
      }
      const width = (xs[col + 1] - xs[col]) * 0.5 - rnd() * 2
      const depth = (zs[row + 1] - zs[row]) * 0.43 - rnd() * 1.6
      const floors =
        style === 'studio' && (!buildings.length || rnd() < 0.23)
          ? 48
          : base + Math.floor(rnd() * (compact ? 2 : business ? 9 : 7))
      const rooms =
        style === 'studio' ? 30 + Math.floor(rnd() * 6) * 2 : style === 'clinic' ? 16 : 2 + Math.floor(rnd() * 4)
      const numbering = seeded(164459 * home + 7919 * buildings.length)
      const omit = numbering()
      const numbers: number[] = []
      for (let f = 1; numbers.length < floors; f++) {
        if (
          (omit < 0.38 && f === 4) ||
          (omit < 0.22 && [10, 13, 14].includes(f)) ||
          (omit >= 0.38 && omit < 0.57 && [13, 14].includes(f))
        )
          continue
        numbers.push(f)
      }
      const skip04 = numbering() < 0.4
      const units = Array.from({ length: rooms }, (_, i) => i + 1 + Number(skip04 && i >= 3))
      const block = {
        x,
        z,
        yaw,
        no: buildings.length + 1,
        width,
        depth,
        floors,
        rooms,
        numbers,
        units,
        basement: numbering() < 0.46,
        bend: numbering() < 0.5 ? -1 : 1,
        approach,
      }
      buildings.push(block)
      paths.push([c, approach], [approach, d], [approach, entrance(block)])
      objects.push(box('wall', block, yaw, 0, 0, width, depth))
      for (const side of [-1, 1]) {
        objects.push(
          box('tree', block, yaw, side * width * 0.36, depth / 2 + 3.49, 0.53),
          box('hedge', block, yaw, side * width * 0.36, depth / 2 + 1.62, 4.56, 1.19)
        )
      }
    }
  }
  const result = {
    style,
    gate,
    xs,
    zs,
    buildings,
    objects,
    paths,
    bounds: {
      left: Math.min(...grid.flat().map((q) => q.x)) - 6,
      right: Math.max(...grid.flat().map((q) => q.x)) + 6,
      back: Math.min(...grid[0].map((q) => q.z)) - 6,
      front: gate.z + 2,
    },
    plots,
    colour: Math.floor(rnd() * 6),
    rideIn: rnd() < (business ? 0.51 : 0.82),
  }
  estates.set(home, result)
  return result
}

export function blockAt(home: number, building: number) {
  const site = estate(home)
  return site.buildings[building - 1] ?? site.buildings[0]
}
export function entrance(b: Block) {
  return localPoint(b, b.yaw, 0, b.depth / 2 + 0.67)
}
export function floorName(b: Block, f: number) {
  return f === 0 ? 'B1' : String(b.numbers[f - 1] ?? f)
}
export function roomName(b: Block, f: number, slot: number) {
  return `${floorName(b, f)}${String(b.units[slot - 1] ?? slot).padStart(2, '0')}室`
}
export function chooseBlock(home: number, random: () => number) {
  const { buildings } = estate(home)
  const fixed = Number(places[home].name.match(/(\d+)\s*(栋|舍)/)?.[1])
  return buildings[fixed - 1] ?? buildings[Math.floor(random() * buildings.length)]
}
