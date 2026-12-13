import * as T from 'three'
import { clamp, damp, seeded } from '../core/math'
import { hourOf, motionTime } from '../core/clock'
import { network } from '../world/city'
import { isXuhui } from '../world/selection'
import { groundAt } from '../world/land'
import { along, heading, slope } from '../world/network'
import type { Session } from '../sim/session'
import { Cockpit } from './cockpit'
import { Guidance } from './guidance'
import { Hall } from './inside'
import { Outdoors } from './outdoors'
import { scooter } from './scooter'
import { Sky } from './sky'
import { Traffic } from './traffic'
import { CourtyardView } from './courtyard'
import { person } from './people'
import { decal, lettering, Shapes, WHITE } from './shapes'
import { Pelican } from './pelican'
import { Doorway } from './doorway'
import { estate, entrance } from '../sim/estate'
import { lobby, currentBlock } from '../sim/inside'
import { yardBlock } from '../sim/yard'
import { localPoint } from '../world/solids'

function detourSign(text: string) {
  const s = new Shapes()
  for (const k of [-1, 1]) {
    s.cyl(0xf57831, 0.75 * k, 0.39, 0, 0.246, 0.788, 8, 0.18)
    s.cyl(0xfffbdb, 0.75 * k, 0.45, 0, 0.16, 0.156, 8, 0.82)
    s.box(0x343b46, 0.75 * k, 0.028, 0, 0.54, 0.074, 0.54)
  }
  s.box(0x343b46, 0, 0.844, 0, 2.16, 0.492, 0.112)
  s.add(decal(lettering(text, 'white', '#b7331d'), 0, 0.853, 0.067, 2.03, 0.422))
  return s.finish()
}

function gateArm() {
  const s = new Shapes()
  s.box(WHITE, -2, 0, 0, 4, 0.143, 0.093)
  for (let i = 0; i < 7; i++) s.box(0xdf492a, -0.24 - i * 0.57, 0, 0, 0.27, 0.145, 0.096, 0, 0, -0.18)
  s.cyl(0x323f55, 0, 0, 0, 0.127, 0.19, 16, 1, Math.PI / 2)
  return s.finish()
}

function cooking() {
  const s = new Shapes()
  s.cyl(0x273644, 0, 0, 0, 0.212, 0.101, 12, 1.35)
  s.cyl(0xeb8230, 0, 0.062, 0, 0.223, 0.034, 11)
  s.rod(0x53372e, [0.22, 0, 0], [0.491, 0.145, -0.092], 0.033)
  for (let i = 0; i < 7; i++)
    s.ball(i % 2 ? 0xffd246 : 0x68b44a, Math.sin(i) * 0.14, 0.098, Math.cos(i) * 0.13, 0.045, 0.039, 0.061)
  const group = s.finish(false, false)
  group.position.set(0.225, 1.168, 0.695)
  const steam = Array.from({ length: 5 }, () => {
    const s = new Shapes()
    s.ball(0xf2eee3, 0, 0, 0, 0.059, 0.089, 0.061, 1)
    const puff = s.finish(false, false)
    group.add(puff)
    return puff
  })
  const station = new T.Group()
  const cold = new Shapes()
  for (const x of [0.02, 0.284]) {
    cold.cyl(0xf1e0b6, x, 1.235, 0.684, 0.082, 0.27, 14, 1.26)
    cold.cyl(0x188074, x, 1.239, 0.684, 0.1, 0.096, 14, 1.04)
    cold.cyl(0xfffbf1, x, 1.391, 0.684, 0.119, 0.031, 14)
    cold.rod(0x273945, [x, 1.401, 0.684], [x + 0.038, 1.571, 0.696], 0.011)
  }
  const drinks = cold.finish(false, false)
  station.add(group, drinks)
  return { station, group, steam, drinks }
}

function showers() {
  const geo = new T.BufferGeometry()
  const coords: number[] = []
  const rand = seeded(2885)
  for (let i = 0; i < 2170; i++) {
    const x = rand() * 25 - 12.5,
      z = rand() * 25 - 12.5,
      y = rand() * 17 - 4
    coords.push(x, y, z, x + 0.04 + rand() * 0.065, y - 0.22 - rand() * 0.43, z - 0.057)
  }
  geo.setAttribute('position', new T.Float32BufferAttribute(coords, 3))
  return new T.LineSegments(
    geo,
    new T.LineBasicMaterial({ color: 0xcef0ff, transparent: true, opacity: 0.51, depthWrite: false })
  )
}

export class RideView {
  scene = new T.Scene()
  camera = new T.PerspectiveCamera(68, 1, 0.059, isXuhui ? 690 : 380)
  sky = new Sky(this.scene)
  city = new Outdoors()
  traffic = new Traffic()
  cockpit = new Cockpit()
  hall = new Hall()
  yard = new CourtyardView()
  private recipient = new T.Group()
  private bird = new Pelican()
  private kitchen = cooking()
  private closed = detourSign('施工 · 请绕行')
  private oneWay = detourSign('单行 · 禁止驶入')
  private barrier = gateArm()
  private falling = 0
  private opening = new Doorway()
  private peek = new T.PerspectiveCamera()
  guidance = new Guidance()
  bike = scooter(false)
  rain = showers()
  lookX = 0
  lookY = 0
  looking = false
  private elapsed = 0
  private shakeClock = 0
  private speedFov = 0
  private baseFov = 70
  private wet = 0
  private lamp = new T.PointLight(0xffe3ad, 0, 24, 1.4)

  constructor() {
    const guest = new Shapes()
    person(guest, 6, 0xf19735)
    this.recipient = guest.finish()
    this.scene.add(
      this.city.group,
      this.traffic.group,
      this.bike,
      this.guidance.group,
      this.rain,
      this.lamp,
      this.recipient
    )
    this.scene.add(this.closed, this.oneWay, this.kitchen.station, this.bird, this.barrier)
  }
  resize(width: number, height: number) {
    const aspect = (this.camera.aspect = width / height)
    this.baseFov = this.camera.fov = clamp(70 / Math.min(1, aspect), 64, 93)
    this.camera.updateProjectionMatrix()
  }
  resetLook() {
    this.looking = false
    this.centerChord = false
    this.lookX = this.lookY = 0
  }
  private centerChord = false
  keyboardLook(keys: ReadonlySet<string>, dt: number) {
    const x = Number(keys.has('LookRight')) - Number(keys.has('LookLeft'))
    const y = Number(keys.has('LookUp')) - Number(keys.has('LookDown'))
    const chord = (keys.has('LookUp') && keys.has('LookDown')) || (keys.has('LookLeft') && keys.has('LookRight'))
    if (chord) {
      this.centerChord = true
      this.lookX = this.lookY = 0
    } else if (!x && !y) this.centerChord = false
    else if (!this.centerChord) {
      this.lookX = clamp(this.lookX + x * dt * 2.42, -2.91, 2.91)
      this.lookY = clamp(this.lookY + y * dt * 1.67, -1.48, 1.38)
    }
  }

  draw(renderer: T.WebGLRenderer, game: Session, dt: number, motion: boolean, low: boolean) {
    this.opening.clear()
    if (!dt) this.wet = Number(game.wet)
    this.elapsed = motionTime(game.now)
    // Camera wobble and damping follow the player's real time. Advancing this
    // with the time multiplier made 4x rides shake and twitch four times as much.
    this.shakeClock += dt
    const shake = this.shakeClock
    const camera = this.camera
    const dizzy = game.dizzy
    const canvas = renderer.domElement
    canvas.style.filter = game.down
      ? 'saturate(.32) contrast(.84)'
      : dizzy
        ? `saturate(${1 - 0.81 * dizzy}) contrast(${1 - 0.18 * dizzy}) blur(${dizzy * 0.69}px)`
        : ''
    const rush = motion && game.riding ? clamp((game.view.speed * 3.6 - 30) / 10, 0, 1) : 0
    this.speedFov = damp(this.speedFov, rush * 7.31, 5, dt)
    const fov = game.photoMode
      ? camera.aspect < 4 / 3
        ? (2 * Math.atan((Math.tan(0.53) * 4) / 3 / camera.aspect) * 180) / Math.PI
        : 61
      : this.baseFov + (game.data.visit ? 0 : this.speedFov + dizzy * (motion ? Math.sin(shake * 2) * 2.3 : 0))
    if (Math.abs(camera.fov - fov) > 0.02) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    if (game.data.visit) {
      this.hall.update(camera, game, dt, shake, this.lookX, this.lookY, motion)
      const v = game.data.visit
      if (v.floor === 1 && !v.stair && Math.cos(v.person.yaw + this.lookX) < -0.1) {
        this.yard.preview(v.home, game.now, this.wet, game.data.storm, game.data.yard)
        const b = currentBlock(v)
        this.opening.draw(
          renderer,
          this.hall.scene,
          camera,
          { x: 0, z: 3.35 },
          Math.PI,
          2.74,
          2.73,
          this.yard.scene,
          entrance(b),
          b.yaw + Math.PI
        )
      }
      renderer.render(this.hall.scene, camera)
      return
    }
    const { x, z, yaw } = game.view
    this.wet = damp(this.wet, game.wet ? 1 : 0, 1.2, dt)
    this.rain.visible = this.wet > 0.22
    this.rain.position.set(x, (-this.elapsed * 12) % 4, z)
    this.rain.geometry.setDrawRange(0, game.data.storm ? 4340 : 1880)
    this.rain.material.opacity = game.data.storm ? 0.61 : 0.4
    this.rain.scale.set(game.data.storm ? 0.72 : 1, game.data.storm ? 1.32 : 1, game.data.storm ? 0.72 : 1)
    const outdoor = game.data.yard ? this.yard.scene : this.scene
    if (this.rain.parent !== outdoor) outdoor.add(this.rain)
    if (game.data.yard) {
      const y = game.data.yard,
        job = game.current
      const front = entrance(yardBlock(y))
      const show = !y.returning && !y.mounted && job?.access === 'open' && Math.hypot(front.x - x, front.z - z) < 6
      if (show) this.hall.update(this.peek, game, 0, shake, 0, 0, false, lobby(job!), job)
      const gate = estate(y.home).gate
      const street = !show && Math.cos(yaw + this.lookX) < 0.03 && Math.hypot(x - gate.x, z - gate.z) < 22
      if (street) {
        this.sky.time(hourOf(game.now), this.wet, game.data.storm)
        this.sky.move(game.player.x, game.player.z, this.elapsed)
        this.city.update(game.player, this.sky.darkness, low)
        this.traffic.update(game, dt)
        this.barrier.visible = false
        this.guidance.group.visible =
          this.kitchen.station.visible =
          this.recipient.visible =
          this.bird.visible =
            false
        this.parkedBike(game)
      }
      this.yard.draw(
        renderer,
        camera,
        game,
        this.lookX,
        this.lookY,
        dt,
        this.wet,
        this.opening,
        show ? this.hall.scene : undefined,
        street ? this.scene : undefined
      )
      if (!game.locked) {
        this.cockpit.reflect(renderer, this.yard.scene, game, dt, low)
        this.cockpit.draw(renderer, game, this.yard.sky.darkness, camera)
      }
      return
    }
    const road = network.nearest(game.player)
    const pitch = slope(road, along(road, game.player)) * Math.cos(yaw - heading(road, 1))
    const fall = game.down
    const t = shake
    this.falling = fall ? Math.min(1, this.falling + dt * 1.72) : 0
    const fallen = this.falling
    const bump = motion && road.rough ? Math.sin(shake * 9.7 + road.id * 2.31) * game.player.speed * 0.0021 : 0
    camera.position.set(x, groundAt(game.player) + (game.riding ? 1.636 : 1.711) - 1.13 * fallen + bump, z)
    camera.rotation.set(
      this.lookY -
        0.086 +
        pitch * 0.83 +
        (motion ? dizzy * 0.056 * Math.sin(t * 2.9) - fallen * 0.14 + bump * 0.33 : 0),
      -yaw - this.lookX + (motion ? dizzy * 0.067 * Math.sin(t * 1.98) : 0),
      motion
        ? (game.riding ? game.rider.lean * 0.046 : 0) +
            dizzy * 0.128 * Math.cos(t * 2.76) +
            fallen * (fall?.side ?? 1) * 1.11
        : 0,
      'YXZ'
    )
    this.sky.time(hourOf(game.now), this.wet, game.data.storm)
    if (isXuhui) this.sky.fog.far = 512 - this.wet * (game.data.storm ? 312 : 174)
    if (low) this.sky.fog.far = 166
    this.sky.move(x, z, this.elapsed)
    const dark = Math.max(this.sky.darkness, game.data.storm ? this.wet * 0.63 : 0)
    this.lamp.intensity = dark * (game.atDoor ? 1.2 : 8)
    this.lamp.position.set(x + Math.sin(yaw) * 5, 1.61, z - Math.cos(yaw) * 5)
    this.city.update(game.player, dark, low)
    this.traffic.update(game, dt)
    this.guidance.update(game, shake)
    const job = game.current
    const r = game.nav.restriction
    this.oneWay.visible = r?.reason === 'oneway'
    this.closed.visible = r?.reason === 'closure'
    if (r) {
      const sign = r.reason === 'closure' ? this.closed : this.oneWay
      sign.position.set(r.x, groundAt(r), r.z)
      sign.rotation.y = -r.yaw
    }
    const kitchen = this.kitchen
    kitchen.station.visible = game.waitingShop
    if (kitchen.station.visible && game.target) {
      const a = game.target
      kitchen.drinks.visible = /奶|茶|饮|拿铁|咖啡|冰淇淋/.test(a.food)
      kitchen.group.visible = !kitchen.drinks.visible
      kitchen.station.position.set(a.door.x, network.height(a.stop), a.door.z)
      kitchen.station.rotation.y = a.facing
      kitchen.group.rotation.z = motion ? Math.sin(shake * 6) * 0.23 : 0
      kitchen.steam.forEach((s, i) => {
        const f = (shake * 0.92 + i / 5) % 1
        s.position.set(0.097 * Math.sin(i + f * 3), 0.21 + f * 0.71, Math.cos(i) * 0.07)
        s.scale.setScalar(Math.sin(f * Math.PI))
      })
    }
    this.bird.visible = !!(
      game.target &&
      job?.picked !== undefined &&
      job.character === 'pelican' &&
      job.floor === 1
    )
    if (this.bird.visible && game.target && job) {
      const a = game.target
      const active = !!job.trickEnd && job.trickEnd > game.now
      const offset = active ? Math.sin(shake * 3) * 1.56 : 0
      this.bird.position.set(
        a.door.x + Math.sin(a.facing) * 2.1 + offset * Math.cos(a.facing),
        0.15,
        a.door.z + Math.cos(a.facing) * 2.1 - offset * Math.sin(a.facing)
      )
      this.bird.rotation.y = a.facing + 0.51
      this.bird.animate(shake, active ? 1 : 0, active, dt)
    }
    this.recipient.visible = !!(
      game.target &&
      job?.picked !== undefined &&
      job.access === 'gate' &&
      job.contact &&
      job.contact.meetAt <= game.now
    )
    if (this.recipient.visible && game.target) {
      const t = game.target
      this.recipient.position.set(t.door.x + Math.sin(t.facing) * 2.81, 0.14, t.door.z + Math.cos(t.facing) * 2.81)
      this.recipient.rotation.y = t.facing
    }
    this.parkedBike(game)
    if (fall) {
      this.bike.visible = true
      this.bike.position.set(
        x + Math.sin(yaw) * 2.97,
        network.height(game.player) + 0.34,
        z - Math.cos(yaw) * 2.97
      )
      this.bike.rotation.set(0, -yaw + 0.7, -fall.side * 1.46, 'YXZ')
    }
    this.barrier.visible = false
    if (game.target?.kind === 'tower') {
      const gate = game.target
      const range = Math.hypot(x - gate.door.x, z - gate.door.z)
      const allowed = job?.access !== 'gate' && (!game.riding || estate(gate.id).rideIn)
      if (range < 75) {
        const pivot = localPoint(gate.door, gate.facing, 2.57, 2.214)
        this.barrier.visible = true
        this.barrier.position.set(pivot.x, 1.16, pivot.z)
        this.barrier.rotation.set(0, gate.facing, -1.49 * (allowed ? clamp((14 - range) / 8, 0, 1) : 0), 'YXZ')
      }
      if (range < 22 && job?.access !== 'gate') {
        this.yard.preview(gate.id, game.now, this.wet, game.data.storm)
        this.opening.draw(
          renderer,
          this.scene,
          camera,
          localPoint(gate.door, gate.facing, 0, 0.43),
          gate.facing,
          3.02,
          2.78,
          this.yard.scene,
          estate(gate.id).gate
        )
      }
    }
    renderer.render(this.scene, camera)
    if (fall || game.data.road.incident) return
    this.guidance.group.visible = false
    this.cockpit.reflect(renderer, this.scene, game, dt, low)
    this.cockpit.draw(renderer, game, dark, camera, pitch)
  }
  private parkedBike(game: Session) {
    const bike = game.data.bike
    this.bike.visible = !!bike
    if (!bike) return
    this.bike.position.set(bike.x, groundAt(bike) + 0.008, bike.z)
    this.bike.rotation.set(0, -bike.yaw, 0, 'YXZ')
  }
}
