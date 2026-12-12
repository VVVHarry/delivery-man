import { type Point, seeded } from '../core/math'
import { decal, lettering, Shapes } from './shapes'

export const ROAD = 0x686f82
export const PAINT = 0xf9f6e5
export const LAMP = 0x314057
export const CURB = 0xc4c7cf
const LEAVES = [0x39a667, 0x7ac74a, 0x579f47, 0xabdb46, 0x71bd3b, 0x239b78]

export function tree(s: Shapes, x: number, y: number, z: number, h: number, seed: number) {
  const rand = seeded(seed)
  const bark = 0x80563f
  const i = Math.floor(rand() * 3)
  s.cyl(bark, x, y + h * 0.3, z, h * 0.029, h * 0.6, 7, 0.74)
  s.rod(bark, [x, y + h * 0.36, z], [x + h * 0.16, y + h * 0.61, z + h * 0.05], h * 0.018, 0.53, 6)
  s.rod(bark, [x, y + h * 0.41, z], [x - h * 0.19, y + h * 0.69, z - h * 0.02], h * 0.019, 0.53, 6)
  s.ball(LEAVES[2 * i], x, y + h * 0.653, z, 0.321 * h, 0.247 * h, 0.329 * h, 0, 0, rand() * 2)
  s.ball(
    LEAVES[2 * i + 1],
    x - 0.046 * h,
    y + h * 0.834,
    z - h * 0.023,
    0.276 * h,
    0.28 * h,
    0.3 * h,
    0,
    0.2,
    rand() * 2
  )
  s.ball(
    LEAVES[i + 1],
    x + 0.18 * h,
    y + h * 0.77,
    z + 0.067 * h,
    0.214 * h,
    0.224 * h,
    0.249 * h,
    0,
    -0.46,
    rand() * 3
  )
  s.ball(
    LEAVES[(i + 1) * 2 - 1],
    x - 0.242 * h,
    y + h * 0.68,
    z + 0.042 * h,
    0.209 * h,
    0.156 * h,
    0.203 * h,
    0,
    0.133,
    rand() * 4
  )
}

export function bushes(s: Shapes, x: number, y: number, z: number, w: number, seed: number) {
  const rand = seeded(seed)
  for (let i = 0; i < w; i++) {
    const h = rand() * 0.43 + 0.55
    s.ball(
      LEAVES[Math.floor(rand() * 6)],
      x + i - w * 0.5 + 0.5,
      y + 0.35,
      z + 0.07 * rand(),
      0.91,
      h,
      0.66,
      0,
      rand(),
      rand() * 3
    )
  }
}

export function lamp(s: Shapes, x: number, z: number, yaw = 0) {
  s.at(x, 0, z, yaw, () => {
    s.cyl(LAMP, 0, 0.48, 0, 0.155, 0.95)
    s.cyl(LAMP, 0, 3.69, 0, 0.102, 7.32, 8, 0.77)
    for (let i = 0; i < 3; i++) s.cyl(0xffb41c, 0, 0.52 + i * 0.21, 0, 0.161, 0.092)
    s.rod(LAMP, [0, 7.06, 0], [0, 7.85, 1.05], 0.074)
    s.rod(LAMP, [0, 7.85, 1.05], [0, 7.85, 2.37], 0.074)
    s.box(LAMP, 0, 7.84, 2.42, 0.46, 0.134, 1.28)
    s.box(0xffedb4, 0, 7.738, 2.42, 0.393, 0.081, 1.12)
  })
}

export function railing(s: Shapes, length: number, color = 0xdbe1ea) {
  s.box(color, 0, 0.98, 0, length, 0.082, 0.12)
  s.box(color, 0, 0.28, 0, length, 0.063, 0.087)
  for (let i = -length / 2; i <= length / 2; i += 2) {
    s.box(color, i, 0.49, 0, 0.116, 1.06, 0.129)
    for (let j = 1; j < 5; j++) s.box(color, i + j * 0.4, 0.614, 0, 0.044, 0.66, 0.041)
  }
}

export function skyline(s: Shapes, seed: number, width: number, low: number, tall: number) {
  const rand = seeded(seed)
  for (let x = -width / 2; x < width / 2; ) {
    const h = low + (tall - low) * Math.pow(rand(), 1.9)
    const w = 3.8 + rand() * 5.6
    const z = -12 * rand()
    const wall = [0x7ca5c7, 0x689ece, 0x90b6d7, 0xb3cce3, 0x78b5da][Math.floor(rand() * 5)]
    s.box(wall, x, h / 2, z, w, h, w * 0.74)
    if (rand() > 0.4) {
      s.box(0x739ab8, x, h + 0.5, z, w * 0.62, 1.11, w * 0.56)
      s.box(wall, x + 0.7, h + 1.05, z, w * 0.37, 0.45, w * 0.41)
      s.box(0x798597, x, h + 1.85, z, 0.09, 3.6, 0.09)
    }
    if (rand() > 0.46) {
      for (let i = -1; i <= 1; i++)
        s.box(0xb2d7ec, x + i * w * 0.35, h * 0.55, z + w * 0.37, w * 0.089, h * 0.897, 0.12)
    } else {
      for (let i = 2; i < h; i += 1.34) s.box(0x567ca3, x, i, z + w * 0.37, w * 0.87, 0.6, 0.1)
    }
    x += w + 0.22 + rand() * 1.56
  }
}

export function pagodaTower(s: Shapes, x: number, z: number, height: number) {
  const h = height / 50
  for (const k of [-1, 1]) s.rod(0xcedae6, [x + k * 2 * h, 0, z], [x + k * 0.6 * h, 34 * h, z], h * 0.67)
  s.cyl(0xadc3d7, x, h * 22, z, h * 0.61, 43 * h, 12)
  s.cyl(0xc34b3d, x, h * 45, z, h * 0.13, 10 * h, 8)
  for (const y of [24, 34]) {
    const w = (y === 24 ? 3.22 : 1.93) * h
    s.ball(0xfe6948, x, y * h, z, w, w * 0.89, w, 2)
    s.cyl(0x995361, x, y * h, z, w * 1.02, h * 0.99, 18)
    s.cyl(0xfff1db, x, y * h + h * 0.73, z, w * 0.995, h * 0.36, 18)
  }
}

export function bridge(s: Shapes, halfLength: number, halfWidth: number, height: number, color = 0xe45335) {
  for (const end of [-1, 1]) {
    const x = end * halfLength * 0.51
    for (const side of [-1, 1]) {
      const z = side * halfWidth
      s.box(color, x, height / 2 - 2, z, 1.85, height + 4, 1.27)
      s.box(0xffd6b5, x, height - 0.69, z, 1.87, 0.37, 1.29)
      for (const k of [-1, 1]) {
        for (let j = 1; j <= 7; j++) {
          const offset = k * j * halfLength * 0.06
          s.rod(color, [x, height * (1 - 0.025 * (8 - j)), z], [x + offset, 0.38, z], 0.088, 1, 5)
        }
      }
    }
    s.box(color, x, height * 0.83, 0, 1.76, 1.58, halfWidth * 2)
    s.box(color, x, height * 0.56, 0, 1.56, 1.24, halfWidth * 2)
  }
  s.box(color, 0, -0.786, 0, halfLength * 2, 1.42, halfWidth * 2 + 0.4)
}

export function roadSign(s: Shapes, at: Point, angle: number, text: string) {
  s.at(at.x, 0, at.z, angle, () => {
    s.cyl(LAMP, 0, 1.78, 0, 0.067, 3.57)
    s.box(0xecf1fa, 0, 3.32, 0, 2.56, 0.774, 0.124)
    s.add(decal(lettering(text, 'white', '#0970aa'), 0, 3.32, 0.068, 2.469, 0.69))
  })
}
