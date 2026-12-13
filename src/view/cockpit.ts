import * as T from 'three'
import { scooter } from './scooter'
import { groundAt } from '../world/land'
import { orderName, type Order } from '../sim/dispatch'
import { timeOf } from '../core/clock'
import type { Session } from '../sim/session'
import { bolt, canvas2D, CHROME, decal, ink, NAVY, Shapes, TEAL, texture, TIRE, WHITE, YELLOW } from './shapes'

const grey = 0x344056

function handlebars(mirrors: T.Mesh[]) {
  const s = new Shapes()
  s.soft(TIRE, 0, 0.082, -0.133, 1.26, 0.272, 0.212, 0.054)
  s.soft(YELLOW, 0, -0.128, -0.16, 1.67, 0.697, 0.28, 0.133)
  s.soft(0xf28615, 0, -0.138, -0.014, 1.335, 0.624, 0.176, 0.081)
  s.soft(TIRE, 0, 0.098, 0.124, 0.986, 0.559, 0.17, 0.127)
  s.soft(0x526078, 0, 0.117, 0.173, 0.927, 0.516, 0.136, 0.099)
  s.soft(NAVY, 0, 0.129, 0.215, 0.893, 0.478, 0.117, 0.096)
  for (const k of [-1, 1]) {
    s.rod(TIRE, [0.493 * k, 0.084, 0], [1.115 * k, 0.204, 0.019], 0.081)
    s.rod(CHROME, [0.77 * k, 0.143, 0.02], [0.936 * k, 0.174, 0.016], 0.085)
    s.rod(TIRE, [1.094 * k, 0.204, 0.019], [1.681 * k, 0.204, 0.019], 0.088)
    s.rod(CHROME, [1.036 * k, 0.236, 0], [1.557 * k, 0.333, -0.086], 0.021)
    s.ball(CHROME, 1.569 * k, 0.335, -0.086, 0.038, 0.038, 0.038, 1)
    s.rod(CHROME, [1.579 * k, 0.204, 0.019], [1.682 * k, 0.204, 0.019], 0.074)
    s.soft(grey, 1.051 * k, 0.203, 0.082, 0.238, 0.249, 0.232, 0.042)
    s.soft(k === 1 ? 0xf65432 : 0xffc623, 1.04 * k, 0.229, 0.201, 0.13, 0.073, 0.043, 0.016)
    s.box(0x122034, 1.057 * k, 0.14, 0.207, 0.118, 0.046, 0.025)
    // The rider's sleeves and gloves are geometry, so braking moves with the bars.
    s.rod(TEAL, [k * 1.989, -0.566, 0.541], [k * 1.445, 0.049, 0.181], 0.274, 0.648)
    s.rod(WHITE, [k * 1.674, -0.198, 0.313], [k * 1.629, -0.15, 0.279], 0.227, 0.978)
    s.rod(TIRE, [k * 1.557, -0.088, 0.238], [k * 1.42, 0.061, 0.172], 0.201, 0.89)
    s.soft(TIRE, k * 1.369, 0.192, 0.112, 0.411, 0.341, 0.302, 0.109, 0.25, k * -0.16, k * 0.056)
    s.soft(grey, k * 1.391, 0.22, 0.244, 0.286, 0.189, 0.064, 0.031, 0.29, 0, k * 0.058)
    s.soft(NAVY, k * 1.204, 0.14, 0.192, 0.151, 0.203, 0.138, 0.051, -0.04, 0, k * 0.46)
    for (let i = 0; i < 4; i++)
      s.soft(0x202a3a, k * (1.218 + i * 0.091), 0.316, 0.049, 0.089, 0.128, 0.189, 0.038, 0.067)
    s.add(decal(bolt('#f8bf28'), k * 1.384, 0.22, 0.291, 0.164, 0.115, 0, 0.261))
    // Mirrors, angled away from the centre of the road.
    s.rod(TIRE, [k * 0.937, 0.174, -0.011], [k * 1.039, 0.541, -0.051], 0.033)
    s.rod(TIRE, [k * 1.039, 0.541, -0.051], [k * 1.299, 0.779, -0.073], 0.032)
    s.at(
      k * 1.405,
      0.804,
      -0.102,
      -0.12 * k,
      () => {
        s.soft(TIRE, 0, 0, 0, 0.662, 0.371, 0.127, 0.096)
        s.soft(0x536076, 0, 0, 0.052, 0.585, 0.297, 0.06, 0.061)
        const glass = ink('sky reflection' + k, 290, 144, (ctx) => {
          ctx.beginPath()
          ctx.roundRect(0, 0, 290, 144, 27)
          ctx.clip()
          const sky = ctx.createLinearGradient(0, 0, 0, 144)
          sky.addColorStop(0, '#6cb4e4')
          sky.addColorStop(0.77, '#cbeeff')
          sky.addColorStop(1, '#85abc2')
          ctx.fillStyle = sky
          ctx.fillRect(0, 0, 290, 144)
          for (let i = 0; i < 11; i++) {
            ctx.fillStyle = i % 2 === 0 ? '#80adcf' : '#91bddc'
            ctx.fillRect(i * 28, 100 - Math.sin(i * 3.77) * 20, 29, 93)
          }
          ctx.fillStyle = '#547d94'
          ctx.fillRect(0, 121, 290, 28)
          ctx.fillStyle = '#ffffff44'
          ctx.beginPath()
          ctx.moveTo(0, 0)
          ctx.lineTo(122, 0)
          ctx.lineTo(29, 144)
          ctx.lineTo(0, 144)
          ctx.fill()
        })
        const mirror = decal(glass, 0, 0, 0.086, 0.551, 0.267)
        mirrors.push(mirror)
        s.add(mirror)
      },
      0.127,
      k * 0.123
    )
  }
  return s.finish(false, false)
}

function carriedBag() {
  const s = new Shapes()
  s.at(
    0.88,
    -0.211,
    0,
    -0.383,
    () => {
      s.box(0xd99553, 0, 0, 0, 0.733, 0.924, 0.395)
      s.box(0xffd785, 0, 0.387, 0, 0.744, 0.15, 0.415)
      s.box(0xfff8e6, 0.101, 0.249, 0.216, 0.193, 0.318, 0.011)
      for (let j = 0; j < 4; j++) s.box(0x483b3b, 0.1, 0.167 + j * 0.038, 0.226, 0.135, 0.009, 0.002)
      s.box(0xe4552b, -0.268, 0.351, 0.215, 0.115, 0.077, 0.016)
      for (const k of [-1, 1]) {
        s.rod(0x815036, [k * 0.239, 0.391, 0], [k * 0.035, 0.673, 0], 0.019)
      }
      s.soft(0x182737, 0, 0.653, 0.023, 0.312, 0.203, 0.297, 0.072)
      s.rod(TEAL, [0.854, -0.188, 0.498], [0.089, 0.621, 0.104], 0.226, 0.56)
    },
    -0.167,
    -0.111
  )
  return s.finish(false, false)
}

function loadBag(i: number) {
  const s = new Shapes()
  const c = [0xfb783d, 0x6cc4b1, 0xd4a66e, 0xffde89][i % 4]
  const sign = i % 2 ? 1 : -1
  const row = Math.floor(i / 2) % 3,
    layer = Math.floor(i / 6)
  s.soft(c, 0, 0.085, 0, 0.24, 0.17, 0.183, 0.016)
  s.soft(0xffe3b1, 0, 0.17, 0, 0.25, 0.035, 0.193, 0.01)
  const body = s.finish(false, false)
  body.position.set(sign * 0.13, 0.325 + layer * 0.19, -0.34 + row * 0.201)
  const receipt = canvas2D(192, 96),
    map = texture(receipt)
  body.add(decal(new T.MeshBasicMaterial({ map }), 0, 0.189, 0, 0.173, 0.087, 0, -Math.PI / 2))
  let previous = ''
  return {
    body,
    update(o?: Order) {
      body.visible = !!o
      if (!o) return
      const label = orderName(o)
      if (label === previous) return
      previous = label
      receipt.fillStyle = '#fff7df'
      receipt.fillRect(0, 0, 192, 96)
      receipt.fillStyle = '#213044'
      receipt.font = 'bold 52px Numeral,sans-serif'
      receipt.fillText(label, 10, 59, 172)
      for (let j = 0; j < 26; j++) receipt.fillRect(12 + j * 6, 68, 1 + (j % 3), 18)
      map.needsUpdate = true
    },
  }
}

/** Separate close camera prevents the scooter clipping into kerbs and buildings. */
export class Cockpit {
  scene = new T.Scene()
  camera = new T.PerspectiveCamera()
  private frame = scooter(false, true)
  private mirrors: T.Mesh[] = []
  private bars = handlebars(this.mirrors)
  private rear = new T.PerspectiveCamera(41, 4, 0.1, 175)
  private buffer = new T.WebGLRenderTarget(448, 112)
  private nextReflection = 0
  private faces = this.mirrors.map((m, i) => {
    const geo = m.geometry.clone()
    const uv = geo.attributes.uv
    for (let j = 0; j < uv.count; j++) uv.setX(j, 1 - (i + uv.getX(j)) * 0.5)
    const mask = canvas2D(448, 112)
    mask.fillStyle = 'white'
    mask.beginPath()
    mask.roundRect(224 * (1 - i), 0, 224, 112, 18)
    mask.fill()
    const mat = new T.MeshBasicMaterial({
      map: this.buffer.texture,
      alphaMap: texture(mask),
      alphaTest: 0.5,
      color: 0xd2e3ff,
    })
    return { geo, mat, original: m.geometry, paint: m.material }
  })
  private bag = carriedBag()
  private overflow = Array.from({ length: 14 }, (_, i) => loadBag(i))
  private gauge = canvas2D(532, 226)
  private map = texture(this.gauge)
  private key = ''
  private light = new T.HemisphereLight(0xffffff, 0x9790ae, 2.28)

  constructor() {
    const sun = new T.DirectionalLight(0xffedd6, 2.43)
    sun.position.set(-4, 7, 3)
    const mat = new T.MeshBasicMaterial({ map: this.map, transparent: true })
    this.bars.add(decal(mat, 0, 0.132, 0.285, 0.803, 0.356))
    this.bars.scale.setScalar(0.29)
    this.bars.position.set(0, 1.14, -0.52)
    this.frame.add(this.bars, ...this.overflow.map((b) => b.body))
    this.bag.position.set(0.04, 0.99, -0.31)
    this.bag.scale.setScalar(0.38)
    this.scene.add(this.light, sun, this.frame, this.bag)
  }

  /** One wide rear camera, split and reflected across both mirrors. */
  reflect(renderer: T.WebGLRenderer, city: T.Scene, game: Session, dt: number, low: boolean) {
    if (!game.riding) return
    this.mirrors.forEach((m, i) => {
      const f = this.faces[i]
      m.geometry = low ? f.original : f.geo
      m.material = low ? f.paint : f.mat
    })
    this.nextReflection -= dt
    if (low || this.nextReflection > 0) return
    this.nextReflection = 1 / 15
    const p = game.view
    this.rear.position.set(p.x, (game.data.yard ? 0 : groundAt(p)) + 1.54, p.z)
    this.rear.rotation.set(-0.009, Math.PI - p.yaw, 0, 'YXZ')
    renderer.shadowMap.autoUpdate = false
    renderer.setRenderTarget(this.buffer)
    renderer.render(city, this.rear)
    renderer.setRenderTarget(null)
    renderer.shadowMap.autoUpdate = true
  }

  private display(session: Session) {
    const kmh = Math.round(Math.abs(session.view.speed) * 3.6)
    const time = timeOf(session.now)
    const mode = session.view.speed < 0 ? 'R' : session.rider.rushing ? '!' : session.assist ? 'A' : 'D'
    const key = `${kmh}/${time}/${mode}`
    if (key === this.key) return
    this.key = key
    const ctx = this.gauge
    ctx.clearRect(0, 0, 532, 226)
    ctx.beginPath()
    ctx.roundRect(0, 0, 532, 226, 39)
    ctx.fillStyle = '#0b1826'
    ctx.fill()
    ctx.fillStyle = mode === '!' ? '#ff7959' : '#e6f7f9'
    ctx.textAlign = 'center'
    ctx.font = '154px Dash,sans-serif'
    ctx.fillText(String(kmh).padStart(2, '0'), 235, 168)
    ctx.font = '35px Numeral,sans-serif'
    ctx.fillStyle = '#a9bfcc'
    ctx.fillText('km/h', 395, 165)
    ctx.fillStyle = mode === '!' ? '#ff6748' : '#56f1d0'
    ctx.font = '57px Dash,sans-serif'
    ctx.fillText(mode, 63, 151)
    ctx.font = '36px Numeral,sans-serif'
    ctx.fillText(time, 404, 91)
    for (let i = 0; i < 23; i++) {
      ctx.fillStyle = i > kmh / 1.74 ? '#223d4e' : i < 14 ? '#56f1d0' : i < 18 ? '#ffcc25' : '#ff4f2c'
      ctx.fillRect(39 + i * 20, 19, 15, 14)
    }
    this.map.needsUpdate = true
  }

  draw(renderer: T.WebGLRenderer, game: Session, dark: number, eye: T.PerspectiveCamera, grade = 0) {
    this.frame.visible = game.riding
    this.frame.rotation.x = Math.atan(grade)
    this.bag.visible = !game.riding && !game.data.visit && game.current?.picked !== undefined
    if (!this.frame.visible && !this.bag.visible) return
    // Same lens and head rotation as the street camera, in scooter-local metres.
    this.camera.copy(eye, false)
    this.camera.position.set(0, eye.position.y - (game.data.yard ? 0 : groundAt(game.view)), 0.22)
    this.camera.rotation.y += game.view.yaw
    this.light.intensity = 2.28 - dark * 1.56
    for (const { paint } of this.faces)
      if (paint instanceof T.MeshBasicMaterial) paint.color.setScalar(1 - dark * 0.9)
    if (game.riding) {
      this.display(game)
      const collected = game.data.orders.filter((o) => o.picked !== undefined && o.placed === undefined)
      this.overflow.forEach((b, i) => b.update(collected[i]))
    }
    renderer.autoClear = false
    renderer.clearDepth()
    renderer.render(this.scene, this.camera)
    renderer.autoClear = true
  }
}
