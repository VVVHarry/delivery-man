import { angleDiff, clamp, damp, distance, TAU, type Point } from '../core/math'
import { network } from '../world/city'
import {passable,wallAt} from '../world/land'
import type { Navigation } from '../world/navigation'
import { along, heading, slope, touchesRail, lateral, roadDistance } from '../world/network'
import type { Collision } from '../sim/traffic'

export interface Pose extends Point {
  yaw: number
  speed: number
}
export type Keys = ReadonlySet<string>
export interface Controls {
  throttle: number
  brake: number
  reverse: number
  steer: number
}

export function controls(keys: Keys): Controls {
  const pressing = (...codes: string[]) => Number(codes.some((c) => keys.has(c)))
  const reverse = pressing('KeyS', 'ArrowDown')
  return {
    throttle: pressing('KeyW', 'ArrowUp', 'Rush'),
    brake: pressing('Space') || reverse * 0.72,
    reverse,
    steer: pressing('KeyD', 'ArrowRight') - pressing('KeyA', 'ArrowLeft'),
  }
}

export interface RideFrame {
  dt: number
  keys: Keys
  bike: Readonly<Pose>
  wet: boolean
  input: Controls
  grip: number
  brakeForce: number
  turnRate: number
}

// A technique can use its own key combination and state without changing dispatch,
// clocks or rendering. No advanced riding techniques are enabled in this build.
export interface RideTechnique {
  apply(frame: RideFrame): void
  reset?(): void
}

export interface RoadContext {
  wet: boolean
  route: Navigation
  assist: boolean
  /** Real-time share of one physics step. Steering must not gain sensitivity
   * when order timers and traffic are accelerated. */
  steer?: number
}

export function slide(p: Pose, dx: number, dz: number, canEnter: (x: number, z: number) => boolean) {
  const startX = p.x,
    startZ = p.z
  if (canEnter(p.x + dx, p.z)) p.x += dx
  if (canEnter(p.x, p.z + dz)) p.z += dz
  const travelled = Math.hypot(p.x - startX, p.z - startZ)
  if (travelled < Math.hypot(dx, dz) * 0.32) p.speed = 0
  return travelled
}

export class Rider {
  lean = 0
  braking = false
  private backingFor = 0
  private turnRelease = false
  private snap?: number
  private parkedAtTarget = false
  rushing = false
  hit?: Collision
  private steering = 0
  private strain = 0
  private taps:number[]=[]
  private time=0
  private heldRush=false
  pressRush(){this.tap();this.heldRush=true}
  effort=0
  tap(){
    this.taps=this.taps.filter(t=>this.time-t<1.55)
    this.taps.push(this.time)
  }
  get danger() {
    return this.rushing
  }

  constructor(private techniques: RideTechnique[] = []) {}

  reset() {
    this.lean = this.backingFor = 0
    this.parkedAtTarget = this.braking = this.turnRelease = false
    this.snap = undefined
    this.steering = this.strain = 0
    this.hit = undefined
    this.rushing = false
    this.effort=0;this.taps=[];this.heldRush=false
    this.techniques.forEach((tech) => tech.reset?.())
  }

  step(bike: Pose, keys: Keys, dt: number, ctx: RoadContext) {
    this.hit = undefined
    const steerDt = dt * (ctx.steer ?? 1)
    const road = network.nearest(bike)
    const grade = slope(road, along(road, bike)) * Math.cos(bike.yaw - heading(road, 1))
    this.time+=dt
    const held=inputFast(keys)
    if(held&&!this.heldRush)this.tap()
    this.heldRush=held
    // Cadence supplies power over time. No press adds a speed increment,
    // and holding Shift does not generate new pedal strokes.
    this.taps=this.taps.filter(t=>this.time-t<1.55)
    const cadence=clamp((this.taps.length-2)/5,0,1)
    const pressing=keys.has('KeyW')||keys.has('ArrowUp')||keys.has('Rush')
    const loaded=pressing&&this.time-(this.taps.at(-1)??-10)<.68
    this.effort=clamp(this.effort+dt*(loaded&&cadence?cadence*3.62:-3.17),0,25)
    const boost = this.effort>0
    const fast = clamp((bike.speed * 3.6 - 30) / 10,0,1)
    const terrain=roadDistance(road,bike)-road.half
    const frame: RideFrame = {
      dt,
      keys,
      bike,
      wet: ctx.wet,
      input: controls(keys),
      grip: (ctx.wet ? 0.76 : 1) * (road.rough ? 0.9 : 1),
      brakeForce: 10.3 - fast * 2.8,
      turnRate: 2.37,
    }
    for (const technique of this.techniques) technique.apply(frame)
    const { input } = frame
    const speed = Math.abs(bike.speed)
    const target = ctx.route.turns[0]
    const assisted = ctx.assist && target && !input.steer && !input.reverse
    const cruise = road.kind === 'alley' ? 25 : road.kind === 'avenue' ? 30 : 28
    let speedLimit = Math.min(50,clamp(cruise-(ctx.wet?3:0)-grade*27,20,30)+this.effort)*
      (terrain>4.2?.58:terrain>0?.77:1)/3.6
    if(input.brake)this.effort=0
    const rate = frame.turnRate * (1 - 0.36 * Math.min(1, speed / 9) - fast * 0.14)
    let turn = input.steer

    if (assisted && input.throttle) {
      const angle = angleDiff(ctx.route.direction(bike), bike.yaw)
      turn = clamp(angle / (dt * rate), -1, 1)
      const d = distance(bike, target)
      const bend = ctx.route.turns[1]
      const nextYaw = bend ? Math.atan2(bend.x - target.x, target.z - bend.z) : bike.yaw
      if (!bend || Math.abs(angleDiff(nextYaw, bike.yaw)) > 0.37)
        speedLimit = Math.min(speedLimit, Math.max(2.15, d * 0.94))
      if (Math.abs(angle) > 0.13) speedLimit *= clamp(1 - Math.abs(angle) * 0.96, 0, 1)
      this.snap = undefined
    } else if (turn) {
      this.turnRelease = true
      this.snap = undefined
    } else {
      if (this.turnRelease) {
        // A gentle correction on release follows the actual local road,
        // including skewed alleys, rather than snapping to compass directions.
        let closest = 0.16
        for (const link of network.nearby(bike))
          for (const dir of [-1, 1]) {
            const offset = angleDiff(heading(link, dir), bike.yaw)
            if (Math.abs(offset) < closest && roadDistance(link, bike) < link.half + 4) {
              this.snap = bike.yaw + offset
              closest = Math.abs(offset)
            }
          }
        this.turnRelease = false
      }
      if (this.snap !== undefined) bike.yaw = damp(bike.yaw, bike.yaw + angleDiff(this.snap, bike.yaw), 8, steerDt)
    }
    this.steering = assisted ? turn : damp(this.steering, turn, fast > 0 ? 8 : 28, steerDt)
    bike.yaw = (bike.yaw + this.steering * rate * (assisted ? dt : steerDt)) % TAU
    this.lean = damp(this.lean, turn * Math.min(1, speed / 7), 7, steerDt)
    this.backingFor = input.reverse ? this.backingFor + dt : 0
    if (!input.throttle || !target || input.steer || input.reverse) this.parkedAtTarget = false

    // Catch the rider at the kerb rather than letting them ride past the bag.
    if (target && ctx.route.turns.length === 1 && !input.reverse && !input.steer && (!boost || assisted)) {
      const d = distance(bike, target)
      if (d < 2.7 && speed > 0) this.parkedAtTarget = true
      if (d < 7 && speed > 0) speedLimit = Math.min(speedLimit, Math.max(2.2, d * 1.35))
    }
    this.braking = !!input.brake || this.parkedAtTarget
    if (this.parkedAtTarget) bike.speed = 0
    else if (this.backingFor > 0.55 && bike.speed <= 0.02 && !keys.has('Space')) {
      bike.speed = Math.max(-2.15, bike.speed - dt * 4)
    } else if (input.brake) {
      bike.speed = Math.sign(bike.speed) * Math.max(0, speed - frame.brakeForce * frame.grip * dt * input.brake)
    } else if (input.throttle) {
      const throttle = (bike.speed >= cruise/3.6-.03 ? .89 : 5.46) * input.throttle
      bike.speed += clamp(speedLimit - bike.speed, -dt * (assisted ? 11 : 3.8), dt * throttle * frame.grip)
    } else bike.speed = Math.sign(bike.speed) * Math.max(0, speed - dt * 2.58)

    this.rushing = bike.speed * 3.6 > 30.05
    const vx = Math.sin(bike.yaw) * bike.speed,
      vz = -Math.cos(bike.yaw) * bike.speed
    const next = { x: bike.x + vx * dt, z: bike.z + vz * dt }
    if(bike.speed!==0 && wallAt(next.x,next.z)){
      this.hit={kind:'wall',speed:Math.abs(bike.speed),side:this.steering>=0?1:-1}
      bike.speed=0
      return 0
    }
    const dx = bike.x,
      dz = bike.z
    const travelled = slide(bike, vx * dt, vz * dt, passable)
    // High lateral load and an impact normal to the kerb matter more than a
    // harmless scrape along it. Guard rails are solid except at marked gaps.
    const impact = Math.hypot(next.x - bike.x, next.z - bike.z) / dt
    this.strain = clamp(
      this.strain +
        (fast > 0.34 && Math.abs(this.steering) > 0.78 && !assisted ? (dt * fast) / frame.grip : -dt * 1.7),
      0,
      1
    )
    if (impact > 6.5 * frame.grip || this.strain > 0.56) {
      const rail = touchesRail(road, along(road, next), lateral(road, next), 0.56)
      if(!rail&&speed<9.1)return travelled
      this.hit = {
        kind: rail ? 'barrier' : 'kerb',
        speed: Math.max(impact, speed * 0.94),
        side: Math.sign((bike.x - dx) * vz - (bike.z - dz) * vx) || 1,
      }
    }
    return travelled
  }
}

function inputFast(keys: Keys) {
  return keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Rush')
}
