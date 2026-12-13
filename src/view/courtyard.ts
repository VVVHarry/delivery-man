import * as T from 'three'
import { hourOf } from '../core/clock'
import { bearing, distance, PI, seeded } from '../core/math'
import type { Session } from '../sim/session'
import { yardDoor, yardPath, type Yard } from '../sim/yard'
import { blockAt, entrance, estate, type Block, type Estate } from '../sim/estate'
import { places } from '../world/city'
import { decal, lettering, release, Shapes, WHITE } from './shapes'
import { bushes, tree } from './streetscape'
import { person, poseActor, walker } from './people'
import { scooter } from './scooter'
import { Sky } from './sky'
import { chevron } from './guidance'
import type { Doorway } from './doorway'
import { localPoint } from '../world/solids'

const render = [0xe3b385, 0xd3d6c8, 0xe3c9b6, 0xacc4d1, 0xeddfbf, 0xce9983]
function residence(s: Shapes, b: Block, site: Estate) {
  const rnd = seeded(b.no * 26113 + site.colour)
  const vintage = site.style === 'lane',
    studio = site.style === 'studio',
    clinic = site.style === 'clinic'
  const glass = studio || clinic,
    stripe = clinic ? 0x167e7b : studio ? 0x394861 : vintage ? 0x8c4d38 : 0x837465
  const wall = glass ? 0xdbe3e6 : render[(site.colour + Number(b.no % 4 === 0)) % render.length]
  const w = b.width,
    d = b.depth,
    y = b.floors * 3.48
  s.box(wall, 0, y / 2, 0, w, y, d)
  s.box(stripe, 0, 1.63, 0, w + 0.07, 3.26, d + 0.07)
  s.box(0x71707b, 0, y + 0.15, 0, w + 0.54, 0.34, d + 0.59)
  if (vintage) {
    for (const k of [-1, 1]) s.box(0x934434, 0, y + 1.32, k * d * 0.25, w + 0.63, 0.31, d * 0.56, k * 0.32)
  } else {
    s.box(0x9aa9ae, -w * 0.13, y + 1.54, 0, w * 0.42, 2.99, d * 0.35)
    for (let i = -1; i <= 1; i++) s.cyl(0xbac5ca, w * 0.25, y + 1.53, i * 2.5, 1.08, 2.61, 8)
  }
  const bays = Math.max(3, Math.floor(w / 3.96)),
    pitch = w / bays
  for (const k of [-1, 1]) {
    const face = (d / 2 + 0.06) * k
    if (glass) {
      s.box(studio ? 0x49718a : 0x92b8c4, 0, y * 0.5 + 1.61, face, w - 0.6, y - 3.35, 0.13)
      for (let i = 0; i < bays * 2; i++)
        s.box(wall, -w / 2 + ((i + 0.5) * pitch) / 2, y * 0.5 + 1.67, face + k * 0.114, 0.17, y - 3.4, 0.119)
    }
    for (let i = 1; i < b.floors; i++) {
      const h = i * 3.48 + 1.78
      if (glass) s.box(clinic ? 0xd9eeeb : 0x8ca9bd, 0, h - 1.43, face + k * 0.17, w, 0.861, 0.228)
      else {
        for (let j = 0; j < bays; j++) {
          const x = (j - (bays - 1) / 2) * pitch
          const glassColour = rnd() < 0.2 ? 0x44617b : 0x628698
          s.box(glassColour, x, h, face, pitch * 0.63, 1.927, 0.123)
          s.box(WHITE, x, h, face + k * 0.073, 0.108, 1.979, 0.104)
          if (i <= 8 || !vintage) {
            s.box(wall, x, h - 0.98, face + k * 0.298, pitch * 0.78, 0.164, 0.91)
            s.box(vintage ? 0x576269 : 0x6792aa, x, h - 0.54, face + k * 0.71, pitch * 0.781, 0.799, 0.084)
          }
          if (i <= 6 && rnd() < 0.52) {
            s.box(0xe2d6c3, x + pitch * 0.295, h - 0.57, face + k * 0.287, 0.73, 0.552, 0.37)
            s.box(0x687782, x + pitch * 0.295, h - 0.57, face + k * 0.483, 0.54, 0.35, 0.044)
          }
          if (vintage && rnd() < 0.52) {
            s.box(0x8a827b, x, h + 0.15, face + k * 0.81, pitch * 0.71, 0.044, 0.053)
            for (let n = 0; n < 3; n++)
              s.box(
                [0xeee6d8, 0x657baa, 0xbd6349][(j + n + i) % 3],
                x + (n - 1) * 0.721,
                h - 0.14,
                face + k * 0.84,
                0.54,
                0.68,
                0.053
              )
          }
        }
      }
      for (const z of [-0.27, 0.0, 0.27]) s.box(0x63829c, k * (w / 2 + 0.046), h, z * d, 0.123, 1.751, 1.83)
    }
    s.add(
      decal(
        lettering(`${b.no} 号楼`, 'white', '#21627b', 256, 83),
        k * (w / 2 + 0.121),
        3.8,
        0,
        3.54,
        1.12,
        (k * PI) / 2
      )
    )
  }
  const front = d / 2
  s.box(0x24384a, 0, 1.47, front + 0.12, 3.1, 2.94, 0.26)
  s.box(0xdbba88, 0, 1.39, front + 0.25, 2.72, 2.78, 0.057)
  s.box(0x586673, 0, 1.24, front + 0.29, 1.37, 2.41, 0.04)
  s.box(0xffe6a2, 0, 2.62, front + 0.32, 1.09, 0.085, 0.036)
  s.box(wall, 0, 3.109, front + 0.5, 4.87, 0.221, 2.07)
  s.box(0x264256, 0, 3.581, front + 1.483, 3.532, 0.788, 0.14)
  const name = clinic ? `${b.no} 号楼 · 门诊住院` : studio ? `${b.no} 号楼 · 工作室` : `${b.no} 号楼`
  s.add(decal(lettering(name, 'white', '#18536a', 256, 68), 0, 3.58, front + 1.569, 3.24, 0.71))
  if (clinic) {
    s.box(0xe3eaea, 0, y - 2.9, front + 0.468, 4.51, 4.49, 0.331)
    for (const dim of [false, true])
      s.box(0x078982, 0, y - 2.9, front + 0.68, dim ? 2.9 : 0.9, dim ? 0.9 : 2.9, 0.1)
  }
  s.add(decal(lettering(String(b.no), '#fff', '#275b76', 128, 117), 0, 5.4, -front - 0.394, 2.34, 2.29, PI))
}

function publicSpace(s: Shapes, index: number) {
  s.cyl(0xcabfa4, 0, 0.006, 0, 9.17, 0.031, 16)
  if (index % 2) {
    s.cyl(0x6a7485, 0, 0.256, 0, 4.38, 0.49, 24)
    s.cyl(0x5fb5c8, 0, 0.524, 0, 4.14, 0.153, 24)
    s.cyl(0xb5c2cb, 0, 0.74, 0, 0.5, 1.94, 8, 1.68)
  } else {
    for (const k of [-1, 1]) for (const j of [-1, 1]) s.cyl(0x934933, k * 2.2, 1.52, j * 2.22, 0.141, 3.14)
    s.cyl(0x35495a, 0, 3.87, 0, 5.44, 1.73, 4, 0.23, 0, PI / 4)
    s.cyl(0xbd7447, 0, 3.09, 0, 5.2, 0.274, 4, 1, 0, PI / 4)
  }
  for (const k of [-1, 1]) {
    s.box(0x885634, 0, 0.51, k * 6.21, 3.33, 0.154, 0.61)
    for (const j of [-1, 1]) s.box(0x4a535e, j * 1.21, 0.226, k * 6.21, 0.14, 0.521, 0.526)
    tree(s, k * 6.15, 0, 0.21, 7.5, index + 7)
  }
}

function district(home: number) {
  const site = estate(home),
    { bounds, gate } = site
  const s = new Shapes(),
    rnd = seeded(home * 372887)
  const halfW = Math.max(-bounds.left, bounds.right) + 1,
    halfD = Math.max(-bounds.back, bounds.front) + 1
  s.box(0x88b06d, 0, -0.119, 0, halfW * 2 + 60, 0.229, halfD * 2 + 60)
  for (const [a, b] of site.paths) {
    const len = distance(a, b),
      main = len > 21 || b === gate
    const w = main ? 5.56 : 3.45
    s.at((a.x + b.x) / 2, 0, (a.z + b.z) / 2, -bearing(a, b), () => {
      s.box(main ? 0x899399 : 0xc9c6bd, 0, main ? 0.01 : 0.026, 0, w, 0.028, len + 0.24)
      for (const k of [-1, 1]) s.box(0xd0ccc4, k * (w / 2 + 0.2), 0.018, 0, 0.41, 0.042, len)
      if (b === gate) for (let j = -3; j <= 3; j++) s.box(WHITE, j * 0.73, 0.04, 0, 0.37, 0.014, 1.5)
    })
    if (main) for (const q of [a, b]) s.cyl(0x899399, q.x, 0.013, q.z, w * 0.55, 0.027, 12)
  }
  for (const p of site.buildings) {
    s.at(p.x, 0, p.z, p.yaw, () => residence(s, p, site))
  }
  for (const o of site.objects) {
    if (o.kind === 'tree' && o.width > 0.52) tree(s, o.x, 0, o.z, 5.9 + rnd() * 3.3, home + Math.floor(o.x))
    if (o.kind === 'hedge') s.at(o.x, 0, o.z, o.yaw, () => bushes(s, 0, 0.02, 0, 4, home))
  }
  site.plots.forEach(({ x, z }, i) => s.at(x, 0, z, 0, () => publicSpace(s, i + site.colour)))
  for (const k of [-1, 1]) {
    const edge = k < 0 ? bounds.left : bounds.right
    s.box(0xc5ac95, edge, 1, 0, 0.31, 2, halfD * 2)
    s.box(0xd1bdab, (edge + gate.x + k * 3.6) / 2, 1, gate.z + 1, Math.abs(edge - gate.x) - 3.6, 2, 0.33)
    if (k < 0) s.box(0xd1bdab, 0, 1, bounds.back, halfW * 2, 2, 0.33)
    for (let x = -halfW; x <= halfW; x += 17) {
      const h = 14 + rnd() * 62
      s.box(0x9aa8b6, x, h / 2, k * (halfD + 24), 16, h, 16)
      for (let y = 2; y < h; y += 3.5) s.box(0x6d889c, x, y, k * (halfD + 15.95), 14, 1.6, 0.16)
    }
  }
  s.at(gate.x, 0, gate.z, 0, () => {
    for (const x of [-3.62, 3.62]) s.box(0x436070, x, 2.177, 0.66, 0.706, 4.36, 0.63)
    s.box(0x344761, 0, 4.39, 0.66, 8.46, 1.24, 1.02)
    s.add(decal(lettering(`${places[home].name} · 出口`, 'white', '#144f61'), 0, 4.4, 0.136, 7.79, 0.919, PI))
    s.box(0xd8cab5, 5.9, 1.51, 0, 3.45, 3, 3.56)
    s.box(0x596e7a, 5.9, 1.83, -1.8, 3.07, 1.42, 0.213)
    s.box(0x344958, 5.9, 3.16, 0, 4.01, 0.38, 3.96)
    s.at(2.68, 0.04, -1.52, PI, () => person(s, 4, 0x203d52))
  })
  return s.finish()
}

export class CourtyardView {
  scene = new T.Scene()
  readonly sky = new Sky(this.scene)
  private directions = new T.InstancedMesh(
    chevron().scale(0.84, 0.84, 0.84),
    new T.MeshBasicMaterial({ color: 0xffd01c }),
    240
  )
  private ring = new T.Mesh(
    new T.RingGeometry(1.33, 1.69, 40),
    new T.MeshBasicMaterial({ color: 0x16e9bc, side: T.DoubleSide })
  )
  private customer: T.Group
  private parked = scooter(false)
  private matrix = new T.Matrix4()
  private active?: Yard
  private ground?: T.Group
  private residents: T.Group[] = []
  private doors: T.Group[] = []
  constructor() {
    const customer = new Shapes()
    person(customer, 3, 0xe88146)
    this.customer = customer.finish(false, false)
    this.ring.rotation.x = -PI / 2
    this.directions.frustumCulled = false
    this.sky.sun.shadow.mapSize.set(1024, 1024)
    this.scene.add(this.ring, this.directions, this.customer, this.parked)
  }
  private home = -1
  preview(home: number, now: number, wet: number, storm: boolean, yard?: Yard) {
    if (this.home !== home) {
      if (this.ground) release(this.ground)
      this.ground = district(home)
      this.scene.add(this.ground)
      this.home = home
      this.active = undefined
      this.residents.forEach(release)
      this.residents = []
      this.doors.forEach(release)
      this.doors = []
    }
    this.ring.visible = this.directions.visible = this.customer.visible = false
    this.showBike(yard)
    this.sky.time(hourOf(now), wet, storm)
    const gate = estate(home).gate
    this.sky.move(gate.x, gate.z, now)
  }
  private showBike(yard?: Yard) {
    const bike = yard?.bike
    this.parked.visible = !!bike
    if (bike) {
      this.parked.position.set(bike.x, 0.042, bike.z)
      this.parked.rotation.y = -bike.yaw
    }
  }
  private load(y: Yard) {
    this.preview(y.home, 0, 0, false)
    this.active = y
    this.doors.forEach(release)
    this.doors = []
    for (const b of estate(y.home).buildings)
      for (const k of [-1, 1]) {
        const leaf = new Shapes()
        leaf.box(0x719aab, 0, 1.39, 0, 1.38, 2.79, 0.095)
        leaf.box(0x365a69, 0, 0.61, 0.053, 1.31, 1.18, 0.04)
        leaf.box(WHITE, -k * 0.505, 1.29, 0.095, 0.06, 0.647, 0.067)
        const mesh = leaf.finish()
        mesh.rotation.y = b.yaw
        this.doors.push(mesh)
        this.scene.add(mesh)
      }
    this.residents.forEach(release)
    this.residents = y.residents.map(walker)
    this.scene.add(...this.residents)
  }
  draw(
    renderer: T.WebGLRenderer,
    camera: T.PerspectiveCamera,
    game: Session,
    look: number,
    pitch: number,
    dt: number,
    wet: number,
    opening: Doorway,
    hall?: T.Scene,
    street?: T.Scene
  ) {
    const yard = game.data.yard!,
      p = yard.person,
      goal = yardDoor(yard),
      job = game.current
    if (yard !== this.active) this.load(yard)
    this.ring.visible = this.directions.visible = true
    for (const b of estate(yard.home).buildings) {
      const front = entrance(b)
      const open =
        !yard.mounted && b.no === yard.building && job?.access === 'open' && !yard.returning
          ? Math.min(1, Math.max(0, (4 - distance(p, front)) * 0.59))
          : 0
      for (const k of [-1, 1]) {
        const leaf = this.doors[(b.no - 1) * 2 + (k + 1) / 2]
        const shift = k * (0.692 + open * 1.36)
        leaf.position.set(
          front.x + Math.cos(b.yaw) * shift - Math.sin(b.yaw) * 0.26,
          0,
          front.z - Math.sin(b.yaw) * shift - Math.cos(b.yaw) * 0.26
        )
      }
    }
    this.sky.time(hourOf(game.now), wet, game.data.storm)
    this.sky.move(p.x, p.z, game.now)
    this.customer.visible =
      !yard.returning && job?.access === 'lobby' && !!job.contact && job.contact.meetAt <= game.now
    const block = blockAt(yard.home, yard.building)
    const waiting = localPoint(entrance(block), block.yaw, 1.09, 0.33)
    this.customer.position.set(waiting.x, 0.045, waiting.z)
    this.customer.rotation.y = block.yaw - 0.65
    yard.residents.forEach((a, i) => poseActor(this.residents[i], a, p, true, 0.045, game.now, dt))
    this.showBike(yard)
    this.ring.position.set(goal.x, 0.096, goal.z)
    let last: { x: number; z: number } = p,
      n = 0
    for (const to of yardPath(yard)) {
      const length = distance(last, to)
      for (let i = 1.17; i < length && n < 240; i += 2.18) {
        this.matrix
          .makeRotationY(-bearing(last, to))
          .setPosition(last.x + ((to.x - last.x) * i) / length, 0.073, last.z + ((to.z - last.z) * i) / length)
        this.directions.setMatrixAt(n++, this.matrix)
      }
      last = to
    }
    this.directions.count = n
    this.directions.instanceMatrix.needsUpdate = true
    camera.position.set(p.x, game.down ? 0.72 : 1.656, p.z)
    camera.rotation.set(pitch - 0.117, -p.yaw - look, game.down ? 0.68 : 0, 'YXZ')
    if (hall) {
      opening.draw(
        renderer,
        this.scene,
        camera,
        localPoint(block, block.yaw, 0, block.depth / 2 + 0.35),
        block.yaw,
        2.71,
        2.67,
        hall,
        { x: 0, z: 3.02 }
      )
    } else if (street) {
      const site = places[yard.home]
      opening.draw(
        renderer,
        this.scene,
        camera,
        estate(yard.home).gate,
        PI,
        6.52,
        3.72,
        street,
        localPoint(site.door, site.facing, 0, 0.65),
        site.facing + PI
      )
    }
    renderer.render(this.scene, camera)
  }
}
