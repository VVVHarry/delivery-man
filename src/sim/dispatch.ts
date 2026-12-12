import { hourOf, raining } from '../core/clock'
import { clamp, distance, seeded, type Point } from '../core/math'
import { homes, places, shops, type Place } from '../world/city'
import { roadLength } from '../world/navigation'

export const MAX_LOAD = 3
export const categories = {
  travel: '街上与交接',
  light: '等红灯',
  shop: '等出餐',
  lift: '等电梯',
  stairs: '楼内步行',
  incident: '摔倒与处理',
}
export type Activity = keyof typeof categories
export interface Sample extends Point {
  at: number
  action: Activity
  floor: number
}
export interface Order {
  id: number
  shop: number
  home: number
  food: string
  customer: string
  address: string
  floor: number
  fee: number
  created: number
  ready: number
  deadline: number
  picked?: number
  extra: number
  contact?: { reply: string; floor: number; meetAt: number }
  times: Record<Activity, number>
  trace: Sample[]
}

export interface Delivery extends Order {
  delivered: number
  amount: number
}

export const targetOf = (order: Order) => places[order.picked === undefined ? order.shop : order.home]
export const contactFloor = (order: Order) => order.contact?.floor ?? order.floor
export const orderName = (order: Order) => `#${String(order.id).padStart(2, '0')}`
export const locationOf = (order: Order) => {
  const home = places[order.home].name
  if (order.picked === undefined) return places[order.shop].name
  if (contactFloor(order) !== order.floor) return `${home} · ${contactFloor(order)} 楼`
  return `${home} ${order.address}`
}

const names = [
  '林女士',
  '邹先生',
  '阿青',
  '薛同学',
  '赵老师',
  '小周',
  '钱先生',
  '莫女士',
  '李叔',
  '小秋',
  '黎先生',
  '徐女士',
]
const sides = [' + 冰豆浆', '（双份）', ' + 鲜果杯']
const floors = [2, 3, 4, 6]
const shopLines = [
  '这边封好袋了，路上慢点。',
  '你要的那份在左边，袋口夹了小票。',
  '刚出锅，还烫着呢。小心拿啊。',
  '谢谢你等这么久。汤是分开的。',
]
export function shopLine(job: Order) {
  if (job.id === 8) return '何姨：小周，陈师傅还在修车呢，给他趁热送去。'
  return `${places[job.shop].name}：${shopLines[job.id % shopLines.length]}`
}

export function reply(order: Order, now: number) {
  const floor = order.floor
  if (floor === 1) return { reply: '我在店门口等你，不着急。', floor, meetAt: now }
  if (order.id === 9 || order.id % 3 !== 0) {
    const meeting = Math.ceil(floor / 2)
    return {
      reply: `我也往下走。咱们在 ${meeting} 楼楼梯口碰头吧。`,
      floor: meeting,
      meetAt: now + (floor - meeting) * 39,
    }
  }
  return { reply: '我走不开，麻烦送到门口，谢谢你。', floor, meetAt: now }
}

/** Estimate the cost of inserting a pickup before a rider's next stop. */
function detour(p: Point, via: Place, next?: Place) {
  return roadLength(p, via.center) + (next ? roadLength(via.center, next.center) - roadLength(p, next.center) : 0)
}

// After a run of local deliveries, take a longer job towards a different district.
// Only do this with an empty box. A multi-order chain must not pin the player
// forever to one side of the river.
export function nextDistrict(history: Delivery[]) {
  if (history.length < 4) return
  const area = places[history[0].home].district
  const sameArea = history.slice(0, 4).every((o) => places[o.home].district === area)
  if (sameArea) return [3, 0, 1, 4, 5, 2][area]
  const sameBank = history.slice(0, 6).every((o) => places[o.home].district < 3 === area < 3)
  if (history.length >= 6 && sameBank) return (area + 3) % 6
}

function jobPair(
  id: number,
  p: Point,
  orders: Order[],
  last: Delivery | undefined,
  random: () => number,
  district?: number
) {
  // The first three orders share a neighbourhood so the player learns it by sight.
  if (id === 8) return [places[10], places[14]]
  if (id === 9) return [places[12], places[15]]
  if (id === 10 && orders.some((o) => o.id === 9)) return [places[12], places[16]]
  const next = orders.length ? targetOf(orders[0]) : undefined
  const ranked = shops
    .map((shop) => {
      const revisit = shop.id === last?.shop ? 220 : 0
      const backtrack = orders.some((o) => o.shop === shop.id && o.picked !== undefined) ? 180 : 0
      const metres = distance(p, shop.stop)
      return { shop, cost: detour(p, shop, next) + revisit + backtrack + metres * 0.35 + random() * 148 }
    })
    .sort((a, b) => a.cost - b.cost)
  const shop = ranked[0].shop
  const possible = homes.filter(
    (home) =>
      (district === undefined || home.district === district) &&
      !orders.some((o) => o.home === home.id) &&
      home.id !== last?.home
  )
  const home = possible
    .map((home) => {
      const metres = roadLength(shop.center, home.center)
      const nearNext = next ? roadLength(home.center, places[orders[0].home].center) * 0.8 : 0
      return { home, cost: metres + nearNext + random() * (district === undefined ? 385 : 156) }
    })
    .sort((a, b) => a.cost - b.cost)[0].home
  return [shop, home]
}

/** Times are game seconds, not wall time. Rates and bonuses are fictional. */
export function dispatch(
  id: number,
  now: number,
  position: Point,
  orders: Order[],
  last?: Delivery,
  district?: number
): Order {
  const random = seeded(id * 73849 + Math.floor(now / 3600) * 427)
  const [shop, home] = jobPair(id, position, orders, last, random, district)
  const floor = home.kind === 'street' ? 1 : id === 9 ? 4 : floors[Math.floor(random() * floors.length)]
  const customer = id === 8 ? '陈师傅' : id === 9 ? '小许' : names[Math.floor(random() * names.length)]
  const firstLeg = roadLength(position, shop.center),
    secondLeg = roadLength(shop.center, home.center)
  const h = hourOf(now)
  const peak = (h >= 11 && h < 13.5) || (h >= 17 && h < 20)
  const prep = Math.round(clamp(firstLeg * 1.1 + (random() - 0.54) * 274 + (peak ? 93 : 0), 0, 600))
  const wet = raining(now)
  const routeTime = (firstLeg + secondLeg) * 1.92
  const buffer = (peak ? 240 : 333) + floor * 49 + (orders.length ? 130 : 0) + (wet ? 190 : 0)
  const budget = Math.max(720, Math.ceil((Math.max(routeTime, prep + secondLeg * 1.67) + buffer) / 60) * 60)
  const address = floor === 1 ? '门口' : `${floor}0${id === 9 ? 2 : 1 + Math.floor(random() * 4)}`
  return {
    id,
    shop: shop.id,
    home: home.id,
    customer,
    floor,
    address,
    food: shop.food + (id > 9 && id % 4 !== 0 ? sides[id % 3] : ''),
    fee: 6 + Math.floor(secondLeg / 300) + (wet ? 2 : 0),
    created: now,
    ready: now + (id === 8 ? 0 : id === 9 ? 228 : prep),
    deadline: now + (id === 8 ? 1800 : id === 9 ? 1110 : id === 10 && orders.length ? 1370 : budget),
    extra: 0,
    times: { travel: 0, light: 0, shop: 0, lift: 0, stairs: 0, incident: 0 },
    trace: [],
  }
}

/** Simulate inserting an extra pickup/drop pair in all legal positions. These
 * estimates allow normal travel and entry time, not the actual queue on arrival. */
export function canCombine(p: Point, now: number, orders: Order[], candidate: Order) {
  const existing = orders.flatMap((job) => [
    ...(job.picked === undefined ? [{ job, pickup: true }] : []),
    { job, pickup: false },
  ])
  const speed = raining(now) ? 1.72 : 1.42
  for (let a = 0; a <= existing.length; a++)
    for (let b = a + 1; b <= existing.length + 1; b++) {
      const stops = existing.slice()
      stops.splice(a, 0, { job: candidate, pickup: true })
      stops.splice(b, 0, { job: candidate, pickup: false })
      let pos = p,
        eta = now
      const fits = stops.every(({ job, pickup }) => {
        const end = places[pickup ? job.shop : job.home].center
        eta += roadLength(pos, end) * speed + 6
        pos = end
        if (pickup) {
          eta = Math.max(job.ready, eta)
          return true
        }
        eta += job.floor * 26
        return eta + 15 < job.deadline
      })
      if (fits) return true
    }
  return false
}

export function record(order: Order, p: Point, now: number, action: Activity, floor = 0, force = false) {
  const last = order.trace.at(-1)
  const sample = { x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10, at: now, action, floor }
  if (last && !force && last.action === action && last.floor === floor && distance(last, p) < 7) return
  // Retain the start, finish and a bounded polyline even on a very long shift.
  if (order.trace.length >= 240) order.trace = order.trace.filter((_, i) => i % 2 === 0)
  order.trace.push(sample)
}
