import * as T from 'three'
import { TAU } from '../core/math'

// Sweep elliptical sections along a smooth spine. Sections describe the
// silhouette, not separate balls: the beak, neck and back have clean joins.
type Section = [number, number, number, number]
const porcelain = new T.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.65,
  metalness: 0,
  side: T.DoubleSide,
})
const sphere = new T.SphereGeometry(1, 28, 20)
const enamels = new Map<number, T.MeshStandardMaterial>()
export function oval(color: number, x: number, y: number, z: number, rx: number, ry: number, rz: number) {
  if (!enamels.has(color)) enamels.set(color, new T.MeshStandardMaterial({ color, roughness: 0.34 }))
  const m = new T.Mesh(sphere, enamels.get(color))
  m.position.set(x, y, z)
  m.scale.set(rx, ry, rz)
  m.castShadow = true
  return m
}
function strip(p: number[], color: number[], index: number[]) {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(color, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  g.userData.unique = true
  const m = new T.Mesh(g, porcelain)
  m.castShadow = m.receiveShadow = true
  return m
}
function join(indices: number[], a: number, b: number, c: number, d: number) {
  indices.push(a, b, c, c, b, d)
}
export function loft(sections: Section[], base: number, top: number, up = false, ribs = 0) {
  const curve = (a: number, b: number) =>
    new T.CatmullRomCurve3(
      sections.map((row) => new T.Vector3(row[a], row[b], 0)),
      false,
      'catmullrom',
      0.4
    )
  const spine = curve(0, 1),
    radii = curve(2, 3)
  const p: number[] = [],
    colors: number[] = [],
    tri: number[] = []
  const a = new T.Color(base),
    b = new T.Color(top),
    rgb = new T.Color()
  const count = sections.length * 5,
    around = 44
  for (let i = 0; i <= count; i++) {
    const t = i / count,
      mid = spine.getPoint(t),
      r = radii.getPoint(t)
    for (let j = 0; j < around; j++) {
      const angle = (TAU * j) / around,
        u = Math.cos(angle),
        v = Math.sin(angle)
      const wave = 1 + Math.cos(angle * 11) * ribs * Math.sin(t * Math.PI)
      const x = u * Math.max(0.0001, r.x) * wave
      const y = mid.y + v * Math.max(0.0001, r.y) * wave
      if (up) p.push(x, mid.x, y)
      else p.push(x, y, mid.x)
      rgb.copy(a).lerp(b, Math.min(1, (v + 1) * 0.49 + 0.04 * Math.sin(Math.PI * t)))
      colors.push(rgb.r, rgb.g, rgb.b)
      if (i) {
        const s = (i - 1) * around + j,
          n = (i - 1) * around + ((j + 1) % around)
        if (up) join(tri, s, s + around, n, n + around)
        else join(tri, s, n, s + around, n + around)
      }
    }
  }
  return strip(p, colors, tri)
}

/** Curved individual vanes with scalloped tips and raised central shafts.
 * The rows share one indexed mesh on each articulated wing. */
export function feathers(k: number) {
  const p: number[] = [],
    colors: number[] = [],
    tri: number[] = []
  const quill = (
    x: number,
    y: number,
    z: number,
    l: number,
    w: number,
    fall: number,
    shade: number,
    tip: number
  ) => {
    const index = p.length / 3,
      a = new T.Color(shade),
      b = new T.Color(tip),
      c = new T.Color()
    for (let i = 0; i <= 16; i++) {
      const t = i / 16,
        width = w * Math.pow(Math.sin(t * Math.PI), 0.54)
      for (let j = 0; j <= 8; j++) {
        const v = j / 4 - 1,
          curve = Math.sin(t * Math.PI)
        const plume = 0.024 * (1 - v * v) + 0.005 * (j === 4 ? 1 : 0)
        p.push(
          k * (x + 0.031 * curve - 0.047 * t * t + plume * curve),
          y + v * width + t * fall + 0.016 * curve,
          z - l * t - v * width * 0.23
        )
        c.copy(a)
          .lerp(b, t * 0.86)
          .multiplyScalar(j === 4 ? 1.09 : 1 - 0.11 * Math.abs(v))
        colors.push(c.r, c.g, c.b)
        if (i && j) {
          const q = index + i * 9 + j
          if (k > 0) join(tri, q - 10, q - 9, q - 1, q)
          else join(tri, q - 10, q - 1, q - 9, q)
        }
      }
    }
  }
  for (let i = 0; i < 9; i++)
    quill(
      0.116 + i * 0.004,
      0.089 - 0.028 * i,
      -0.138,
      0.671 - i * 0.027,
      0.056,
      0.135 - i * 0.018,
      0x37455c,
      0x121c2b
    )
  for (let row = 0; row < 4; row++)
    for (let i = 0; i < 8 - row; i++) {
      const offset = i / (7 - row)
      quill(
        0.163 + 0.023 * Math.sin(offset * Math.PI) + 0.008 * row,
        0.156 - 0.373 * offset,
        0.023 + row * 0.082,
        0.611 - 0.074 * row - 0.046 * offset,
        0.058 + 0.013 * row,
        0.058 - 0.059 * offset,
        0xbac6d1,
        0xfff9ee
      )
    }
  return strip(p, colors, tri)
}
