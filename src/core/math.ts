export interface Point {
  x: number
  z: number
}
export const PI = Math.PI
export const TAU = PI * 2
export const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))
export const mod = (value: number, divisor: number) => ((value % divisor) + divisor) % divisor
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
export const angleDiff = (a: number, b: number) => mod(a - b + PI, TAU) - PI
// In the city, north is -Z; headings are clockwise from north.
export const bearing = (a: Point, b: Point) => Math.atan2(b.x - a.x, a.z - b.z)
export const damp = (a: number, b: number, gain: number, dt: number) => b + (a - b) * Math.exp(-gain * dt)
export const pad = (n: number) => String(n).padStart(2, '0')

// Street furniture and architecture must survive unloading a neighbourhood.
export function seeded(seed: number) {
  let value = seed | 0
  return () => {
    value = (Math.imul(1664525, value) + 1013904223) | 0
    return (value >>> 0) / 4294967296
  }
}
