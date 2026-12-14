import phone from '../core/phone.json'
import { dayOf, duration } from '../core/clock'
import { seeded } from '../core/math'
import { places } from '../world/city'
import { blockAt, floorName } from './estate'
import { instructions, orderName, type Order, type Delivery } from './dispatch'

export const BASE_PAY = 3000
export const schedule = '10:00 上班　13:30–14:30 午休　20:00 下班'
export type Character = 'patient' | 'urgent' | 'strict' | 'pelican'
export type Access = 'open' | 'gate' | 'lobby'
export const periodNumber = (now: number) => Math.ceil(dayOf(now) / 30)
export function ledger(now: number, bank = 0) {
  return {
    month: periodNumber(now),
    base: BASE_PAY,
    fees: 0,
    late: 0,
    reviews: 0,
    traffic: 0,
    repairs: 0,
    meals: 0,
    count: 0,
    bank,
  }
}
export type Ledger = ReturnType<typeof ledger>
export const monthly = (b: Ledger) => b.base + b.fees - b.late - b.reviews - b.traffic - b.repairs - b.meals

export function spillMeals(orders: Order[], severe: boolean, random: () => number) {
  const damaged: Order[] = []
  for (const job of orders) {
    if (job.picked === undefined || job.placed !== undefined) continue
    const soup = /汤|粥|茶|饮|咖啡|拿铁|浆|果汁|奶绿/.test(job.food)
    if (random() >= (severe ? 0.69 : 0.19) + (soup ? 0.17 : 0)) continue
    job.spill = Math.min(
      100,
      (job.spill ?? 0) + Math.round((severe ? 28 : 5) + random() * (severe ? 69 : 29) + (soup ? 6 : 0))
    )
    job.explained = false
    job.remedy = undefined
    damaged.push(job)
  }
  return damaged
}
export function settle(job: Order, now: number) {
  const cancelled = job.remedy === 'cancel',
    repay = job.remedy === 'repay'
  if (cancelled || repay)
    return {
      amount: (repay ? job.fee : 0) - job.price,
      late: 0,
      review: 0,
      complaint: false,
      verdict: repay ? '赔付重下 · 保留配送费' : '取消订单 · 骑手自购',
    }
  const behind = Math.max(0, now - job.deadline)
  const late = behind > 300 ? 3 : behind > 60 ? 2 : behind > 0 ? 1 : 0
  const spill = !!job.spill && (!job.explained || job.spill > 52 || job.character === 'strict')
  const poor =
    spill ||
    (behind > 0 && (job.character === 'strict' || (job.character === 'urgent' && !job.contact) || behind > 420))
  const complaint =
    poor &&
    ((!!job.spill && !job.explained && job.spill >= 40) ||
      (job.character === 'strict' && behind > 60) ||
      (behind > 300 && !job.contact))
  const review = poor ? 2 : 0
  const verdict = complaint
    ? '差评并投诉'
    : poor
      ? '差评'
      : job.explained
        ? '已说明洒餐'
        : behind && job.contact
          ? '顾客已谅解'
          : behind
            ? '顾客未追究'
            : '好评'
  return { late, review, complaint, verdict, amount: job.fee - late - review }
}
export const REVIEW_INTERVAL = 5
export function recentPerformance(history: Delivery[]) {
  const jobs = history.filter((o) => o.remedy !== 'cancel').slice(0, REVIEW_INTERVAL)
  const rate = (count: number) => Math.round((count * 100) / Math.max(1, jobs.length))
  const late = rate(jobs.filter((o) => o.late > 0).length)
  const poor = rate(jobs.filter((o) => o.review > 0).length)
  const complaints = rate(jobs.filter((o) => o.complaint).length)
  return { jobs, late, poor, complaints }
}
export function assess(history: Delivery[], accepted: number, index: number) {
  const { late, poor, complaints } = recentPerformance(history)
  const score = Math.max(0, Math.round(100 - late * 0.65 - poor * 0.2 - complaints * 0.15))
  return { index, accepted, late, poor, complaints, score, read: false }
}
export type Assessment = ReturnType<typeof assess>

export const phoneClips = phone.clips as unknown as Record<string, [number, number, string]>
export interface Call {
  id: number
  elapsed: number
  name: string
  lines: string[]
  audio: string[]
  ends: number[]
  result: string
  resolved: boolean
  spill?: number
  agreement?: { reply: string; floor: number; wait: number }
}
export function callIndex(c: Call) {
  const i = c.ends.findIndex((t) => c.elapsed < t)
  return i < 0 ? c.lines.length : i
}
function voice(o: Order) {
  if (/叔|爷/.test(o.customer)) return 'uncle'
  if (/姨|奶奶/.test(o.customer)) return 'aunt'
  if (/女士|老师/.test(o.customer)) return o.id % 3 ? 'woman' : 'aunt'
  if (/先生/.test(o.customer)) return o.id % 2 ? 'man' : 'guy'
  return o.id % 2 ? 'girl' : 'guy'
}
export function callFor(job: Order, now: number, level: number): Call {
  const who = voice(job)
  const attempt = job.callsMade ?? 0
  job.callsMade = attempt + 1
  const seed = job.id * 313 + Math.floor(job.created)
  const call: Call = {
    id: job.id,
    elapsed: 0,
    name: job.customer,
    lines: [],
    audio: [],
    ends: [],
    result: '',
    resolved: false,
  }
  function dialogue(ids: string[], result: string) {
    let total = 0
    for (const [i, id] of ids.entries()) {
      const base = id.replace('customer.', who + '.')
      const variation = (seed + attempt + i * 7) % 5
      const alternative = `${base}.${variation + 1}`
      const key = variation && phoneClips[alternative] ? alternative : base
      const sample = phoneClips[key]
      call.audio.push(key)
      call.lines.push(
        sample?.[2] ?? (id === 'flap' ? '……（一阵扑翅声）' : id === 'grunt' ? '……（短促的低鸣）' : '……')
      )
      total += (sample?.[1] ?? 1.32) + 0.19
      call.ends.push(total)
    }
    call.result = `${orderName(job)} · ${result}`
    return call
  }
  if (job.picked === undefined) {
    call.name = places[job.shop].name
    const left = job.ready - now
    return dialogue(
      attempt && left < 7
        ? ['rider.shop', 'counter.ready']
        : ['rider.shop', left < 7 ? 'counter.ready' : 'counter.wait', 'rider.wrap', 'counter.bye'],
      left < 7 ? '餐品可以领取' : `店家预计还需 ${duration(left)}`
    )
  }
  if (job.spill && !job.explained) {
    call.spill = job.spill
    const upset = job.character === 'strict' || job.character === 'urgent'
    const replace = upset || job.spill > 52
    return dialogue(
      [
        'rider.spill',
        job.character === 'pelican' ? 'grunt' : upset ? 'customer.upset' : 'customer.worried',
        'rider.compensate',
        job.character === 'pelican' ? 'flap' : replace ? 'customer.replace' : 'customer.keep',
      ],
      job.character === 'pelican' ? '对方没有回应' : replace ? '顾客希望赔付后重下' : '顾客接受轻微洒餐，愿意收餐'
    )
  }
  if (job.character === 'pelican')
    return dialogue(
      ['rider.hello', attempt % 2 ? 'silence' : 'grunt', 'rider.quiet', attempt % 2 ? 'grunt' : 'flap'],
      '对方没有说话 · 当面核对'
    )
  const meet = job.handoff === 'meet' || job.access !== 'open'
  const floor =
    job.access !== 'open'
      ? 1
      : !meet || job.character === 'strict'
        ? job.floor
        : Math.max(level, Math.ceil(job.floor / 2))
  const where =
    job.access === 'gate'
      ? '小区门口'
      : job.access === 'lobby'
        ? '单元门口'
        : job.floor === 1
          ? '店门口'
          : floor === job.floor
            ? job.address
            : `${floorName(blockAt(job.home, job.building), floor)} 楼电梯口`
  const result = meet ? `约在${where}交接` : `${job.address} · ${instructions(job)}`
  const exchange = [
    'rider.hello',
    `customer.${job.character}`,
    `rider.${job.access !== 'open' ? job.access : meet ? 'meet' : 'confirm'}`,
    `customer.${meet ? 'meet' : job.handoff}`,
  ]
  if (attempt && job.contact) exchange.splice(0, 2)
  dialogue(exchange, result)
  const wait = job.access !== 'open' ? 26 + Math.floor(seeded(job.id * 3187)() * 34) : 7 * (job.floor - floor)
  call.agreement = { reply: result, floor, wait }
  return call
}
