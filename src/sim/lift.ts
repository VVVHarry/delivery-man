import { hourOf } from '../core/clock'
import { clamp, seeded } from '../core/math'
import { blockAt, estate, type Block } from './estate'
import type { Visit } from './inside'

export const CABIN = -3.48
export type CarPhase = 'waiting' | 'opening' | 'open' | 'closing' | 'moving'
export interface Lift {
  phase: CarPhase
  direction: number
  start: number
  end: number
  from: number
  to: number
  destination?: number
  stops: number[]
  passengers: number
  missed: number
  full: number
  cycle: number
  typed: string
  exitAt?: number
}
export const minFloor = (b: Block) => (b.basement ? 0 : 1)
export const floorKeys = (b: Block) => Array.from({ length: b.floors + 1 - minFloor(b) }, (_, i) => b.floors - i)
export const floorLit = (c: Lift, f: number) => c.stops.includes(f) || (c.phase === 'moving' && c.to === f)
export const inCar = (v: Visit) => !!v.car && Math.abs(v.person.x) < 2 && v.person.z < CABIN
export const atLift = (v: Visit) =>
  !v.stair && Math.abs(v.person.x) < 1.94 && v.person.z >= CABIN && v.person.z < -0.78
export function doorFraction(c: Lift | undefined, now: number) {
  if (!c) return 0
  if (c.phase === 'open') return 1
  const u = clamp((now - c.start) / (c.end - c.start || 1), 0, 1)
  return c.phase === 'opening' ? u : c.phase === 'closing' ? 1 - u : 0
}
export function carLevel(c: Lift, now: number) {
  if (c.phase === 'waiting') {
    if (c.missed && now - c.start < 3) return c.to
    const distance = Math.abs(c.from - c.to)
    const time = Math.min(c.cycle - 3, 2 + distance * 1.65)
    return c.to + (c.from - c.to) * clamp((c.end - now) / time, 0, 1)
  }
  if (c.phase !== 'moving') return c.to
  const t = clamp((now - c.start) / (c.end - c.start), 0, 1)
  return c.from + (c.to - c.from) * t * t * (3 - 2 * t)
}
export function callLift(v: Visit, now: number, storm: boolean, direction: number) {
  const site = estate(v.home),
    block = blockAt(v.home, v.building)
  if (
    v.car ||
    !atLift(v) ||
    Math.abs(direction) !== 1 ||
    v.floor + direction < minFloor(block) ||
    v.floor + direction > block.floors
  )
    return false
  const h = hourOf(now),
    peak = storm || (h >= 11 && h < 13.5) || (h >= 17 && h < 19.5)
  const rand = seeded(Math.floor(now) * 97531 + v.home * 71 + v.building)
  const rush = peak && v.floor === 1 && (site.style === 'clinic' || site.style === 'studio')
  const extreme = rush && rand() < 0.24
  const full = extreme
    ? 4
    : rush
      ? 1 + Math.floor(rand() * 3)
      : v.floor === 1 && rand() < (peak ? 0.36 : 0.09)
        ? 1
        : 0
  v.crowd = full ? 8 + Math.floor(rand() * 10) : Math.floor(rand() * (peak ? 7 : 4))
  const cycle = extreme ? 350 : Math.round(12 + rand() * 31 + block.floors * (rush ? 1.62 : 0.62))
  const from = clamp(v.floor + direction * Math.ceil(cycle / 2.1), minFloor(block), block.floors)
  v.car = {
    phase: 'waiting',
    direction,
    start: now,
    end: now + cycle,
    from,
    to: v.floor,
    typed: '',
    full,
    cycle,
    missed: 0,
    passengers: full ? 7 : Math.floor(rand() * (peak ? 6 : 4)),
    stops: [],
  }
  return true
}
export function pressFloor(v: Visit, floor: number, now: number) {
  const c = v.car,
    b = blockAt(v.home, v.building)
  if (
    !c ||
    !inCar(v) ||
    c.phase !== 'open' ||
    c.destination !== undefined ||
    floor === v.floor ||
    floor < minFloor(b) ||
    floor > b.floors ||
    !Number.isInteger(floor)
  )
    return false
  c.destination = floor
  c.direction = Math.sign(floor - v.floor)
  c.typed = ''
  const rand = seeded((v.home + 1) * 42881 + Math.floor(now) * 733)
  const gap = Math.abs(floor - v.floor)
  const stops = new Set<number>()
  for (let i = 0; i < c.passengers && gap > 1; i++)
    if (i === 0 || rand() > 0.42) stops.add(v.floor + c.direction * (1 + Math.floor(rand() * (gap - 1))))
  c.stops = [...stops].sort((a, b) => (a - b) * c.direction).concat(floor)
  c.phase = 'closing'
  c.start = now
  c.end = now + 1.25
  v.entered = false
  v.person.z = Math.min(v.person.z, CABIN - 0.58)
  v.person.speed = 0
  return true
}
export function advanceLift(v: Visit, now: number) {
  const c = v.car
  if (!c) return
  // Do not take the car away from someone standing on the threshold.
  if (
    c.phase === 'open' &&
    c.destination === undefined &&
    !inCar(v) &&
    !v.alighting &&
    v.person.z > CABIN + 0.72 &&
    now - c.start >= 18
  ) {
    v.car = undefined
    v.crowd = 0
    return 'depart'
  }
  let signal: 'missed' | 'open' | 'stop' | 'arrive' | undefined
  while (c.phase !== 'open' || c.destination !== undefined) {
    if (now + 1e-6 < c.end) break
    c.start = c.end
    switch (c.phase) {
      case 'waiting':
        if (c.full > 0) {
          c.full--
          c.missed++
          c.end += c.cycle
          v.crowd = Math.max(1, v.crowd - 3)
          signal = 'missed'
        } else {
          if (c.missed) c.passengers = 5
          c.phase = 'opening'
          c.end += 1.18
        }
        break
      case 'opening':
        c.phase = 'open'
        if (c.destination === v.floor) {
          c.destination = undefined
          c.stops = []
          c.passengers = Math.max(0, c.passengers - 1)
          v.entered = true
          signal = 'arrive'
        } else if (c.destination !== undefined) {
          c.exitAt = c.start
          c.passengers = Math.max(0, c.passengers - 1)
          c.end += 4.6
          signal = 'stop'
        } else signal = 'open'
        break
      case 'open':
        c.phase = 'closing'
        c.end += 1.25
        break
      case 'closing':
        c.from = v.floor
        c.to = c.stops.shift()!
        c.phase = 'moving'
        c.end += 2 + Math.abs(c.to - c.from) * 1.65
        break
      case 'moving':
        v.floor = c.to
        c.phase = 'opening'
        c.end += 1.18
        v.crowd = 0
        break
    }
  }
  return signal
}
export function skipLift(v: Visit, now: number) {
  const c = v.car
  if (!c) return 0
  const left = Math.max(0, c.end - now)
  if (c.phase === 'waiting') return left + (c.full ? 0 : 1.18)
  if (c.phase === 'opening') return left
  if (c.phase === 'open' && c.destination === undefined) return 0
  if (c.phase === 'moving') return left + 1.18
  return left + (c.phase === 'open' ? 1.25 : 0) + 2 + Math.abs(c.stops[0] - v.floor) * 1.65 + 1.18
}
