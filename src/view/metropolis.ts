import * as T from 'three'
import { clamp, distance, PI, seeded, type Point } from '../core/math'
import { localBlocks, type Volume } from '../world/metropolis'
import { canvas2D, decal, lettering, release, Shapes, texture } from './shapes'
import { longhuaPagoda } from './facilities'

// Repeated façade textures use metre-based UVs, not one stretched window
// per polygon. A single material group serves a whole 120 m neighbourhood.
function facade(style: number) {
  const ctx = canvas2D(384, 384),
    rand = seeded(8842 + style)
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      const x = i * 128,
        y = j * 128,
        glass = style === 1
      ctx.fillStyle = glass ? '#6a829c' : '#f4f0eb'
      ctx.fillRect(x, y, 128, 128)
      const gradient = ctx.createLinearGradient(0, y + 8, 0, y + 119)
      gradient.addColorStop(0, glass ? '#a2cee4' : '#527593')
      gradient.addColorStop(0.72, glass ? '#699bbd' : '#7196a6')
      gradient.addColorStop(1, glass ? '#5889a1' : '#48657b')
      ctx.fillStyle = gradient
      ctx.fillRect(x + (glass ? 1 : 18), y + (glass ? 1 : 23), glass ? 125 : 92, glass ? 116 : 72)
      ctx.fillStyle = glass ? '#d1e5ed' : '#c0bcbc'
      ctx.fillRect(x + 62, y + 10, 4, glass ? 105 : 86)
      ctx.fillStyle = glass ? '#82a6bc' : '#c4bdba'
      ctx.fillRect(x, y + 116, 128, 7)
      if (!glass) {
        ctx.fillStyle = '#e5e1d8'
        ctx.fillRect(x + 11, y + 95, 106, 6)
        if (style === 2) {
          ctx.fillStyle = '#717c88'
          for (let n = 0; n < 6; n++) ctx.fillRect(x + 10 + n * 21, y + 66, 3, 31)
          ctx.fillRect(x + 8, y + 65, 112, 4)
        }
        if (rand() > 0.64) {
          ctx.fillStyle = '#f2e9d9'
          ctx.fillRect(x + 6, y + 96, 34, 16)
          ctx.fillStyle = '#9ca6aa'
          ctx.fillRect(x + 10, y + 99, 24, 10)
        }
      }
    }
  const map = texture(ctx)
  map.wrapS = map.wrapT = T.RepeatWrapping
  return new T.MeshLambertMaterial({ map, vertexColors: true, side: T.DoubleSide, flatShading: true })
}
class Batch {
  pos: number[] = []
  uv: number[] = []
  tints: number[] = []
  indices: number[] = []
  vertex(x: number, y: number, z: number, u: number, v: number, c: T.Color) {
    this.pos.push(x, y, z)
    this.tints.push(c.r, c.g, c.b)
    this.uv.push(u, v)
  }
  wall(a: T.Vector2, b: T.Vector2, h: number, color: T.Color) {
    const k = this.pos.length / 3
    const repeats = Math.max(1, Math.round(a.distanceTo(b) / 3.46)) / 3
    const floors = Math.max(1, Math.round(h / 3.28)) / 3
    this.vertex(a.x, -0.23, a.y, 0, 0, color)
    this.vertex(b.x, -0.23, b.y, repeats, 0, color)
    this.vertex(b.x, h, b.y, repeats, floors, color)
    this.vertex(a.x, h, a.y, 0, floors, color)
    this.indices.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }
  roof(pts: T.Vector2[], h: number, color: T.Color) {
    const start = this.pos.length / 3
    for (const p of pts) this.vertex(p.x, h, p.y, 0, 0, color)
    for (const f of T.ShapeUtils.triangulateShape(pts, []))
      this.indices.push(start + f[2], start + f[1], start + f[0])
  }
  finish(group: T.Group, material: T.Material) {
    if (!this.pos.length) return
    const geo = new T.BufferGeometry()
    geo.userData.unique = true
    geo.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(this.tints, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    geo.setIndex(this.indices)
    geo.computeVertexNormals()
    const m = new T.Mesh(geo, material)
    m.castShadow = m.receiveShadow = true
    group.add(m)
  }
}
const palette = [0xe8d6c6, 0xdcdee2, 0xb9c1c5, 0xe7ba96, 0xe7d0a2, 0xd19b84, 0xc8d1cf]

function cityBlock(list: Volume[], materials: T.Material[]) {
  const batches = materials.map(() => new Batch()),
    s = new Shapes()
  for (const b of list) {
    if (b.name === '龙华塔') {
      s.at(b.x, 0, b.z, 0, () => longhuaPagoda(s))
      continue
    }
    const points: T.Vector2[] = []
    for (let i = 0; i < b.ring.length; i += 2) points.push(new T.Vector2(b.ring[i], b.ring[i + 1]))
    const glass = b.height >= 62 || /大厦|商厦|百货|商场|酒店|美罗城/.test(b.name)
    const style = glass ? 1 : b.id % 2 ? 0 : 2
    const tint = new T.Color(
      glass ? [0x9db4cd, 0xc4d9de, 0xadc4ce, 0xecf2fa][b.id % 4] : palette[b.id % palette.length]
    )
    let longest = 0,
      face = 0
    for (let i = 0; i < points.length; i++) {
      const a = points[i],
        c = points[(i + 1) % points.length]
      if (a.distanceTo(c) > longest) {
        longest = a.distanceTo(c)
        face = i
      }
      batches[style].wall(a, c, b.height, tint)
    }
    batches[3].roof(points, b.height, new T.Color(0x85929a))
    if (b.height > 62) {
      for (const h of [b.height * 0.23, b.height * 0.59, b.height]) {
        for (let i = 0; i < points.length; i++) {
          const a = points[i],
            c = points[(i + 1) % points.length]
          s.box(
            0xc1d1d8,
            (a.x + c.x) / 2,
            h,
            (a.y + c.y) / 2,
            a.distanceTo(c) + 0.33,
            0.71,
            0.616,
            0,
            -Math.atan2(c.y - a.y, c.x - a.x)
          )
        }
      }
    }
    if (b.name && b.height > 12 && longest > 13 && b.name.length <= 16) {
      const a = points[face],
        c = points[(face + 1) % points.length]
      const dir = T.ShapeUtils.isClockWise(points) ? 1 : -1
      const angle = Math.atan2(dir * (a.y - c.y), dir * (c.x - a.x))
      s.at((a.x + c.x) / 2, Math.min(b.height - 2, 26), (a.y + c.y) / 2, angle, () => {
        const w = clamp(b.name.length * 1.84, 6, longest - 0.5)
        s.box(0x17425b, 0, 0, 0.21, w, 2.49, 0.48)
        s.add(decal(lettering(b.name, 'white', '#194361', 768, 136), 0, 0, 0.468, w - 0.33, 2.21))
      })
    }
    if (b.name === '美罗城') {
      const x = b.right - 17,
        z = b.top + 22
      s.ball(0x258fd2, x, b.height - 1, z, 19, 19, 19, 2)
      for (let i = -5; i <= 5; i++)
        s.ring(0xcbe7ee, x, b.height - 1 + 3.2 * i, z, Math.sqrt(19 * 19 - (i * 3.2) ** 2), 0.158, PI / 2, 0)
      for (let i = 0; i < 16; i++) s.ring(0xe2e7ee, x, b.height - 1, z, 19, 0.151, 0, (i * PI) / 16)
      s.add(decal(lettering('美 罗 城', '#fff', '#184fa2'), x + 19, b.height - 4, z, 21, 5, PI / 2))
    }
    if (b.name.includes('主教座堂')) {
      for (const k of [-1, 1]) {
        s.box(0xa6472e, b.x + k * 10, 23, b.z, 8, 46, 8)
        s.cyl(0x343f4a, b.x + k * 10, 53, b.z, 6.11, 16, 4, 0)
      }
    }
    if (b.name === '上海南站' && b.right - b.left > 180) s.cyl(0xc6d4d9, b.x, b.height + 3, b.z, 135, 7, 64, 0.85)
  }
  const group = s.finish(false, true)
  batches.forEach((b, i) => b.finish(group, materials[i]))
  return group
}

export class Skyline {
  group = new T.Group()
  private parts = new Map<number, T.Group>()
  private materials = [
    facade(0),
    facade(1),
    facade(2),
    new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
  ]
  private last = { x: Infinity, z: Infinity }
  update(p: Point, low: boolean) {
    if (distance(p, this.last) < 39) return
    this.last = { x: p.x, z: p.z }
    const visible = localBlocks(p, low ? 239 : 526)
    for (const [key, sites] of visible)
      if (!this.parts.has(key)) {
        const obj = cityBlock(sites, this.materials)
        this.parts.set(key, obj)
        this.group.add(obj)
      }
    for (const [key, obj] of this.parts)
      if (!visible.has(key)) {
        release(obj)
        this.parts.delete(key)
      }
  }
}
