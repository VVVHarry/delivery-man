import { angleDiff, bearing, clamp, damp, distance, PI, type Point } from '../core/math'
import { controls, slide, type Keys, type Pose } from '../ride/controller'
import { contactFloor, type Order } from './dispatch'
import { blockAt, type Block } from './estate'
import { CABIN, inCar, carLevel, type Lift } from './lift'

export interface Visit {
  id: number
  home: number
  building: number
  floor: number
  person: Pose
  stair?: { lower: number }
  car?: Lift
  crowd: number
  complete?: boolean
  entered?: boolean
  alighting?: boolean
}
export const LEVEL = 3.48,
  HUB = 4.5,
  RADIUS = 1.115,
  START_Z = -0.38,
  RUN = 3.35,
  END_Z = START_Z - RUN
const WAIT_LINE = CABIN + 1.37
export const currentBlock = (v: Visit) => blockAt(v.home, v.building)
export const onStairs = (v: Visit) => !!v.stair
export function lobby(job: Order): Visit {
  return {
    id: job.id,
    home: job.home,
    building: job.building,
    floor: 1,
    crowd: 0,
    person: { x: 0, z: 2.74, yaw: 0, speed: 0 },
    entered: true,
  }
}
export interface Door extends Point {
  yaw: number
  slot: number
}
export const cornerX = 11.4
export const hallEnd = (b: Block) => Math.max(6.2, 4.9 + Math.floor((b.rooms - 3) / 2) * 2.82)
export function doorAt(b: Block, slot: number): Door {
  if (slot <= 2) return { slot, x: -4.53, z: slot === 1 ? -1.91 : 1.91, yaw: slot === 1 ? 0 : PI }
  const side = slot % 2 === 1 ? -1 : 1
  return {
    slot,
    x: cornerX + side * 1.86,
    z: b.bend * (3.98 + Math.floor((slot - 3) / 2) * 2.82),
    yaw: (-side * PI) / 2,
  }
}
export function doorFor(o: Order): Door {
  if (contactFloor(o) !== o.floor) return { x: -1.44, z: CABIN + 0.56, yaw: 0, slot: 0 }
  const b = blockAt(o.home, o.building)
  const no = Number(o.address.match(/(\d\d)(?:室)?$/)?.[1])
  return doorAt(b, Math.max(1, b.units.indexOf(no) + 1))
}
export function inFront(door: Door, dist: number, side = 0) {
  return {
    x: door.x + Math.sin(door.yaw) * dist + Math.cos(door.yaw) * side,
    z: door.z + Math.cos(door.yaw) * dist - Math.sin(door.yaw) * side,
  }
}
export const deliveryMat = (o: Order) => inFront(doorFor(o), 0.46, 0.36)
export const atRoom = (v: Visit, o: Order) =>
  !v.stair && !inCar(v) && v.floor === contactFloor(o) && distance(v.person, doorFor(o)) < 1.66
export function elevation(v: Visit, now = 0) {
  if (inCar(v)) return (carLevel(v.car!, now) - 1) * LEVEL
  if (!v.stair) return (v.floor - 1) * LEVEL
  const s = clamp((START_Z - v.person.z) / RUN, 0, 1)
  return (v.stair.lower - 1 + (v.person.x < HUB ? s / 2 : 1 - s / 2)) * LEVEL
}
export const exitHall = (v: Visit) =>
  v.floor === 1 && !v.stair && v.person.z >= 3.38 && Math.abs(v.person.x) < 1.23
export function hallOpen(v: Visit, x: number, z: number) {
  const b = currentBlock(v)
  if (Math.abs(x - HUB) < 2.32 && z < START_Z) {
    if (v.floor === 0) return false
    if (x < HUB - 2 || x > HUB + 2 || z < END_Z - 1.92) return false
    if (z > END_Z - 0.27 && Math.abs(x - HUB) < 0.31) return false
    if (!v.stair && (x < HUB ? v.floor >= b.floors : v.floor <= 1)) return false
    return true
  }
  if (v.stair && v.person.z < END_Z && z >= START_Z) return false
  if (z < CABIN + 0.31 && Math.abs(x) < 2.18) {
    if (!v.car) return false
    if (z < CABIN - 0.34) {
      if (Math.abs(x) > 1.36 || z <= CABIN - 1.65) return false
      if (v.car.passengers > 2 && Math.abs(x) > 0.77 && z < CABIN - 1.33) return false
      return true
    }
    return v.car.phase === 'open' && v.car.destination === undefined && Math.abs(x) < 0.83
  }
  if (v.floor === 1 && Math.abs(x) < 1.22 && z >= 3) return z < 3.62
  if (x >= -2.05 && x <= 7.06 && z > CABIN + 0.31 && z < 3.02) {
    if (x > HUB + 2 && z < START_Z + 0.13) return false
    // Keep the queue back from the doors, but never block somebody already
    // crossing the threshold from walking out onto the landing.
    if (Math.abs(x) < 1.38 && z < WAIT_LINE && v.person.z >= WAIT_LINE && v.car?.phase !== 'open') return false
    return true
  }
  if (x >= -6.74 && x <= -1.96 && Math.abs(z) < 1.49) return true
  if (x > 7 && x < cornerX + 1.45 && Math.abs(z) < 1.49) return true
  return Math.abs(x - cornerX) < 1.45 && z * b.bend > 0 && z * b.bend < hallEnd(b) - 0.36
}

// Wayfinding is optional. The same walls and heading-based movement are
// used when following the arrow or walking a different way down a landing.
export function hallAim(v: Visit, job: Order): Point | undefined {
  const p = v.person
  if (v.stair) return
  if (v.alighting) return { x: 0, z: -1.68 }
  if (inCar(v)) {
    if (v.car?.phase !== 'open' || v.car.destination !== undefined) return
    if (!v.entered) return p.z > CABIN - 1.18 ? { x: 0, z: CABIN - 1.34 } : undefined
    return { x: 0, z: -1.68 }
  }
  const floor = v.complete ? 1 : contactFloor(job)
  if (!v.complete && v.floor === floor && floor !== job.floor && p.x < 1.7 && p.x > -2.05)
    return inFront(doorFor(job), 1.33)
  if (p.z < -0.28 && Math.abs(p.x) < 2.1 && (v.floor === floor || Math.abs(p.x) > 0.57)) return { x: 0, z: 0.64 }
  if (p.x > 8.9 && Math.abs(p.z) > 1.12 && (floor !== v.floor || v.complete || doorFor(job).slot < 3))
    return { x: cornerX, z: 0 }
  if (v.floor !== floor) {
    if (Math.abs(p.x) > 0.57) return { x: 0, z: 0.39 }
    if (v.car?.phase === 'open') return { x: 0, z: CABIN - 1.65 }
    return { x: 0, z: -1.86 }
  }
  if (v.complete) return Math.abs(p.x) > 0.74 ? { x: 0, z: 0.6 } : { x: 0, z: 3.56 }
  const door = doorFor(job)
  if (door.slot >= 3 && p.x < cornerX - 1.09 && Math.abs(p.z) < 1.61) return { x: cornerX, z: 0 }
  if (door.slot >= 3 && Math.abs(p.z - door.z) > 0.61) return { x: cornerX, z: door.z }
  if (door.slot <= 2 && Math.abs(p.x - door.x) > 0.64) return { x: door.x, z: 0 }
  return inFront(door, 1.37)
}
export function walkInside(v: Visit, job: Order, keys: Keys, dt: number, realDt: number, assist: boolean) {
  const { throttle, reverse, steer } = controls(keys)
  const p = v.person,
    wasIn = inCar(v),
    wasStairs = v.stair
  const guided = assist && throttle && !reverse && !steer
  const goal = guided ? hallAim(v, job) : undefined
  let input = throttle - reverse
  if (guided) {
    if (!goal) input = 0
    else {
      const turn = angleDiff(bearing(p, goal), p.yaw)
      p.yaw += clamp(turn, -realDt * 2.85, realDt * 2.85)
      input = Math.abs(turn) > 0.17 || distance(goal, p) < 0.13 ? 0 : Math.min(1, distance(goal, p) * 2)
    }
  } else p.yaw += steer * realDt * 2.2
  const speed = wasStairs ? 1.73 : wasIn ? 1.38 : 2.72
  p.speed = damp(p.speed, input * speed, 20, dt)
  slide(p, Math.sin(p.yaw) * dt * p.speed, -Math.cos(p.yaw) * dt * p.speed, (x, z) => hallOpen(v, x, z))
  if (!wasStairs && p.z < START_Z && Math.abs(p.x - HUB) < 2.22) {
    v.stair = { lower: v.floor - Number(p.x > HUB) }
    v.car = undefined
    v.crowd = 0
  }
  if (wasStairs && p.z >= START_Z) {
    v.floor = wasStairs.lower + Number(p.x > HUB)
    v.stair = undefined
  }
  if (!wasIn && inCar(v)) {
    v.entered = false
    v.alighting = false
    v.crowd = 0
  }
  if (wasIn && !inCar(v)) v.alighting = true
  if (v.alighting && (p.z >= WAIT_LINE || Math.abs(p.x) > 1.4)) {
    v.car = undefined
    v.entered = true
    v.alighting = false
  }
}
