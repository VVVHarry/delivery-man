import { AFTERNOON, BASE_RATE, CLOSING, DAY, duration, LUNCH, MORNING, motionTime, raining } from '../core/clock'
import { angleDiff, bearing, clamp, damp, distance, mod, seeded } from '../core/math'
import { controls, type Keys, type Pose, Rider, type RideTechnique, slide } from '../ride/controller'
import { nearDoor, network, places, START, START_YAW } from '../world/city'
import { passable } from '../world/land'
import { localOffset, localPoint } from '../world/solids'
import { landing, randomStart, type Destination } from '../world/explore'
import { along, lateral } from '../world/network'
import {
  assess,
  callFor,
  callIndex,
  ledger,
  monthly,
  periodNumber,
  REVIEW_INTERVAL,
  settle,
  spillMeals,
  type Assessment,
  type Call,
  type Ledger,
} from './work'
import { atYardDoor, enterYard, walkYard, yardOpen, type Yard } from './yard'
import { estate, blockAt, floorName, roomName, entrance } from './estate'
import { advanceLift, atLift, callLift, inCar, pressFloor, skipLift } from './lift'
import {
  atRoom,
  currentBlock,
  elevation,
  exitHall,
  hallAim,
  LEVEL,
  lobby,
  onStairs,
  walkInside,
  type Visit,
} from './inside'
import { outcome, type Outcome } from './incidents'
import { Navigation, type Restriction } from '../world/navigation'
import { approaching, crossingResult, redEntry, type Crossing } from '../world/signals'
import { TrafficFlow, type Collision } from './traffic'
import {
  contactFloor,
  dispatchRound,
  itinerary,
  kitchenStage,
  orderName,
  record,
  shopLine,
  targetOf,
  type Activity,
  type Delivery,
  type Order,
  type Round,
} from './dispatch'

interface Stats {
  income: number
  count: number
  onTime: number
  km: number
  lights: number
  climbed: number
  breaks: number
  fines: number
  violations: number
  falls: number
  accepted: number
  damages: number
}

export interface IncidentState {
  crossing?: Crossing
  fall?: Collision & { at: number; severe: boolean }
  pursuit?: { node: number; at: number; charged: boolean; offense?: string }
  wrongMetres?: number
  dizzyUntil: number
  protectedUntil: number
  clearFrom?: { x: number; z: number; yard?: number }
  incident?: Outcome & { at: number; actorId?: number; speed: number }
  restriction?: Restriction
}
export const clearRoadState = (): IncidentState => ({ dizzyUntil: 0, protectedUntil: 0 })
export interface Save {
  version: 2
  road: IncidentState
  now: number
  shiftStart: number
  stats: Stats
  lifetime: number
  badReviews: number
  batch: number
  lastCall?: string
  handling?: number
  person: Pose
  bike?: Pose
  returnToBike?: boolean
  visit?: Visit
  online: boolean
  orders: Order[]
  round?: Round
  storm: boolean
  regulars: Record<number, number>
  assessment?: Assessment
  nextId: number
  active?: number
  history: Delivery[]
  salt: number
  payroll: Ledger
  lunch: 'before' | 'due' | 'taken'
  closed: boolean
  handover: number
  yard?: Yard
}

export type Cue = 'order' | 'done' | 'click' | 'talk' | 'light' | 'alert' | 'floor' | 'fall' | 'police' | 'bell'
export interface SpilledMeal {
  number: string
  food: string
  before: number
  total: number
}
export type RiderEvent =
  | { kind: 'spill'; meals: SpilledMeal[] }
  | { kind: 'late'; orders: Order[] }
  | { kind: 'review'; delivery: Delivery }
type Notify = (line: string, cue: Cue, event?: RiderEvent) => void
export interface Prompt {
  code: string
  label: string
  detail?: string
}
const pose = (): Pose => ({ ...START, yaw: START_YAW, speed: 0 })
const stats = (): Stats => ({
  income: 0,
  count: 0,
  onTime: 0,
  km: 0,
  lights: 0,
  climbed: 0,
  breaks: 0,
  fines: 0,
  violations: 0,
  falls: 0,
  accepted: 0,
  damages: 0,
})
const empty: Keys = new Set<string>()
export const freshSave = (spawn?: Pose, storm = false): Save => ({
  version: 2,
  road: clearRoadState(),
  now: MORNING,
  shiftStart: MORNING,
  stats: stats(),
  lifetime: 0,
  badReviews: 0,
  batch: 0,
  person: spawn ? { ...spawn } : pose(),
  online: true,
  orders: [],
  storm,
  regulars: {},
  nextId: 8,
  history: [],
  salt: Math.floor(Math.random() * 1e8),
  payroll: ledger(MORNING),
  lunch: 'before',
  closed: false,
  handover: 0,
})

export class Session {
  readonly nav = new Navigation()
  readonly rider: Rider
  // Optional steering help only supplies a direction. Throttle stays with the player.
  assist = false
  call?: Call
  lastBump = -Infinity
  revision = 0
  private nextCheck = 0
  constructor(
    public readonly data: Save = freshSave(),
    private notify: Notify = () => {},
    techniques: RideTechnique[] = [],
    readonly traffic = new TrafficFlow(true, (data.salt ?? 78644) + Math.floor(data.now)),
    readonly free = false
  ) {
    this.rider = new Rider(techniques)
    if (this.free) {
      data.online = false
      data.orders = []
      data.active = undefined
    }
    // An old courtyard used a different coordinate system. New saves resume
    // on the actual landing, beside the parked bike or with the photo open.
    if ((data.yard && data.yard.backing === undefined) || (data.visit && !data.visit.building)) {
      data.visit = undefined
      data.yard = undefined
    }
    data.storm ??= false
    data.regulars ??= {}
    data.stats.accepted ??= data.stats.count + data.orders.length
    data.stats.damages ??= 0
    data.salt ??= Math.floor(Math.random() * 1e8)
    data.payroll ??= Object.assign(ledger(data.now), {
      fees: data.stats.income + data.stats.fines,
      traffic: data.stats.fines,
      count: data.stats.count,
    })
    data.payroll.repairs ??= 0
    data.payroll.meals ??= 0
    // Legacy shifts kept only individual job IDs. Give historical dispatches
    // their original chronological order before numbering the open round.
    const prior = [...new Set(data.history.filter((o) => !o.batch).map((o) => o.created))].sort((a, b) => a - b)
    data.batch ??= prior.length + Number(data.orders.length > 0)
    data.badReviews ??=
      data.history.filter((o) => o.review > 0 && periodNumber(o.delivered) < data.payroll.month).length +
      Math.max(
        data.history.filter((o) => o.review > 0 && periodNumber(o.delivered) === data.payroll.month).length,
        Math.floor(data.payroll.reviews / 2)
      )
    data.lunch ??= data.now % DAY >= AFTERNOON ? 'taken' : 'before'
    data.closed ??= false
    data.handover ??= 0
    for (const job of [...data.orders, ...data.history]) {
      job.access ??= 'open'
      job.character ??= 'patient'
      job.allowance ??= job.deadline - job.created
      job.times.yard ??= 0
      job.building ??= 1
      if (!job.batch) {
        const active = data.orders.includes(job)
        job.batch = active ? data.batch : prior.indexOf(job.created) + 1
        job.part = active
          ? data.orders.indexOf(job) + 1
          : 1 + data.history.filter((o) => o.created === job.created && o.id < job.id).length
        job.price = 16 + (job.id % 65)
        const b = blockAt(job.home, job.building)
        if (job.floor > 1 && active) job.address = roomName(b, job.floor, 1 + (job.id % b.rooms))
      }
      job.dropRank ??= job.id
      job.handoff ??= job.floor === 1 || job.contact || job.access !== 'open' ? 'meet' : 'photo'
    }
    if (!data.round && data.orders.length) {
      data.round = {
        size: data.orders.length,
        ack: true,
        started: data.orders[0].created,
        from: data.orders[0].shop,
        to: data.orders.at(-1)!.home,
      }
    }
    this.nav.restriction = data.road.restriction
    this.data.person.speed = 0
    this.view.speed = 0
    this.schedule()
    this.assign()
    this.refresh()
  }

  get now() {
    return this.data.now
  }
  get wet() {
    return this.data.storm || raining(this.now)
  }
  get bags() {
    return this.data.orders.reduce((n, o) => n + Number(o.picked !== undefined), 0)
  }
  get tasks() {
    return itinerary(this.data.orders, this.data.active)
  }
  get visitOrder() {
    const v = this.data.visit
    if (v) return v.complete ? this.data.history.find((o) => o.id === v.id) : this.current
  }
  get photoMode() {
    return !!this.data.visit && !this.data.visit.complete && this.current?.placed !== undefined
  }
  jump(dest: Destination) {
    if (!this.free) return
    this.halt()
    this.data.person = landing(dest)
    this.data.bike = undefined
    this.data.road = clearRoadState()
    this.traffic.reset()
    this.refresh()
    this.notify('自由骑行 · ' + network.nearest(this.player).name, 'click')
  }
  get player() {
    return this.data.person
  }
  get view() {
    return this.data.visit?.person ?? this.data.yard?.person ?? this.player
  }
  get riding() {
    return !this.data.visit && (this.data.yard ? this.data.yard.mounted : !this.data.bike)
  }
  get breakTime() {
    return this.data.closed || (this.data.lunch === 'due' && !this.data.orders.length && !this.data.yard)
  }
  get bikeDistance() {
    const y = this.data.yard
    if (y?.bike) return distance(y.person, y.bike)
    return this.data.bike ? distance(this.player, this.data.bike) : 0
  }
  get current() {
    return this.data.orders.find((o) => o.id === this.data.active)
  }
  get target() {
    if (this.data.yard || this.data.visit) return
    const job = this.current
    return job && targetOf(job)
  }
  get atDoor() {
    return !!this.target && nearDoor(this.player, this.target)
  }
  get stopped() {
    return Math.abs(this.view.speed) < 0.28
  }
  get down() {
    return this.data.road.fall
  }
  get dizzy() {
    return clamp((this.data.road.dizzyUntil - this.now) / 186, 0, 1)
  }
  get detained() {
    return this.data.road.pursuit?.charged
  }
  get locked() {
    return !!(this.down || this.detained || this.data.road.incident)
  }
  get light() {
    return this.riding && !this.data.yard && !this.locked
      ? approaching(this.player, this.player.yaw, this.now)
      : undefined
  }
  get canSkipLight() {
    const l = this.light
    return l && l.red && l.gap < 28 && Math.abs(this.player.speed) < 1.55 && !this.data.road.pursuit
      ? l
      : undefined
  }
  get waitingShop() {
    const job = this.current
    return (
      !!job && !this.data.visit && this.stopped && this.atDoor && job.picked === undefined && job.ready > this.now
    )
  }
  get activity(): Activity {
    if (this.locked) return 'incident'
    const visit = this.data.visit
    if (visit) return visit.car && (atLift(visit) || inCar(visit)) ? 'lift' : 'stairs'
    if (this.data.yard) return 'yard'
    if (this.canSkipLight) return 'light'
    if (this.waitingShop) return 'shop'
    return 'travel'
  }

  private refresh() {
    this.revision++
    this.nav.update(this.player, this.target, true)
    this.data.road.restriction = this.nav.restriction
  }
  private guideGate() {
    const job = this.current
    if (
      !job ||
      job.picked === undefined ||
      job.floor === 1 ||
      job.access === 'gate' ||
      this.data.yard ||
      this.data.returnToBike ||
      !this.assist ||
      (this.riding && !estate(job.home).rideIn)
    )
      return
    const site = places[job.home]
    if (
      this.nav.turns.length !== 1 ||
      Math.min(distance(this.player, site.stop), distance(this.player, site.door) - 2.57) > 2.8
    )
      return
    this.nav.turns[0] = { ...localPoint(site.door, site.facing, 0, 0.78), street: site.street, action: 'arrive' }
  }

  private assign() {
    const d = this.data
    if (this.free || !d.online || d.orders.length || this.breakTime || d.yard || d.visit) return
    d.batch++
    d.orders = dispatchRound(d)
    d.active = d.orders[0].id
    d.nextId += d.orders.length
    d.stats.accepted += d.orders.length
    d.round = {
      size: d.orders.length,
      started: d.now,
      ack: false,
      from: d.orders[0].shop,
      to: this.tasks.at(-1)!.place.id,
    }
    for (const job of d.orders) record(job, this.player, d.now, 'travel')
    if (this.revision) this.notify(`站点派单 · ${d.orders.length} 联单，${d.orders.length * 2} 个任务点`, 'order')
  }

  /** A skip advances the other road users, never just one order's timer. */
  advance(seconds: number, activity = this.activity) {
    if (!(seconds > 0) || !Number.isFinite(seconds) || this.breakTime) return
    if (!this.free) seconds = Math.min(seconds, CLOSING - mod(this.now, DAY))
    if (seconds > 100 || this.data.visit || this.data.yard) this.traffic.reset()
    else {
      for (let t = 0; t < seconds; t += 0.075)
        this.traffic.step(motionTime(Math.min(0.075, seconds - t)), this.now + t, this.player, false, this.wet)
      this.traffic.honks.length = 0
    }
    // Fast-forward the world, not the audio cursor of a live call.
    this.tick(seconds, activity, 0)
  }

  private tick(seconds: number, activity: Activity, realSeconds: number) {
    const start = this.now
    const d = this.data
    if (!this.free) seconds = Math.min(seconds, CLOSING - mod(d.now, DAY))
    d.now += seconds
    if (d.visit?.car) {
      const event = advanceLift(d.visit, d.now)
      if (event) {
        const name = floorName(currentBlock(d.visit), d.visit.floor)
        const message =
          event === 'depart'
            ? '没赶上这趟，需重新呼梯'
            : event === 'missed'
              ? `电梯满员 · 已等 ${d.visit.car.missed} 趟`
              : event === 'stop'
                ? `${name} 楼 · 有人下梯`
                : event === 'open'
                  ? '电梯到了，请走进轿厢'
                  : `${name} 楼到了，请走出电梯`
        this.notify(message, event === 'missed' || event === 'depart' ? 'alert' : 'floor')
        this.revision++
      }
    }
    const c = this.call
    if (c) c.elapsed += realSeconds
    if (c && !c.resolved && callIndex(c) >= c.lines.length) {
      c.resolved = true
      const job = d.orders.find((o) => o.id === c.id)
      d.lastCall = c.result
      if (job) job.callResult = c.result
      if (job && c.spill && job.spill === c.spill) {
        job.explained = true
        job.remedy = undefined
        d.handling = job.id
      }
      if (job && c.agreement) {
        const { reply, floor, wait } = c.agreement
        job.contact = { reply, floor, meetAt: job.contact?.floor === floor ? job.contact.meetAt : d.now + wait }
      }
      this.revision++
    }
    if (c?.resolved && c.elapsed > c.ends.at(-1)! + 2.4) this.call = undefined
    if (activity === 'light') d.stats.lights += seconds
    const pursuit = d.road.pursuit
    if (pursuit && !pursuit.charged && d.now >= pursuit.at + 2.2) {
      this.halt()
      pursuit.charged = true
      d.stats.income -= 10
      d.stats.fines += 10
      d.payroll.traffic += 10
      this.revision++
      this.notify(`交警：${pursuit.offense ?? '闯红灯'}，请靠边。 本班收入 −¥10`, 'police')
    }
    let expired: Order[] | undefined
    for (const job of d.orders) {
      record(job, this.player, start, activity, d.visit?.floor)
      job.times[activity] += seconds
      if (start < job.ready && d.now >= job.ready && job.picked === undefined) {
        this.notify(`${orderName(job)} ${places[job.shop].name} 已出餐`, 'order')
        this.revision++
      }
      if (start < job.deadline && d.now >= job.deadline) {
        expired ??= []
        expired.push(job)
      } else if (start < job.deadline - 45 && d.now >= job.deadline - 45) {
        this.notify(`${orderName(job)} 距截止还有 45 秒`, 'alert')
      }
    }
    if (expired) {
      this.revision++
      this.notify(`${expired.map(orderName).join('、')} 已超时，请联系顾客说明情况`, 'alert', {
        kind: 'late',
        orders: expired,
      })
    }
    this.schedule()
  }

  private schedule() {
    if (this.free) return
    const d = this.data,
      time = mod(d.now, DAY)
    if (time >= CLOSING - 0.000001 && !d.closed) {
      d.closed = true
      d.handling = undefined
      d.handover = d.orders.length
      d.online = false
      d.round = undefined
      d.orders = []
      d.active = undefined
      d.visit = undefined
      d.yard = undefined
      this.call = undefined
      this.halt()
      this.refresh()
      return
    }
    if (!d.closed && time >= LUNCH && d.lunch === 'before') {
      d.lunch = 'due'
      d.online = false
      this.revision++
      this.notify('午休到点，暂停派单。送完手里的餐就能休息。', 'talk')
    }
    if (!d.closed && time >= AFTERNOON && d.lunch === 'due') {
      d.lunch = 'taken'
      d.online = true
      this.assign()
      this.refresh()
    }
  }

  private roadRules(before: { x: number; z: number }, light: ReturnType<typeof approaching>) {
    const d = this.data,
      state = d.road
    const street = network.nearest(d.person),
      side = lateral(street, d.person),
      t = along(street, d.person)
    const movement = along(street, d.person) - along(street, before)
    const job = this.current
    if (
      job?.shortcut &&
      this.target &&
      !this.nav.restriction &&
      this.now >= this.nextCheck &&
      this.player.speed > 1
    ) {
      this.nextCheck = this.now + 0.68
      const restriction = this.nav.detour(this.player, this.target, job.shortcut)
      if (restriction) {
        state.restriction = restriction
        job.shortcut = undefined
        this.revision++
        this.notify(
          `${network.roads[restriction.street].name} · ${restriction.reason === 'closure' ? '临时施工，骑行不通' : '临时单行，原路线会逆行'}，绕行 ${restriction.extra} 米`,
          'alert'
        )
      }
    }
    if (
      street.kind !== 'alley' &&
      Math.abs(side) > 1 &&
      Math.abs(side) < street.half &&
      movement * side < 0 &&
      t > street.a.radius &&
      street.len - t > street.b.radius
    ) {
      const last = state.wrongMetres ?? 0
      state.wrongMetres = last + Math.abs(movement)
      if (last < 8 && state.wrongMetres >= 8) this.notify('正在逆行，请回到右侧车道', 'alert')
      const cop = [street.a, street.b].find((n) => n.police && distance(n, d.person) < 49)
      if (!this.free && cop && state.wrongMetres > 13 && !state.pursuit && last < 90) {
        state.pursuit = { node: cop.id, at: d.now, charged: false, offense: '逆行' }
        state.wrongMetres = 100
        d.stats.violations++
        this.revision++
        this.notify('交警：逆行的电动车，请靠边！', 'police')
      }
    } else if (distance(d.person, before) > 0.001 && Math.abs(side) > 1) state.wrongMetres = 0
    if (!state.crossing && light?.red)
      state.crossing = redEntry(before, this.player, light.road, light.node, d.now)
    if (!state.crossing) return
    const outcome = crossingResult(state.crossing, this.player)
    if (outcome === 'pending') return
    const node = network.nodes[state.crossing.node]
    state.crossing = undefined
    if (outcome === 'clear') return
    d.stats.violations++
    this.revision++
    if (!this.free && node.police && !state.pursuit) {
      state.pursuit = { node: node.id, at: this.now, charged: false }
      this.notify('交警：前面的电动车，请靠边停车！', 'police')
    } else this.notify('闯红灯 · 注意横向来车', 'alert')
  }

  private respond(hit: Collision) {
    const d = this.data
    const result = outcome(hit, this.wet, seeded(d.salt + Math.floor(this.now * 503) + (hit.actorId ?? 0)))
    const actor = (d.yard?.residents ?? this.traffic.actors).find((a) => a.id === hit.actorId)
    if (actor && (hit.kind === 'pedestrian' || hit.kind === 'rider')) {
      actor.reaction = { age: 0, fallen: result.otherDown, side: hit.side }
    }
    if (!result.seconds) {
      if (this.now - this.lastBump > 2.3) {
        this.lastBump = this.now
        this.view.speed *= 0.64
        this.notify(`${result.label} · ${Math.round(hit.speed * 3.6)} km/h，注意间距`, 'alert')
      }
      return
    }
    this.halt()
    let event: RiderEvent | undefined
    if (result.riderDown) {
      const before = new Map(d.orders.map((o) => [o.id, o.spill ?? 0]))
      const damage = spillMeals(
        d.orders,
        result.severe,
        seeded(d.salt + Math.floor(this.now * 719) + d.stats.falls)
      )
      if (damage.length) {
        const meals = damage.map((o) => ({
          number: orderName(o),
          food: o.food,
          before: before.get(o.id)!,
          total: o.spill!,
        }))
        event = { kind: 'spill', meals }
        d.handling = damage[0].id
        d.lastCall = `餐箱受损 · ${meals.map((m) => `${m.number} 洒出 ${m.total}%`).join('，')}`
      }
      d.road.fall = { ...hit, at: this.now, severe: result.severe }
      d.stats.falls++
    }
    d.road.incident = { ...result, at: this.now, actorId: hit.actorId, speed: hit.speed }
    d.stats.damages += result.compensation
    d.stats.income -= result.compensation
    d.payroll.repairs += result.compensation
    this.revision++
    this.notify(
      `${result.label} · 相对速度 ${Math.round(hit.speed * 3.6)} km/h${result.compensation ? ` · 赔偿 ¥${result.compensation}` : ''}`,
      'fall',
      event
    )
  }

  private get vulnerable() {
    const state = this.data.road
    if (
      state.clearFrom &&
      (state.clearFrom.yard !== this.data.yard?.home || distance(state.clearFrom, this.view) >= 2.8)
    )
      state.clearFrom = undefined
    return this.riding && !this.locked && !state.clearFrom && this.now >= state.protectedUntil
  }

  step(dt: number, rate: number, keys: Keys = empty) {
    if (dt <= 0 || rate <= 0 || this.breakTime) return
    const d = this.data
    const motion = motionTime(dt * rate)
    const substeps = Math.max(1, Math.ceil(motion * 60))
    const slice = motion / substeps
    for (let i = 0; i < substeps; i++) {
      if (this.breakTime) break
      const activity = this.activity
      const realDt = dt / substeps
      this.guideGate()
      if ((d.visit || d.yard) && controls(keys).steer) this.assist = false
      if (d.visit) {
        const v = d.visit,
          floor = v.floor
        if (!this.photoMode) walkInside(v, this.visitOrder!, keys, slice, realDt, this.assist)
        if (exitHall(v)) this.exitBuilding(false)
        else if (floor !== v.floor) {
          if (v.floor > floor) d.stats.climbed++
          this.notify(
            `${floorName(currentBlock(v), v.floor)} 楼${contactFloor(this.visitOrder!) === v.floor ? ' · 目标楼层' : ''}`,
            'floor'
          )
          this.revision++
        }
      } else if (d.yard) {
        const y = d.yard
        const { travel, hit } = walkYard(y, this.locked ? empty : keys, slice, this.assist, realDt, this.rider)
        if (d.yard.mounted) d.stats.km += travel / 1000
        if (hit && this.vulnerable) this.respond(hit)
        if (!this.locked && atYardDoor(y) && controls(keys).throttle) {
          if (y.returning && !y.bike) this.exitCompound()
          else if (
            !y.returning &&
            !y.mounted &&
            this.current?.access === 'open' &&
            (this.assist || Math.cos(y.person.yaw + blockAt(y.home, y.building).yaw) > 0.12)
          )
            this.enter()
        }
      } else if (d.bike) this.walk(keys, slice, realDt)
      else if (!this.locked) {
        const light = this.light
        const before = { x: this.player.x, z: this.player.z }
        if (controls(keys).steer) this.assist = false
        const job = this.current
        d.stats.km +=
          this.rider.step(this.player, keys, slice, {
            wet: this.wet,
            hurt: this.dizzy > 0.35,
            bags: this.bags,
            route: this.nav,
            assist: this.assist,
            parkAtGate: job?.picked !== undefined && (job.access === 'gate' || !estate(job.home).rideIn),
            steer: 1 / rate,
          }) / 1000
        const block = this.nav.restriction
        if (
          block &&
          distance(block, this.player) < 1.55 &&
          Math.cos(this.player.yaw - block.yaw) > 0.4 &&
          this.player.speed > 0
        ) {
          Object.assign(this.player, before)
          this.player.speed = 0
          if (this.now - this.lastBump > 3) {
            this.lastBump = this.now
            this.notify('临时禁行，按更新后的路线绕行或下车推行', 'alert')
          }
        }
        this.roadRules(before, light)
      }
      if (!d.visit && !d.yard) {
        const vulnerable = this.vulnerable
        const hit = this.traffic.step(slice, d.now, this.player, vulnerable, this.wet, realDt) ?? this.rider.hit
        if (hit && vulnerable) this.respond(hit)
        const job = this.current
        if (
          job?.picked !== undefined &&
          job.access !== 'gate' &&
          job.floor > 1 &&
          !this.locked &&
          !d.road.pursuit &&
          !d.returnToBike &&
          controls(keys).throttle
        ) {
          const door = places[job.home]
          const approach = localOffset(door.door, door.facing, d.person)
          const through =
            Math.abs(approach.x) < 1.19 && approach.z > 0 && Math.cos(d.person.yaw + door.facing) > 0.12
          if (through) {
            if (this.riding && !estate(job.home).rideIn) {
              if (approach.z < 2.25) this.halt()
            } else if (approach.z < 1.1) this.enterCompound(job)
          }
        }
      }
      this.nav.update(this.player, this.target)
      this.tick(slice * BASE_RATE, activity, realDt)
    }
  }

  toggleAssist() {
    if (this.free) return
    this.assist = !this.assist
    this.refresh()
    this.notify(this.assist ? '辅助转向开启 · 按住前进，手动转向可接管' : '已切回手动转向', 'click')
  }

  halt() {
    this.view.speed = this.player.speed = 0
    if (this.data.yard) this.data.yard.backing = 0
    this.rider.reset()
  }

  private walk(keys: Keys, dt: number, realDt: number) {
    const { steer, throttle, reverse } = controls(keys)
    const p = this.player
    if (steer) this.assist = false
    const kerb = this.nav.turns[0]
    const next =
      this.data.returnToBike && this.data.bike
        ? this.bikeDistance > 3.5 && kerb && distance(kerb, p) < 7
          ? kerb
          : this.data.bike
        : kerb
    let forward = throttle - reverse
    if (this.assist && next && throttle) {
      const offset = angleDiff(bearing(p, next), p.yaw)
      p.yaw += clamp(offset, -realDt * 2.8, realDt * 2.8)
      if (Math.abs(offset) > 0.25 || (this.data.returnToBike && this.bikeDistance < 1.48)) forward = 0
    } else p.yaw += steer * realDt * 2.48
    p.speed = damp(p.speed, forward * 3.92, 18, dt)
    slide(p, Math.sin(p.yaw) * p.speed * dt, -Math.cos(p.yaw) * p.speed * dt, passable)
  }

  select(id: number) {
    if (this.data.active === id) return
    if (this.data.visit || this.data.yard) {
      this.notify('先走出小区再切换订单', 'alert')
      return
    }
    const next = this.data.orders.find((o) => o.id === id)
    if (next?.picked !== undefined && this.bags < this.data.orders.length) {
      this.notify('这趟先取齐所有餐，再按路线配送。', 'click')
      return
    }
    if (next) {
      this.data.active = id
      this.nav.restriction = undefined
      this.refresh()
    }
  }

  acknowledge() {
    const round = this.data.round
    if (round && !round.ack) {
      round.ack = true
      this.revision++
      this.notify(`收到，${round.size} 单 · 先取后送，所有订单同时计时`, 'talk')
    }
  }

  toggleOnline() {
    const d = this.data
    if (this.free) return
    if (d.closed || d.lunch === 'due') {
      this.notify('已到休息时间，暂不接新单', 'talk')
      return
    }
    d.online = !d.online
    this.assign()
    this.refresh()
    this.notify(d.online ? '已上线，开始接单' : '已暂停派单，手上的订单仍在计时', 'click')
  }

  transfer() {
    const job = this.current
    if (!job || job.picked !== undefined || this.data.visit || this.data.yard || this.locked) return
    this.remove(job)
    this.notify(`${orderName(job)} 已由附近骑手接手`, 'talk')
  }

  private remove(job: Order) {
    const d = this.data
    d.orders = d.orders.filter((o) => o.id !== job.id)
    if (d.active === job.id) d.active = itinerary(d.orders)[0]?.order.id
    if (d.handling === job.id) d.handling = d.orders.find((o) => o.spill && !o.remedy)?.id
    if (!d.orders.length) d.round = undefined
    if (this.call?.id === job.id) this.call = undefined
    this.nav.restriction = undefined
    this.assign()
    this.refresh()
  }

  rest(nextDay: boolean) {
    const d = this.data
    if (!d.closed && (this.locked || d.road.pursuit || d.yard)) {
      this.notify('先处理路上的情况再休息', 'alert')
      return false
    }
    if (d.orders.length) {
      this.notify('请先暂停派单，送完或转出手上的订单', 'alert')
      return false
    }
    this.halt()
    nextDay = nextDay || d.closed
    this.traffic.reset()
    this.call = undefined
    if (nextDay) {
      d.now += DAY - mod(d.now, DAY) + MORNING
      d.storm = seeded(d.salt + Math.imul(Math.floor(d.now / DAY), 954731))() < 0.13
      if (periodNumber(d.now) !== d.payroll.month) d.payroll = ledger(d.now, d.payroll.bank + monthly(d.payroll))
      d.closed = false
      d.lunch = 'before'
      d.handover = 0
      d.yard = undefined
      d.visit = undefined
      d.shiftStart = d.now
      d.stats = stats()
      d.person = randomStart()
      d.bike = undefined
      d.returnToBike = undefined
      d.road = clearRoadState()
    } else {
      const time = mod(d.now, DAY)
      if (d.lunch === 'due' || (time < LUNCH && time + 1800 >= LUNCH)) {
        d.now += AFTERNOON - time
        d.lunch = 'taken'
      } else d.now += Math.min(1800, CLOSING - time)
      d.stats.breaks++
      this.schedule()
      if (d.closed) return true
    }
    d.online = true
    this.assign()
    this.refresh()
    this.notify(nextDay ? '10:00 上班，平安出发' : '休息结束，已重新上线', 'order')
    return true
  }

  get damaged() {
    return this.data.orders.find((o) => o.id === this.data.handling && o.spill && !o.remedy)
  }
  contact(id?: number) {
    const job = id === undefined ? (this.damaged ?? this.current) : this.data.orders.find((o) => o.id === id)
    if (
      !job ||
      this.locked ||
      this.photoMode ||
      (this.data.yard?.returning && !job.spill) ||
      (this.call && !this.call.resolved)
    )
      return
    const visit = this.data.visit
    this.call = callFor(
      job,
      this.now,
      visit?.id === job.id ? Math.min(job.floor, visit.floor + Number(onStairs(visit))) : 1
    )
    this.revision++
  }
  handleSpill(id: number, choice: 'continue' | 'cancel' | 'repay') {
    const d = this.data,
      o = d.orders.find((task) => task.id === id)
    if (!o?.spill || o.remedy || this.locked || (this.call && !this.call.resolved)) return
    if (!o.explained && choice !== 'continue') return
    o.remedy = choice
    d.handling = d.orders.find((t) => t.spill && !t.remedy)?.id
    this.revision++
    if (choice === 'continue') {
      d.lastCall = `${orderName(o)} · ${o.explained ? '已说明洒餐，继续配送' : '未解释洒餐，送达会收到差评'}`
      return
    }
    const result = settle(o, this.now)
    d.payroll.meals += o.price
    if (choice === 'repay') {
      d.payroll.fees += o.fee
      d.payroll.count++
      d.stats.count++
      d.lifetime++
      if (this.now <= o.deadline) d.stats.onTime++
    }
    d.stats.income += result.amount
    record(o, this.player, this.now, 'incident', d.visit?.floor, true)
    d.history.unshift({ ...o, delivered: this.now, ...result })
    d.history.length = Math.min(d.history.length, 48)
    if (d.history[8]) d.history[8].photo = undefined
    d.lastCall = `${orderName(o)} · ${result.verdict} · 餐费 −¥${o.price}${choice === 'repay' ? `，配送费 +¥${o.fee}` : ''}`
    if (this.current === o && d.yard) {
      d.yard.returning = true
      if (d.visit) d.visit.complete = true
    }
    if (choice === 'repay' && d.lifetime % REVIEW_INTERVAL === 0)
      d.assessment = assess(d.history, d.stats.accepted, d.lifetime / REVIEW_INTERVAL)
    this.remove(o)
    this.advance(choice === 'repay' ? 38 : 21, 'incident')
    this.notify(d.lastCall, 'done')
  }

  helpKitchen() {
    const d = this.data,
      job = this.current
    if (!job || !this.waitingShop || job.assisted) return
    job.assisted = true
    const trust = d.regulars[job.shop] ?? 0
    d.regulars[job.shop] = Math.min(5, trust + 1)
    const helped = seeded(d.salt + job.id * 12887)() < 0.56 + trust * 0.105
    this.advance(8, 'shop')
    const saving = Math.max(0, Math.min(Math.floor(job.ready - this.now), 19 + trust * 12))
    if (helped) job.ready = Math.max(d.now, job.ready - saving)
    this.revision++
    this.notify(
      helped ? `店员：谢啦！帮你催过了，能快 ${saving} 秒。` : '店员：谢谢帮忙打包。锅还没腾出来，下次来找我。',
      'talk'
    )
  }

  report() {
    if (this.photoMode) {
      this.current!.photo = undefined
      this.revision++
      return
    }
    const job = this.current
    if (!job || !this.waitingShop || job.extra) {
      this.notify('到店等餐时，每单可以报备一次', 'alert')
      return
    }
    job.extra = Math.min(180, Math.ceil(job.ready - this.now))
    job.deadline += job.extra
    this.revision++
    this.notify(`${orderName(job)} 等餐已报备，补时 ${duration(job.extra)}`, 'done')
  }

  skip() {
    if (this.locked) return
    const light = this.canSkipLight
    const v = this.data.visit,
      job = this.current
    let seconds = 0,
      label = ''
    if (v?.car && (atLift(v) || inCar(v)) && skipLift(v, this.now) > 0) {
      seconds = skipLift(v, this.now)
      label = inCar(v) ? '乘梯' : '候梯'
    } else if (v?.complete && v.floor > 1 && !inCar(v)) {
      this.exitBuilding(true)
      return
    } else if (light && !this.waitingShop) {
      seconds = light.left
      label = '红灯'
    } else if (job?.trickEnd && this.now < job.trickEnd) {
      seconds = job.trickEnd - this.now
      label = '等顾客回来'
    } else if (
      v &&
      job?.contact &&
      job.handoff === 'meet' &&
      v.floor === job.contact.floor &&
      job.contact.meetAt > this.now
    ) {
      seconds = job.contact.meetAt - this.now
      label = '等顾客'
    } else if (
      job?.contact &&
      job.access !== 'open' &&
      job.contact.meetAt > this.now &&
      ((job.access === 'gate' && this.atDoor) || (this.data.yard && atYardDoor(this.data.yard)))
    ) {
      seconds = job.contact.meetAt - this.now
      label = '等顾客'
    } else if (this.waitingShop && job) {
      seconds = job.ready - this.now
      label = '等餐'
    }
    if (seconds <= 0) return
    this.halt()
    this.advance(seconds)
    this.revision++
    if (v?.car || this.data.closed) return
    this.notify(`${label}用时 ${duration(seconds)} · ${this.data.orders.length} 单同步计时`, 'light')
  }

  mount() {
    if (this.locked || this.data.road.pursuit || this.data.visit) return
    if (this.riding && this.rider.rushing) {
      this.notify('先减速再下车', 'alert')
      return
    }
    this.halt()
    const d = this.data
    if (d.yard) {
      const y = d.yard
      if (y.mounted) {
        y.parkedAtDoor = false
        y.bike = { ...y.person }
        for (const sign of [-1, 1]) {
          const x = y.person.x + Math.cos(y.person.yaw) * 1.21 * sign,
            z = y.person.z + Math.sin(y.person.yaw) * 1.21 * sign
          if (yardOpen(estate(y.home), x, z)) {
            Object.assign(y.bike, { x, z })
            break
          }
        }
        y.mounted = false
        this.notify('已停车，记得回来取车。', 'talk')
      } else if (y.bike) {
        if (this.bikeDistance > 2.55) {
          this.notify(`先走回停车处 · ${Math.ceil(this.bikeDistance)} 米`, 'click')
          return
        }
        y.person = { ...y.bike, yaw: y.returning ? Math.PI : y.bike.yaw }
        y.bike = undefined
        y.mounted = true
      } else this.notify('车停在小区外，出门后再上车。', 'talk')
      this.refresh()
      return
    }
    if (d.bike) {
      if (this.bikeDistance > 2.35) {
        this.notify(`离车还有 ${Math.ceil(this.bikeDistance)} 米，请走到车旁再上车`, 'talk')
        return
      }
      d.person = { ...d.bike }
      d.bike = undefined
      d.returnToBike = undefined
    } else {
      d.bike = { ...this.player }
      const p = this.player
      const x = p.x + Math.cos(p.yaw) * 1.16,
        z = p.z + Math.sin(p.yaw) * 1.16
      if (passable(x, z)) {
        p.x = x
        p.z = z
      } else if (passable(p.x - Math.cos(p.yaw) * 1.16, p.z - Math.sin(p.yaw) * 1.16)) {
        p.x -= Math.cos(p.yaw) * 1.16
        p.z -= Math.sin(p.yaw) * 1.16
      }
    }
    this.refresh()
  }

  changeYardTarget() {
    const y = this.data.yard
    if (!y || this.data.visit || !this.current || this.current.home !== y.home) return
    y.returning = !y.returning
    this.revision++
  }

  liftButton(direction: number) {
    const v = this.data.visit
    if (!v || this.photoMode || !callLift(v, this.now, this.data.storm, direction)) return
    this.revision++
    this.notify(
      v.crowd > 7 ? '电梯厅挤满了人，可能要等几趟。' : direction > 0 ? '已呼叫上行电梯' : '已呼叫下行电梯',
      'click'
    )
  }
  floorButton(floor: number) {
    const v = this.data.visit
    if (!v || !pressFloor(v, floor, this.now)) return
    this.revision++
    this.notify(
      `已选 ${floorName(currentBlock(v), floor)} 楼${v.car!.stops.length > 1 ? ' · 途中有其他乘客停靠' : ''}`,
      'floor'
    )
  }
  private enterCompound(job: Order) {
    const d = this.data
    const y = enterYard(job, this.riding, d.salt + job.id)
    d.yard = y
    const gate = places[job.home]
    const off = localOffset(gate.door, gate.facing, d.person)
    y.person.x += off.x
    y.person.z += off.z - 0.43
    y.person.yaw = angleDiff(d.person.yaw, -gate.facing)
    y.person.speed = Math.min(5.35, d.person.speed)
    d.person.speed = 0
    this.refresh()
    this.notify(`${y.mounted ? '请骑到楼下停车' : '步行进入'} · ${job.building} 号楼 ${job.address}`, 'talk')
  }
  private exitCompound() {
    const d = this.data,
      y = d.yard!,
      home = places[y.home]
    d.yard = undefined
    const side = y.person.x - estate(y.home).gate.x
    const pos = localPoint(home.door, home.facing, clamp(side, -0.95, 0.95), 1.28)
    d.returnToBike = !!d.bike
    Object.assign(d.person, passable(pos.x, pos.z) ? pos : home.stop, { yaw: Math.PI - home.facing })
    this.halt()
    this.assign()
    this.refresh()
    this.notify(d.bike ? '回到车旁按 F 上车' : '已驶出小区', 'talk')
  }
  private exitBuilding(skip: boolean) {
    const d = this.data,
      v = d.visit!,
      y = d.yard!
    const seconds = skip ? Math.ceil(Math.max(0, elevation(v) / LEVEL) * 7) : 0
    if (seconds) this.advance(seconds, 'stairs')
    if (d.closed) return
    y.returning = !!v.complete
    const b = blockAt(y.home, y.building)
    const exit = localPoint(entrance(b), b.yaw, skip ? 0 : v.person.x, skip ? 1.24 : 0.39)
    Object.assign(y.person, exit, {
      yaw: (skip ? Math.PI : v.person.yaw) - b.yaw,
      speed: skip ? 0 : v.person.speed,
    })
    d.visit = undefined
    this.refresh()
    this.notify(seconds ? `步行下楼 · 用时 ${duration(seconds)}` : '已走出单元门', 'floor')
  }

  private enter() {
    const y = this.data.yard!,
      b = blockAt(y.home, y.building)
    const speed = y.person.speed
    this.halt()
    const v = (this.data.visit = lobby(this.current!))
    v.person.yaw = angleDiff(y.person.yaw, -b.yaw)
    v.person.z = 3.25
    v.person.speed = Math.min(2.72, speed)
    v.person.x = localOffset(b, b.yaw, y.person).x
    this.refresh()
    this.notify('正前方电梯，右侧楼梯。', 'talk')
  }

  takePhoto(jpeg: string) {
    if (!this.photoMode || !jpeg.startsWith('data:image/jpeg;base64,') || jpeg.length > 100000) return
    this.current!.photo = jpeg
    this.revision++
    this.notify('已拍照，核对门牌和餐袋', 'click')
  }

  private inside(v: Visit, job: Order) {
    if (onStairs(v)) return
    if (inCar(v)) {
      this.floorButton(v.complete ? 1 : contactFloor(job))
      return
    }
    if (!v.complete && atRoom(v, job)) {
      if (job.handoff === 'bell' && !job.rang) {
        job.rang = true
        this.revision++
        this.notify('叮咚！门内传来一阵脚步声。', 'bell')
        return
      }
      if (job.handoff === 'photo' && job.placed === undefined) {
        this.halt()
        job.placed = this.now
        this.revision++
        return
      }
      if (job.handoff === 'photo' && !job.photo) return
      if (job.handoff === 'meet' && job.contact && this.now < job.contact.meetAt) {
        this.notify('顾客正在赶来，按 Enter 跳过等候', 'click')
        return
      }
      this.deliver(job)
      return
    }
    if (!atLift(v)) {
      this.notify(this.prompt()?.label ?? '到电梯口按 E', 'click')
      return
    }
    this.liftButton((v.complete ? 1 : contactFloor(job)) > v.floor ? 1 : -1)
  }

  interact() {
    if (this.breakTime) return
    const state = this.data.road
    if (state.incident || state.fall) {
      const incident = state.incident,
        severe = state.fall?.severe
      const fell = !!state.fall
      const seconds = incident?.seconds ?? (severe ? 36 : 14)
      this.advance(seconds, 'incident')
      state.fall = undefined
      state.incident = undefined
      state.protectedUntil = this.now + 0.45
      state.clearFrom = { x: this.view.x, z: this.view.z, yard: this.data.yard?.home }
      if (fell) state.dizzyUntil = Math.max(state.dizzyUntil, this.now + (severe ? 186 : 48))
      this.refresh()
      this.notify(
        `${fell ? (severe ? '头还有点晕，慢点骑。' : '膝盖擦伤，扶起了车。') : '已处理完毕。'}用时 ${duration(seconds)}`,
        'talk'
      )
      return
    }
    if (state.pursuit) {
      if (!this.detained) return
      this.advance(60, 'incident')
      state.pursuit = undefined
      state.protectedUntil = this.now + 1.5
      this.refresh()
      this.notify('处理用时 1 分钟 · 订单继续计时', 'talk')
      return
    }
    const job = this.current
    const v = this.data.visit
    const yard = this.data.yard
    if (v) {
      this.inside(v, this.visitOrder!)
      return
    }
    if (yard) {
      if (!atYardDoor(yard)) {
        this.notify('先走到标记处，按 G 可辅助转向', 'click')
        return
      }
      if (yard.returning) {
        if (yard.bike) {
          this.mount()
          return
        }
        this.exitCompound()
      } else if (job) {
        if (yard.mounted) return
        if (job.access === 'lobby') this.waitForOwner(job)
      }
      return
    }
    if (!job) {
      if (!this.free && !this.data.online) this.toggleOnline()
      return
    }
    if (!this.atDoor) {
      this.notify('沿引导线前往目标', 'click')
      return
    }
    if (this.riding && this.rider.rushing) {
      this.notify('速度太快，先刹车', 'alert')
      return
    }
    this.halt()
    if (job.picked === undefined) {
      if (job.ready > this.now) {
        this.notify('餐还没好，可以按 R 报备，或按 Enter 等到出餐', 'talk')
        return
      }
      job.picked = this.now
      if (this.call?.id === job.id) this.call = undefined
      if (this.data.round) this.data.round.ack = true
      record(job, this.player, this.now, 'travel', 0, true)
      const next = itinerary(this.data.orders)[0]
      this.data.active = next.order.id
      this.notify(
        next.pickup
          ? `${shopLine(job)} 下一站取餐：${next.place.name}`
          : `${this.bags} 份已取齐，送往 ${next.place.name}`,
        'talk'
      )
      this.refresh()
    } else if (job.access === 'gate') this.waitForOwner(job)
    else if (job.floor > 1) {
      this.notify(estate(job.home).rideIn ? '对准门岗，向前骑入' : '请在门口按 F 下车，步行进入', 'click')
    } else this.deliver(job)
  }

  private waitForOwner(job: Order) {
    if (!job.contact) {
      this.notify(
        job.access === 'gate' ? '保安：外卖不能进，请业主下楼。' : '门禁未开放，请联系顾客下楼。',
        'talk'
      )
      this.contact(job.id)
    } else if (job.contact.meetAt > this.now) this.notify('按 Enter 等候顾客', 'click')
    else this.deliver(job)
  }

  private deliver(job: Order) {
    const d = this.data,
      v = d.visit
    if (job.character === 'pelican') {
      if (!job.trickEnd) {
        job.trickEnd = this.now + (job.trick === 'circle' ? 24 : job.trick === 'hide' ? 38 : 15)
        this.notify(
          job.trick === 'circle'
            ? '它绕着楼道跑了一圈，餐还在你手里。'
            : job.trick === 'hide'
              ? '它躲开了，得等它回来。'
              : '它歪着头，一遍遍检查餐袋。',
          'alert'
        )
        this.revision++
        return
      }
      if (this.now < job.trickEnd) {
        this.notify('按 Enter 等它回来', 'click')
        return
      }
    }
    const inTime = this.now <= job.deadline
    const result = settle(job, this.now),
      { amount } = result
    const book = d.payroll
    book.count++
    book.fees += job.fee
    book.late += result.late
    book.reviews += result.review
    if (result.review > 0) d.badReviews++
    this.halt()
    record(job, this.player, this.now, this.activity, v?.floor, true)
    d.history.unshift({ ...job, delivered: this.now, ...result })
    d.history.length = Math.min(48, d.history.length)
    // Bound localStorage even after a month of photographic deliveries.
    if (d.history[8]) d.history[8].photo = undefined
    d.stats.income += amount
    d.stats.count++
    d.lifetime++
    if (inTime) d.stats.onTime++
    if (d.lifetime % REVIEW_INTERVAL === 0)
      d.assessment = assess(d.history, d.stats.accepted, d.lifetime / REVIEW_INTERVAL)
    if (v) {
      v.complete = true
      v.car = undefined
      v.crowd = 0
    }
    if (d.yard) {
      d.yard.returning = true
      d.yard.person.yaw = Math.PI
    }
    this.remove(job)
    this.notify(
      `${job.handoff === 'meet' || job.handoff === 'bell' ? job.customer + ' 已收餐' : job.photo ? '送达照片已留存' : '餐已放门口'} · 实收 ¥${amount} · ${result.verdict}${result.late ? ` · 超时扣 ¥${result.late}` : ''}${result.review ? ' · 差评扣 ¥2' : ''}`,
      result.review ? 'alert' : 'done',
      result.review ? { kind: 'review', delivery: d.history[0] } : undefined
    )
  }

  private floorPrompt(v: Visit, job: Order): Prompt {
    const target = v.complete ? 1 : contactFloor(job)
    if (this.photoMode)
      return job.photo
        ? { code: 'E', label: '确认送达', detail: 'R 重拍' }
        : { code: 'P', label: '拍照留存', detail: '门牌和餐袋入镜' }
    const block = currentBlock(v)
    const car = v.car
    if (car && (inCar(v) || atLift(v))) {
      const skip = skipLift(v, this.now)
      if (skip > 0)
        return {
          code: 'Enter',
          label: inCar(v) ? '跳至下一停靠层' : car.missed ? `等待第 ${car.missed + 1} 趟` : '跳过候梯',
          detail: duration(skip),
        }
      if (inCar(v)) {
        if (v.floor !== target)
          return { code: 'E', label: `按 ${floorName(block, target)} 楼`, detail: '也可点按或输入楼号' }
        const back = !this.assist && Math.cos(v.person.yaw) > 0.5
        return { code: back ? 'S' : 'W', label: back ? '向后走出电梯' : '走出电梯' }
      }
      if (v.alighting) return { code: this.assist || Math.cos(v.person.yaw) < 0 ? 'W' : 'S', label: '走到电梯厅' }
      return { code: 'W', label: '走进电梯' }
    }
    if (onStairs(v)) return { code: 'W', label: '沿楼梯转过平台', detail: `目标 ${floorName(block, target)} 楼` }
    if (v.complete && v.floor === 1) return { code: 'W', label: '走向单元出口', detail: 'G 引路' }
    if (!v.complete && atRoom(v, job)) {
      if (job.handoff === 'bell') return { code: 'E', label: job.rang ? '当面交付' : '按门铃' }
      if (job.handoff !== 'meet')
        return {
          code: 'E',
          label: `放在 ${job.address} 门口`,
          detail: job.handoff === 'photo' ? '需拍照' : '免打扰',
        }
      if (job.contact && this.now < job.contact.meetAt)
        return { code: 'Enter', label: '等待顾客', detail: duration(job.contact.meetAt - this.now) }
      return { code: 'E', label: `交给${job.customer}` }
    }
    if (atLift(v) && v.floor !== target)
      return { code: 'E', label: target > v.floor ? '呼叫上行电梯' : '呼叫下行电梯', detail: '在轿厢内选层' }
    if (v.complete && v.floor > 1)
      return { code: 'Enter', label: '跳过步行下楼', detail: `${duration((v.floor - 1) * 7)} · 也可走楼梯或乘梯` }
    const aim = hallAim(v, job)
    const angle = aim ? angleDiff(bearing(v.person, aim), v.person.yaw) : 0
    return {
      code: Math.abs(angle) < 0.34 ? 'W' : angle < 0 ? 'A' : 'D',
      label: v.floor === target ? (target === job.floor ? `找 ${job.address}` : '电梯口交接') : '前往电梯间',
      detail: 'G 引路',
    }
  }

  prompt(): Prompt | undefined {
    const incident = this.data.road.incident
    if (incident)
      return {
        code: 'E',
        label: incident.otherDown
          ? incident.riderDown
            ? '起身并扶起对方'
            : '扶起对方'
          : incident.riderDown
            ? '扶车起身'
            : '处理刮擦',
        detail: `${duration(incident.seconds)}${incident.compensation ? ` · 赔偿 ¥${incident.compensation}` : ''}`,
      }
    if (this.down) return { code: 'E', label: '扶车起身', detail: this.down.severe ? '重摔 · 36 秒' : '14 秒' }
    if (this.detained)
      return {
        code: 'E',
        label: `处理${this.data.road.pursuit?.offense ?? '闯灯'}罚单`,
        detail: '已扣 ¥10 · 1 分钟',
      }
    if (this.data.road.pursuit) return
    const v = this.data.visit,
      job = this.current,
      light = this.canSkipLight
    if (job?.trickEnd && job.trickEnd > this.now)
      return { code: 'Enter', label: '等它回来', detail: duration(job.trickEnd - this.now) }
    if (v) return this.floorPrompt(v, this.visitOrder!)
    if (this.data.returnToBike && this.data.bike)
      return this.bikeDistance <= 2.35
        ? { code: 'F', label: '骑上电动车' }
        : { code: 'W', label: '走回停车处', detail: 'G 引路' }
    if (light && !this.atDoor)
      return { code: 'Enter', label: '跳过红灯等待', detail: `${Math.ceil(light.left)} 秒` }
    const yard = this.data.yard
    if (yard) {
      if (!atYardDoor(yard))
        return {
          code: 'W',
          label: yard.returning ? (yard.bike ? '回到停车处' : '前往小区出口') : `前往 ${yard.building} 号楼`,
          detail: 'G 辅助转向',
        }
      if (yard.returning)
        return yard.bike
          ? { code: 'F', label: '骑车去出口' }
          : { code: 'W', label: yard.mounted ? '骑出小区' : '走出小区' }
      if (yard.mounted) return { code: 'F', label: `${yard.building} 号楼 · 停车下车` }
      if (job?.access === 'open') return { code: 'W', label: `走进 ${yard.building} 号楼` }
    }
    if (
      job?.picked !== undefined &&
      ((job.access === 'gate' && this.atDoor) || (yard && job.access === 'lobby'))
    ) {
      if (!job.contact)
        return { code: 'E', label: '请业主下楼', detail: job.access === 'gate' ? '保安限制入内' : '禁止上楼' }
      if (this.now < job.contact.meetAt)
        return { code: 'Enter', label: '等待顾客下楼', detail: duration(job.contact.meetAt - this.now) }
      return { code: 'E', label: `交给${job.customer}` }
    }
    if (this.data.bike && !yard && !this.atDoor && this.bikeDistance <= 2.35)
      return { code: 'F', label: '骑上电动车' }
    if (!job) return this.free ? undefined : { code: 'E', label: '重新上线接单' }
    if (!this.atDoor) return
    if (this.rider.rushing) return { code: 'Space', label: '先刹车减速' }
    if (job.picked !== undefined && job.floor > 1 && this.riding && !estate(job.home).rideIn)
      return { code: 'F', label: '门岗限行 · 停车步行' }
    if (job.picked !== undefined)
      return {
        code: job.floor > 1 ? 'W' : 'E',
        label:
          job.floor === 1
            ? `交给${job.customer}`
            : estate(job.home).rideIn && this.riding
              ? '骑车进小区'
              : '步行进小区',
        detail: job.floor > 1 ? `${job.building} 号楼 · ${job.address}` : undefined,
      }
    if (job.ready > this.now && this.stopped)
      return {
        code: 'Enter',
        label: kitchenStage(job, this.now) + ' · 等餐',
        detail: `−${duration(job.ready - this.now)}`,
      }
    if (job.ready > this.now) return { code: 'E', label: '到店停车', detail: '餐品还在制作' }
    return { code: 'E', label: `取餐 ${orderName(job)}`, detail: job.food }
  }
}
