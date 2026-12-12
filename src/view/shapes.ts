import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js'
import { PI } from '../core/math'

export type XYZ = [number, number, number]
export const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
export const YELLOW = 0xffb316
export const NAVY = 0x192641
export const TIRE = 0x151c2c
export const WHITE = 0xfff9de
export const CHROME = 0xa8bbca
export const TEAL = 0x198686

const cube = new T.BoxGeometry()
const poly = [0, 1, 2].map((detail) => new T.IcosahedronGeometry(1, detail))
const basic = new T.MeshLambertMaterial({ flatShading: true })
const unlit = new T.MeshBasicMaterial()
const cylinders = new Map<string, T.CylinderGeometry>()
const colors = new Map<number, T.Color>()
const up = V(0, 1, 0)
const rotation = new T.Euler()
const quat = new T.Quaternion()
const pos = V(),
  size = V()
const matrix = new T.Matrix4()

function cylinder(top: number, segments: number) {
  const key = `${segments}:${top}`
  if (!cylinders.has(key)) cylinders.set(key, new T.CylinderGeometry(top, 1, 1, segments))
  return cylinders.get(key)!
}

interface Instances {
  transforms: number[]
  colors: number[]
}

/** A pen for a piece of scenery. One draw call per shared shape, not per window. */
export class Shapes {
  private groups = new Map<T.BufferGeometry, Instances>()
  private base = new T.Matrix4()
  private extras = new T.Group()

  at(x: number, y: number, z: number, yaw: number, draw: () => void, tilt = 0, roll = 0) {
    const saved = this.base
    this.base = new T.Matrix4().makeRotationFromEuler(rotation.set(tilt, yaw, roll, 'YXZ'))
    this.base.setPosition(x, y, z).premultiply(saved)
    draw()
    this.base = saved
  }

  add(object: T.Object3D) {
    object.applyMatrix4(this.base)
    this.extras.add(object)
  }

  private place(
    shape: T.BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rx = 0,
    ry = 0,
    rz = 0,
    direction?: T.Quaternion
  ) {
    let batch = this.groups.get(shape)
    if (!batch) {
      batch = { transforms: [], colors: [] }
      this.groups.set(shape, batch)
    }
    const q = direction ?? quat.setFromEuler(rotation.set(rx, ry, rz, 'YXZ'))
    matrix.compose(pos.set(x, y, z), q, size.set(w, h, d)).premultiply(this.base)
    matrix.toArray(batch.transforms, batch.transforms.length)
    if (!colors.has(color)) colors.set(color, new T.Color(color))
    colors.get(color)!.toArray(batch.colors, batch.colors.length)
  }

  box(c: number, x: number, y: number, z: number, w: number, h: number, d: number, rx = 0, ry = 0, rz = 0) {
    this.place(cube, c, x, y, z, w, h, d, rx, ry, rz)
  }

  soft(
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0.05,
    rx = 0,
    ry = 0,
    rz = 0
  ) {
    const geometry = new RoundedBoxGeometry(w, h, d, 1, r)
    geometry.userData.unique = true
    this.place(geometry, c, x, y, z, 1, 1, 1, rx, ry, rz)
  }

  ball(c: number, x: number, y: number, z: number, w: number, h = w, d = w, detail = 0, rx = 0, ry = 0, rz = 0) {
    this.place(poly[detail], c, x, y, z, w, h, d, rx, ry, rz)
  }

  cyl(
    c: number,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    segments = 10,
    taper = 1,
    rx = 0,
    ry = 0,
    rz = 0
  ) {
    this.place(cylinder(taper, segments), c, x, y, z, r, h, r, rx, ry, rz)
  }

  rod(c: number, a: XYZ, b: XYZ, r: number, taper = 1, segments = 8) {
    const dir = V(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const len = dir.length()
    this.place(
      cylinder(taper, segments),
      c,
      (a[0] + b[0]) / 2,
      (a[1] + b[1]) / 2,
      (a[2] + b[2]) / 2,
      r,
      len,
      r,
      0,
      0,
      0,
      quat.setFromUnitVectors(up, dir.normalize())
    )
  }

  hull(c: number, points: XYZ[]) {
    const geometry = new ConvexGeometry(points.map((p) => V(...p)))
    geometry.userData.unique = true
    this.place(geometry, c, 0, 0, 0, 1, 1, 1)
  }

  ring(c: number, x: number, y: number, z: number, r: number, thickness: number, rx = 0, ry = PI / 2) {
    const geometry = new T.TorusGeometry(r, thickness, 8, 28)
    geometry.userData.unique = true
    this.place(geometry, c, x, y, z, 1, 1, 1, rx, ry)
  }

  finish(cast = true, receive = true, material: T.Material = basic) {
    const group = this.extras
    for (const [shape, batch] of this.groups) {
      const mesh = new T.InstancedMesh(shape, material, batch.transforms.length / 16)
      mesh.instanceMatrix.array.set(batch.transforms)
      mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(batch.colors), 3)
      mesh.castShadow = cast
      mesh.receiveShadow = receive
      group.add(mesh)
    }
    return group
  }

  glow() {
    return this.finish(false, false, unlit)
  }
}

export function release(group: T.Object3D) {
  group.removeFromParent()
  group.traverse((m) => {
    if (m instanceof T.InstancedMesh) m.dispose()
    if (m instanceof T.Mesh && m.geometry.userData.unique) m.geometry.dispose()
  })
}

export function canvas2D(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas.getContext('2d')!
}

export function texture(ctx: CanvasRenderingContext2D) {
  const tex = new T.CanvasTexture(ctx.canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

const images = new Map<string, T.Material>()
const quad = new T.PlaneGeometry(1, 1)

export function decal(
  material: T.Material,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  yaw = 0,
  rx = 0,
  rz = 0
) {
  const mesh = new T.Mesh(quad, material)
  mesh.position.set(x, y, z)
  mesh.scale.set(width, height, 1)
  mesh.rotation.set(rx, yaw, rz, 'YXZ')
  return mesh
}

export function ink(
  id: string,
  w: number,
  h: number,
  paint: (ctx: CanvasRenderingContext2D) => void,
  shaded = false
) {
  if (!images.has(id)) {
    const ctx = canvas2D(w, h)
    paint(ctx)
    const Mat = shaded ? T.MeshLambertMaterial : T.MeshBasicMaterial
    images.set(id, new Mat({ map: texture(ctx), transparent: true, depthWrite: false }))
  }
  return images.get(id)!
}

export function lettering(text: string, fg: string, bg: string, width = 512, height = 128) {
  return ink(`${text}/${fg}/${bg}/${width}/${height}`, width, height, (ctx) => {
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = fg
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `${Math.floor(height * 0.81)}px Smiley,"PingFang SC",sans-serif`
    ctx.fillText(text, width * 0.5, height * 0.54, width * 0.94)
  })
}

export function shadow(x: number, y: number, z: number, w: number, d: number) {
  const mat = ink('contact', 64, 64, (ctx) => {
    const gradient = ctx.createRadialGradient(32, 32, 2, 32, 32, 32)
    gradient.addColorStop(0, 'rgba(14,21,47,.68)')
    gradient.addColorStop(0.55, 'rgba(18,19,45,.28)')
    gradient.addColorStop(1, 'rgba(34,23,41,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 64, 64)
  })
  return decal(mat, x, y, z, w, d, 0, -PI / 2)
}

// Original wing/bolt emblem shared by the helmet, insulated box and handlebar.
export function bolt(fill = '#182744', cut = '') {
  return ink(`bolt${fill}${cut}`, 384, 256, (ctx) => {
    ctx.fillStyle = fill
    const polygon = (d: string) => ctx.fill(new Path2D(d))
    polygon('M 16 58 L 160 58 L 139 87 L 53 87 Z')
    polygon('M 61 103 L 128 103 L 108 132 L 95 132 Z')
    polygon('M 199 18 L 295 18 L 216 100 L 317 100 L 132 240 L 172 141 L 94 141 Z')
    if (cut) {
      ctx.fillStyle = cut
      polygon('M 312 18 L 349 18 L 284 84 L 248 84 Z')
    }
  })
}
