import * as T from 'three'
import { clamp, PI } from '../core/math'
import { contactFloor } from '../sim/dispatch'
import { heightOnStairs, stairEnd, stairStart, type Session } from '../sim/session'
import { person } from './people'
import { canvas2D, decal, lettering, NAVY, Shapes, texture, WHITE } from './shapes'

function room() {
  const s = new Shapes()
  s.box(0xd1c9bb, 0, -0.148, 0, 12, 0.29, 13)
  for (let i = -5; i <= 5; i++) {
    s.box(0xaba9ad, i, 0.002, 0, 0.014, 0.005, 12)
    s.box(0xa4acb2, 0, 0.002, i, 12, 0.005, 0.014)
  }
  for (const k of [-1, 1]) {
    s.box(0xf0ebde, k * 5.56, 3.22, 0, 0.3, 6.55, 12.3)
    s.box(0x55878b, k * 5.384, 0.664, 0, 0.09, 1.364, 12.3)
    s.box(0xf3d19e, k * 5.338, 1.405, 0, 0.082, 0.118, 12.3)
    s.box(0x486474, k * 5.319, 0.137, 0, 0.094, 0.291, 12.3)
  }
  s.box(0xc3d3cd, 0, 3.23, -6.071, 11.3, 6.488, 0.242)
  s.box(0xe4dcca, 0, 6.5, 0, 11.3, 0.21, 12.4)
  s.box(0xf3eade, -1.72, 1.935, -4.71, 7.865, 3.874, 0.41)
  s.box(0x669592, -1.72, 0.706, -4.471, 7.865, 1.41, 0.141)
  s.box(0xe1ccb1, -1.72, 3.889, -0.51, 7.81, 0.18, 10.941)
  for (let i = -1; i <= 1; i++) {
    s.box(0xfffff8, -0.61, 3.78, i * 3, 1.96, 0.112, 0.672)
    s.box(0x9aaab2, -3.722, 3.69, i * 3, 2.097, 0.129, 0.289)
  }
  return s.finish(false, false)
}

function stairs() {
  const s = new Shapes()
  const n = 18,
    step = (stairStart - stairEnd) / n
  for (let i = 0; i < n; i++) {
    const z = stairStart - (i + 0.5) * step
    const h = ((i + 1) * 3) / n
    s.box(i % 2 ? 0xb9bebe : 0xc1c5c8, 3.823, h / 2, z, 3.374, h, step)
    s.box(0xf5d57b, 3.823, h + 0.006, z + step * 0.5 - 0.036, 3.04, 0.017, 0.082)
    if (i % 3 === 0) s.cyl(NAVY, 2.263, h + 0.456, z, 0.042, 0.968)
  }
  s.box(0xc1beb1, 3.778, 1.5, -5.557, 3.36, 3, 1.49)
  s.box(0xaab8b7, 2.19, 1.468, -4.853, 0.16, 3.041, 1.934)
  s.rod(0x8e4b2f, [2.263, 0.98, 1.43], [2.263, 3.99, -4.84], 0.081)
  s.rod(0x8e4b2f, [5.27, 0.98, 1.43], [5.27, 3.99, -4.84], 0.081)
  s.box(0x42718b, 3.758, 4.819, -5.873, 2.387, 1.937, 0.12)
  s.box(0x96cbe7, 3.758, 4.819, -5.79, 2.277, 1.798, 0.04)
  s.box(WHITE, 3.758, 4.819, -5.746, 0.064, 1.879, 0.071)
  s.box(WHITE, 3.758, 4.819, -5.746, 2.26, 0.065, 0.071)
  s.add(decal(lettering('楼 梯 ↑', '#fff', '#187d7f'), 3.721, 3.535, -5.852, 2.139, 0.614))
  return s.finish(false, false)
}

function lift() {
  const s = new Shapes()
  s.box(0x203144, 0, 1.653, -4.371, 2.808, 3.311, 0.422)
  s.box(0x213348, 0, 2.946, -4.043, 2.363, 0.535, 0.171)
  s.box(0x89a2ac, 1.673, 1.458, -4.179, 0.43, 1.006, 0.304)
  s.cyl(0xffcb32, 1.663, 1.403, -3.997, 0.117, 0.062, 14, 1, PI / 2)
  s.add(decal(lettering('货  梯', '#fff', '#1e4363'), -2.347, 2.129, -4.363, 1.473, 0.564))
  for (const k of [-1, 1]) s.box(0xa9baca, k * 1.299, 1.405, -4.141, 0.193, 2.86, 0.141)
  return s.finish(false, false)
}

function flat() {
  const s = new Shapes()
  s.box(0x534637, 0, 1.49, -4.233, 2.342, 2.97, 0.461)
  s.box(0xa66945, 0, 1.424, -3.964, 2.069, 2.795, 0.138)
  s.cyl(0xfbc36e, 0.824, 1.191, -3.867, 0.083, 0.152, 12, 1, PI / 2)
  s.box(0xb1572c, 0, 0.017, -3.312, 2.113, 0.049, 1.391)
  s.box(0xffedcf, 3.835, 2.2, -4.561, 3.526, 4.398, 0.344)
  s.box(0x508384, 3.813, 0.687, -4.353, 3.486, 1.381, 0.179)
  s.box(0x82b7dc, 3.828, 2.567, -4.344, 2.084, 1.614, 0.139)
  return s.finish(false, false)
}

export class Hall {
  scene = new T.Scene()
  private steps = stairs()
  private elevator = lift()
  private flat = flat()
  private customer = new T.Group()
  private queue = new T.Group()
  private doors: T.Group[] = []
  private led = canvas2D(512, 112)
  private tex = texture(this.led)
  private sign = decal(new T.MeshBasicMaterial({ map: this.tex }), 0, 2.943, -3.934, 2.282, 0.472)
  private last = ''
  constructor() {
    const q = new Shapes()
    for (let i = 0; i < 4; i++) q.at(-1.787 - i * 0.639, 0, -3.161 + i * 0.717, PI - 0.47, () => person(q, 4 + i))
    this.queue = q.finish(false, false)
    const c = new Shapes()
    person(c, 2, 0x467688)
    c.box(0xeb6c32, 0, 1.365, 0.044, 0.49, 0.103, 0.464)
    this.customer = c.finish(false, false)
    for (const k of [-1, 1]) {
      const d = new Shapes()
      d.box(0x96a8b2, 0, 1.312, 0, 1.141, 2.615, 0.095)
      d.box(0x889ba9, 0, 1.312, 0.052, 0.9, 2.615, 0.005)
      d.box(0xc9d3cd, 0, 1.312, 0.062, 0.264, 2.615, 0.01)
      const m = d.finish(false, false)
      m.position.set(k * 0.59, 0, -4.088)
      this.doors.push(m)
      this.elevator.add(m)
    }
    const light = new T.DirectionalLight(0xffedad, 1.55)
    light.position.set(-2, 8, 3)
    this.scene.background = new T.Color(0xd8e6dd)
    this.scene.add(
      new T.HemisphereLight(0xfffbf8, 0xcfcccd, 2.627),
      light,
      room(),
      this.steps,
      this.elevator,
      this.flat,
      this.queue,
      this.customer,
      this.sign
    )
  }

  update(camera: T.PerspectiveCamera, game: Session) {
    const v = game.data.visit!,
      job = game.current!
    const atFloor = v.floor === contactFloor(job)
    const up = atFloor ? 0 : heightOnStairs(v)
    camera.position.set(v.person.x, 1.665 + up, v.person.z)
    camera.rotation.set(up > 0 ? 0.23 : -0.066, 0, 0)
    this.steps.visible = this.elevator.visible = !atFloor
    this.flat.visible = atFloor
    const seconds = v.liftAt === undefined ? Infinity : Math.ceil(v.liftAt - game.now)
    const text = atFloor
      ? job.contact?.floor !== job.floor && job.contact
        ? `${v.floor} 楼楼梯口`
        : job.address
      : seconds <= 0
        ? '已到达'
        : seconds === Infinity
          ? '货梯 ↓'
          : `${seconds} 秒`
    if (text !== this.last) {
      this.last = text
      const ctx = this.led
      ctx.fillStyle = '#132a3e'
      ctx.fillRect(0, 0, 512, 112)
      ctx.textAlign = 'center'
      ctx.font = '79px Smiley,sans-serif'
      ctx.fillStyle = seconds <= 0 ? '#5bffcb' : '#ffcb3f'
      ctx.fillText(text, 256, 85, 464)
      this.tex.needsUpdate = true
    }
    this.sign.position.set(0, atFloor ? 2.439 : 2.943, atFloor ? -3.81 : -3.934)
    this.queue.visible = !atFloor && seconds > 0
    this.doors.forEach((m, i) => (m.position.x = (i === 1 ? 1 : -1) * (0.59 + clamp(-seconds / 7, 0, 1))))
    const left = (job.contact?.meetAt ?? 0) - game.now
    this.customer.visible = !!(atFloor && left < 18)
    this.customer.position.set(left <= 0 ? 0.45 : 0.45 + left * 0.16, 0.012, -2.94)
  }
}
