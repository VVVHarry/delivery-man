import { distance, type Point } from '../core/math'
import { edgeKey, LANE, point, river, StreetNetwork } from './network'
export { WIDTH, DEPTH, LANE } from './network'
export const START: Point = { x: LANE, z: -354 }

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
    homes: ['陈记修车铺', '云庭 2 栋', '蓝岸公寓', '栖梧里', '榆川大厦', '望江 3 栋'],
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
    name: '榆川东站',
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
export const districts = neighbourhoods.map((n, i) => {
  const { x, z } = network.node(anchors[i].i, anchors[i].j)
  return { ...n, x, z, id: i }
})
export const places: Place[] = districts.flatMap((area, district) =>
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
export const shops = places.filter((p) => p.kind === 'shop')
export const homes = places.filter((p) => p.kind !== 'shop')

export function districtAt({ x, z }: Point) {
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
  return distance(p, place.door) <= 9.55 && distance(p, place.stop) < 8.6
}
