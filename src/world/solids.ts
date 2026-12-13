import type { Point } from '../core/math'

export type SolidKind = 'tree' | 'hedge' | 'bench' | 'post' | 'wall' | 'planter'
export interface Solid extends Point {
  kind: SolidKind
  width: number
  depth: number
  yaw: number
}
export function localPoint(origin: Point, yaw: number, x: number, z: number) {
  return {
    x: origin.x + x * Math.cos(yaw) + z * Math.sin(yaw),
    z: origin.z + z * Math.cos(yaw) - x * Math.sin(yaw),
  }
}
export function localOffset(origin: Point, yaw: number, p: Point) {
  const dx = p.x - origin.x,
    dz = p.z - origin.z
  return { x: dx * Math.cos(yaw) - dz * Math.sin(yaw), z: dx * Math.sin(yaw) + dz * Math.cos(yaw) }
}
export function insideBox(b: Solid, x: number, z: number, radius: number) {
  const dx = x - b.x,
    dz = z - b.z
  if (Math.abs(dx) + Math.abs(dz) > b.width + b.depth + radius * 2) return false
  if (b.kind === 'tree' || b.kind === 'post') return dx * dx + dz * dz < (b.width / 2 + radius) ** 2
  const c = Math.cos(b.yaw),
    s = Math.sin(b.yaw)
  const u = Math.max(0, Math.abs(c * dx - s * dz) - b.width / 2),
    v = Math.max(0, Math.abs(s * dx + c * dz) - b.depth / 2)
  return u * u + v * v < radius * radius
}
export function box(
  kind: SolidKind,
  origin: Point,
  yaw: number,
  x: number,
  z: number,
  width: number,
  depth = width
): Solid {
  return { ...localPoint(origin, yaw, x, z), kind, width, depth, yaw }
}
