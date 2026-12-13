import * as T from 'three'
import { bearing, damp, distance, PI, seeded } from '../core/math'
import { contactFloor } from '../sim/dispatch'
import { estate, floorName, roomName, type Block, type Style } from '../sim/estate'
import {
  cornerX,
  currentBlock,
  deliveryMat,
  doorAt,
  doorFor,
  elevation,
  END_Z,
  hallAim,
  hallEnd,
  HUB,
  inFront,
  LEVEL,
  RADIUS,
  RUN,
  START_Z,
  type Visit,
} from '../sim/inside'
import { CABIN, carLevel, doorFraction, inCar, minFloor } from '../sim/lift'
import type { Session } from '../sim/session'
import { person, bag } from './people'
import { Pelican } from './pelican'
import { canvas2D, decal, lettering, release, Shapes, texture, WHITE } from './shapes'
import { chevron } from './guidance'
import { hallButtons, LiftPanel } from './liftPanel'

const finishes: Record<Style, number[]> = {
  lane: [0xf3dfbc, 0x759c86, 0xada69f, 0x763727, 0x3a494a, 0xe29d51],
  garden: [0xfbf2db, 0xc1b19c, 0xe6d8be, 0x855444, 0x514e53, 0x248474],
  tower: [0xdedbd0, 0x706961, 0xc5c5bc, 0x43322f, 0x222e39, 0xc49b58],
  clinic: [0xf2faf7, 0x97d8cb, 0xcbdfe2, 0x78afb9, 0x516e80, 0x116f9c],
  studio: [0xdad7d3, 0x393f4b, 0x8b909a, 0x42596a, 0x2e3440, 0xff9030],
}
function stairs(s: Shapes, b: Block, f: number, style: Style) {
  const [wall, base, , wood, metal] = finishes[style]
  const end = END_Z - 2.35
  s.box(wall, HUB, LEVEL / 2, end, 4.96, LEVEL, 0.16)
  s.box(base, HUB, 0.62, end + 0.08, 4.72, 1.25, 0.086)
  s.box(metal, HUB, 2.38, end + 0.11, 3.62, 1.76, 0.124)
  s.box(0x93cce2, HUB, 2.38, end + 0.2, 3.43, 1.56, 0.06)
  for (let i = -1; i <= 1; i++) s.box(WHITE, HUB + i * 0.86, 2.39, end + 0.25, 0.048, 1.57, 0.048)
  s.box(WHITE, HUB, 2.38, end + 0.256, 3.47, 0.063, 0.053)
  for (const k of [-1, 1]) {
    s.box(wall, HUB + k * 2.35, LEVEL / 2, (end + START_Z) / 2, 0.18, LEVEL, START_Z - end)
    s.box(base, HUB + k * 2.25, 0.684, (end + START_Z) / 2, 0.071, 1.37, START_Z - end)
    const shut = k === 1 ? f === 1 : f === b.floors
    if (shut) s.box(base, HUB + k * RADIUS, 1.42, START_Z - 0.12, 2.18, 2.85, 0.24)
    const sign = shut
      ? k === 1
        ? '一楼出口'
        : '顶层'
      : k < 0
        ? `↑ ${floorName(b, f + 1)} 楼`
        : `↓ ${floorName(b, f - 1)} 楼`
    s.add(decal(lettering(sign, '#fff', '#136b62', 250, 72), HUB + k * RADIUS, 2.942, START_Z + 0.16, 1.87, 0.51))
  }
  s.box(metal, HUB, 2.992, START_Z, 4.84, 0.917, 0.27)
  if (f >= b.floors) return
  s.box(0xb2bcc3, HUB, LEVEL / 2 - 0.096, END_Z - 1.14, 4.58, 0.192, 2.39)
  const depth = RUN / 10
  for (let i = 0; i < 10; i++)
    for (const k of [-1, 1]) {
      const h = ((k === -1 ? i + 1 : 20 - i) * LEVEL) / 20,
        x = HUB + k * RADIUS,
        z = START_Z - (i + 0.5) * depth
      s.box(i % 2 ? 0xb2b9b9 : 0xc2c4c1, x, h - 0.132, z, 2.145, 0.264, depth + 0.005)
      s.box(0xfbeeaf, x, h + 0.006, z - k * (depth / 2 - 0.029), 2.12, 0.012, 0.049)
      if (i % 2 === 0) s.rod(metal, [HUB + k * 0.067, h, z], [HUB + k * 0.067, h + 0.91, z], 0.027)
    }
  for (const k of [-1, 1])
    for (const x of [HUB + k * 0.069, HUB + k * 2.107])
      s.rod(wood, [x, k === -1 ? 1 : LEVEL + 0.86, START_Z], [x, LEVEL / 2 + 0.95, END_Z], 0.053)
  s.add(
    decal(
      lettering(`${floorName(b, f)} → ${floorName(b, f + 1)} F`, '#fff', '#237877', 288, 80),
      HUB,
      3.026,
      end + 0.29,
      1.43,
      0.399
    )
  )
}
function floorModel(v: Visit, f: number) {
  const b = currentBlock(v),
    style = estate(v.home).style
  const [wall, base, floor, wood, metal, trim] = finishes[style]
  const s = new Shapes(),
    rng = seeded(v.home * 721 + f * 72131 + b.no)
  const end = hallEnd(b),
    k = b.bend
  const slab = (x: number, z: number, w: number, d: number) => {
    s.box(floor, x, -0.093, z, w, 0.186, d)
    s.box(0xeae7dc, x, LEVEL - 0.155, z, w, 0.101, d)
    for (let i = 1; i < w; i += 1.31) s.box(0x9f9f9a, x - w / 2 + i, 0.002, z, 0.012, 0.004, d)
    for (let i = 1; i < d; i += 1.31) s.box(0x9f9f9a, x, 0.002, z - d / 2 + i, w, 0.004, 0.012)
  }
  const partition = (x: number, z: number, len: number, yaw = 0) => {
    s.at(x, 0, z, yaw, () => {
      s.box(wall, 0, 1.74, 0, len, 3.48, 0.147)
      s.box(base, 0, 0.614, 0, len, 1.23, 0.173)
      s.box(trim, 0, 1.217, 0, len, 0.071, 0.195)
      s.box(metal, 0, 0.065, 0, len, 0.123, 0.21)
      if (style === 'clinic') s.box(WHITE, 0, 0.817, 0, len, 0.077, 0.312)
    })
  }
  const light = (x: number, z: number) => {
    s.box(metal, x, 3.157, z, 0.531, 0.084, 1.281)
    s.box(0xfff9dd, x, 3.089, z, 0.47, 0.079, 1.19)
  }
  slab(0, -0.04, 4.38, 6.88)
  slab(4.69, 1.51, 5, 3.78)
  slab(-4.655, 0, 4.93, 3.82)
  slab(10.24, 0, 6.1, 3.82)
  slab(cornerX, (k * (end + 1.91)) / 2, 3.78, end - 1.91)
  for (const x of [-4.49, 0, 4.41, 9.41]) light(x, 0.88)
  for (let n = 3.8; n < end; n += 5.64) light(cornerX, k * n)
  partition(-7.09, 0, 3.94, PI / 2)
  for (const side of [-1, 1]) {
    partition(-4.67, side * 1.91, 5.01)
    partition(-2.18, side * 2.656, 1.5, PI / 2)
    partition(1.661 * side, CABIN, 1.083)
    partition(cornerX + side * 1.88, (k * (end + 1.91)) / 2, end - 1.91, PI / 2)
    s.box(metal, 1.12 * side, 1.39, CABIN, 0.137, 2.78, 0.292)
  }
  partition(cornerX, end * k, 3.84)
  partition(13.273, 0, 3.9, PI / 2)
  partition(8.11, 1.91 * k, 2.81)
  partition(9.98, -1.91 * k, 6.58)
  partition(6.83, -1.15, 1.42, PI / 2)
  partition(7.13, 2.64, 1.54, PI / 2)
  s.box(metal, 0, 3.052, CABIN, 2.411, 0.846, 0.219)
  hallButtons(s, b, f)
  s.add(
    decal(
      lettering(`${floorName(b, f)} F`, 'white', '#175765', 150, 108),
      1.679,
      1.786,
      CABIN + 0.146,
      0.842,
      0.571
    )
  )
  if (f === 1) {
    partition(-1.855, 3.391, 1.041)
    partition(4.262, 3.391, 5.852)
    s.add(decal(lettering('小区出口 ↓', 'white', '#177461', 288, 80), 0, 2.847, 3.228, 2.47, 0.554, PI))
  } else partition(2.49, 3.391, 9.39)
  s.add(decal(lettering(f ? '电梯厅' : '地下车库', 'white', '#185066'), 4.4, 1.91, 3.245, 2.39, 0.58, PI))
  if (f > 0) {
    stairs(s, b, f, style)
    const business = style === 'studio' || style === 'clinic'
    const plaque = (n: number) => roomName(b, f, n).replace('室', '')
    for (const side of [-1, 1]) {
      const sign =
        side < 0 ? `← ${plaque(1)} · ${plaque(2)}` : b.rooms > 2 ? `${plaque(3)} – ${plaque(b.rooms)} →` : '楼梯 →'
      s.box(metal, side * 1.73, 2.815, 0.438, 2.79, 0.48, 0.117)
      s.add(decal(lettering(sign, 'white', '#233947', 327, 58), side * 1.73, 2.814, 0.506, 2.64, 0.424))
    }
    for (let i = 1; i <= b.rooms; i++) {
      const door = doorAt(b, i)
      s.at(door.x, 0, door.z, door.yaw, () => {
        s.box(metal, 0, 1.232, 0.085, 1.553, 2.47, 0.173)
        const colour = business || rng() < 0.72 ? wood : 0x624236
        s.box(colour, 0, 1.183, 0.177, 1.364, 2.367, 0.082)
        if (business) {
          s.box(0x94bbc8, 0, 1.49, 0.23, 1.161, 1.051, 0.014)
          s.box(0xd6e9f3, 0, 1.311, 0.246, 1.175, 0.169, 0.023)
          if (style === 'studio')
            s.add(
              decal(
                lettering(['摄影棚', '工作室', '设计部', '手作坊'][i % 4], '#162337', '#ffc567'),
                0,
                1.673,
                0.276,
                0.797,
                0.22
              )
            )
        } else {
          for (const y of [0.54, 1.58]) {
            s.box(0x463434, 0, y, 0.236, 1.13, 0.89, 0.031)
            s.box(colour, 0, y, 0.262, 1.013, 0.742, 0.032)
          }
          s.cyl(0xffc756, 0, 1.422, 0.284, 0.027, 0.028, 8, 1, PI / 2)
        }
        s.box(0xd8ad6f, 0.509, 1.074, 0.29, 0.208, 0.052, 0.084)
        s.box(metal, 0.882, 1.312, 0.177, 0.162, 0.269, 0.116)
        s.cyl(0xffdf86, 0.882, 1.312, 0.247, 0.056, 0.037, 12, 1, PI / 2)
        s.add(decal(lettering(plaque(i), '#fffee6', '#23384d', 163, 73), 0, 2.076, 0.297, 0.748, 0.307))
        s.box(rng() < 0.52 ? 0x49726a : 0x9e4835, 0, 0.012, 0.539, 1.31, 0.024, 0.583)
      })
    }
    if (style === 'lane' || style === 'studio')
      for (const z of [0.15, 0.38]) s.rod(0x936657, [-7, 3.048, z], [13.25, 3.048, z], 0.057)
    if (style === 'clinic')
      s.add(decal(lettering('住院部 · 请安静', '#fff', '#187e76'), -4.66, 2.84, -1.713, 3.81, 0.585))
  } else partition(HUB, START_Z, 4.79)
  const g = s.finish(false, false)
  g.position.y = (f - 1) * LEVEL
  return g
}

function cabin() {
  const s = new Shapes()
  s.box(0x6c818d, 0, -0.056, CABIN - 1.645, 3.55, 0.114, 3.363)
  s.box(0x36475a, 0, 3.109, CABIN - 1.645, 3.55, 0.18, 3.363)
  s.box(0xffffef, 0, 3.001, CABIN - 1.65, 2.65, 0.054, 2.57)
  for (const k of [-1, 1]) {
    s.box(0x93a6b3, k * 1.746, 1.533, CABIN - 1.67, 0.158, 3.07, 3.4)
    s.box(0x48586b, k * 1.4, 1.53, CABIN, 0.648, 3.07, 0.094)
    s.rod(0xe9eee8, [k * 1.572, 0.96, CABIN - 0.19], [k * 1.572, 0.96, CABIN - 3.061], 0.041)
    for (let j = 0; j < 8; j++) s.box(0x738693, k * 1.649, 1.512, CABIN - 0.239 - j * 0.412, 0.013, 2.92, 0.013)
  }
  s.box(0xa4b6bf, 0, 1.53, CABIN - 3.291, 3.41, 3.06, 0.16)
  s.box(0x354355, 0, 2.91, CABIN - 0.08, 1.13, 0.437, 0.104)
  s.soft(0x667785, 1.4, 1.313, CABIN - 0.08, 0.61, 1.133, 0.13, 0.026)
  s.add(decal(lettering('限载 8 人   630 kg', '#202d40', '#e1e5e4'), 0, 2.528, CABIN - 3.154, 0.812, 0.164))
  return s.finish(false, false)
}
export class Hall {
  scene = new T.Scene()
  readonly panel = new LiftPanel()
  private levels = new Map<number, T.Group>()
  private key = ''
  private car = cabin()
  private leaves: T.Group[] = []
  private screen = canvas2D(444, 108)
  private display = texture(this.screen)
  private face = new T.MeshBasicMaterial({ map: this.display })
  private led = decal(this.face, 0, 0, CABIN + 0.192, 2.017, 0.421)
  private previous = ''
  private people: T.Group[] = []
  private guests: T.Group[] = []
  private pointer: T.Group
  private reach = new T.Vector3()
  private up = new T.Vector3(0, 1, 0)
  private bird = new Pelican()
  private customer: T.Group
  private meal: T.Group
  private arrow = new T.Mesh(chevron(), new T.MeshBasicMaterial({ color: 0x1deab7, side: T.DoubleSide }))
  private beacon: T.Group
  private tilt = 0
  constructor() {
    this.car.add(decal(this.face, 0, 2.91, CABIN - 0.14, 1.054, 0.346, PI), this.panel.board, this.panel.lamp)
    const hand = new Shapes()
    hand.rod(0x84cfd1, [0, 0, 0], [0, 0.54, 0], 0.09, 0.88, 12)
    hand.rod(0xd59968, [0, 0.49, 0], [0, 1, 0], 0.065, 0.81, 12)
    hand.ball(0xd59968, 0, 1, 0, 0.065, 0.093, 0.065, 1)
    this.pointer = hand.finish(false, false)
    this.car.add(this.pointer)
    for (const side of [-1, 1]) {
      const s = new Shapes()
      s.box(0x98a9b2, 0, 1.335, 0, 1.058, 2.67, 0.083)
      s.box(0xb5c7cd, side * 0.19, 1.346, 0, 0.483, 2.6, 0.086)
      s.box(0x425468, -side * 0.497, 1.33, 0, 0.03, 2.65, 0.113)
      const leaf = s.finish(false, false)
      this.leaves.push(leaf)
      this.car.add(leaf)
    }
    const recipient = new Shapes()
    person(recipient, 3, 0x347692)
    this.customer = recipient.finish(false, false)
    const parcel = new Shapes()
    bag(parcel, 0, 0.034, 0)
    for (const k of [-1, 1]) parcel.rod(0x80572c, [0.084 * k, 0.315, 0], [0, 0.424, 0], 0.014)
    this.meal = parcel.finish(false, false)
    const mark = new Shapes()
    for (const k of [-1, 1]) mark.box(0x26e8b8, k * 0.121, 0, 0, 0.327, 0.073, 0.063, 0, 0, k * 0.61)
    this.beacon = mark.glow()
    for (let i = 0; i < 24; i++) {
      const s = new Shapes()
      person(s, i, i % 4 === 0 ? 0xf9ac31 : i % 4 === 1 ? 0x84cfd1 : undefined, 0, false, false, i === 17)
      if (i % 4 === 0) {
        s.ball(0xffc327, 0, 1.756, 0, 0.23, 0.193, 0.24, 1)
        bag(s, 0.292, 0.53, 0.211)
      }
      const mesh = s.finish(false, false)
      if (i < 17) {
        this.people.push(mesh)
        this.scene.add(mesh)
      } else {
        this.guests.push(mesh)
        this.car.add(mesh)
      }
    }
    this.arrow.scale.setScalar(0.55)
    const light = new T.DirectionalLight(0xfff1de, 1.321)
    light.position.set(-2, 8, 4)
    this.scene.background = new T.Color(0xd3e5ef)
    this.scene.add(
      light,
      new T.HemisphereLight(0xffffff, 0xccc9c1, 2.28),
      this.arrow,
      this.beacon,
      this.led,
      this.customer,
      this.meal,
      this.bird,
      this.car
    )
  }
  update(
    camera: T.PerspectiveCamera,
    game: Session,
    dt: number,
    t: number,
    look: number,
    pitch: number,
    motion: boolean,
    v = game.data.visit!,
    job = game.visitOrder!
  ) {
    const b = currentBlock(v),
      p = v.person,
      c = v.car
    const key = `${v.home}/${v.building}`
    if (key !== this.key) {
      this.levels.forEach(release)
      this.levels.clear()
      this.key = key
    }
    const inside = inCar(v)
    const level = inside ? Math.round(carLevel(c!, game.now)) : v.floor
    const base = (v.floor - 1) * LEVEL,
      height = elevation(v, game.now)
    const moving = c?.phase === 'moving'
    for (const [f, g] of this.levels) {
      g.visible = !moving
      if (!moving && Math.abs(level - f) > 1) {
        release(g)
        this.levels.delete(f)
      }
    }
    if (!moving)
      for (let i = Math.max(minFloor(b), level - 1); i <= Math.min(level + 1, b.floors); i++)
        if (!this.levels.has(i)) {
          const floor = floorModel(v, i)
          this.levels.set(i, floor)
          this.scene.add(floor)
        }
    this.car.position.y = inside ? height : base
    this.panel.update(b, c)
    this.led.visible = !inside
    this.led.position.y = base + 2.917
    const missed = !!c?.missed && c.phase === 'waiting' && c.end - game.now > c.cycle - 3
    const gap = missed ? 0.78 : doorFraction(c, game.now)
    this.leaves.forEach((leaf, i) => leaf.position.set((i ? 1 : -1) * (0.524 + gap * 1.055), 0, CABIN + 0.023))
    const label = missed
      ? '满员 · 请等候'
      : c?.phase === 'waiting'
        ? `${c.from > c.to ? '▼' : '▲'}   ${floorName(b, Math.round(carLevel(c, game.now)))} F`
        : `${moving ? (c.direction === 1 ? '▲' : '▼') : '电梯'}   ${floorName(b, level)} F`
    if (label !== this.previous) {
      this.previous = label
      const ctx = this.screen
      ctx.fillStyle = '#10212a'
      ctx.fillRect(0, 0, 444, 108)
      ctx.fillStyle = gap > 0.6 ? '#59f6bd' : '#ffbf4b'
      ctx.font = 'bold 74px Smiley,sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(label, 222, 82, 418)
      this.display.needsUpdate = true
    }
    this.people.forEach((m, i) => {
      m.visible = !inside && !v.stair && i < v.crowd
      if (!m.visible) return
      const k = i % 2 ? -1 : 1,
        j = Math.floor(i / 2)
      m.position.set(k * (1.03 + (j % 2) * 0.72), base, -2.614 + Math.floor(j / 2) * 1.026 + (j % 2) * 0.234)
      m.rotation.y = PI + k * 0.39
    })
    this.pointer.visible = false
    this.guests.forEach((m, i) => {
      const off = c?.exitAt !== undefined && i === c.passengers ? game.now - c.exitAt : 10
      m.visible = !!c && (i < c.passengers || off < 3.1)
      if (!m.visible) return
      const k = i % 2 ? -1 : 1
      const key = c?.phase === 'closing' && i === 0 && c.stops.length > 1 ? this.panel.key(c.stops[0]) : undefined
      const press = key && c ? Math.min(1, Math.sin(((game.now - c.start) / (c.end - c.start)) * PI) * 1.4) : 0
      m.position.set(i === 6 ? 0 : k * 1.257, 0, CABIN - 2.72 + Math.floor(i / 2) * 0.861)
      if (i === 6) m.position.z = CABIN - 2.916
      if (i === 0) m.position.z = CABIN - 0.83
      m.rotation.y = -k * 0.246 * (1 - press)
      if (off < 3.1) {
        m.position.x = k * (off < 1 ? 1 - off * 0.5 : 0.5 + Math.max(0, off - 2) * 1.37)
        m.position.z = CABIN - 2.19 + off * 1.41
        m.rotation.y = off > 2 ? k * 0.84 : 0
      }
      if (i === 0) {
        const arm = this.pointer
        arm.visible = true
        arm.position.set(0.196, 1.333, 0).applyQuaternion(m.quaternion).add(m.position)
        this.reach.set(0.068, -0.532, 0.07).applyQuaternion(m.quaternion)
        if (key) {
          this.reach.multiplyScalar(1 - press)
          this.reach.x += (key.x - arm.position.x) * press
          this.reach.y += (key.y - arm.position.y) * press
          this.reach.z += (this.panel.board.position.z - 0.03 - arm.position.z) * press
        }
        arm.scale.y = this.reach.length()
        arm.quaternion.setFromUnitVectors(this.up, this.reach.normalize())
      }
    })
    const here = !inside && !v.stair && level === contactFloor(job)
    const door = doorFor(job),
      mat = deliveryMat(job),
      tip = inFront(door, 0.413)
    this.meal.visible = (here && !!job.placed) || (here && !!v.complete && job.handoff === 'door')
    this.meal.position.set(mat.x, base, mat.z)
    this.meal.rotation.y = door.yaw
    this.beacon.visible = here && !v.complete && !game.photoMode
    this.beacon.position.set(tip.x, base + 2.68 + (motion ? 0.065 * Math.sin(t * 3) : 0), tip.z)
    this.beacon.rotation.y = door.yaw
    const meet =
      here &&
      !v.complete &&
      (job.handoff === 'meet' || job.rang) &&
      (!job.contact || job.contact.meetAt <= game.now)
    this.customer.visible = !!meet && job.character !== 'pelican'
    this.bird.visible = !!meet && job.character === 'pelican'
    const wait = !!job.trickEnd && job.trickEnd > game.now
    const drift = wait ? (job.trick === 'circle' ? Math.sin(t * 2) * 1.56 : job.trick === 'hide' ? 2.33 : 0.38) : 0
    const guest = inFront(door, 0.39, drift + 0.23)
    const actor = this.bird.visible ? this.bird : this.customer
    actor.position.set(guest.x, base + 0.02, guest.z)
    actor.rotation.y = door.yaw + (this.bird.visible ? -0.98 : 0)
    if (this.bird.visible) this.bird.animate(t, wait ? 1 : 0, wait, dt)
    const aim = hallAim(v, job)
    this.arrow.visible = !!aim && !inside && !v.stair && !game.photoMode && distance(p, aim) > 1.24
    if (aim) {
      const dir = bearing(p, aim)
      this.arrow.rotation.y = -dir
      this.arrow.position.set(p.x + Math.sin(dir) * 1.93, base + 0.055, p.z - Math.cos(dir) * 1.93)
    }
    const photo = game.photoMode
    const face = meet && distance(p, door) < 2.28 && Math.cos(p.yaw + door.yaw) > 0.4
    const position = photo ? inFront(door, 3.066) : face ? inFront(door, 2.42) : p
    this.tilt = damp(
      this.tilt,
      v.stair ? Math.cos(p.yaw) * (p.x < HUB ? 0.22 : -0.324) : inside ? -0.04 : face ? -0.23 : -0.102,
      8,
      dt
    )
    camera.position.set(position.x, 1.598 + height, position.z)
    camera.rotation.set(photo ? -0.168 : this.tilt + pitch, photo ? door.yaw : -p.yaw - look, 0, 'YXZ')
  }
}
