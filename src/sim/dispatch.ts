import { hourOf, raining } from '../core/clock'
import { clamp, distance, seeded, type Point } from '../core/math'
import { homes, places, shops, type Place } from '../world/city'
import { roadLength } from '../world/navigation'
import type {Access,Character} from './work'

export const MAX_LOAD = 3
export const categories = {
  travel: '街上与交接',
  light: '等红灯',
  shop: '等出餐',
  lift: '等电梯',
  stairs: '楼内步行',
  incident: '摔倒与处理',
  yard:'进出小区',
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
  character:Character
  access:Access
  metres:number
  allowance:number
  contact?: { reply: string; floor: number; meetAt: number }
  times: Record<Activity, number>
  trace: Sample[]
}

export interface Delivery extends Order {
  delivered: number
  amount: number
  late:number
  review:number
  verdict:string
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

export function budgetFor(first:number,second:number,prep:number,floor:number,wet:boolean,load:number){
  const pace=wet?.292:.223
  const travel=Math.max(first*pace,prep)+second*pace
  const traffic=(first+second)*.093
  const handoff=floor>1?123+floor*13:22
  return Math.ceil(travel+traffic+handoff+79+(wet?35:0)+load*128)
}

function nearby(list:Place[],p:Point,n:number){
  return [...list].sort((a,b)=>distance(a.stop,p)-distance(b.stop,p)).slice(0,n)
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
  const ranked = nearby(shops,p,14)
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
  const home = nearby(possible,shop.center,11)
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
  district?: number,
  salt=0
): Order {
  const random = seeded(id * 73849 + Math.floor(now / 3600) * 427+salt)
  const [shop, home] = jobPair(id, position, orders, last, random, district)
  const floor = home.kind === 'street' ? 1 : id === 9 ? 4 : floors[Math.floor(random() * floors.length)]
  const customer = id === 8 ? '陈师傅' : id === 9 ? '小许' : names[Math.floor(random() * names.length)]
  const firstLeg = roadLength(position, shop.center),
    secondLeg = roadLength(shop.center, home.center)
  const h = hourOf(now)
  const peak = (h >= 11 && h < 13.5) || (h >= 17 && h < 20)
  const prep=id===8?0:Math.round(clamp(firstLeg*.135+random()*40+(peak?16:2),8,125))
  const wet = raining(now)
  const budget=budgetFor(firstLeg,secondLeg,prep,floor,wet,orders.length)
  const personality=random(),rules=random()
  const address = floor === 1 ? '门口' : `${floor}0${id === 9 ? 2 : 1 + Math.floor(random() * 4)}`
  return {
    id,
    shop: shop.id,
    home: home.id,
    customer,
    floor,
    address,
    food: shop.food + (id > 9 && id % 4 !== 0 ? sides[id % 3] : ''),
    fee:5+Math.floor(secondLeg/550)+(wet?2:0),
    character:personality<.77?'patient':personality<.97?'urgent':'strict',
    access:floor===1||id===9?'open':rules<.05?'gate':rules<.13?'lobby':'open',
    allowance:budget,metres:Math.round(firstLeg+secondLeg),
    created: now,
    ready:now+prep,
    deadline:now+budget,
    extra: 0,
    times: { travel: 0, light: 0, shop: 0, lift: 0, stairs: 0, incident: 0,yard:0 },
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
  const speed = raining(now) ? .29 : .21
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
        eta += job.floor===1?12:52+job.floor*9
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
