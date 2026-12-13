import * as T from 'three'
import { PI, TAU } from '../core/math'
import { CHROME, NAVY, Shapes, TIRE, type XYZ } from './shapes'
import { loft, oval, feathers } from './plumage'

const down = 0xfff9ec,
  ivory = 0xf4eee3,
  shade = 0xc2cddd
const foot = 0xf78232,
  coral = 0xe35528
const aqua = 0x0d958e

// Local +Z is the tip of the bill. All moving pieces pivot at their real
// attachment points, so the same bird can waddle, pedal or inspect a parcel.
function wing(side: number, cycling: boolean) {
  const s = new Shapes()
  s.add(oval(ivory, side * 0.066, -0.028, -0.079, 0.132, 0.248, 0.439))
  s.add(feathers(side))
  if (cycling) {
    const leading = loft(
      [
        [0.045, 0.03, 0.001, 0.001],
        [0.162, 0.01, 0.102, 0.133],
        [0.33, -0.045, 0.083, 0.089],
        [0.498, -0.104, 0.042, 0.054],
        [0.554, -0.101, 0.002, 0.002],
      ],
      0xb7c8d2,
      0xfffaed
    )
    leading.position.x = side * 0.082
    s.add(leading)
    for (let j = 0; j < 4; j++)
      s.add(oval(j % 2 ? shade : ivory, side * (0.043 + j * 0.025), -0.104, 0.528, 0.018, 0.051, 0.067))
  }
  return s.finish()
}

function skull(eyes: T.Group[]) {
  const s = new Shapes()
  s.add(
    loft(
      [
        [-0.277, 0.04, 0, 0],
        [-0.211, 0.032, 0.137, 0.161],
        [-0.093, 0.026, 0.192, 0.209],
        [0.032, 0.021, 0.192, 0.182],
        [0.131, 0.032, 0.144, 0.108],
        [0.213, 0.03, 0.046, 0.033],
        [0.239, 0.03, 0, 0],
      ],
      0xeddbd0,
      0xfff6de
    )
  )
  for (let i = -6; i <= 6; i++) {
    const x = i * 0.019
    const plume = loft(
      [
        [-0.346 + Math.abs(x) * 0.61, 0.233 - Math.abs(x) * 0.55, 0.001, 0.001],
        [-0.223, 0.204, 0.028, 0.018],
        [-0.116, 0.224, 0.032, 0.025],
        [0.015, 0.18, 0.015, 0.018],
      ],
      0xe2cba5,
      0xfff6cd
    )
    plume.position.set(x, -Math.abs(x) * 0.29, 0)
    s.add(plume)
  }
  for (const k of [-1, 1]) {
    const eye = new T.Group()
    eye.position.set(0.172 * k, 0.061, 0.098)
    eye.rotation.y = k * 1.08
    eye.add(
      oval(0x572e23, 0, 0, 0, 0.05, 0.046, 0.027),
      oval(0x88b9b0, 0, 0, 0.012, 0.044, 0.04, 0.023),
      oval(0x193142, 0, 0, 0.022, 0.032, 0.033, 0.021),
      oval(0x081320, 0, 0, 0.031, 0.024, 0.024, 0.016),
      oval(0xffffff, 0.011 * k, 0.014, 0.047, 0.008, 0.008, 0.005),
      oval(0xecfdff, -0.011 * k, -0.008, 0.047, 0.003, 0.003, 0.003)
    )
    eyes.push(eye)
    s.add(eye)
    const cheek = oval(0xf1aa86, 0.15 * k, 0.025, 0.108, 0.044, 0.077, 0.117)
    cheek.rotation.y = -k * 0.39
    s.add(cheek)
    const brow = oval(down, 0.141 * k, 0.132, 0.079, 0.059, 0.026, 0.099)
    brow.rotation.y = -k * 0.45
    s.add(brow)
  }
  s.add(
    loft(
      [
        [0.074, 0.013, 0.076, 0.013],
        [0.179, 0.03, 0.139, 0.061],
        [0.337, 0.017, 0.123, 0.046],
        [0.561, -0.008, 0.094, 0.034],
        [0.781, -0.025, 0.064, 0.027],
        [0.861, -0.028, 0.041, 0.025],
        [0.911, -0.053, 0, 0],
      ],
      0xeb8526,
      0xffce49
    )
  )
  for (const k of [-1, 1]) {
    s.rod(coral, [k * 0.132, -0.008, 0.105], [k * 0.053, -0.051, 0.82], 0.011, 0.67, 7)
    s.add(oval(0x995022, k * 0.087, 0.065, 0.219, 0.014, 0.007, 0.038))
  }
  s.rod(0xffda74, [0, 0.078, 0.175], [0, 0.003, 0.746], 0.018, 0.32)
  s.rod(coral, [0, -0.014, 0.831], [0, -0.081, 0.886], 0.047, 0.38)
  s.add(
    loft(
      [
        [0.808, -0.03, 0.051, 0.029],
        [0.862, -0.034, 0.049, 0.037],
        [0.903, -0.061, 0.021, 0.028],
        [0.911, -0.091, 0, 0],
      ],
      0xb33b24,
      0xff8b32
    )
  )
  return s.finish()
}

function pouch() {
  const s = new Shapes()
  s.add(
    loft(
      [
        [-0.124, -0.081, 0, 0],
        [-0.027, -0.091, 0.116, 0.097],
        [0.119, -0.128, 0.148, 0.132],
        [0.255, -0.137, 0.136, 0.146],
        [0.47, -0.117, 0.096, 0.101],
        [0.64, -0.087, 0.069, 0.053],
        [0.753, -0.043, 0.043, 0.014],
        [0.786, -0.048, 0, 0],
      ],
      0xe2692b,
      0xffc969,
      false,
      0.026
    )
  )
  for (const k of [-1, 1]) {
    s.rod(0xffd353, [k * 0.137, 0.002, 0], [k * 0.048, -0.038, 0.733], 0.016, 0.42)
  }
  s.add(oval(0xb6442b, 0, -0.018, 0.261, 0.12, 0.015, 0.323))
  return s.finish()
}

function flipper(k: number) {
  const s = new Shapes()
  s.rod(foot, [0, 0.19, -0.055], [0, 0.043, 0], 0.029, 1.18)
  const web: XYZ[] = [
    [0, 0.058, -0.044],
    [-0.038, 0.016, -0.028],
    [0.038, 0.016, -0.028],
    [0, 0.025, 0.215],
  ]
  for (let i = -1; i <= 1; i++) {
    const tip: XYZ = [i * 0.085 + k * 0.018, 0.019, 0.218 - Math.abs(i) * 0.044]
    web.push(tip)
    s.rod(foot, [0, 0.038, 0], tip, 0.023, 0.63)
    s.ball(coral, ...tip, 0.016, 0.012, 0.024)
  }
  s.hull(0xff9c3d, web)
  return s.finish()
}

function bicycle(wheels: T.Group[]) {
  const s = new Shapes()
  for (const k of [-1, 1]) {
    const z = k * 0.566
    const wheel = new Shapes()
    wheel.ring(TIRE, 0, 0, 0, 0.31, 0.034)
    wheel.ring(CHROME, 0, 0, 0, 0.278, 0.014)
    for (let j = 0; j < 8; j++) {
      const y = Math.cos((j * PI) / 8) * 0.28,
        d = Math.sin((j * PI) / 8) * 0.28
      wheel.rod(0xd6dbdc, [-0.015, y, d], [0.015, -y, -d], 0.0045, 1, 5)
    }
    wheel.cyl(NAVY, 0, 0, 0, 0.045, 0.156, 10, 1, 0, 0, PI / 2)
    const group = wheel.finish()
    group.position.set(0, 0.347, z)
    wheels.push(group)
    s.add(group)
    const rear: XYZ = [k * 0.085, 0.34, -0.566]
    s.rod(aqua, rear, [k * 0.055, 0.338, 0], 0.02)
    s.rod(aqua, rear, [0, 0.78, -0.148], 0.02)
    s.rod(aqua, [k * 0.085, 0.34, 0.566], [0, 0.846, 0.406], 0.02)
    s.rod(CHROME, [0, 1.12, 0.386], [k * 0.329, 1.135, 0.32], 0.019)
    s.rod(0x442d2b, [k * 0.259, 1.135, 0.337], [k * 0.36, 1.135, 0.284], 0.03)
  }
  s.rod(aqua, [0, 0.33, 0.01], [0, 0.83, 0.404], 0.044)
  s.rod(aqua, [0, 0.72, -0.125], [0, 0.803, 0.404], 0.032)
  s.rod(aqua, [0, 0.33, 0], [0, 0.872, -0.168], 0.037)
  s.rod(CHROME, [0, 0.813, 0.406], [0, 1.12, 0.378], 0.024)
  s.ball(0x412d2a, 0, 0.881, -0.136, 0.131, 0.056, 0.198, 1)
  s.cyl(CHROME, 0, 0.339, 0, 0.115, 0.124, 12, 1, 0, 0, PI / 2)
  s.cyl(0x364954, 0.071, 0.339, 0, 0.088, 0.018, 12, 1, 0, 0, PI / 2)
  for (const k of [-1, 1]) s.rod(TIRE, [0.073, 0.339 + k * 0.095, 0], [0.073, 0.347 + k * 0.046, -0.566], 0.008)
  s.box(0xf1af37, 0, 0.821, 0.655, 0.38, 0.045, 0.295)
  for (let j = 0; j < 4; j++) {
    const y = 0.845 + j * 0.054
    for (const k of [-1, 1]) {
      s.box(0xca7535, k * 0.194, y, 0.655, 0.018, 0.022, 0.302)
      s.box(0xe59d42, 0, y, 0.658 + k * 0.15, 0.4, 0.022, 0.016)
    }
  }
  for (const k of [-1, 1])
    for (const m of [-1, 1]) s.box(0x8f562f, k * 0.189, 0.918, 0.655 + m * 0.143, 0.022, 0.202, 0.023)
  s.cyl(0xefe5d6, 0.071, 0.94, 0.652, 0.069, 0.208, 10, 1.17)
  s.cyl(aqua, 0.071, 1.053, 0.652, 0.085, 0.022)
  s.box(NAVY, 0, 0.744, -0.598, 0.342, 0.046, 0.402)
  s.box(0xea522e, 0, 0.727, -0.818, 0.112, 0.064, 0.036)
  return s.finish()
}

export class Pelican extends T.Group {
  private breast = new T.Group()
  private eyes: T.Group[] = []
  private head = skull(this.eyes)
  private jaw = pouch()
  private wings: T.Group[]
  private feet = [flipper(-1), flipper(1)]
  private wheels: T.Group[] = []
  private crank = new T.Group()
  private pedals: T.Group[] = []
  private knees: T.Group[] = []
  private angles = 0
  constructor(private cycling = false) {
    super()
    this.wings = [wing(-1, cycling), wing(1, cycling)]
    const torso = new Shapes()
    torso.add(
      loft(
        [
          [-0.697, 0.12, 0, 0],
          [-0.544, 0.039, 0.14, 0.139],
          [-0.35, -0.01, 0.251, 0.252],
          [-0.09, -0.014, 0.314, 0.321],
          [0.131, -0.002, 0.306, 0.341],
          [0.332, 0.022, 0.228, 0.307],
          [0.487, 0.058, 0.116, 0.152],
          [0.509, 0.087, 0, 0],
        ],
        0xc7d3da,
        0xfff9eb
      )
    )
    for (let i = -2; i <= 2; i++)
      torso.rod(
        i % 2 ? shade : ivory,
        [i * 0.05, 0.052, -0.336],
        [i * 0.072, 0.168, -0.732 + Math.abs(i) * 0.028],
        0.072,
        0.21
      )
    torso.add(
      loft(
        [
          [-0.134, 0.237, 0.103, 0.14],
          [0.027, 0.257, 0.237, 0.256],
          [0.186, 0.272, 0.216, 0.227],
          [0.351, 0.229, 0.161, 0.17],
          [0.48, 0.174, 0.122, 0.132],
          [0.604, 0.177, 0.117, 0.135],
          [0.708, 0.238, 0.152, 0.173],
          [0.82, 0.27, 0.127, 0.11],
          [0.864, 0.298, 0, 0],
        ],
        0xc6d2da,
        0xfff8ea,
        true
      )
    )
    this.head.position.set(0, 0.757, 0.302)
    this.jaw.position.set(0, -0.015, 0.105)
    this.head.add(this.jaw)
    this.breast.add(torso.finish(), this.head)
    this.add(this.breast)
    for (let i = 0; i < 2; i++) {
      const k = i ? 1 : -1
      this.wings[i].position.set(k * 0.18, 0.043, -0.058)
      this.breast.add(this.wings[i])
      const leg = new Shapes()
      leg.rod(0xfc9939, [0, 0, 0], [0, -1, 0], 0.034, 0.81)
      const knee = leg.finish()
      this.knees.push(knee)
      this.add(this.feet[i], knee)
    }
    if (cycling) {
      const shafts = new Shapes()
      for (const k of [-1, 1]) {
        shafts.rod(CHROME, [k * 0.081, 0, 0], [k * 0.115, k * 0.139, 0], 0.014)
        const plate = new Shapes()
        plate.box(NAVY, 0, 0, 0, 0.126, 0.027, 0.079)
        plate.box(0xffbd23, k * 0.063, 0, 0, 0.012, 0.019, 0.061)
        const pedal = plate.finish()
        this.pedals.push(pedal)
        this.add(pedal)
      }
      this.crank = shafts.finish()
      this.crank.position.y = 0.339
      this.add(bicycle(this.wheels), this.crank)
    }
    this.animate(0, 0)
  }
  animate(t: number, speed: number, excited = false, dt = 0) {
    const blink = Math.max(0.04, Math.min(1, Math.abs((t % 4.41) - 3.88) * 14))
    for (const eye of this.eyes) eye.scale.y = blink
    const cycling = this.cycling
    this.angles = (this.angles + (dt * speed) / 0.348) % (100 * TAU)
    const step = cycling ? this.angles * 0.37 : t * 7
    const gait = Math.min(1, speed)
    const bob = Math.sin(step * 2) * 0.017 * gait
    const flap = excited ? 0.46 + 0.5 * Math.sin(t * 10) : 0.018 * Math.sin(t * 2.7)
    this.breast.position.set(0, (cycling ? 1.151 : 0.591) + bob, cycling ? -0.139 : 0)
    this.breast.rotation.z = cycling ? 0 : Math.sin(step) * 0.064 * gait
    this.head.rotation.y = Math.sin(t * (excited ? 4 : 1.41)) * (excited ? 0.65 : 0.24)
    this.head.rotation.x = (excited ? 0.24 : 0.053) + Math.sin(t * 3) * 0.071
    this.jaw.rotation.x = excited ? 0.21 + 0.19 * Math.sin(t * 12) : 0.028 + 0.022 * Math.sin(t * 2)
    for (let i = 0; i < 2; i++) {
      const k = i ? 1 : -1
      this.wings[i].rotation.z = k * flap
      this.wings[i].rotation.y = -k * flap
      const f = this.feet[i]
      if (cycling) {
        this.wheels[i].rotation.x = this.angles
        this.crank.rotation.x = step
        this.pedals[i].position.set(k * 0.159, 0.339 + Math.cos(step) * 0.139 * k, Math.sin(step) * 0.139 * k)
        f.position.copy(this.pedals[i].position)
        f.position.z -= 0.06
        f.position.y += 0.014
      } else
        f.position.set(
          k * 0.108,
          Math.max(0, Math.cos(step) * k) * gait * 0.086,
          Math.sin(step) * k * 0.133 * gait
        )
      f.rotation.y = k * 0.19
      const knee = this.knees[i]
      knee.position.set(f.position.x, this.breast.position.y - 0.13, this.breast.position.z)
      const dy = knee.position.y - f.position.y - 0.187,
        dz = f.position.z - 0.055 - knee.position.z
      knee.scale.y = Math.hypot(dy, dz)
      knee.rotation.x = -Math.atan2(dz, dy)
    }
  }
}
