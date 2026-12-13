import { PI, seeded } from '../core/math'
import { districtAt, type Place } from '../world/city'
import { lotsOn, streetPost, streetTree, vergeTrees } from '../world/land'
import { isXuhui } from '../world/selection'
import { point, height, type Road } from '../world/network'
import { bag, person } from './people'
import { CHROME, decal, lettering, NAVY, Shapes, WHITE } from './shapes'
import { bushes, LAMP, lamp, tree } from './streetscape'
import { facility } from './facilities'

// Most props use only boxes, a handful of shared cylinders and two crown meshes.
const facades = [0xf6dfbe, 0xf4f2e6, 0x96c8d6, 0xe99668, 0xe5c997, 0xf2cdb4, 0xfff2cc, 0xaacace, 0xf2b9a1]
const glass = [0x377293, 0x415b81, 0x518baa, 0x317f93, 0x486085, 0x6396ae]
const banners = [0xc64533, 0x188270, 0x2877a5, 0xca703e, 0x5f82b3, 0xac3455, 0xb88222]
const signs = [
  '早点铺',
  '云海书屋',
  '安平药房',
  '十里香',
  '家常菜',
  '鲜花店',
  '青禾生鲜',
  '丰收粮油',
  '二十四时便利',
  '小林理发',
  '嘉禾超市',
  isXuhui ? '汇金百货' : '外卖百货',
  '春山茶叶',
  '街角咖啡',
]
const pick = <V>(items: V[], random: () => number) => items[Math.floor(random() * items.length)]
const css = (c: number) => '#' + c.toString(16).padStart(6, '0')

function parkedBikes(s: Shapes, count: number) {
  for (let i = 0; i < count; i++)
    s.at(i * 0.61, 0, 0, -0.57, () => {
      const c = [0x1c9fd7, 0xffc515, 0x41c291][i % 3]
      for (const k of [-1, 1]) {
        s.cyl(0x2a3642, 0, 0.327, k * 0.567, 0.315, 0.071, 12, 1, 0, 0, PI / 2)
        s.cyl(0x819ba3, 0, 0.327, k * 0.567, 0.234, 0.081, 12, 1, 0, 0, PI / 2)
        s.rod(c, [0, 0.316, k * 0.567], [0, 0.74, 0.1], 0.034)
        s.rod(c, [0, 0.316, k * 0.567], [0, 0.34, 0], 0.031)
      }
      s.rod(c, [0, 0.313, -0.57], [0, 1.06, -0.43], 0.039)
      s.rod(c, [0, 0.767, 0.125], [0, 0.347, 0], 0.044)
      s.box(0x263344, 0, 0.789, 0.133, 0.203, 0.067, 0.266)
      s.box(0x263344, 0, 1.054, -0.421, 0.517, 0.05, 0.057)
      s.box(c, 0, 0.852, -0.636, 0.342, 0.183, 0.279)
    })
}

function busStop(s: Shapes, name: string) {
  s.box(0x2d5564, 0, 2.898, 1.14, 7.93, 0.181, 2.21, -0.055)
  s.box(0x168d85, 0, 2.807, 2.232, 7.932, 0.286, 0.172)
  for (const k of [-1, 1]) {
    s.box(0x304158, 3.34 * k, 1.53, 0.362, 0.175, 3.06, 0.23)
    s.box(0x365269, 1.58 * k, 0.314, 0.906, 0.161, 0.63, 0.145)
    s.box(0x6196a6, 1.673 * k, 1.542, 0.381, 3.152, 1.882, 0.123)
  }
  s.box(0xb57344, 0, 0.609, 0.936, 5.81, 0.131, 0.582)
  s.add(
    decal(
      lettering((isXuhui ? '上海公交   ' : '外卖市公交   ') + name + '站', 'white', '#116d6d'),
      0,
      2.459,
      0.586,
      5.677,
      0.61
    )
  )
  s.add(decal(lettering(isXuhui ? '候车区' : '23 路', '#186552', '#fff6d8'), 2.13, 1.562, 0.493, 1.328, 0.717))
  s.cyl(0x385563, 4.71, 1.42, 1.751, 0.06, 2.84)
  s.cyl(0x0b8968, 4.71, 2.66, 1.82, 0.421, 0.109, 16, 1, PI / 2)
  s.add(decal(lettering('公交', 'white', '#0b8968', 180, 111), 4.71, 2.67, 1.897, 0.557, 0.337))
  s.box(0xf7faf8, 4.71, 1.54, 1.82, 0.681, 1.226, 0.132)
  for (let j = 0; j < 5; j++) s.box(0x347383, 4.71, 1.97 - j * 0.211, 1.902, 0.55, 0.08, 0.028)
  for (let j = 0; j < 3; j++) s.box(0xe1f4f7, -1.65, 1.182 + j * 0.271, 0.474, 2.444, 0.087, 0.025)
  s.at(-1.52, 0.04, 1.47, 0.06, () => person(s, 2))
}

/** Local facade points +Z, building body goes behind it. */
function frontage(s: Shapes, name: string, color: number, place?: Place) {
  const store = place?.kind === 'shop'
  const residential = place?.kind === 'tower'
  const w = store ? 11.39 : 10.27
  s.box(0x2d415b, 0, 1.995, -0.12, w, 3.99, 0.28)
  for (const k of [-1, 1]) {
    s.box(0x638294, k * 3.27, 1.624, 0.042, 3.358, 2.49, 0.076)
    s.box(0x2a4a64, k * 3.27, 1.261, 0.089, 3.384, 1.241, 0.048)
    s.box(0xd1d8d1, k * 3.14, 1.641, 0.14, 0.089, 2.63, 0.085)
    s.box(WHITE, k * 4.9, 1.843, 0.09, 0.24, 3.681, 0.362)
    s.box(color, k * 3.13, 0.315, 0.182, 3.89, 0.6, 0.161)
    if (!store) {
      s.box(0x20314c, k * 0.652, 1.46, 0.068, 1.28, 2.884, 0.095)
      s.box(0x517588, k * 0.655, 1.771, 0.127, 1.123, 1.987, 0.058)
      s.box(CHROME, k * 0.165, 1.418, 0.197, 0.05, 0.56, 0.063)
    }
  }
  s.box(color, 0, 3.747, 0.271, w, 1.231, 0.668)
  s.box(WHITE, 0, 4.406, 0.291, w + 0.181, 0.122, 0.79)
  s.add(decal(lettering(name, '#fffdf0', css(color)), 0, 3.786, 0.617, Math.min(7.71, name.length * 1.182), 1.13))
  if (residential) {
    s.box(color, 0, 2.924, 0.842, 7.12, 0.258, 2.33)
    s.box(0x384451, -2.36, 1.28, 1.64, 1.58, 2.49, 1.05)
    s.box(0x689499, -2.36, 1.64, 2.209, 1.39, 1.11, 0.08)
    s.add(decal(lettering('门 卫', '#fff', '#185d74'), -2.36, 0.722, 2.23, 1.29, 0.478))
    s.at(-1.19, 0.147, 2.1, 0, () => person(s, 3, 0x324669))
    s.box(0xe36839, 2.57, 0.697, 2.214, 0.427, 1.18, 0.549)
    for (const k of [-1, 1]) s.box(0xffdeab, k * 3.33, 1.552, 1.782, 0.3, 3.1, 0.296)
    s.add(decal(lettering('入口', '#fff', '#226080'), 2.122, 1.8, 0.151, 1.11, 0.53))
  } else {
    for (let i = 0; i < 13; i++) {
      const x = ((i - 6) * w) / 13
      const cloth = i % 2 === 0 ? color : 0xffe8bf
      s.box(cloth, x, 3.039, 0.885, w / 13, 0.109, 1.613, 0.215)
      s.box(cloth, x, 2.757, 1.665, w / 13, 0.216, 0.071)
    }
  }
  if (store) {
    s.box(0xffd595, 0, 1.641, 0.047, 2.74, 2.73, 0.076)
    s.box(0xa5522d, 0, 0.535, 0.472, 3.63, 1.03, 0.82)
    s.box(0xe3b176, 0, 1.031, 0.489, 3.84, 0.126, 0.94)
    s.add(decal(lettering('取 餐 口', '#301d22', '#ffd130'), 0, 0.61, 0.891, 2.16, 0.609))
    bag(s, -0.47, 1.098, 0.674)
    bag(s, -0.935, 1.098, 0.603)
    s.at(0.582, 0.044, 0.344, 0, () => person(s, 4, 0xe9743b))
    for (const k of [-1, 1]) {
      s.cyl(0xf44227, k * 2.02, 2.231, 1.345, 0.281, 0.584, 12)
      for (const y of [1.918, 2.537]) s.cyl(0xffcb50, k * 2.02, y, 1.345, 0.169, 0.089)
      s.cyl(0xfd9724, k * 2.02, 1.803, 1.345, 0.033, 0.26)
    }
  }
  if (place) {
    if (place.name === '仁安医院') {
      s.box(0x198698, 0, 6.29, 0.139, 3.07, 3.06, 0.28)
      s.box(WHITE, 0, 6.29, 0.31, 2.225, 0.767, 0.088)
      s.box(WHITE, 0, 6.29, 0.31, 0.767, 2.225, 0.088)
    }
    if (!isXuhui && place.kind === 'tower' && place.district === 3) {
      for (const k of [-1, 1]) s.box(0xad4f39, k * 6.35, 3.81, 0.08, 1.12, 7.63, 1.21)
      s.box(0x773e34, 0, 7.82, 0.298, 14.9, 0.566, 1.734)
      s.add(decal(lettering('南  桥  大  学', '#ffde93', '#753c31'), 0, 5.821, 0.276, 6.7, 1.35))
    }
    const label = store ? '取餐' : residential ? '入口' : place.id === 14 ? '修车' : '门店'
    s.box(NAVY, -4.61, 5.335, 1.309, 0.23, 1.53, 2.33)
    const material = lettering(label, 'white', css(color), 280, 192)
    for (const k of [-1, 1]) s.add(decal(material, -4.61 + k * 0.119, 5.345, 1.317, 2.138, 1.326, (k * PI) / 2))
    s.box(0x874535, 4.61, 0.508, 0.76, 0.898, 1, 0.597)
    s.ball(0x58ae4f, 4.59, 1.271, 0.78, 0.641, 0.643, 0.477, 1)
    if (place.kind === 'street') s.at(0.66, 0.145, 1.091, 0, () => person(s, 0, 0x295387))
    if (place.id === 14) {
      s.at(-3.798, 0.145, 1.11, 0, () => parkedBikes(s, 2))
      for (let i = 0; i < 4; i++) s.cyl(0x202b39, 2.65, 0.226 + i * 0.182, 0.851, 0.475, 0.172, 16)
      s.box(0xdf4727, 2.694, 1.076, 0.827, 0.735, 0.343, 0.443)
      s.box(0x2c3943, 2.694, 1.086, 1.052, 0.721, 0.039, 0.027)
      s.box(CHROME, 2.69, 1.15, 1.061, 0.125, 0.079, 0.041)
    }
    if (place.kind === 'shop') {
      s.box(0x4b3129, -3.446, 0.844, 0.884, 0.947, 1.453, 0.116, -0.18)
      s.box(0x25453e, -3.446, 0.874, 0.966, 0.833, 1.277, 0.08, -0.18)
      s.add(decal(lettering('今日推荐', '#fff5d1', 'transparent'), -3.446, 1.264, 0.98, 0.744, 0.262, 0, -0.18))
      for (let i = 0; i < 4; i++)
        s.box(WHITE, -3.446, 0.563 + i * 0.152, 1.078 - 0.028 * i, 0.614 - i * 0.046, 0.042, 0.02)
    }
  }
}

// Landmarks visible when riding parallel to the awnings.
function streetDetail(s: Shapes, road: Road) {
  const { i, j } = road.a
  const district = districtAt(point(road, road.len / 2))
  if (district.id === 1 && road.vertical && road.kind === 'street' && i % 2 === 0 && (j + 5) % 3 === 0) {
    const z = road.len * 0.32
    for (const k of [-1, 1]) s.cyl(LAMP, k * 8.37, 3.381, z, 0.062, 6.8, 8)
    const height = (n: number) => 5.78 + 0.031 * n * n
    for (let n = -5; n < 5; n++) {
      s.rod(0x4e3631, [n * 1.674, height(n), z], [(n + 1) * 1.674, height(n + 1), z], 0.024, 1, 5)
      if (n === -5) continue
      const x = n * 1.674,
        y = height(n)
      s.cyl(0xbe3c20, x, y - 0.132, z, 0.022, 0.295)
      s.ball(0xfc4825, x, y - 0.498, z, 0.289, 0.34, 0.289, 1)
      s.cyl(0xffc52c, x, y - 0.193, z, 0.147, 0.073)
      s.cyl(0xffc52c, x, y - 0.807, z, 0.147, 0.072)
      s.cyl(0xf69021, x, y - 0.916, z, 0.059, 0.218, 6, 1.1)
    }
  }
  if (district.id === 3 && road.kind === 'street' && road.len > 86) {
    for (const side of [-1, 1]) {
      const x = side * 8.32
      s.cyl(0x627281, x, 2.65, 36, 0.06, 5.32, 8)
      s.box(0xa94b39, x, 4.11, 36.53, 0.095, 2.24, 1.083)
      s.box(0xf8d880, x, 3.17, 36.54, 0.102, 0.105, 1.1)
      s.add(
        decal(
          lettering('南桥', '#ffeaba', '#ab4838'),
          x - side * 0.063,
          4.21,
          36.54,
          1.09,
          0.509,
          (-side * PI) / 2
        )
      )
    }
  }
  if (district.id === 5 && road.vertical && j === 5 && road.kind === 'street') {
    for (const k of [-1, 1]) {
      s.box(0xc1c9c7, k * 8.71, 3.41, 29.49, 1.18, 6.876, 2.42)
      s.box(0x5d7d8b, k * 8.71, 6.43, 29.49, 2.51, 0.61, 5.229)
    }
    s.box(0xa5acb4, 0, 7.28, 29.49, 24, 1.25, 5.64)
    s.box(0x3a82ae, 0, 7.59, 29.49, 24, 0.25, 5.78)
    s.add(decal(lettering('外卖东站  →', 'white', '#146da4'), 0, 7.28, 32.397, 5.13, 1.01))
  }
}

function building(
  s: Shapes,
  windows: Shapes,
  rand: () => number,
  w: number,
  d: number,
  floors: number,
  detailed: boolean,
  groundFloor = false,
  place?: Place,
  area = 1
) {
  const h = 4.61 + floors * 3.18
  const c =
      area === 0
        ? pick([0xafcbde, 0xbbd0d0, 0xf1e5d8], rand)
        : area === 3
          ? pick([0xe5a279, 0xbb6957, 0xc97e62], rand)
          : pick(facades, rand),
    glassTint = pick(glass, rand)
  const style = rand()
  const banner = pick(banners, rand)
  const name = pick(signs, rand)
  s.box(c, 0, h / 2, -d / 2 - 0.16, w, h, d)
  s.box(0xf5ece1, 0, h + 0.131, -d / 2 - 0.16, w + 0.48, 0.261, d + 0.441)
  if (area === 1 && floors <= 3) {
    for (const k of [-1, 1])
      s.box(0x485365, 0, h + 1.12, -d / 2 + k * d * 0.26, w + 0.66, 0.34, d * 0.59, k * 0.269)
    s.box(0x733827, 0, h + 2.12, -d / 2, w + 0.81, 0.41, 0.45)
    if (detailed)
      for (const k of [-1, 1]) {
        s.box(0xa4513d, k * (w / 2 - 0.45), h / 2, 0.1, 0.69, h, 0.59)
        for (let y = 1; y < h; y += 0.66) s.box(0xd69a72, k * (w / 2 - 0.45), y, 0.41, 0.71, 0.049, 0.02)
      }
  }
  if (style > 0.36) s.box(0x8c9db0, 0.98, h + 1, -d / 2, w * 0.428, 1.855, d * 0.544)
  for (let f = 0; f < floors; f++) {
    const y = 6.31 + 3.18 * f
    if (f % 2 && style > 0.3) s.box(0xe5eaeb, 0, y - 1.5, -d / 2, w + 0.24, 0.181, d + 0.531)
    s.box(glassTint, 0, y, -0.081, w - 0.962, 1.82, 0.194)
    for (const k of [-1, 1]) {
      s.box(glassTint, (k * w) / 2, y, -d / 2 - 0.15, 0.148, 1.82, d - 1.71)
      if (detailed) for (let j = 1; j <= 3; j++) s.box(c, (k * w) / 2, y, (-d / 4) * j, 0.19, 1.84, 0.514)
    }
    if (!detailed) continue
    for (let n = -2; n <= 2; n++) {
      s.box(style > 0.5 ? c : 0xe9f2ed, (n * w) / 5, y, 0.039, 0.58, 2.194, 0.142)
    }
    if (f < 6 && style > 0.29) {
      s.box(c, 0, y - 0.97, 0.133, w - 0.694, 0.138, 0.416)
      s.box(0xece8d7, -w * 0.282, y - 1.21, 0.386, 1.19, 0.566, 0.459)
      s.box(0x738594, -w * 0.282, y - 1.201, 0.633, 0.82, 0.357, 0.063)
      if (area === 1 && f === 0) {
        s.rod(LAMP, [0.95, y - 0.04, 0.89], [4.634, y - 0.04, 0.89], 0.031)
        for (let i = 0; i < 3; i++)
          s.box([0xf0ba78, 0x53728c, 0xe8eae3][i], 1.345 + i * 1.16, y - 0.55, 0.921, 0.816, 1.09, 0.039)
      }
    }
    for (let n = -2; n < 2; n++)
      if ((n + f * 3 + floors) % 5 < 2) {
        windows.box(0xffdc8d, ((n + 0.5) * w) / 5, y, 0.025, w / 5 - 0.652, 1.671, 0.032)
      }
  }
  if (groundFloor || place) {
    s.box(0xe2d6c7, 0, 2.134, -0.136, w + 0.039, 4.239, 0.156)
    if (detailed || place) frontage(s, place?.name ?? name, place?.color ?? banner, place)
  } else {
    s.box(glassTint, 0, 2.155, -d / 2 - 0.095, w + 0.071, 2.919, d + 0.422)
    s.box(c, 0, 3.876, -d / 2, w + 0.232, 0.59, d + 0.811)
    if (detailed)
      for (let k = -2; k <= 2; k++) {
        s.box(c, k * w * 0.2, 2.1, 0.202, 0.464, 3.462, 0.438)
        for (const side of [-1, 1]) s.box(c, side * w * 0.5, 2.1, k * d * 0.194 - d / 2, 0.38, 3.462, 0.424)
      }
  }
}

export function facadesOn(road: Road, s: Shapes, lit: Shapes, detail: boolean) {
  for (const lot of lotsOn(road)) {
    const { x, z, width, depth, yaw, t, seed, venue, floors, park } = lot
    const rand = seeded(seed),
      y = height(road, t)
    const area = districtAt(lot).id
    s.at(x, y, z, yaw, () => {
      if (park) {
        s.box(0x79b764, 0, 0, -8, width, 0.32, 16)
        for (let i = -1; i <= 1; i++) tree(s, i * 6, 0.05, -6 - rand() * 6, 7 + rand() * 6, seed + i)
        if (detail) {
          bushes(s, 0, 0.1, -0.75, 13, seed)
          s.box(0x965137, -0.5, 0.91, 0.5, 4.66, 0.38, 0.62)
        }
      } else if (lot.facility) {
        facility(s, lot, busStop)
      } else if (isXuhui) {
        const sign = lot.signs.find((b) => b[2] !== venue?.name) ?? lot.signs[0]
        const wall = [0xebdbc3, 0xc4c7c8, 0x887770, 0xc9946a, 0x859399][seed % 5]
        const palette = [
          0x33485b, 0xbc3d28, 0x306c5b, 0x078388, 0x375376, 0x149a82, 0x505980, 0x9b2535, 0x285a85, 0x965738,
          0x332937, 0x2e3034, 0x976e77,
        ]
        const color = venue?.color ?? palette[sign?.[3] ?? 0]
        const h = lot.signs.length > 1 ? 7.25 : 5.531
        s.box(wall, 0, h / 2 - 0.12, -depth / 2 - 0.22, width, h + 0.32, depth)
        s.box(0x45586a, 0, h + 0.035, -depth / 2 - 0.16, width, 0.19, depth + 0.12)
        if (detail || venue) frontage(s, venue?.name ?? sign?.[2].slice(0, 18) ?? '便利店', color, venue)
        if (h > 6) {
          s.box(0x4a606b, 0, 5.83, -0.14, width - 0.33, 2.21, 0.11)
          const panels = lot.signs.filter((b) => b[2] !== venue?.name).slice(0, 3)
          panels.forEach((info, i) => {
            const w = 10.66 / panels.length
            const name = info[2].slice(0, 14)
            if (detail)
              s.add(
                decal(
                  lettering(name, 'white', css(palette[info[3]] ?? 0x164163), 384, 96),
                  -5.33 + w * (i + 0.5),
                  5.75,
                  -0.045,
                  w - 0.13,
                  1.05
                )
              )
          })
        }
      } else {
        if (y > 0) s.box(0xb3a391, 0, -1, -depth / 2, width, 2, depth)
        lit.at(x, y, z, yaw, () => building(s, lit, rand, width, depth, floors, detail, lot.frontage, venue, area))
      }
      if (!detail) return
      const tx = width * 0.435
      if (streetTree(lot)) {
        s.box(0x8a8777, tx, 0.252, 3.12, 1.82, 0.32, 1.51)
        tree(s, tx, 0.34, 3.12, area === 1 ? 7.7 + rand() * 2.6 : 4.4 + rand() * 3, seed)
      }
      if (streetPost(lot)) {
        if (seed % 3 === 0) {
          lamp(s, -7.42, 3.1)
          lit.at(x, y, z, yaw, () => lit.box(0xffeb96, -7.42, 7.69, 5.52, 0.45, 0.053, 1.11))
        } else {
          s.box(LAMP, -7.42, 0.65, 3.1, 0.68, 1.11, 0.69)
          s.box(0x40a764, -7.42, 1.13, 3.1, 0.72, 0.144, 0.73)
        }
      }
      if (area === 0 && !venue && !lot.facility)
        for (let n = 0; n < 3; n++) s.box(n % 2 ? 0xca7030 : 0x9b5422, -4 + n, 0.51, 0.76, 0.95, 0.91, 1.33)
      if (area === 4 && !venue && !lot.facility) bushes(s, -1, 0.29, 0.7, 8, seed)
      if (!venue && !park && area !== 0 && seed % 8 === 2) s.at(-4.9, 0.14, 1.41, 0, () => parkedBikes(s, 4))
    })
  }
  if (
    !isXuhui &&
    detail &&
    !road.crest &&
    road.len > 88 &&
    ((road.a.i === 0 && road.a.j === -5 && road.vertical) || (road.kind === 'avenue' && road.id % 7 === 2))
  ) {
    const stop = point(road, road.len * 0.69, road.half + 3.62)
    s.at(stop.x, height(road, road.len * 0.69), stop.z, Math.atan2(road.uz, -road.ux), () => busStop(s, road.name))
  }
  if (detail && !road.crest && !isXuhui)
    s.at(road.a.x, 0, road.a.z, Math.atan2(road.ux, road.uz), () => streetDetail(s, road))
  if (detail && isXuhui) {
    for (const { x, z, t } of vergeTrees(road))
      tree(s, x, height(road, t) + 0.09, z, road.kind === 'avenue' ? 8.5 : 6.8, Math.floor(t * 91) + road.id)
  }
}
