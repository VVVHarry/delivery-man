import { hourOf, raining } from '../core/clock'
import { clamp, distance, seeded, type Point } from '../core/math'
import type { Pose } from '../ride/controller'
import { homes, places, shops, type Place } from '../world/city'
import { roadLength } from '../world/navigation'
import { blockAt, chooseBlock, estate, floorName, roomName } from './estate'
import type { Access, Character } from './work'

export const categories = {
  travel: '街上与交接',
  light: '等红灯',
  shop: '等出餐',
  lift: '等电梯',
  stairs: '楼内步行',
  incident: '事故处理',
  yard: '进出小区',
}
export type Activity = keyof typeof categories
export interface Sample extends Point {
  at: number
  action: Activity
  floor: number
}
export interface Order {
  id: number
  batch: number
  part: number
  price: number
  spill?: number
  explained?: boolean
  remedy?: 'cancel' | 'repay' | 'continue'
  callResult?: string
  callsMade?: number
  rang?: boolean
  shop: number
  home: number
  food: string
  customer: string
  address: string
  building: number
  floor: number
  fee: number
  created: number
  ready: number
  deadline: number
  picked?: number
  extra: number
  character: Character
  access: Access
  handoff: 'photo' | 'door' | 'meet' | 'bell'
  dropRank: number
  metres: number
  allowance: number
  assisted?: boolean
  shortcut?: 'closure' | 'oneway'
  trick?: 'circle' | 'inspect' | 'hide'
  trickEnd?: number
  placed?: number
  photo?: string
  contact?: { reply: string; floor: number; meetAt: number }
  times: Record<Activity, number>
  trace: Sample[]
}
export interface Delivery extends Order {
  delivered: number
  amount: number
  late: number
  review: number
  complaint: boolean
  verdict: string
}
export interface Round {
  size: number
  started: number
  ack: boolean
  from: number
  to: number
}

export const targetOf = (order: Order) => places[order.picked === undefined ? order.shop : order.home]
export const contactFloor = (order: Order) => order.contact?.floor ?? order.floor
export const orderName = (order: Order) => `${order.batch}-${order.part}`
export const destination = (o: Order) =>
  `${places[o.home].name} ${o.floor === 1 || o.access === 'gate' ? '门口' : `${o.building}号楼 ${o.access === 'lobby' ? '门厅' : o.address}`}`
export const locationOf = (o: Order) => {
  if (o.picked === undefined) return places[o.shop].name
  if (contactFloor(o) !== o.floor && o.access === 'open')
    return `${o.building}号楼 · ${floorName(blockAt(o.home, o.building), contactFloor(o))} 楼`
  return destination(o)
}
export const instructions = (o: Order) =>
  o.access === 'gate'
    ? '门岗交接'
    : o.access === 'lobby'
      ? '单元门外交接'
      : o.handoff === 'photo'
        ? '放门口，拍照留存'
        : o.handoff === 'bell'
          ? '请按门铃，当面交接'
          : o.handoff === 'door'
            ? '放门口，不要按门铃'
            : '当面交接'

// A switch of destination changes the first stop, never the clock or the bag contents.
export function itinerary(orders: Order[], active?: number) {
  const pickups = orders.filter((o) => o.picked === undefined)
  const drops = [...orders].sort((a, b) => a.dropRank - b.dropRank)
  const phase = pickups.length ? pickups : drops
  const i = phase.findIndex((o) => o.id === active)
  if (i > 0) phase.unshift(...phase.splice(i, 1))
  return [
    ...pickups.map((o) => ({ order: o, place: places[o.shop], pickup: true })),
    ...drops.map((o) => ({ order: o, place: places[o.home], pickup: false })),
  ]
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
const shopLines = [
  '这边封好袋了，路上慢点。',
  '你要的那份在左边，袋口夹了小票。',
  '刚出锅，还烫着呢。小心拿啊。',
  '谢谢你等这么久。汤是分开的。',
]
export function shopLine(job: Order) {
  return `${places[job.shop].name}：${shopLines[job.id % shopLines.length]}`
}
export function kitchenStage(job: Order, now: number) {
  if (job.ready <= now) return '已封袋'
  const part = (now - job.created) / Math.max(1, job.ready - job.created)
  return part < 0.24
    ? '排队备料'
    : part < 0.81
      ? /咖啡|奶茶|饮|茶|拿铁|奶绿/.test(job.food)
        ? '正在调饮'
        : /蛋糕|冰淇淋/.test(job.food)
          ? '甜品制作中'
          : '灶上翻炒中'
      : '正在分装'
}

function cluster(
  list: Place[],
  center: Point,
  count: number,
  separation: number,
  random: () => number,
  last?: number
) {
  const nearby = list
    .map((p) => ({ p, d: distance(center, p.stop) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, Math.max(22, count * 4))
  const ranked = nearby
    .map(({ p, d }) => ({
      p,
      score: d + random() * separation * 2.4 + (last === p.id ? 500 : 0),
    }))
    .sort((a, b) => a.score - b.score)
  const result: Place[] = []
  // Chain branches can be separate map points with the same sign. Prefer
  // distinct names in this neighbourhood before reusing a chain in a storm.
  const signs = new Set<string>()
  for (const distinct of [true, false]) {
    for (const gap of [separation, separation * 0.55, 0]) {
      for (const { p } of ranked) {
        if (distinct && p.kind === 'shop' && signs.has(p.name)) continue
        if (result.some((b) => b === p || distance(b.stop, p.stop) < gap)) continue
        result.push(p)
        signs.add(p.name)
        if (result.length === count) return result
      }
    }
  }
  return result
}

/** Earliest finish at each (set of stops, last stop). Travel is measured on
 * the street graph, and arriving early at a counter costs real waiting time.
 * A storm uses bounded nearest-finish search instead of exponential storage. */
function sequence(start: Point, stops: Place[], ready: number[], pace: number) {
  const n = stops.length
  const edges = [...stops.map((p) => p.center), start].map((p) => stops.map((q) => roadLength(p, q.center) * pace))
  const indices = stops.map((_, i) => i)
  if (n > 6) {
    const route: number[] = []
    let last = n,
      time = 0
    while (indices.length) {
      const cost = (i: number) => Math.max(time + edges[last][i], ready[i] ?? 0)
      const next = indices.reduce((a, b) => (cost(a) < cost(b) ? a : b))
      time = cost(next)
      last = next
      route.push(next)
      indices.splice(indices.indexOf(next), 1)
    }
    return route
  }
  const total = 1 << n
  const times = new Float64Array(total * n).fill(Infinity)
  const previous = new Int8Array(total * n).fill(-1)
  for (const i of indices) times[(1 << i) * n + i] = Math.max(edges[n][i], ready[i] ?? 0)
  for (let mask = 1; mask < total; mask++)
    for (const i of indices) {
      const at = times[mask * n + i]
      if (!Number.isFinite(at)) continue
      for (const j of indices) {
        if (mask & (1 << j)) continue
        const k = (mask | (1 << j)) * n + j
        const cost = Math.max(at + edges[i][j], ready[j] ?? 0)
        if (cost < times[k]) {
          times[k] = cost
          previous[k] = i
        }
      }
    }
  let mask = total - 1
  let last = indices.reduce((a, b) => (times[mask * n + a] < times[mask * n + b] ? a : b))
  const route: number[] = []
  while (mask) {
    route.unshift(last)
    const next = previous[mask * n + last]
    mask ^= 1 << last
    last = next
  }
  return route
}

export interface DispatchInput {
  batch: number
  person: Pose
  now: number
  nextId: number
  lifetime: number
  salt: number
  history: Delivery[]
  storm: boolean
  regulars: Record<number, number>
}
export function dispatchRound(d: DispatchInput): Order[] {
  const { now, person, storm } = d
  const random = seeded(d.salt + Math.imul(d.nextId, 73849) + Math.floor(now))
  const size = storm
    ? 11 + Math.floor(random() * 4)
    : d.lifetime >= 30
      ? 5 + Math.floor(random() * 2)
      : 4 + Math.floor(random() * 3)
  const towards = person.yaw + (random() - 0.5) * 1.86
  const ahead = (m: number) => ({ x: person.x + Math.sin(towards) * m, z: person.z - Math.cos(towards) * m })
  const outlets = cluster(shops, ahead(123), size, storm ? 62 : 94, random, d.history[0]?.shop)
  const receivers = cluster(homes, ahead(520 + random() * 580), size, 118, random, d.history[0]?.home)
  const h = hourOf(now)
  const peak = (h >= 11 && h < 13.5) || (h >= 17 && h < 20)
  const wet = storm || raining(now)
  const pace = wet ? 0.282 : 0.218
  const prep = outlets.map((p) => {
    const extra = random() < (storm ? 0.53 : peak ? 0.29 : 0.16) ? 110 + random() * 224 : 0
    return Math.max(12, Math.round(25 + random() * 85 + (peak ? 37 : 0) + extra - (d.regulars[p.id] ?? 0) * 12))
  })
  const pickups = sequence(person, outlets, prep, pace)
  const last = outlets[pickups.at(-1)!]
  const drops = sequence(last.stop, receivers, [], pace)
  // Estimate the entire shared journey before promising delivery times. A
  // surprise queue at one tower is not budgeted for the remaining homes.
  let t = 0,
    at: Point = person
  const jobs: Order[] = []
  let bird = false
  for (const index of pickups) {
    const id = d.nextId + jobs.length
    const shop = outlets[index],
      home = receivers[index]
    const site = estate(home.id)
    const block = chooseBlock(home.id, random)
    const floor = home.kind === 'street' ? 1 : 2 + Math.floor(random() * (block.floors - 1))
    const room = 1 + Math.floor(random() * block.rooms)
    const walk = roadLength(shop.center, home.center)
    const start = roadLength(at, shop.center)
    t = Math.max(t + start * pace, Math.min(prep[index], 125)) + 16
    at = shop.center
    const personality = random(),
      rules = random(),
      mode = random()
    const pelican = !bird && random() < 0.038
    if (pelican) bird = true
    const access: Access =
      floor === 1 || pelican
        ? 'open'
        : rules < 0.042
          ? 'gate'
          : rules < (site.style === 'clinic' ? 0.26 : 0.092)
            ? 'lobby'
            : 'open'
    const handoff =
      floor === 1 || access !== 'open' || pelican || mode > 0.93
        ? 'meet'
        : mode < 0.48
          ? 'photo'
          : mode < 0.72
            ? 'bell'
            : 'door'
    jobs.push({
      id,
      batch: d.batch,
      part: jobs.length + 1,
      price: 16 + Math.floor(seeded(id * 15387 + d.salt)() * 69),
      shop: shop.id,
      home: home.id,
      floor,
      building: block.no,
      address: floor === 1 ? '门口' : roomName(block, floor, room),
      customer: pelican ? '白先生' : names[Math.floor(random() * names.length)],
      food:
        shop.food +
        (random() < 0.45 ? (/拿铁|奶绿|特饮|蛋糕|冰淇淋/.test(shop.food) ? '（双份）' : sides[id % 3]) : ''),
      access,
      handoff,
      character: pelican ? 'pelican' : personality < 0.68 ? 'patient' : personality < 0.92 ? 'urgent' : 'strict',
      trick: pelican ? (['circle', 'inspect', 'hide'] as const)[Math.floor(random() * 3)] : undefined,
      fee: 5 + Math.floor(walk / 550) + (wet ? 2 : 0),
      metres: Math.round(start + walk),
      created: now,
      ready: now + prep[index],
      deadline: now,
      extra: 0,
      allowance: 0,
      dropRank: drops.indexOf(index),
      times: { travel: 0, light: 0, shop: 0, lift: 0, stairs: 0, incident: 0, yard: 0 },
      trace: [],
    })
  }
  for (const i of drops) {
    const job = jobs[pickups.indexOf(i)]
    const home = receivers[i]
    t +=
      roadLength(at, home.center) * pace +
      (job.floor === 1 ? 22 : job.access === 'gate' ? 48 : job.access === 'lobby' ? 96 : 146 + job.floor * 6)
    job.allowance = Math.round(clamp(t * (storm ? 0.75 : 1.03) + 180, 350, 5400))
    job.deadline = now + job.allowance
    at = home.center
  }
  if (random() < (storm ? 0.95 : 0.61))
    jobs[Math.floor(random() * size)].shortcut = random() < 0.5 ? 'oneway' : 'closure'
  return jobs
}

export function record(order: Order, p: Point, now: number, action: Activity, floor = 0, force = false) {
  const last = order.trace.at(-1)
  const sample = { x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10, at: now, action, floor }
  if (last && !force && last.action === action && last.floor === floor && distance(last, p) < 7) return
  if (order.trace.length >= 240) order.trace = order.trace.filter((_, i) => i % 2 === 0)
  order.trace.push(sample)
}
