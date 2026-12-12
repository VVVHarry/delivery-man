import * as T from 'three'
import { angleDiff, bearing, clamp, damp, seeded } from '../core/math'
import { hourOf, motionTime, raining } from '../core/clock'
import { network } from '../world/city'
import {isXuhui} from '../world/selection'
import {groundAt} from '../world/land'
import { along, heading, slope } from '../world/network'
import type { Session } from '../sim/session'
import { Cockpit } from './cockpit'
import { Guidance } from './guidance'
import { Hall } from './inside'
import { Outdoors } from './outdoors'
import { scooter } from './scooter'
import { Sky } from './sky'
import { Traffic } from './traffic'
import {CourtyardView} from './courtyard'
import {person} from './people'
import {Shapes} from './shapes'

function showers() {
  const geo = new T.BufferGeometry()
  const coords: number[] = []
  const rand = seeded(2885)
  for (let i = 0; i < 940; i++) {
    const x = rand() * 25 - 12.5,
      z = rand() * 25 - 12.5,
      y = rand() * 17 - 4
    coords.push(x, y, z, x + 0.05, y - 0.435, z)
  }
  geo.setAttribute('position', new T.Float32BufferAttribute(coords, 3))
  return new T.LineSegments(
    geo,
    new T.LineBasicMaterial({ color: 0xcef0ff, transparent: true, opacity: 0.51, depthWrite: false })
  )
}

export class RideView {
  scene = new T.Scene()
  camera = new T.PerspectiveCamera(68, 1, 0.059, isXuhui?690:380)
  sky = new Sky(this.scene)
  city = new Outdoors()
  traffic = new Traffic()
  cockpit = new Cockpit()
  hall = new Hall()
  yard=new CourtyardView()
  private recipient=new T.Group()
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
    const guest=new Shapes()
    person(guest,6,0xf19735)
    this.recipient=guest.finish()
    this.scene.add(this.city.group, this.traffic.group, this.bike, this.guidance.group, this.rain, this.lamp,this.recipient)
  }
  resize(width: number, height: number) {
    const aspect = (this.camera.aspect = width / height)
    this.baseFov = this.camera.fov = clamp(70 / Math.min(1, aspect), 64, 93)
    this.camera.updateProjectionMatrix()
    this.cockpit.resize(aspect)
  }
  resetLook() {
    this.looking = false
    this.lookX = this.lookY = 0
  }

  draw(renderer: T.WebGLRenderer, game: Session, dt: number, motion: boolean, low: boolean) {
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
    const rush = motion && game.riding ? clamp((game.player.speed * 3.6 - 30) / 10, 0, 1) : 0
    this.speedFov = damp(this.speedFov, rush * 7.31, 5, dt)
    const fov =
      this.baseFov +
      (game.data.visit ? 0 : this.speedFov + dizzy * (motion ? Math.sin(shake * 2) * 2.3 : 0))
    if (Math.abs(camera.fov - fov) > 0.02) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    if (game.data.visit) {
      this.hall.update(camera, game)
      renderer.render(this.hall.scene, camera)
      return
    }
    const { x, z, yaw } = game.player
    if (!this.looking) {
      const door = !game.locked && game.stopped && game.atDoor && game.riding && motion && game.target?.door
      const look = door ? clamp(angleDiff(bearing(game.player, door), yaw), -1.4, 1.4) : 0
      this.lookX = damp(this.lookX, look, door ? 6.6 : 10, dt)
      this.lookY = damp(this.lookY, door ? 0.139 : 0, 9, dt)
    }
    if(game.data.yard){
      this.yard.draw(renderer,camera,game,this.lookX,this.lookY)
      return
    }
    const road = network.nearest(game.player)
    const pitch = slope(road, along(road, game.player)) * Math.cos(yaw - heading(road, 1))
    const fall = game.down
    const t = shake
    const fallen = fall ? clamp((game.now - fall.at) / 5, 0, 1) : 0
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
    this.wet = damp(this.wet, raining(game.now) ? 1 : 0, 1.2, dt)
    this.rain.visible = this.wet > 0.22
    this.rain.position.set(x, (-this.elapsed * 12) % 4, z)
    this.sky.time(hourOf(game.now), this.wet)
    if(isXuhui)this.sky.fog.far=512-this.wet*174
    if (low) this.sky.fog.far = 166
    this.sky.move(x, z, this.elapsed)
    const dark = this.sky.darkness
    this.lamp.intensity = dark * 11
    this.lamp.position.set(x + Math.sin(yaw) * 5, 1.61, z - Math.cos(yaw) * 5)
    this.city.update(game.player, dark, low)
    this.traffic.update(game)
    this.guidance.update(game, shake)
    const job=game.current
    this.recipient.visible=!!(game.target&&job?.picked!==undefined&&job.access==='gate'&&job.contact&&job.contact.meetAt<=game.now)
    if(this.recipient.visible&&game.target){
      const t=game.target
      this.recipient.position.set(t.door.x+Math.sin(t.facing)*2.81,.14,t.door.z+Math.cos(t.facing)*2.81)
      this.recipient.rotation.y=t.facing
    }
    const bike = game.data.bike
    this.bike.visible = !!bike || !!fall
    if (bike) {
      this.bike.position.set(bike.x,groundAt(bike) + 0.008, bike.z)
      this.bike.rotation.set(0, -bike.yaw, 0, 'YXZ')
    } else if (fall) {
      this.bike.position.set(
        x + Math.sin(yaw) * 2.97,
        network.height(game.player) + 0.34,
        z - Math.cos(yaw) * 2.97
      )
      this.bike.rotation.set(0, -yaw + 0.7, -fall.side * 1.46, 'YXZ')
    }
    renderer.render(this.scene, camera)
    if (fall) return
    this.guidance.group.visible = false
    this.cockpit.reflect(renderer, this.scene, game, dt, low)
    this.cockpit.draw(renderer, game, dark, dt, this.lookX, motion)
  }
}
