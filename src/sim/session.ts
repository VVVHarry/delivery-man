import { BASE_RATE, DAY, duration, MORNING, motionTime, raining } from '../core/clock'
import { clamp, damp, distance, mod } from '../core/math'
import { controls, type Keys, type Pose, Rider, type RideTechnique, slide } from '../ride/controller'
import { nearDoor, network, onStreet, places, START } from '../world/city'
import { Navigation } from '../world/navigation'
import { approaching, crossingResult, redEntry, type Crossing } from '../world/signals'
import { TrafficFlow, type Collision } from './traffic'
import {
  canCombine,
  contactFloor,
  dispatch,
  MAX_LOAD,
  nextDistrict,
  orderName,
  record,
  reply,
  shopLine,
  targetOf,
  type Activity,
  type Delivery,
  type Order,
} from './dispatch'

export interface Visit {
  id: number
  floor: number
  person: Pose
  liftAt?: number
}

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
}

export interface IncidentState {
  crossing?: Crossing
  fall?: Collision & { at: number; severe: boolean }
  pursuit?: { node: number; at: number; charged: boolean }
  dizzyUntil: number
  protectedUntil: number
}
export const clearRoadState = (): IncidentState => ({ dizzyUntil: 0, protectedUntil: 0 })
export interface Save {
  version: 2
  road: IncidentState
  now: number
  shiftStart: number
  stats: Stats
  lifetime: number
  person: Pose
  bike?: Pose
  visit?: Visit
  online: boolean
  orders: Order[]
  offer?: Order
  offerAt: number
  nextId: number
  active?: number
  history: Delivery[]
}

export type Cue = 'order' | 'done' | 'click' | 'talk' | 'light' | 'alert' | 'floor' | 'fall' | 'police'
type Notify = (line: string, cue: Cue) => void
export interface Prompt {
  code: string
  label: string
  detail?: string
}
const pose = (): Pose => ({ ...START, yaw: 0, speed: 0 })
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
})
const empty: Keys = new Set<string>()
const initial = (): Save => ({
  version: 2,
  road: clearRoadState(),
  now: MORNING,
  shiftStart: MORNING,
  stats: stats(),
  lifetime: 0,
  person: pose(),
  online: true,
  orders: [],
  offerAt: MORNING,
  nextId: 8,
  history: [],
})
export const stairX = 2.39,
  stairStart = 1.38,
  stairEnd = -4.84
export const onStairs = (v: Visit) => v.person.x >= stairX && v.person.z < stairStart
export const heightOnStairs = (v: Visit) =>
  onStairs(v) ? clamp((stairStart - v.person.z) / (stairStart - stairEnd), 0, 1) * 3 : 0

export class Session {
  readonly nav = new Navigation()
  readonly rider: Rider
  // Optional steering help only supplies a direction. Throttle stays with the player.
  assist = false
  revision = 0
  constructor(
    public readonly data: Save = initial(),
    private notify: Notify = () => {},
    techniques: RideTechnique[] = [],
    readonly traffic = new TrafficFlow()
  ) {
    this.rider = new Rider(techniques)
    this.data.person.speed = 0
    this.assign()
    this.refresh()
  }

  get now() {
    return this.data.now
  }
  get player() {
    return this.data.person
  }
  get view() {
    return this.data.visit?.person ?? this.player
  }
  get riding() {
    return !this.data.bike && !this.data.visit
  }
  get current() {
    return this.data.orders.find((o) => o.id === this.data.active)
  }
  get target() {
    const job = this.current
    return job && targetOf(job)
  }
  get atDoor() {
    return !!this.target && nearDoor(this.player, this.target)
  }
  get stopped() {
    return Math.abs(this.player.speed) < 0.28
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
    return !!(this.down || this.detained)
  }
  get light() {
    return this.riding && !this.locked ? approaching(this.player, this.player.yaw, this.now) : undefined
  }
  get canSkipLight() {
    const l = this.light
    return l && l.red && l.gap < 10 && this.stopped && !this.data.road.pursuit ? l : undefined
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
    if (visit) return visit.liftAt !== undefined && visit.liftAt > this.now && !onStairs(visit) ? 'lift' : 'stairs'
    if (this.canSkipLight) return 'light'
    if (this.waitingShop) return 'shop'
    return 'travel'
  }

  private refresh() {
    this.revision++
    this.nav.update(this.player, this.target, true)
  }

  private create() {
    const d = this.data
    return dispatch(
      d.nextId++,
      this.now,
      this.player,
      d.orders,
      d.history[0],
      d.orders.length ? undefined : nextDistrict(d.history)
    )
  }

  private assign() {
    const d = this.data
    if (!d.online || d.orders.length > 0) return
    const job = this.create()
    d.offer = undefined
    job.created = d.now
    d.orders.push(job)
    d.active = job.id
    record(job, this.player, d.now, 'travel')
    d.offerAt = d.now + (job.id === 9 ? 48 : 135)
  }

  private updateOffers() {
    const d = this.data
    if (!d.online || d.orders.length >= MAX_LOAD || this.current?.id === 8) return
    if (d.offer && d.now >= d.offerAt) {
      d.offer = undefined
      d.offerAt = d.now + 300
      this.revision++
    } else if (!d.visit && !d.offer && d.now >= d.offerAt && d.orders.length) {
      // Do not suggest an extra run when an existing deadline is already too close.
      if (nextDistrict(d.history) !== undefined || d.orders.some((o) => o.deadline - d.now < 180)) {
        d.offerAt = d.now + 180
        return
      }
      const candidate = this.create()
      if (!canCombine(this.player, this.now, d.orders, candidate)) {
        d.offerAt = d.now + 150
        return
      }
      d.offer = candidate
      d.offerAt = d.now + 300
      this.notify('有一份新的顺路单', 'order')
      this.revision++
    }
  }

  /** A skip advances the other road users, never just one order's timer. */
  advance(seconds: number, activity = this.activity) {
    if (!(seconds > 0) || !Number.isFinite(seconds)) return
    if (seconds > 300 || this.data.visit) this.traffic.reset()
    else {
      for (let t = 0; t < seconds; t += 0.6)
        this.traffic.step(motionTime(Math.min(0.6, seconds - t)), this.now + t, this.player, false)
      this.traffic.honks.length = 0
    }
    this.tick(seconds, activity)
  }

  private tick(seconds: number, activity: Activity) {
    const start = this.now
    const d = this.data
    d.now += seconds
    if (activity === 'light') d.stats.lights += seconds
    const pursuit = d.road.pursuit
    if (pursuit && !pursuit.charged && d.now >= pursuit.at + 26) {
      this.halt()
      pursuit.charged = true
      d.stats.income -= 10
      d.stats.fines += 10
      this.revision++
      this.notify('交警：刚才闯了红灯，请靠边。 本班收入 −¥10', 'police')
    }
    for (const job of d.orders) {
      record(job, this.player, start, activity, d.visit?.floor)
      job.times[activity] += seconds
      if (start < job.ready && d.now >= job.ready && job.picked === undefined) {
        this.notify(`${orderName(job)} ${places[job.shop].name} 已出餐`, 'order')
        this.revision++
      }
      if (start < job.deadline && d.now >= job.deadline) {
        this.notify(`${orderName(job)} 已超时，送达仍可获得基础配送费`, 'alert')
        this.revision++
      } else if (start < job.deadline - 120 && d.now >= job.deadline - 120) {
        this.notify(`${orderName(job)} 只剩两分钟了`, 'alert')
      }
    }
    this.updateOffers()
    // A lunch invitation and an evening check-in, not an automatic checkout.
    if (d.online && d.orders.length && seconds < 1800) {
      const time = mod(d.now, DAY)
      if (time >= 13 * 3600 && time - seconds < 13 * 3600 && !d.stats.breaks)
        this.notify('何姨：给你留了碗面。送完这趟，回来歇一会儿吧。', 'talk')
      if (time >= 20 * 3600 && time - seconds < 20 * 3600)
        this.notify('站点：夜班开始了。准备收工的话，记得先暂停派单。', 'talk')
    }
  }

  private roadRules(before: { x: number; z: number }, light: ReturnType<typeof approaching>) {
    const d = this.data,
      state = d.road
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
    if (node.police && !state.pursuit) {
      state.pursuit = { node: node.id, at: this.now, charged: false }
      this.notify('交警：前面的电动车，请靠边停车！', 'police')
    } else this.notify('闯红灯 · 注意横向来车', 'alert')
  }

  private fall(hit: Collision) {
    this.halt()
    const severe = hit.kind === 'truck' || hit.speed > 8.45 || (raining(this.now) && hit.speed > 6.4)
    this.data.road.fall = { ...hit, at: this.now, severe }
    this.data.stats.falls++
    this.revision++
    const object = { truck: '货车', vehicle: '汽车', rider: '其他骑手', barrier: '隔离栏', kerb: '路沿' }
    this.notify(`撞到${object[hit.kind]}，摔倒了。订单还在计时。`, 'fall')
  }

  step(dt: number, rate: number, keys: Keys = empty) {
    if (dt <= 0 || rate <= 0) return
    const d = this.data
    const motion = motionTime(dt * rate)
    const substeps = Math.max(1, Math.ceil(motion * 60))
    const slice = motion / substeps
    for (let i = 0; i < substeps; i++) {
      const activity = this.activity
      if (d.visit) this.walkInside(d.visit, keys, slice)
      else if (d.bike) this.walk(keys, slice)
      else if (!this.locked) {
        const light = this.light
        const before = { x: this.player.x, z: this.player.z }
        if (controls(keys).steer) this.assist = false
        d.stats.km +=
          this.rider.step(this.player, keys, slice, {
            wet: raining(d.now),
            route: this.nav,
            assist: this.assist,
          }) / 1000
        this.roadRules(before, light)
      }
      if (!d.visit) {
        const vulnerable = this.riding && !this.locked && this.now >= d.road.protectedUntil
        const hit = this.traffic.step(slice, d.now, this.player, vulnerable) ?? this.rider.hit
        if (hit && vulnerable) this.fall(hit)
      }
      this.nav.update(this.player, this.target)
      this.tick(slice * BASE_RATE, activity)
    }
  }

  toggleAssist() {
    if (!this.riding) return
    this.assist = !this.assist
    this.refresh()
    this.notify(this.assist ? '辅助转向开启 · 按住 W 行驶，手动转向可接管' : '已切回手动转向', 'click')
  }

  halt() {
    this.view.speed = this.player.speed = 0
    this.rider.reset()
  }

  private walk(keys: Keys, dt: number) {
    const { steer, throttle, reverse } = controls(keys)
    const p = this.player
    p.yaw += steer * dt * 2.48
    p.speed = damp(p.speed, (throttle - reverse) * 3.92, 18, dt)
    slide(p, Math.sin(p.yaw) * p.speed * dt, -Math.cos(p.yaw) * p.speed * dt, (x, z) => onStreet(x, z, true))
  }

  private walkInside(v: Visit, keys: Keys, dt: number) {
    const { steer, throttle, reverse } = controls(keys)
    const p = v.person
    const top = v.floor >= contactFloor(this.current!)
    const walkingUp = !top && onStairs(v)
    const pace = walkingUp ? (v.floor >= 3 ? 1.27 : 1.67) : 3.42
    p.speed = (throttle - reverse) * pace
    slide(p, steer * 3.85 * dt, -p.speed * dt, (x, z) => {
      if (x < -4.96 || x > 4.95 || z > 4.75) return false
      if (top) return z >= -2.13
      if (z >= stairStart) return true
      // The railing separates the flight from the lift; entry is at the bottom.
      if (p.z < stairStart && x >= stairX !== walkingUp) return false
      return x >= stairX ? z >= stairEnd - 0.08 : z >= -2.79
    })
    if (!top && p.z <= stairEnd) {
      this.data.stats.climbed++
      this.goFloor(v.floor + 1)
    }
  }

  select(id: number) {
    if (this.data.visit) {
      this.notify('先按 F 回到楼下再切换订单', 'alert')
      return
    }
    if (this.data.orders.some((o) => o.id === id)) {
      this.data.active = id
      this.refresh()
    }
  }

  offer(accept: boolean) {
    const d = this.data
    if (!d.offer || d.orders.length >= MAX_LOAD) return
    if (accept) {
      d.offer.created = d.now
      d.orders.push(d.offer)
      record(d.offer, this.player, d.now, this.activity, d.visit?.floor)
      this.notify(`已接 ${orderName(d.offer)} · ${d.orders.length} 单同时计时`, 'done')
    } else this.notify('顺路单已转给其他骑手', 'click')
    d.offer = undefined
    d.offerAt = d.now + 265
    this.revision++
  }

  toggleOnline() {
    const d = this.data
    d.online = !d.online
    d.offer = undefined
    this.assign()
    this.refresh()
    this.notify(d.online ? '已上线，开始接单' : '已暂停派单，手上的订单仍在计时', 'click')
  }

  transfer() {
    const job = this.current
    if (!job || job.picked !== undefined || this.data.visit) return
    this.remove(job)
    this.notify(`${orderName(job)} 已由附近骑手接手`, 'talk')
  }

  private remove(job: Order) {
    const d = this.data
    d.orders = d.orders.filter((o) => o.id !== job.id)
    d.active = d.orders[0]?.id
    this.assign()
    this.refresh()
  }

  /** Only voluntary breaks with an empty box. There is no day/shift time limit. */
  rest(nextDay: boolean) {
    const d = this.data
    if (this.down || d.road.pursuit) {
      this.notify('先处理路上的情况再休息', 'alert')
      return false
    }
    if (d.orders.length) {
      this.notify('请先暂停派单，送完或转出手上的订单', 'alert')
      return false
    }
    this.halt()
    if (nextDay) {
      this.advance(DAY - mod(d.now, DAY) + MORNING, 'travel')
      d.shiftStart = d.now
      d.stats = stats()
      d.person = pose()
      d.bike = undefined
      d.road = clearRoadState()
    } else {
      this.advance(30 * 60, 'travel')
      d.stats.breaks++
    }
    d.online = true
    this.assign()
    this.refresh()
    this.notify(nextDay ? '新的一班，平安出发' : '休息了 30 分钟，已重新上线', 'order')
    return true
  }

  contact() {
    const job = this.current
    if (!job) return
    if (job.picked === undefined) {
      const wait = job.ready - this.now
      this.notify(
        `${places[job.shop].name}：${wait > 0 ? `还需要 ${duration(wait)}，您稍等。` : '餐好了，报尾号就可以取。'}`,
        'talk'
      )
      return
    }
    if (!job.contact) {
      const answer = reply(job, this.now)
      const visit = this.data.visit
      job.contact =
        visit && answer.floor < visit.floor + Number(onStairs(visit))
          ? { reply: '我在原来的门口等你。', floor: job.floor, meetAt: this.now }
          : answer
      if (visit && visit.floor === job.contact.floor) visit.liftAt = undefined
      this.refresh()
    }
    this.notify(`${job.customer}：${job.contact.reply}`, 'talk')
  }

  report() {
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
    if (light) {
      seconds = light.left
      label = '红灯'
    } else if (v && v.liftAt && v.liftAt > this.now && !onStairs(v)) {
      seconds = v.liftAt - this.now
      label = '候梯'
    } else if (v && job?.contact && v.floor === job.contact.floor && job.contact.meetAt > this.now) {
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
    this.notify(`${label}用时 ${duration(seconds)} · ${this.data.orders.length} 单同步计时`, 'light')
  }

  mount() {
    if (this.down || this.data.road.pursuit) return
    if (this.riding && this.rider.rushing) {
      this.notify('先减速再下车', 'alert')
      return
    }
    this.halt()
    const d = this.data
    if (d.visit) {
      const height = d.visit.floor < contactFloor(this.current!) ? heightOnStairs(d.visit) : 0
      const down = (d.visit.floor - 1) * 37 + Math.round(height * 11)
      if (down > 0) this.advance(down, 'stairs')
      d.visit = undefined
    }
    if (d.bike) {
      const metres = distance(this.player, d.bike)
      if (metres > 4) {
        const elapsed = Math.round(metres * 3.5)
        this.advance(elapsed, 'travel')
        this.notify(`步行回到电动车旁，用时 ${duration(elapsed)}`, 'click')
      }
      d.person = { ...d.bike }
      d.bike = undefined
    } else {
      d.bike = { ...this.player }
      const p = this.player
      const x = p.x + Math.cos(p.yaw) * 1.16,
        z = p.z + Math.sin(p.yaw) * 1.16
      if (onStreet(x, z, true)) {
        p.x = x
        p.z = z
      } else {
        p.x -= Math.cos(p.yaw) * 1.16
        p.z -= Math.sin(p.yaw) * 1.16
      }
    }
    this.refresh()
  }

  private goFloor(floor: number) {
    const arrived = floor === contactFloor(this.current!)
    this.data.visit = {
      id: this.current!.id,
      floor,
      person: { x: arrived ? 0 : 3.73, z: arrived ? 1.52 : 3.1, yaw: 0, speed: 0 },
    }
    this.revision++
    this.notify(arrived ? `${floor} 楼到了，向前交餐` : `${floor} 楼 · 继续往上走`, 'floor')
  }

  private enter() {
    this.halt()
    if (!this.data.bike) this.data.bike = { ...this.player }
    this.data.visit = { id: this.current!.id, floor: 1, person: { x: 0, z: 3.77, yaw: 0, speed: 0 } }
    this.revision++
    this.notify('门岗：客梯满了。货梯在前，楼梯在右边。', 'talk')
  }

  private inside(v: Visit, job: Order) {
    if (v.floor === contactFloor(job)) {
      if (v.person.z > 0.24 || Math.abs(v.person.x) > 2.7) {
        this.notify('走近交餐点再交付', 'click')
        return
      }
      if (job.contact && this.now < job.contact.meetAt) {
        this.skip()
        return
      }
      this.deliver(job)
    } else if (v.person.x >= stairX) {
      this.notify('按住 W 沿右侧楼梯向上走', 'click')
    } else if (v.person.z > 0.72 || v.person.x < -2.7) {
      this.notify('走近正前方的货梯，或从右侧爬楼', 'click')
    } else if (!v.liftAt) {
      v.liftAt = this.now + (job.id === 9 ? 270 : 90 + (job.home % 5) * 39)
      this.revision++
      this.notify('货梯已呼叫，可以等候、走楼梯或联系顾客', 'click')
    } else if (this.now < v.liftAt) this.skip()
    else {
      const target = contactFloor(job)
      this.advance(16 + (target - v.floor) * 10, 'lift')
      this.goFloor(target)
    }
  }

  interact() {
    const state = this.data.road
    if (state.fall) {
      const severe = state.fall.severe
      this.advance(severe ? 36 : 14, 'incident')
      state.fall = undefined
      state.protectedUntil = this.now + 46
      if (severe) state.dizzyUntil = this.now + 186
      this.refresh()
      this.notify(severe ? '头还有点晕。扶好车把，慢点骑。' : '扶起电动车，检查了餐箱。', 'talk')
      return
    }
    if (state.pursuit) {
      if (!this.detained) return
      this.advance(60, 'incident')
      state.pursuit = undefined
      state.protectedUntil = this.now + 26
      this.refresh()
      this.notify('处理用时 1 分钟 · 订单继续计时', 'talk')
      return
    }
    const job = this.current
    const v = this.data.visit
    if (!job) {
      if (!this.data.online) this.toggleOnline()
      return
    }
    if (v) {
      this.inside(v, job)
      return
    }
    if (!this.atDoor) {
      if (this.canSkipLight) this.skip()
      else this.notify('沿黄色引导线前往目标，靠近后按 E', 'click')
      return
    }
    if (this.riding && this.rider.rushing) {
      this.notify('速度太快，先刹车', 'alert')
      return
    }
    this.halt()
    if (job.picked === undefined) {
      if (job.ready > this.now) {
        this.notify('餐还没好，可以按 R 报备，或按 T 等到出餐', 'talk')
        return
      }
      job.picked = this.now
      record(job, this.player, this.now, 'travel', 0, true)
      this.notify(shopLine(job), 'talk')
      // If another bag is ready at this counter, collect it without a return trip.
      const more = this.data.orders.find((o) => o.picked === undefined && o.shop === job.shop)
      this.data.active = more?.id ?? this.data.orders.find((o) => o.shop === job.shop)?.id
      this.refresh()
    } else if (job.floor > 1) this.enter()
    else this.deliver(job)
  }

  private deliver(job: Order) {
    const d = this.data,
      v = d.visit
    const inTime = this.now <= job.deadline
    const amount = job.fee + Number(inTime)
    this.halt()
    record(job, this.player, this.now, this.activity, v?.floor, true)
    d.history.unshift({ ...job, delivered: this.now, amount })
    d.history.length = Math.min(48, d.history.length)
    d.stats.income += amount
    d.stats.count++
    d.lifetime++
    if (inTime) d.stats.onTime++
    d.visit = undefined
    this.remove(job)
    if (v) {
      const descent = (v.floor - 1) * 37
      if (d.bike) d.person = { ...d.bike }
      d.bike = undefined
      this.advance(descent, 'stairs')
    }
    this.notify(
      `${job.customer} 已收餐 · +¥${amount}　${inTime ? '准时奖 ¥1 已计入' : '超时，保留配送费'}${v ? ` · 下楼 ${duration((v.floor - 1) * 37)}` : ''}`,
      'done'
    )
  }

  prompt(): Prompt | undefined {
    if (this.down) return { code: 'E', label: '扶车起身', detail: this.down.severe ? '重摔 · 36 秒' : '14 秒' }
    if (this.detained) return { code: 'E', label: '处理闯灯罚单', detail: '已扣 ¥10 · 1 分钟' }
    if (this.data.road.pursuit) return
    const v = this.data.visit,
      job = this.current,
      light = this.canSkipLight
    if (light) return { code: 'T', label: '跳过红灯等待', detail: `所有订单 −${Math.ceil(light.left)} 秒` }
    if (!job) return { code: 'E', label: '重新上线接单' }
    if (v) {
      if (v.person.x < -2.7 || (v.floor === contactFloor(job) && Math.abs(v.person.x) > 2.7)) {
        return { code: v.person.x < 0 ? 'D' : 'A', label: '向大厅中间走' }
      }
      if (v.floor === contactFloor(job)) {
        if (v.person.z > 0.24 || Math.abs(v.person.x) > 2.7) return { code: 'W', label: '走近顾客' }
        if (job.contact && this.now < job.contact.meetAt)
          return { code: 'T', label: '等待顾客', detail: duration(job.contact.meetAt - this.now) }
        return { code: 'E', label: `交给${job.customer}` }
      }
      if (v.person.x >= stairX) return { code: 'W', label: `爬楼 · ${v.floor} / ${contactFloor(job)} 层` }
      if (v.person.z < stairStart && v.person.x > 1.98)
        return { code: 'S', label: '后退绕过扶手', detail: '再向右走楼梯' }
      if (v.person.z > 0.72) return { code: 'W', label: '前往货梯', detail: 'D 向右走楼梯' }
      if (!v.liftAt) return { code: 'E', label: '呼叫货梯', detail: '或从右侧爬楼' }
      if (v.liftAt > this.now) return { code: 'T', label: '快进等梯', detail: `−${duration(v.liftAt - this.now)}` }
      return { code: 'E', label: `乘梯到 ${contactFloor(job)} 楼` }
    }
    if (!this.atDoor) return
    if (this.rider.rushing) return { code: 'Space', label: '先刹车减速' }
    if (job.picked !== undefined) return { code: 'E', label: job.floor === 1 ? `交给${job.customer}` : '停车进楼' }
    if (job.ready > this.now && this.stopped)
      return { code: 'T', label: '等到出餐', detail: `−${duration(job.ready - this.now)}` }
    if (job.ready > this.now) return { code: 'E', label: '到店停车', detail: '餐品还在制作' }
    return { code: 'E', label: `取餐 ${orderName(job)}`, detail: job.food }
  }
}
