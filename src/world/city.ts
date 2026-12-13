import { distance, type Point } from '../core/math'
import {
  edgeKey,
  heading,
  LANE,
  point,
  river,
  StreetNetwork,
  roadDistance,
  along,
  lateral,
  type Road,
} from './network'
import { isXuhui, xuhui } from './selection'
import { businesses } from './metropolis'
export { WIDTH, DEPTH, LANE } from './network'

const neighbourhoods = [
  {
    name: '西港新街',
    stores: ['港湾鱼粉', '冰室七号', '郑记煲仔饭', '双喜水饺'],
    homes: ['海潮花店', '白帆公馆', '朗月里', '滨水广场', '西港 9 栋', '船厂宿舍'],
    meals: ['酸汤鱼粉', '冻柠茶', '腊味煲仔饭', '白菜猪肉饺'],
  },
  {
    name: '石板老街',
    stores: ['阿禾面馆', '青柠茶铺', '老周砂锅', '早安饭团'],
    homes: ['陈记修车铺', '云庭 2 栋', '蓝岸公寓', '栖梧里', '外卖大厦', '望江 3 栋'],
    meals: ['番茄鸡蛋面', '青柠茉莉茶', '牛腩砂锅', '紫米饭团'],
  },
  {
    name: '仁安街道',
    stores: ['一笼鲜', '百果冰坊', '小碗蒸菜', '春日食堂'],
    homes: ['方圆书屋', '仁安医院', '旭日华庭', '红棉大厦', '东方名苑', '花园公寓'],
    meals: ['鲜肉小笼包', '杨枝甘露', '香芋排骨', '咖喱猪排'],
  },
  {
    name: '南桥学城',
    stores: ['南桥烧鸭', '初夏咖啡', '巷口盖饭', '一朵烘焙'],
    homes: ['博文印社', '南桥 6 舍', '教师公寓', '白杨书院', '博雅 1 舍', '树人楼'],
    meals: ['烧鸭双拼', '燕麦拿铁', '辣子鸡饭', '原味贝果'],
  },
  {
    name: '河岸新村',
    stores: ['千里馄饨', '小溪果园', '河畔小炒', '阿福米线'],
    homes: ['河畔琴行', '水岸 1 栋', '银杏花园', '朝阳小区', '锦绣里', '临江公寓'],
    meals: ['荠菜馄饨', '鲜切果盒', '鱼香肉丝', '菌菇米线'],
  },
  {
    name: '外卖东站',
    stores: ['老站米粉', '满杯豆乳', '飞驰便当', '冬日粥铺'],
    homes: ['东站邮局', '站前酒店', '红星 5 栋', '腾飞商务楼', '北斗公寓', '水杉里'],
    meals: ['牛肉米粉', '红豆豆乳', '照烧鸡腿饭', '鲜虾粥'],
  },
]

/** A stop is on the cycle lane; a door is on the same side of the pavement. */
export interface Place {
  id: number
  district: number
  kind: 'shop' | 'street' | 'tower'
  name: string
  food: string
  center: Point
  door: Point
  stop: Point
  facing: number
  color: number
  street: number
  position: number
  side: number
}

// A non-integer column denotes an east/west street. The last number chooses
// the side of the road. One list per district: four counters, six entrances.
const slots = [
  [
    [2, 1.5, -1],
    [-2.5, 0, 1],
    [0.5, -2, -1],
    [3.5, 3, -1],
    [-1, 0.5, 1],
    [-3.5, -3, 1],
    [2, -3.5, 1],
    [3.5, -1, -1],
    [-2, 2.5, 1],
    [-0.5, 3, -1],
  ],
  [
    [0, 0.4, 1],
    [0, -0.5, -1],
    [0, -1.5, 1],
    [3.5, 1, -1],
    [0, -0.5, 1],
    [0, -2.5, 1],
    [0.5, -3, -1],
    [3, -1.5, 1],
    [-3, -0.5, 1],
    [-3.5, 3, -1],
  ],
  [
    [-3.5, 2, 1],
    [1, -1.5, -1],
    [2.5, 1, 1],
    [-1, 0.5, 1],
    [3, -1.5, -1],
    [-2.5, -3, -1],
    [2, -4.5, 1],
    [-3, -0.5, -1],
    [0.5, 3, -1],
    [3.5, 3, 1],
  ],
  [
    [3, -3.5, -1],
    [0.5, -1, -1],
    [-1.5, 2, 1],
    [2, 0.5, 1],
    [-3, -0.5, 1],
    [-3.5, -3, -1],
    [-2, 3.5, 1],
    [0.5, 3, -1],
    [3.5, 2, -1],
    [2, -1.5, -1],
  ],
  [
    [-3.5, -3, -1],
    [3, -2.5, -1],
    [1.5, 2, 1],
    [-0.5, 0, 1],
    [-2.5, 2, 1],
    [0.5, -4, 1],
    [0, 2.5, 1],
    [3.5, 0, -1],
    [-3.5, -1, 1],
    [-1, -2.5, 1],
  ],
  [
    [-2, 0.5, 1],
    [-3.5, -3, -1],
    [2, 0.5, -1],
    [0.5, -2, 1],
    [0.5, 1, 1],
    [3, 2.5, 1],
    [2, -3.5, -1],
    [-2, 3.5, 1],
    [-3.5, 2, 1],
    [-2.5, -2, -1],
  ],
]
const colors = [0xe84e2d, 0x149874, 0xea8925, 0x3079b7, 0x15709a, 0x287a98, 0x4a6599, 0xb9674a, 0x256d67, 0x5176b0]
const anchors = neighbourhoods.map((_, i) => ({ i: ((i % 3) - 1) * 10, j: i < 3 ? -5 : 6 }))
const doors = new Map<number, number[]>()
const addresses = slots.map((list, area) =>
  list.map(([i, j, side]) => {
    const vertical = Number.isInteger(i)
    const x = anchors[area].i + Math.floor(i),
      z = anchors[area].j + Math.floor(j)
    const t = vertical ? j - Math.floor(j) : i - Math.floor(i)
    const key = edgeKey(x, z, vertical)
    if (!doors.has(key)) doors.set(key, [])
    doors.get(key)!.push(t)
    return { x, z, vertical, t, side }
  })
)
export const network = new StreetNetwork(doors)
const hubs = [
  { name: '田林 · 漕河泾', x: -2280, z: -1340 },
  { name: '徐家汇', x: 619, z: -3687 },
  { name: '衡复风貌区', x: 1158, z: -5294 },
  { name: '上海南站', x: -708, z: 722 },
  { name: '龙华 · 西岸', x: 1880, z: -1127 },
  { name: '长桥 · 华泾', x: 1345, z: 3700 },
]
export const xujiahui = isXuhui
  ? network.roads
      .filter((r) => r.name === '天钥桥路')
      .sort(
        (a, b) =>
          distance(point(a, a.len / 2), { x: 763, z: -3608 }) - distance(point(b, b.len / 2), { x: 763, z: -3608 })
      )[0]
  : undefined
const firstDir = xujiahui && xujiahui.uz > 0 ? -1 : 1
export const START: Point = xujiahui
  ? point(xujiahui, firstDir > 0 ? 23 : xujiahui.len - 23, firstDir * xujiahui.cycle)
  : { x: LANE, z: -354 }
export const START_YAW = xujiahui ? heading(xujiahui, firstDir) : 0
export const districts = neighbourhoods.map((n, i) => {
  if (isXuhui) return { ...n, ...hubs[i], id: i }
  const { x, z } = network.node(anchors[i].i, anchors[i].j)
  return { ...n, x, z, id: i }
})
export const places: Place[] = isXuhui
  ? xuhuiStops()
  : districts.flatMap((area, district) =>
      addresses[district].map(({ x, z, vertical, t, side }, k): Place => {
        const road = network.edge(x, z, vertical)
        const position = road.len * t
        const sign = vertical ? -side : side
        const center = point(road, position)
        const door = point(road, position, sign * (road.half + 4.12))
        return {
          id: district * 10 + k,
          district,
          kind: k < 4 ? 'shop' : k === 4 ? 'street' : 'tower',
          name: k < 4 ? area.stores[k] : area.homes[k - 4],
          food: area.meals[k] ?? '',
          center,
          stop: point(road, position, sign * road.cycle),
          door,
          street: road.id,
          position,
          side: sign,
          facing: Math.atan2(center.x - door.x, center.z - door.z),
          color: colors[k],
        }
      })
    )
const menu = [
  ['弄堂生煎', '鲜肉生煎'],
  ['新鲜出炉', '蝴蝶酥'],
  ['糖水铺', '赤豆小圆子'],
  ['小绍兴', '白切鸡饭'],
  ['阿婆馄饨', '荠菜大馄饨'],
  ['食光便当', '照烧鸡腿饭'],
  ['咖啡社', '燕麦拿铁'],
  ['巷口面馆', '葱油拌面'],
  ['点心局', '蟹壳黄'],
  ['云朵果茶', '桂花乌龙'],
  ['小锅麻辣烫', '自选麻辣烫'],
  ['江畔小炒', '鱼香肉丝饭'],
]
function address(
  id: number,
  r: Road,
  position: number,
  side: number,
  district: number,
  kind: Place['kind'],
  name: string,
  food = ''
): Place {
  const center = point(r, position),
    door = point(r, position, side * (r.half + 4.12))
  // A real gate in the divider for each pickup and drop-off.
  r.rails = r.rails
    .flatMap(
      ([a, b]) =>
        [
          [a, Math.min(b, position - 13)],
          [Math.max(a, position + 13), b],
        ] as [number, number][]
    )
    .filter(([a, b]) => b - a > 4)
  r.crest = 0
  return {
    id,
    district,
    name,
    food,
    kind,
    street: r.id,
    side,
    position,
    center,
    stop: point(r, position, r.cycle * side),
    door,
    facing: Math.atan2(center.x - door.x, center.z - door.z),
    color: colors[id % colors.length],
  }
}
function clearLot(r: Road, t: number, side: number) {
  if (!isXuhui && Math.abs(r.a.j) === 1 && r.a.j === r.b.j && r.a.j * side < 0) return false
  if (t < 21 || r.len - t < 21 || r.kind === 'bridge') return false
  const site = point(r, t, side * (r.half + 10.3))
  return network.nearby(site).every((o) => o === r || roadDistance(o, site) > o.half + 12)
}
function xuhuiStops() {
  const result: Place[] = []
  const used = new Set<number>()
  const first = xujiahui!,
    turn = firstDir > 0 ? first.b : first.a
  const second =
    turn.roads.find((r) => r !== first && r.name === '天钥桥路') ?? turn.roads.find((r) => r !== first)!
  const secondDir = second.a === turn ? 1 : -1
  used.add(first.id)
  used.add(second.id)
  const prefixes = ['田林', '南丹', '衡山', '桂林', '龙华', '长桥']
  for (const hub of districts) {
    const district = hub.id
    const pool = network.roads
      .filter((r) => r.len > 78 && !used.has(r.id) && clearLot(r, r.len * 0.5, 1))
      .sort((a, b) => distance(hub, point(a, a.len / 2)) - distance(hub, point(b, b.len / 2)))
    for (let k = 0; k < 10; k++) {
      const id = district * 10 + k
      const r =
        id === 10
          ? first
          : id === 12 || id === 14
            ? second
            : pool.splice((k * 5 + district * 3) % Math.min(48, pool.length), 1)[0]
      used.add(r.id)
      const sign = id === 10 ? firstDir : id === 14 || id === 12 ? secondDir : 1
      const t = id === 10 ? 65 : id === 14 ? 34 : id === 12 ? r.len - 56 : r.len / 2
      const position = sign === 1 ? t : r.len - t
      const type = k < 4 ? 'shop' : k === 4 ? 'street' : 'tower'
      // Preserve the old save IDs, but do not import the fictional city’s
      // tutorial shop names into Shanghai. New dispatch uses surveyed outlets.
      const name =
        k < 4
          ? `${r.name}取餐点`
          : k === 4
            ? `${r.name}路口`
            : prefixes[district] + ['新村', '公寓', '花园', '里', '苑'][k - 5]
      result.push(address(id, r, position, sign, district, type, name, hub.meals[k] ?? ''))
    }
  }
  return result
}

const meals: [RegExp, string][] = [
  [/哈根达斯|冰淇淋|雪糕|gelato|häagen/i, '双球冰淇淋'],
  [/咖啡|星巴克|coffee|starbucks|costa|luckin|manner|tim hortons/i, '燕麦拿铁'],
  [/一点点|喜茶|奶茶|奈雪|茶百道|茉莉|茶铺|柠|蜜雪|CoCo都可|tea(?!k)/i, '茉莉奶绿'],
  [/蛋糕|烘焙|甜品|面包|红宝石|宜芝多|可颂|莉莲|bakery|bread|cake|paul lafayet/i, '鲜奶蛋糕'],
  [/必胜客|比萨|披萨|pizza/i, '芝士披萨'],
  [/麦当劳|汉堡|肯德基|burger|mcdonald|kfc/i, '鸡腿堡套餐'],
  [/面|麵|一風堂|一风堂|拉面|ramen|noodle/i, '招牌汤面'],
  [/生煎|馄饨|汤包|包子|小笼|点心|茶点|馒头/, '鲜肉点心拼盘'],
  [/寿司|壽司|日料|sushi/i, '寿司拼盘'],
  [/麻辣烫|冒菜|麻辣香锅/, '自选麻辣烫'],
  [/卤|鸭|烤鸡|烧腊|鸡饭/, '烧味双拼饭'],
  [/粥|豆浆|豆漿|豆腐脑/, '早餐双人餐'],
  [/seafood|海鲜|鱼|魚/i, '海鲜套餐'],
]
function extraStops() {
  const add = (r: Road, t: number, side: number, name?: string, home = false, category = 0) => {
    if (
      !clearLot(r, t, side) ||
      places.some((p) => p.street === r.id && side === p.side && Math.abs(p.position - t) < 16)
    )
      return
    const id = places.length
    const district = districtAt(point(r, t)).id
    const [shop, food] = menu[(id + 3 * district) % menu.length]
    const title = home ? r.name.replace(/[路街]$/, '') + ['家园', '小区', '新苑'][id % 3] : name || shop
    const meal = isXuhui
      ? (meals.find(([pattern]) => pattern.test(title))?.[1] ?? (category === 2 ? '招牌特饮' : '招牌套餐'))
      : food
    places.push(address(id, r, t, side, district, home ? 'tower' : 'shop', title, home ? '' : meal))
  }
  if (isXuhui)
    for (const [x, z, raw] of xuhui.shops) {
      const p = { x: +x, z: +z }
      const name = String(raw)
        .replace(/[^\u3400-\u9fff0-9A-Za-z·（）]/g, '')
        .slice(0, 8)
      const r = network.nearest(p)
      if (name && roadDistance(r, p) < 53) add(r, along(r, p), Math.sign(lateral(r, p)) || 1, name)
    }
  for (const [x, z, name, type, id, t, side] of businesses) {
    if (type !== 1 && type !== 2) continue
    const r = network.roads[id]
    if (roadDistance(r, { x, z }) < 95) add(r, t, side, name.slice(0, 16), false, type)
  }
  for (const r of network.roads) {
    if (r.len < 90) continue
    if (r.id % (isXuhui ? 14 : 19) === 2) add(r, r.len * 0.5, -1, undefined, true)
    if (!isXuhui && ((r.kind === 'avenue' && r.id % 5 === 0) || r.id % 31 === 1 || r.id === places[10].street)) {
      for (let t = 26; t < r.len - 21; t += 23) add(r, t, r.id % 2 === 0 ? 1 : -1)
    }
  }
}
extraStops()
export const onRoad = new Map<number, Place[]>()
export const visiblePlaces = places.filter((p) => !isXuhui || p.id >= 60 || p.kind === 'tower')
for (const p of visiblePlaces) onRoad.set(p.street, [...(onRoad.get(p.street) ?? []), p])
export const shops = visiblePlaces.filter((p) => p.kind === 'shop')
export const homes = visiblePlaces.filter((p) => p.kind !== 'shop')

export function districtAt({ x, z }: Point) {
  if (isXuhui) return districts.reduce((best, d) => (distance(d, { x, z }) < distance(best, { x, z }) ? d : best))
  let i = 1
  while (i < river.length - 1 && x > river[i].x) i++
  const a = river[i - 1],
    b = river[i]
  const bank = a.z + ((b.z - a.z) * (x - a.x)) / (b.x - a.x)
  return districts[(x < -565 ? 0 : x > 615 ? 2 : 1) + (z > bank ? 3 : 0)]
}

export function onStreet(x: number, z: number, walking = false) {
  return network.open({ x, z }, walking)
}

export function nearDoor(p: Point, place: Place) {
  return (
    distance(p, place.door) <= 9.55 &&
    distance(p, place.stop) < 8.6 &&
    lateral(network.roads[place.street], p) * place.side > 0
  )
}
