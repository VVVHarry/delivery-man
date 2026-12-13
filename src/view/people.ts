import * as T from 'three'
import { clamp, PI } from '../core/math'
import type { Pedestrian } from '../sim/traffic'
import type { Pose } from '../ride/controller'
import { Pelican } from './pelican'
import { Shapes, CHROME, NAVY, TIRE, WHITE, YELLOW, TEAL, bolt, decal, lettering, shadow } from './shapes'

const coats = [0xf58546, 0x38558a, 0xfcdf6b, 0xe9726a, 0x63a5af, 0x52825b, 0xeae4db]
const hair = [0x22283b, 0x392235, 0x55362b, 0x483339]
const skin = [0xe6aa72, 0xf3bc87, 0xd59968]

/** Facing local +Z. */
export function person(
  s: Shapes,
  seed: number,
  coat?: number,
  step = 0,
  elder = false,
  articulated = false,
  movingArm = false
) {
  const c = coat ?? coats[seed % coats.length]
  const h = elder ? 0xc9c6c2 : hair[seed % hair.length]
  const face = skin[seed % 3]
  const shift = (seed % 5) * 0.019
  const pants = seed % 2 ? 0x384865 : 0x453844
  if (!articulated)
    for (const side of [-1, 1]) {
      s.box(
        pants,
        0.103 * side,
        0.424 + shift * 0.5,
        step * side * 0.53,
        0.16,
        0.71 + shift,
        0.182,
        step * side * 1.4
      )
      s.box(0x222836, 0.106 * side, 0.092, step * side + 0.038, 0.17, 0.15, 0.286)
      s.box(0xe7e5d6, 0.106 * side, 0.038, step * side + 0.041, 0.174, 0.047, 0.289)
    }
  s.at(0, shift, 0, 0, () => {
    s.cyl(c, 0, 1.045, 0, 0.235, 0.618, 8, 0.97)
    s.cyl(0x353a51, 0, 0.75, 0, 0.231, 0.07, 8)
    s.cyl(face, 0, 1.421, 0, 0.092, 0.22, 7)
    s.ball(face, 0, 1.56, 0, 0.196, 0.224, 0.196, 1)
    s.ball(h, 0, 1.672, -0.027, 0.214, 0.163, 0.214, 1)
    if (seed % 3 === 2) s.ball(h, 0, 1.48, -0.115, 0.21, 0.265, 0.134, 1)
    if (!elder && seed % 3 === 1) s.box(c, 0, 1.685, 0.185, 0.327, 0.038, 0.215)
    if (elder) {
      for (const side of [-1, 1]) {
        s.box(0x7b8488, 0.079 * side, 1.58, 0.18, 0.126, 0.086, 0.019)
        s.box(0xa8d3da, 0.079 * side, 1.582, 0.191, 0.107, 0.064, 0.013)
      }
    }
    for (const k of [-1, 1]) {
      s.box(NAVY, k * 0.083, 1.556, 0.172, 0.033, 0.043, 0.02)
      if (articulated || (movingArm && k === 1)) continue
      s.rod(c, [k * 0.196, 1.295, 0], [k * 0.274, 0.981, -step * k * 0.62], 0.09, 0.88)
      s.rod(face, [k * 0.274, 0.989, -step * k * 0.62], [k * 0.263, 0.763, -step * k + 0.07], 0.069, 0.86)
    }
  })
}

class Walker extends T.Group {
  private waist = new T.Group()
  private torso = new T.Group()
  private arms: T.Group[] = []
  private thighs: T.Group[] = []
  private shins: T.Group[] = []
  private contact = shadow(0, 0.008, 0, 1.12, 1.2)
  private height: number
  constructor(a: Pedestrian) {
    super()
    this.height = 0.75 + (a.id % 5) * 0.019
    const s = new Shapes()
    person(s, a.id, undefined, 0, a.elderly, true)
    const body = s.finish()
    body.position.y = -this.height
    this.torso.add(body)
    this.waist.add(this.torso)
    this.add(this.waist, this.contact)
    if (a.elderly) this.scale.y = 0.926
    for (const k of [-1, 1]) {
      const arm = new Shapes(),
        leg = new Shapes(),
        shin = new Shapes()
      const pants = a.id % 2 ? 0x384865 : 0x453844
      arm.rod(coats[a.id % coats.length], [0, 0, 0], [k * 0.08, -0.312, 0], 0.09, 0.88)
      arm.rod(skin[a.id % 3], [k * 0.08, -0.312, 0], [k * 0.068, -0.528, 0.074], 0.069, 0.86)
      if (a.elderly && k === 1) {
        arm.rod(0x754439, [0.08, -0.52, 0.076], [0.12, -0.531 - this.height, 0.274], 0.022)
        arm.rod(0x653a35, [0.053, -0.52, 0.027], [0.096, -0.52, 0.161], 0.026)
      }
      const length = this.height * 0.47
      leg.box(pants, 0, -length * 0.5, 0, 0.173, length + 0.038, 0.195)
      shin.box(pants, 0, -length * 0.48, 0, 0.155, length, 0.17)
      shin.box(TIRE, 0, -length + 0.038, 0.047, 0.173, 0.148, 0.285)
      shin.box(WHITE, 0, -length - 0.021, 0.051, 0.18, 0.048, 0.293)
      const upper = leg.finish(),
        lower = shin.finish(),
        sleeve = arm.finish()
      upper.position.set(k * 0.101, 0, 0)
      lower.position.y = -length
      sleeve.position.set(k * 0.197, 0.54, 0)
      upper.add(lower)
      this.waist.add(upper)
      this.torso.add(sleeve)
      this.arms.push(sleeve)
      this.thighs.push(upper)
      this.shins.push(lower)
    }
  }
  pose(walk: number, amount: number, stagger: number, side: number) {
    const brace = stagger + amount * (1 - amount) * 3.4
    this.contact.visible = amount < 0.16
    this.waist.position.y = this.height - 0.14 * brace - 0.043 * amount
    this.torso.rotation.x = 0.47 * brace + 0.21 * amount
    for (let i = 0; i < 2; i++) {
      const k = i ? 1 : -1
      this.arms[i].rotation.x = walk * k * 0.278 - brace * 0.959 - amount * (k === side ? 0.57 : 1.21)
      this.arms[i].rotation.z = k * (brace * 0.815 + amount * (k === side ? 0.061 : 0.28))
      this.thighs[i].rotation.x = -walk * k * 0.362 - brace * 0.67 - amount * (i ? 0.682 : 0.28)
      this.shins[i].rotation.x = Math.max(0, -walk * k) * 0.22 + brace * 0.91 + amount * (i ? 0.96 : 0.359)
    }
  }
}
export const walker = (a: Pedestrian) => (a.pelican ? new Pelican() : new Walker(a))
export const walkerKind = (a: Pedestrian) => (a.pelican ? 'pelican' : a.elderly ? 'elder' : 'adult')
export function poseActor(
  body: T.Group,
  a: Pedestrian,
  p: Pose,
  foot: boolean,
  height: number,
  time: number,
  dt: number,
  slope = 0
) {
  const reaction = a.reaction
  const bird = body instanceof Pelican
  const walk = foot && !reaction && a.speed > 0.1 ? Math.sin(time * 5.13 + a.id) : 0
  const age = reaction?.age ?? 0
  const side = reaction?.side ?? 1
  const falling = reaction?.fallen
  const amount = falling ? T.MathUtils.smoothstep(age, 0, 0.64) * (1 - T.MathUtils.smoothstep(age, 3.08, 4.26)) : 0
  const stagger = reaction && !falling ? Math.sin(Math.PI * clamp(age / 1.12, 0, 1)) : 0
  const offset = amount * 1.58 + stagger * 0.49
  const lift = amount * (foot ? 0.176 : 0.39)
  body.position.set(
    a.x + Math.sin(p.yaw) * offset,
    height + lift + Math.abs(walk) * 0.04,
    a.z - Math.cos(p.yaw) * offset
  )
  body.rotation.set(
    slope + stagger * 0.2,
    -a.yaw + (foot || bird ? PI : 0),
    walk * 0.036 + side * (amount * 1.45 + stagger * 0.22),
    'YXZ'
  )
  if (bird) body.animate(time, reaction ? 0 : a.speed, !!reaction, dt)
  if (body instanceof Walker) body.pose(walk, amount, stagger, side)
}

export function bag(s: Shapes, x: number, y: number, z: number) {
  s.box(0xf5ba70, x, y + 0.148, z, 0.25, 0.293, 0.176)
  s.box(0xffd79c, x, y + 0.27, z, 0.26, 0.046, 0.186)
  s.box(0xfcf4db, x + 0.04, y + 0.224, z + 0.098, 0.067, 0.151, 0.01)
  s.box(0xc85d31, x - 0.088, y + 0.268, z + 0.098, 0.05, 0.039, 0.01)
}

export function car(tint: number, van = false) {
  const s = new Shapes()
  s.box(TIRE, 0, 0.416, 0, 1.755, 0.28, 3.83)
  s.box(tint, 0, 0.745, 0, 1.87, 0.648, 4.11)
  s.box(0x243653, 0, 1.32, 0.113, 1.696, 0.57, 2.37)
  s.box(0x375771, 0, 1.32, -1.157, 1.662, 0.695, 0.47, 0.64)
  s.box(tint, 0, 1.614, 0.06, 1.775, 0.136, 2.59)
  s.box(0x32526a, 0, 1.26, 1.323, 1.646, 0.66, 0.446, -0.597)
  if (van) {
    s.box(0xfaf8ef, 0, 1.474, 0.862, 1.86, 1.823, 2.539)
    s.box(tint, 0, 1.349, 0.862, 1.866, 0.334, 2.541)
    s.box(CHROME, 0, 1.7, 2.14, 0.038, 1.3, 0.028)
  }
  for (const side of [-1, 1]) {
    s.box(0x2b3748, side * 0.882, 1.31, -0.073, 0.049, 0.615, 0.123)
    s.box(CHROME, side * 0.94, 0.92, 0.524, 0.047, 0.041, 0.178)
    s.box(tint, side * 0.977, 1.105, -1.206, 0.284, 0.137, 0.176)
    for (const end of [-1, 1]) {
      s.cyl(TIRE, side * 0.861, 0.356, end * 1.335, 0.351, 0.232, 12, 1, 0, 0, PI / 2)
      s.cyl(0x97a8b8, side * 0.981, 0.356, end * 1.335, 0.173, 0.014, 8, 1, 0, 0, PI / 2)
    }
    s.box(0xfffbc3, side * 0.658, 0.84, -2.063, 0.472, 0.171, 0.043)
    s.box(0xd72332, side * 0.668, 0.834, van ? 2.14 : 2.06, 0.486, 0.207, 0.026)
  }
  s.box(0x2574ac, 0, 0.645, van ? 2.14 : 2.06, 0.598, 0.196, 0.066)
  s.add(shadow(0, 0.016, 0, 3.2, 6.1))
  return s.finish()
}

export function otherRider(storm = false) {
  const s = new Shapes()
  for (const i of [-1, 1]) {
    s.cyl(TIRE, 0, 0.261, i * 0.595, 0.266, 0.128, 12, 1, 0, 0, PI / 2)
    s.cyl(CHROME, 0, 0.261, i * 0.595, 0.129, 0.166, 8, 1, 0, 0, PI / 2)
    s.rod(NAVY, [0.19 * i, 1.26, 0.04], [0.34 * i, 1.056, -0.455], 0.094)
    s.rod(NAVY, [0.14 * i, 0.858, 0.126], [0.151 * i, 0.645, -0.224], 0.114)
    s.rod(TIRE, [0.149 * i, 0.65, -0.215], [0.143 * i, 0.282, -0.139], 0.084)
  }
  s.box(TEAL, 0, 0.57, 0.271, 0.451, 0.498, 0.77)
  s.box(0xff5b34, 0, 0.638, 0.665, 0.245, 0.106, 0.043)
  s.box(TEAL, 0, 0.596, -0.504, 0.265, 0.789, 0.276, 0.156)
  s.box(WHITE, 0, 0.919, -0.643, 0.194, 0.126, 0.114)
  s.box(TIRE, 0, 0.224, -0.031, 0.433, 0.105, 1.268)
  s.box(NAVY, 0, 1.069, -0.453, 0.8, 0.088, 0.121)
  s.cyl(TEAL, 0, 1.11, 0.067, 0.224, 0.581, 8)
  s.ball(NAVY, 0, 1.559, -0.059, 0.194, 0.228, 0.219, 1)
  s.ball(YELLOW, 0, 1.646, -0.054, 0.22, 0.197, 0.234, 1)
  s.box(YELLOW, 0, 1.031, 0.683, 0.601, 0.562, 0.589)
  s.box(NAVY, 0, 1.235, 0.683, 0.62, 0.046, 0.61)
  if (storm) {
    for (const k of [-1, 1]) {
      bag(s, k * 0.354, 0.655, -0.453)
      bag(s, k * 0.134, 1.261, 0.675)
      s.rod(WHITE, [k * 0.354, 0.947, -0.453], [k * 0.341, 1.09, -0.426], 0.014)
    }
    bag(s, 0, 0.283, -0.227)
    bag(s, 0, 0.583, -0.227)
  }
  s.add(decal(bolt(), 0, 1.005, 0.984, 0.442, 0.315))
  s.add(shadow(0, 0.018, 0, 1.18, 2.55))
  return s.finish()
}

export function cyclist(tint: number) {
  const s = new Shapes()
  for (const k of [-1, 1]) {
    const z = k * 0.582
    s.ring(TIRE, 0, 0.313, z, 0.284, 0.033)
    s.cyl(CHROME, 0, 0.313, z, 0.055, 0.105, 9, 1, 0, 0, PI / 2)
    s.rod(0xfad138, [0, 0.31, z], [0, 0.34, 0], 0.037)
    s.rod(0xfad138, [0, 0.31, z], [0, 0.785, 0.13], 0.032)
    s.rod(tint, [0.153 * k, 1.31, -0.093], [0.259 * k, 1.071, -0.453], 0.065)
    s.rod(NAVY, [0.114 * k, 0.923, 0.106], [0.153 * k, 0.697, -0.152], 0.106)
    s.rod(NAVY, [0.153 * k, 0.697, -0.152], [0.12 * k, 0.333 + 0.124 * k, 0.019], 0.081)
    s.box(WHITE, k * 0.124, 0.313 + k * 0.124, -0.054, 0.117, 0.073, 0.241)
  }
  s.rod(0xfad138, [0, 0.33, -0.592], [0, 1.1, -0.423], 0.043)
  s.rod(0xfad138, [0, 0.532, -0.483], [0, 0.783, 0.127], 0.04)
  s.box(NAVY, 0, 1.064, -0.427, 0.634, 0.05, 0.061)
  s.box(TIRE, 0, 0.839, 0.124, 0.246, 0.083, 0.304)
  s.cyl(tint, 0, 1.146, 0, 0.212, 0.554, 8, 1, -0.33)
  s.ball(0xe6ac82, 0, 1.543, -0.156, 0.172, 0.216, 0.179, 1)
  s.ball(NAVY, 0, 1.634, -0.131, 0.197, 0.161, 0.204, 1)
  s.add(shadow(0, 0.011, 0, 1.2, 2.46))
  return s.finish()
}

export function truck(tint: number) {
  const s = new Shapes()
  s.box(0x293752, 0, 0.69, 0, 2.19, 0.48, 7.16)
  s.box(tint, 0, 1.64, -2.51, 2.316, 2.32, 2.163)
  s.box(0x395870, 0, 2.031, -2.87, 2.33, 1.043, 1.467)
  s.box(0x283747, 0, 1.083, -3.604, 1.398, 0.643, 0.061)
  s.box(CHROME, 0, 0.601, -3.609, 2.324, 0.211, 0.098)
  s.box(0xf7f5e9, 0, 2.177, 1.138, 2.382, 2.619, 4.94)
  s.box(tint, 0, 1.446, 1.14, 2.412, 0.351, 4.954)
  for (const k of [-1, 1]) {
    for (const z of [-2.552, 1.677, 2.699]) {
      s.cyl(TIRE, k * 1.011, 0.438, z, 0.437, 0.346, 16, 1, 0, 0, PI / 2)
      s.cyl(CHROME, k * 1.2, 0.438, z, 0.214, 0.036, 10, 1, 0, 0, PI / 2)
    }
    s.box(WHITE, k * 0.854, 0.949, -3.602, 0.456, 0.217, 0.047)
    s.box(0xf22d27, k * 0.841, 0.67, 3.598, 0.459, 0.178, 0.066)
    s.box(NAVY, k * 1.231, 2.059, -3.259, 0.261, 0.481, 0.163)
    s.box(CHROME, k * 0.335, 2.121, 3.637, 0.049, 2.48, 0.052)
    s.add(decal(lettering('外卖物流', '#285680', '#f9f7e9'), k * 1.203, 2.48, 1.149, 3.462, 1.059, (k * PI) / 2))
  }
  s.add(shadow(0, 0.011, 0, 4.122, 10))
  return s.finish()
}

export function patrolCar() {
  const model = car(0xf5f8fc)
  const s = new Shapes()
  for (const k of [-1, 1]) {
    s.box(0x1d4b8d, k * 0.943, 0.703, 0, 0.033, 0.47, 4.118)
    s.add(decal(lettering('警 察', '#fff', '#1d4b8d'), k * 0.964, 0.728, 0, 1.14, 0.376, (k * PI) / 2))
    s.box(k === 1 ? 0x286aff : 0xf92621, 0.27 * k, 1.794, 0, 0.548, 0.204, 0.389)
  }
  s.box(0x154c9b, 0, 0.964, -1.782, 1.29, 0.236, 0.49)
  s.box(0x154c9b, 0, 1.014, 1.846, 1.573, 0.146, 0.412)
  s.add(decal(lettering('警 察', '#154c9b', '#f4f6f5'), 0, 1.09, 1.864, 1.06, 0.331, 0, -PI / 2))
  model.add(s.finish())
  return model
}
export function officer() {
  const s = new Shapes()
  person(s, 3, 0x254261)
  s.cyl(0xd7f334, 0, 1.127, 0, 0.243, 0.473, 8)
  s.cyl(NAVY, 0, 1.17, 0, 0.249, 0.129, 8)
  s.cyl(WHITE, 0, 0.968, 0, 0.248, 0.044, 8)
  s.cyl(NAVY, 0, 1.739, 0, 0.221, 0.125, 12)
  s.cyl(0xf7feff, 0, 1.827, 0, 0.244, 0.122, 12)
  s.box(NAVY, 0, 1.698, 0.211, 0.304, 0.047, 0.185)
  s.box(YELLOW, 0, 1.76, 0.226, 0.052, 0.043, 0.017)
  for (const side of [-1, 1]) {
    s.box(WHITE, 0.135 * side, 1.266, 0.184, 0.053, 0.221, 0.073)
    s.box(WHITE, 0.269 * side, 0.84, 0.055, 0.128, 0.166, 0.143)
    s.add(decal(lettering('交 警', 'white', '#183750'), 0, 1.148, 0.244 * side, 0.33, 0.129, side === 1 ? 0 : PI))
  }
  s.add(shadow(0, 0.009, 0, 1.12, 1.2))
  return s.finish()
}
