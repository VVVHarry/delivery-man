import * as T from 'three'
import { clamp, distance, PI } from '../core/math'
import { hourOf, motionTime } from '../core/clock'
import type { Session } from '../sim/session'
import { motor, type Agent, type Kind } from '../sim/traffic'
import { network } from '../world/city'
import { departure, fromNode, height, slope } from '../world/network'
import { signalAt } from '../world/signals'
import { car, cyclist, officer, otherRider, patrolCar, poseActor, truck, walker, walkerKind } from './people'
import { Pelican } from './pelican'
import { decal, ink, Shapes } from './shapes'

const paints = [0xf6d042, 0xfaf4ea, 0x36acb0, 0xe54f32, 0x355c86, 0x9bb1cc, 0xf4a854]
function model(a: Agent, storm: boolean) {
  const kind: Kind = a.kind,
    i = a.id
  const color = paints[i % paints.length]
  if (kind === 'courier') return otherRider(storm)
  if (kind === 'cycle') return a.pelican ? new Pelican(true) : cyclist(color)
  if (kind === 'truck') return truck(color)
  if (kind === 'foot') return walker(a)
  return car(color, kind === 'van')
}
function lights(front: boolean, big: boolean) {
  const s = new Shapes()
  for (const k of [-1, 1])
    s.box(
      front ? 0xfff8b6 : 0xff2621,
      k * (big ? 0.86 : 0.677),
      front ? 0.89 : 0.79,
      (front ? -1 : 1) * (big ? 3.664 : 2.17),
      0.486,
      0.212,
      0.082
    )
  return s.glow()
}
function flash(big: boolean) {
  const group = new T.Group()
  const mat = ink('high-beam', 96, 96, (ctx) => {
    const grad = ctx.createRadialGradient(48, 48, 0, 48, 48, 48)
    grad.addColorStop(0, 'white')
    grad.addColorStop(0.24, '#fff9c4be')
    grad.addColorStop(1, '#fffad500')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 96, 96)
  })
  for (const k of [-1, 1])
    group.add(decal(mat, k * (big ? 0.86 : 0.677), 0.899, big ? -3.74 : -2.25, 2.68, 2.22, PI))
  return group
}

class ActorMesh {
  actor?: Agent
  body: T.Group
  head?: T.Group
  brake?: T.Group
  beam?: T.Group
  constructor(a: Agent, storm: boolean) {
    this.body = model(a, storm)
    if (motor(a)) {
      const big = a.kind === 'truck'
      this.head = lights(true, big)
      this.brake = lights(false, big)
      this.beam = flash(big)
      this.body.add(this.head, this.brake, this.beam)
    }
  }
  draw(a: Agent, dark: boolean, t: number, game: Session, dt: number) {
    this.actor = a
    const foot = a.kind === 'foot'
    const s = a.dir === 1 ? a.s : a.road.len - a.s
    const y = height(a.road, s)
    this.body.visible = true
    poseActor(
      this.body,
      a,
      game.player,
      foot,
      y + (foot && !a.arc ? 0.143 : 0.009),
      t,
      dt,
      a.arc ? 0 : slope(a.road, s) * a.dir
    )
    if (this.head && this.brake && this.beam) {
      const blink = a.flash > 0.57 || (a.flash > 0.04 && a.flash < 0.32)
      this.head.visible = dark || blink
      this.beam.visible = blink
      this.brake.visible = a.braking
    }
  }
}

export class Traffic {
  group = new T.Group()
  private meshes = new Map<string, ActorMesh[]>()
  private patrols: { officer: T.Group; vehicle: T.Group; red: T.Group; blue: T.Group }[] = []
  private signals = network.nodes.filter((n) => n.lights)
  private bulbs = new T.InstancedMesh(new T.CircleGeometry(0.374, 16), new T.MeshBasicMaterial(), 280)
  private countdowns: T.Mesh[] = []
  private red = new T.Color(0xff351c)
  private green = new T.Color(0x32ffa4)
  private matrix = new T.Matrix4()
  constructor() {
    this.bulbs.frustumCulled = false
    this.group.add(this.bulbs)
  }
  update(game: Session, dt: number) {
    const p = game.player,
      hour = hourOf(game.now)
    const time = motionTime(game.now)
    const visible = new Set(game.traffic.actors.filter((a) => distance(p, a) < (a.kind === 'foot' ? 99 : 148)))
    for (const list of this.meshes.values())
      for (const m of list)
        if (m.actor && !visible.has(m.actor)) {
          m.actor = undefined
          m.body.visible = false
        }
    for (const a of visible) {
      const key = a.kind + walkerKind(a) + (a.kind === 'courier' && game.data.storm ? 'loaded' : '')
      const list = this.meshes.get(key) ?? []
      let m = list.find((m) => m.actor === a) ?? list.find((m) => !m.actor)
      if (!m) {
        m = new ActorMesh(a, game.data.storm)
        list.push(m)
        this.group.add(m.body)
        this.meshes.set(key, list)
      }
      m.draw(a, game.data.storm || hour < 6 || hour > 18.5, time, game, dt)
    }
    let bulb = 0,
      police = 0
    for (const n of this.signals) {
      if (distance(p, n) > 156) continue
      for (const r of n.roads) {
        const d = departure(r, n),
          yaw = Math.atan2(r.ux * d, r.uz * d)
        const { red, left } = signalAt(n, r.vertical, game.now)
        const center = fromNode(r, n, -n.radius - 0.063, -3.24)
        const num = Math.ceil(left)
        const display = ink(`count-${num}-${red}`, 128, 110, (ctx) => {
          ctx.fillStyle = '#131c23'
          ctx.fillRect(0, 0, 128, 110)
          ctx.font = 'bold 94px monospace'
          ctx.textAlign = 'center'
          ctx.fillStyle = red ? '#ff5939' : num <= 3 ? '#ffcc31' : '#4ff49b'
          ctx.fillText(String(num).padStart(2, '0'), 64, 89)
        })
        if (!this.countdowns[bulb]) {
          const mesh = decal(display, 0, 0, 0, 1.068, 0.87)
          this.countdowns.push(mesh)
          this.group.add(mesh)
        }
        const counter = this.countdowns[bulb]
        counter.visible = true
        counter.material = display
        counter.position.set(center.x, 5.33, center.z)
        counter.rotation.y = yaw
        this.matrix.makeRotationY(yaw).setPosition(center.x, 5.33 + (red ? 1.02 : -1.02), center.z)
        this.bulbs.setMatrixAt(bulb, this.matrix)
        this.bulbs.setColorAt(bulb++, red ? this.red : this.green)
      }
      if (!n.police) continue
      if (!this.patrols[police]) {
        const vehicle = patrolCar(),
          cop = officer()
        const flare = (x: number, color: number) => {
          const s = new Shapes()
          s.box(color, x, 1.808, 0, 0.57, 0.205, 0.426)
          return s.glow()
        }
        const red = flare(-0.27, 0xff4f49),
          blue = flare(0.27, 0x278aff)
        vehicle.add(red, blue)
        this.group.add(cop, vehicle)
        this.patrols.push({ officer: cop, vehicle, red, blue })
      }
      const post = this.patrols[police++]
      const r = n.roads.find((r) => r.vertical && r.a === n) ?? n.roads[0]
      const d = departure(r, n)
      const pos = fromNode(r, n, n.stop + 6.36, -r.half - 1.55)
      const yaw = Math.atan2(d * r.ux, d * r.uz)
      post.vehicle.visible = n.police === 'patrol'
      post.vehicle.position.set(pos.x, 0.136, pos.z)
      post.vehicle.rotation.y = yaw + PI - 0.11
      const chase = game.data.road.pursuit
      const responding = chase?.node === n.id
      post.red.visible = Math.sin(time * (responding ? 12 : 5)) > 0
      post.blue.visible = !post.red.visible
      const anchor = fromNode(r, n, n.stop + 1.92, -r.half - 0.08)
      const pct = responding ? clamp((game.now - chase.at) / 2.2, 0, 1) : 0
      const x = p.x + Math.sin(p.yaw) * 2.46 + Math.cos(p.yaw) * 0.89
      const z = p.z - Math.cos(p.yaw) * 2.46 + Math.sin(p.yaw) * 0.89
      post.officer.visible = true
      post.officer.position.set(
        anchor.x + (x - anchor.x) * pct,
        0.134 * (1 - pct),
        anchor.z + (z - anchor.z) * pct
      )
      post.officer.rotation.y = responding
        ? Math.atan2(p.x - post.officer.position.x, p.z - post.officer.position.z)
        : yaw - 0.57
    }
    for (let i = police; i < this.patrols.length; i++)
      this.patrols[i].officer.visible = this.patrols[i].vehicle.visible = false
    this.bulbs.count = bulb
    for (let i = bulb; i < this.countdowns.length; i++) this.countdowns[i].visible = false
    this.bulbs.instanceMatrix.needsUpdate = true
    if (this.bulbs.instanceColor) this.bulbs.instanceColor.needsUpdate = true
  }
}
