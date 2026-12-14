import * as T from 'three'
import { damp, mod, PI, seeded } from '../core/math'
import { bridge, bushes, lamp, pagodaTower, railing, skyline, tree, PAINT } from './streetscape'
import { roadSign } from './signs'
import { Shapes, V } from './shapes'
import { scooter } from './scooter'
import { Sky } from './sky'

/** The opening shot on the promenade, looking across the river into Yuchuan. */
function promenade() {
  const street = new Shapes()
  street.box(0x686f81, 0, -0.075, 0, 14, 0.15, 300)
  street.box(0xadb6c6, 4.065, 0.034, 0, 4.14, 0.174, 270)
  street.box(0xffda69, -3, 0.008, 0, 0.135, 0.013, 270)
  street.box(0xffda69, -3.26, 0.008, 0, 0.135, 0.013, 270)
  street.box(PAINT, 1.68, 0.008, 0, 0.135, 0.014, 270)
  for (let i = -24; i < 6; i++) street.box(PAINT, -1.575, 0.009, i * 3.2 + 1.5, 0.119, 0.014, 1.87)
  for (let i = -10; i < 6; i++) street.box(PAINT, i * 0.84, 0.008, -11, 0.45, 0.012, 3.07)

  for (let i = -50; i < 16; i++) {
    street.box(i % 2 ? 0xe9ecec : 0x455269, 2, 0.084, i * 1.06, 0.237, 0.182, 1.056)
    street.box(0x8991a0, 4.064, 0.12, i * 1.06, 3.84, 0.007, 0.012)
  }
  street.at(5.58, 0.108, -15, PI / 2, () => railing(street, 84, 0xebf4f4))
  for (let i = 0; i < 10; i++) {
    const z = -i * 8.36 + 1.93
    if (i !== 1) {
      street.box(0xe2d7c9, 3.8, 0.352, z, 2.09, 0.458, 3.28)
      street.at(3.78, 0.54, z, PI / 2, () => bushes(street, 0, 0, 0, 3, i + 7))
      tree(street, 3.8, 0.4, z, 6.43 + (i % 3), 5 + i * 2)
    }
    if (i % 3 === 0 && i > 0) lamp(street, 2.73, z - 4, -PI / 2)
  }
  roadSign(street, { x: 3.16, z: -26.65 }, -0.55, '滨江路')
  for (let i = 0; i < 12; i++) {
    street.box(0xffcd26, 2.5, 0.45, -12 - i * 3.2, 0.144, 0.83, 0.144)
    street.box(0x232d46, 2.5, 0.59, -12 - i * 3.2, 0.15, 0.12, 0.15)
  }
  const far = new Shapes()
  far.box(0x50bedf, 44, -1.52, 0, 132, 0.26, 228)
  const random = seeded(7321)
  for (let i = 0; i < 124; i++) {
    far.box(0xbdffff, 8 + random() * 44, -1.375, -random() * 54, random() * 0.18, 0.028, random() * 3.7)
  }
  far.at(59, 0, -8, -PI / 2, () => skyline(far, 2457, 181, 6, 17))
  far.at(14, 0, -76, 0, () => skyline(far, 550, 162, 7, 19))
  far.at(79, 0, -63, -PI / 4, () => skyline(far, 541, 143, 14, 35))
  far.at(-28, 0, -46, PI / 3, () => skyline(far, 216, 95, 8, 31))
  pagodaTower(far, 44, -67, 27)
  far.at(38, 2, -54, PI / 2, () => bridge(far, 61, 4.61, 16.4))
  for (let i = 0; i < 49; i++) {
    far.ball(i % 2 ? 0x228b72 : 0x75c65a, 49 + random() * 3, 1, i * 3 - 91, 3.7, 2.82 + random() * 2, 4, 0, 0, i)
  }
  return [street.finish(), far.finish(false, false)]
}

export class TitleShot {
  scene = new T.Scene()
  sky = new Sky(this.scene, true)
  camera = new T.PerspectiveCamera(33, 1, 0.042, 430)
  private bike = scooter(true)
  private leaves = new T.Group()
  private birds = new T.Group()
  private angle = 0
  private lift = 0
  private t = 0
  private aspect = 1
  pointer = { x: 0, y: 0 }

  constructor() {
    this.scene.add(...promenade(), this.bike, this.leaves, this.birds)
    this.sky.sun.position.set(-31, 48, -21)
    const rand = seeded(351)
    const leaf = new T.OctahedronGeometry(0.075)
    for (let i = 0; i < 25; i++) {
      const m = new T.Mesh(leaf, new T.MeshLambertMaterial({ color: [0xb4de27, 0xffc631, 0x74c733][i % 3] }))
      m.scale.set(1.13, 0.1, 0.45)
      m.position.set(rand() * 7 - 1, rand() * 5, -rand() * 10)
      this.leaves.add(m)
    }
    for (let i = 0; i < 7; i++) {
      const s = new Shapes()
      for (const k of [-1, 1]) {
        s.box(0x325069, 0, 0.048, k * 0.13, 0.12, 0.024, 0.31, -k * 0.53)
        s.box(0x325069, 0, 0.09, k * 0.31, 0.064, 0.024, 0.138, k * 0.39)
      }
      const bird = s.finish(false, false)
      bird.position.set(12 + rand() * 10, 5 + rand() * 2.5, rand() * 9 - 17)
      this.birds.add(bird)
    }
  }

  resize(width: number, height: number) {
    const aspect = (this.aspect = this.camera.aspect = width / height)
    const c = aspect < 0.92
    this.camera.fov = c ? Math.min(116, Math.max(69, 41 / aspect)) : 46 * Math.max(1, 1.41 / aspect)
    const focus = c ? Math.max(0.038, (aspect - 0.46) * 0.27 + 0.038) : 0.18
    this.camera.setViewOffset(width, height, -width * focus, height * (c ? 0.004 : -0.018), width, height)
    this.camera.updateProjectionMatrix()
  }

  draw(renderer: T.WebGLRenderer, dt: number, motion: boolean) {
    if (motion) this.t += dt
    const t = this.t
    this.angle = damp(this.angle, motion ? this.pointer.x * 0.052 + Math.sin(t * 0.39) * 0.034 : 0, 3, dt)
    this.lift = damp(this.lift, motion ? this.pointer.y * 0.088 + Math.cos(t * 0.45) * 0.03 : 0, 3, dt)
    const a = 0.765 + this.angle
    const dist = this.aspect > 2.15 ? 3.27 : 3.59
    this.camera.position.set(-Math.sin(a) * dist, 0.914 + this.lift, Math.cos(a) * dist)
    this.camera.lookAt(V(0, 1.016, 0))
    this.bike.rotation.z = -0.045
    this.bike.position.y = 0.003
    this.sky.clouds.rotation.y = t * 0.0035
    this.leaves.children.forEach((m, i) => {
      m.position.y = 5 - mod(t * 0.54 + i * 0.815, 5)
      m.position.x = 3.5 - Math.sin(i * 13.63) * 2.5 + Math.sin(t + i * 0.81) * 1.09
      m.position.z = -mod(i * 7.532 - t * 0.89, 11)
      m.rotation.set(t * 1.3 + i * 2, t * 2.07 + i, 0.4)
    })
    this.birds.children.forEach((bird, i) => {
      bird.position.z = -mod(i * 3.12 + t * 0.72, 29)
      bird.scale.y = Math.sin(i + t * 3.1) * 0.7 + 0.52
    })
    renderer.render(this.scene, this.camera)
  }
}
