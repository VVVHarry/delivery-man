import { BASE_RATE, DAY, duration, MORNING, motionTime, raining } from '../core/clock'
import { clamp, damp, distance, mod,seeded } from '../core/math'
import { controls, type Keys, type Pose, Rider, type RideTechnique, slide } from '../ride/controller'
import { nearDoor, network, places, START, START_YAW } from '../world/city'
import { AFTERNOON,CLOSING,LUNCH } from '../core/clock'
import {passable} from '../world/land'
import {landing,type Destination} from '../world/explore'
import {along,lateral} from '../world/network'
import {callFor,callIndex,ledger,monthly,periodNumber,settle,type Call,type Ledger} from './work'
import {atYardDoor,enterYard,walkYard,type Yard} from './yard'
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
  pursuit?: { node: number; at: number; charged: boolean; offense?:string }
  wrongMetres?:number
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
  salt:number
  payroll:Ledger
  lunch:'before'|'due'|'taken'
  closed:boolean
  handover:number
  yard?:Yard
}

export type Cue = 'order' | 'done' | 'click' | 'talk' | 'light' | 'alert' | 'floor' | 'fall' | 'police'
type Notify = (line: string, cue: Cue) => void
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
})
const empty: Keys = new Set<string>()
const initial = (spawn?: Pose): Save => ({
  version: 2,
  road: clearRoadState(),
  now: MORNING,
  shiftStart: MORNING,
  stats: stats(),
  lifetime: 0,
  person: spawn ? { ...spawn } : pose(),
  online: true,
  orders: [],
  offerAt: MORNING,
  nextId: 8,
  history: [],
  salt:Math.floor(Math.random()*1e8),
  payroll:ledger(MORNING),lunch:'before',closed:false,handover:0
})
/** A fresh shift, optionally starting on another carried lane. */
export const freshSave = (spawn?: Pose) => initial(spawn)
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
  call?:Call
  lastBump=-Infinity
  revision = 0
  constructor(
    public readonly data: Save = initial(),
    private notify: Notify = () => {},
    techniques: RideTechnique[] = [],
    readonly traffic = new TrafficFlow(),
    readonly free=false
  ) {
    this.rider = new Rider(techniques)
    if(this.free){data.online=false;data.orders=[];data.offer=undefined;data.active=undefined}
    if(data.bike)data.person={...data.bike}
    data.visit=undefined
    data.yard=undefined
    data.bike=undefined
    data.salt??=Math.floor(Math.random()*1e8)
    data.payroll??=Object.assign(ledger(data.now),{fees:data.stats.income+data.stats.fines,traffic:data.stats.fines,count:data.stats.count})
    data.payroll.repairs??=0
    data.lunch??=data.now%DAY>=AFTERNOON?'taken':'before'
    data.closed??=false
    data.handover??=0
    for(const job of [...data.orders,...data.history,...(data.offer?[data.offer]:[])]){
      job.access??='open'
      job.character??='patient'
      job.allowance??=job.deadline-job.created
      job.times.yard??=0
    }
    this.data.person.speed = 0
    this.schedule()
    this.assign()
    this.refresh()
  }

  get now() {
    return this.data.now
  }
  jump(dest:Destination){
    if(!this.free)return
    this.halt()
    this.data.person=landing(dest)
    this.data.bike=undefined
    this.data.road=clearRoadState()
    this.traffic.reset()
    this.refresh()
    this.notify('自由骑行 · '+network.nearest(this.player).name,'click')
  }
  get player() {
    return this.data.person
  }
  get view() {
    return this.data.visit?.person ?? this.data.yard?.person??this.player
  }
  get riding() {
    return !this.data.bike && !this.data.visit && !this.data.yard
  }
  get breakTime(){return this.data.closed||this.data.lunch==='due'&&!this.data.orders.length}
  get bikeDistance(){return this.data.bike?distance(this.player,this.data.bike):0}
  get current() {
    return this.data.orders.find((o) => o.id === this.data.active)
  }
  get target() {
    if(this.data.yard)return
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
    if(this.data.yard)return 'yard'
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
      d.orders.length ? undefined : nextDistrict(d.history),d.salt
    )
  }

  private assign() {
    const d = this.data
    if (!d.online || d.orders.length > 0||this.breakTime) return
    const job = this.create()
    d.offer = undefined
    job.created = d.now
    d.orders.push(job)
    d.active = job.id
    record(job, this.player, d.now, 'travel')
    d.offerAt = d.now + (job.id === 9 ? 4 : 26)
  }

  private updateOffers() {
    const d = this.data
    if (!d.online || d.orders.length >= MAX_LOAD || this.current?.id === 8) return
    if (d.offer && d.now >= d.offerAt) {
      d.offer = undefined
      d.offerAt = d.now + 300
      this.revision++
    } else if (!d.visit && !d.yard&&!d.offer && d.now >= d.offerAt && d.orders.length) {
      // Do not suggest an extra run when an existing deadline is already too close.
      if (nextDistrict(d.history) !== undefined || d.orders.some((o) => o.deadline - d.now < 64)) {
        d.offerAt = d.now + 48
        return
      }
      const candidate = this.create()
      if (!canCombine(this.player, this.now, d.orders, candidate)) {
        d.offerAt = d.now + 150
        return
      }
      d.offer = candidate
      d.offerAt = d.now + 45
      this.notify('有一份新的顺路单', 'order')
      this.revision++
    }
  }

  /** A skip advances the other road users, never just one order's timer. */
  advance(seconds: number, activity = this.activity) {
    if (!(seconds > 0) || !Number.isFinite(seconds)||this.breakTime) return
    if(!this.free)seconds=Math.min(seconds,CLOSING-mod(this.now,DAY))
    if (seconds > 100 || this.data.visit||this.data.yard) this.traffic.reset()
    else {
      for (let t = 0; t < seconds; t += 0.075)
        this.traffic.step(motionTime(Math.min(0.075, seconds - t)), this.now + t, this.player, false)
      this.traffic.honks.length = 0
    }
    this.tick(seconds, activity)
  }

  private tick(seconds: number, activity: Activity) {
    const start = this.now
    const d = this.data
    if(!this.free)seconds=Math.min(seconds,CLOSING-mod(d.now,DAY))
    d.now += seconds
    const c=this.call
    if(c&&!c.resolved&&callIndex(c,d.now)>=c.lines.length){
      c.resolved=true
      const job=d.orders.find(o=>o.id===c.id)
      if(job&&c.agreement){
        if(d.visit&&this.current===job)c.agreement.floor=Math.max(c.agreement.floor,d.visit.floor+Number(onStairs(d.visit)))
        job.contact=c.agreement
        if(d.visit?.floor===job.contact.floor)d.visit.liftAt=undefined
      }
      this.revision++
    }
    if(c&&d.now-c.start>14)this.call=undefined
    if (activity === 'light') d.stats.lights += seconds
    const pursuit = d.road.pursuit
    if (pursuit && !pursuit.charged && d.now >= pursuit.at + 2.2) {
      this.halt()
      pursuit.charged = true
      d.stats.income -= 10
      d.stats.fines += 10
      d.payroll.traffic+=10
      this.revision++
      this.notify(`交警：${pursuit.offense??'闯红灯'}，请靠边。 本班收入 −¥10`, 'police')
    }
    for (const job of d.orders) {
      record(job, this.player, start, activity, d.visit?.floor)
      job.times[activity] += seconds
      if (start < job.ready && d.now >= job.ready && job.picked === undefined) {
        this.notify(`${orderName(job)} ${places[job.shop].name} 已出餐`, 'order')
        this.revision++
      }
      if (start < job.deadline && d.now >= job.deadline) {
        this.notify(`${orderName(job)} 已超时，请联系顾客说明情况`,'alert')
        this.revision++
      } else if (start < job.deadline - 45 && d.now >= job.deadline - 45) {
        this.notify(`${orderName(job)} 距截止还有 45 秒`, 'alert')
      }
    }
    this.schedule()
    this.updateOffers()
  }

  private schedule(){
    if(this.free)return
    const d=this.data,time=mod(d.now,DAY)
    if(time>=CLOSING-.000001&&!d.closed){
      d.closed=true
      d.handover=d.orders.length
      d.online=false;d.offer=undefined;d.orders=[];d.active=undefined
      d.visit=undefined;d.yard=undefined;this.call=undefined
      this.halt();this.refresh()
      return
    }
    if(!d.closed&&time>=LUNCH&&d.lunch==='before'){
      d.lunch='due';d.online=false;d.offer=undefined;this.revision++
      this.notify('午休到点，暂停派单。送完手里的餐就能休息。','talk')
    }
    if(!d.closed&&time>=AFTERNOON&&d.lunch==='due'){
      d.lunch='taken';d.online=true;this.assign();this.refresh()
    }
  }

  private roadRules(before: { x: number; z: number }, light: ReturnType<typeof approaching>) {
    const d = this.data,
      state = d.road
    const street=network.nearest(d.person),side=lateral(street,d.person),t=along(street,d.person)
    const movement=along(street,d.person)-along(street,before)
    if(street.kind!=='alley'&&Math.abs(side)>1&&Math.abs(side)<street.half &&
      movement*side<0 && t>street.a.radius&&street.len-t>street.b.radius) {
      const last=state.wrongMetres??0
      state.wrongMetres=last+Math.abs(movement)
      if(last<8&&state.wrongMetres>=8)this.notify('正在逆行，请回到右侧车道','alert')
      const cop=[street.a,street.b].find(n=>n.police&&distance(n,d.person)<49)
      if(!this.free&&cop&&state.wrongMetres>13&&!state.pursuit&&last<90){
        state.pursuit={node:cop.id,at:d.now,charged:false,offense:'逆行'}
        state.wrongMetres=100
        d.stats.violations++;this.revision++
        this.notify('交警：逆行的电动车，请靠边！','police')
      }
    } else if(distance(d.person,before)>.001 && Math.abs(side)>1)state.wrongMetres=0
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
    if (!this.free&&node.police && !state.pursuit) {
      state.pursuit = { node: node.id, at: this.now, charged: false }
      this.notify('交警：前面的电动车，请靠边停车！', 'police')
    } else this.notify('闯红灯 · 注意横向来车', 'alert')
  }

  private fall(hit: Collision) {
    this.halt()
    if((hit.kind==='wall'||hit.kind==='vehicle'||hit.kind==='truck')&&hit.speed<7&&
      seeded(this.data.salt+Math.floor(this.now*503))()<.045){
      this.data.stats.income-=12
      this.data.payroll.repairs+=12
      this.advance(25,'incident')
      this.data.road.protectedUntil=this.now+1
      this.revision++
      this.notify('轻微刮擦 · 赔偿 ¥12，处理耗时 25 秒','alert')
      return
    }
    const severe = hit.kind === 'truck' || hit.speed > 8.45 || (raining(this.now) && hit.speed > 6.4)
    this.data.road.fall = { ...hit, at: this.now, severe }
    this.data.stats.falls++
    this.revision++
    const object = { truck: '货车', vehicle: '汽车', rider: '其他骑手', barrier: '隔离栏', kerb: '路沿',wall:'建筑外墙' }
    this.notify(`撞到${object[hit.kind]}，摔倒了。订单还在计时。`, 'fall')
  }

  step(dt: number, rate: number, keys: Keys = empty) {
    if (dt <= 0 || rate <= 0||this.breakTime) return
    const d = this.data
    const motion = motionTime(dt * rate)
    const substeps = Math.max(1, Math.ceil(motion * 60))
    const slice = motion / substeps
    for (let i = 0; i < substeps; i++) {
      if(this.breakTime)break
      const activity = this.activity
      if (d.visit) this.walkInside(d.visit, keys, slice)
      else if(d.yard)walkYard(d.yard,keys,slice,this.assist)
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
            steer: 1 / rate,
          }) / 1000
        this.roadRules(before, light)
      }
      if (!d.visit&&!d.yard) {
        const vulnerable = this.riding && !this.locked && this.now >= d.road.protectedUntil
        const hit = this.traffic.step(slice, d.now, this.player, vulnerable) ?? this.rider.hit
        if(hit?.minor){
          if(this.now-this.lastBump>1.8){
            this.lastBump=this.now
            this.player.speed*=.72
            this.notify('与旁车轻碰，保持车距','alert')
          }
        }else if (hit && vulnerable) this.fall(hit)
      }
      this.nav.update(this.player, this.target)
      this.tick(slice * BASE_RATE, activity)
    }
  }

  toggleAssist() {
    if (!this.riding&&!this.data.yard) return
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
    slide(p, Math.sin(p.yaw) * p.speed * dt, -Math.cos(p.yaw) * p.speed * dt, passable)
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
    if (this.data.visit||this.data.yard) {
      this.notify('先走出小区再切换订单', 'alert')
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
    d.offerAt = d.now + 44
    this.revision++
  }

  toggleOnline() {
    const d = this.data
    if(this.free)return
    if(d.closed||d.lunch==='due'){this.notify('已到休息时间，暂不接新单','talk');return}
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

  rest(nextDay: boolean) {
    const d = this.data
    if (!d.closed&&(this.down || d.road.pursuit)) {
      this.notify('先处理路上的情况再休息', 'alert')
      return false
    }
    if (d.orders.length) {
      this.notify('请先暂停派单，送完或转出手上的订单', 'alert')
      return false
    }
    this.halt()
    nextDay=nextDay||d.closed
    this.traffic.reset()
    this.call=undefined
    if (nextDay) {
      d.now+=DAY-mod(d.now,DAY)+MORNING
      if(periodNumber(d.now)!==d.payroll.month)d.payroll=ledger(d.now,d.payroll.bank+monthly(d.payroll))
      d.closed=false;d.lunch='before';d.handover=0;d.yard=undefined;d.visit=undefined
      d.shiftStart = d.now
      d.stats = stats()
      d.person = pose()
      d.bike = undefined
      d.road = clearRoadState()
    } else {
      const time=mod(d.now,DAY)
      if(d.lunch==='due'||(time<LUNCH&&time+1800>=LUNCH)){
        d.now+=AFTERNOON-time
        d.lunch='taken'
      }else d.now+=Math.min(1800,CLOSING-time)
      d.stats.breaks++
      this.schedule()
      if(d.closed)return true
    }
    d.online = true
    this.assign()
    this.refresh()
    this.notify(nextDay ? '10:00 上班，平安出发' : '休息结束，已重新上线', 'order')
    return true
  }

  contact() {
    const job = this.current
    if (!job||this.call&&!this.call.resolved) return
    const visit=this.data.visit
    this.call=callFor(job,this.now,visit?visit.floor+Number(onStairs(visit)):1)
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
    } else if(job?.contact&&job.access!=='open'&&job.contact.meetAt>this.now&&
      (job.access==='gate'&&this.atDoor||this.data.yard&&atYardDoor(this.data.yard))){
      seconds=job.contact.meetAt-this.now
      label='等顾客'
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
      const down = (d.visit.floor - 1) * 7 + Math.round(height * 2)
      if (down > 0) this.advance(down, 'stairs')
      d.visit = undefined
      this.refresh()
      return
    }
    if(d.yard){
      d.yard.returning=!d.yard.returning||!d.orders.some(o=>o.home===d.yard?.home)
      this.notify(d.yard.returning?'沿指示走回小区门口':'已切换到目标楼栋','talk')
      return
    }
    if (d.bike) {
      if(this.bikeDistance>2.35){this.notify(`离车还有 ${Math.ceil(this.bikeDistance)} 米，请走到车旁再上车`,'talk');return}
      d.person = { ...d.bike }
      d.bike = undefined
    } else {
      d.bike = { ...this.player }
      const p = this.player
      const x = p.x + Math.cos(p.yaw) * 1.16,
        z = p.z + Math.sin(p.yaw) * 1.16
      if (passable(x, z)) {
        p.x = x
        p.z = z
      } else if(passable(p.x-Math.cos(p.yaw)*1.16,p.z-Math.sin(p.yaw)*1.16)){
        p.x -= Math.cos(p.yaw) * 1.16
        p.z -= Math.sin(p.yaw) * 1.16
      }
    }
    this.refresh()
  }

  private goFloor(floor: number) {
    if(!this.current)return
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
      v.liftAt = this.now + (job.id === 9 ? 48 : 15 + (job.home % 5) * 11)
      this.revision++
      this.notify('货梯已呼叫，可以等候、走楼梯或联系顾客', 'click')
    } else if (this.now < v.liftAt) this.skip()
    else {
      const target = contactFloor(job)
      this.advance(6 + (target - v.floor) * 3, 'lift')
      this.goFloor(target)
    }
  }

  interact() {
    if(this.breakTime)return
    const state = this.data.road
    if (state.fall) {
      const severe = state.fall.severe
      this.advance(severe ? 36 : 14, 'incident')
      state.fall = undefined
      state.protectedUntil = this.now + 1.5
      if (severe) state.dizzyUntil = this.now + 186
      this.refresh()
      this.notify(severe ? '头还有点晕。扶好车把，慢点骑。' : '扶起电动车，检查了餐箱。', 'talk')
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
    const yard=this.data.yard
    if(yard&&!v) {
      if(!atYardDoor(yard)) {this.notify('先走到标记处，按 G 可辅助转向','click');return}
      if(yard.returning){
        this.data.yard=undefined
        this.refresh()
        this.notify('已走出小区，回到车旁按 F 上车','talk')
      }else if(job) {
        if(job.access==='lobby')this.waitForOwner(job)
        else this.enter()
      }
      return
    }
    if (!job) {
      if (!this.free&&!this.data.online) this.toggleOnline()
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
    } else if(job.access==='gate')this.waitForOwner(job)
    else if (job.floor > 1) {
      if(!this.data.bike)this.mount()
      this.data.yard=enterYard(job)
      this.refresh()
      this.notify(job.access==='lobby'?'保安：不让上楼，麻烦在单元口等业主。':`保安：车留门口。${this.data.yard.building} 号楼往里走。`,'talk')
    }
    else this.deliver(job)
  }

  private waitForOwner(job:Order){
    if(!job.contact){
      this.notify(job.access==='gate'?'保安：外卖不能进，请业主下楼。':'门禁未开放，请联系顾客下楼。','talk')
      this.contact()
    }else if(job.contact.meetAt>this.now)this.skip()
    else this.deliver(job)
  }

  private deliver(job: Order) {
    const d = this.data,
      v = d.visit
    const inTime = this.now <= job.deadline
    const result=settle(job,this.now),{amount}=result
    const book=d.payroll
    book.count++
    book.fees+=job.fee
    book.late+=result.late
    book.reviews+=result.review
    this.halt()
    record(job, this.player, this.now, this.activity, v?.floor, true)
    d.history.unshift({ ...job, delivered: this.now,...result })
    d.history.length = Math.min(48, d.history.length)
    d.stats.income += amount
    d.stats.count++
    d.lifetime++
    if (inTime) d.stats.onTime++
    d.visit = undefined
    this.call=undefined
    if(d.yard){
      d.yard.returning=true
      d.yard.person.yaw=Math.PI
    }
    this.remove(job)
    if (v) {
      const descent = (v.floor - 1) * 7
      this.advance(descent, 'stairs')
    }
    this.notify(
      `${job.customer} 已收餐 · 实收 ¥${amount} · ${result.verdict}${result.late?` · 超时扣 ¥${result.late}`:''}${result.review?' · 差评扣 ¥2':''}`,
      'done'
    )
  }

  prompt(): Prompt | undefined {
    if (this.down) return { code: 'E', label: '扶车起身', detail: this.down.severe ? '重摔 · 36 秒' : '14 秒' }
    if (this.detained) return { code: 'E', label: `处理${this.data.road.pursuit?.offense??'闯灯'}罚单`, detail: '已扣 ¥10 · 1 分钟' }
    if (this.data.road.pursuit) return
    const v = this.data.visit,
      job = this.current,
      light = this.canSkipLight
    if (light) return { code: 'T', label: '跳过红灯等待', detail: `所有订单 −${Math.ceil(light.left)} 秒` }
    const yard=this.data.yard
    if(yard&&!v){
      if(!atYardDoor(yard))return {code:'W',label:yard.returning?'走回小区出口':`前往 ${yard.building} 号楼`,detail:'G 辅助转向'}
      if(yard.returning)return {code:'E',label:'走出小区'}
      if(job?.access==='open')return {code:'E',label:`进入 ${yard.building} 号楼`}
    }
    if(job?.picked!==undefined&&((job.access==='gate'&&this.atDoor)||(yard&&job.access==='lobby'))){
      if(!job.contact)return {code:'E',label:'请业主下楼',detail:job.access==='gate'?'保安限制入内':'禁止上楼'}
      if(this.now<job.contact.meetAt)return {code:'T',label:'等待顾客下楼',detail:duration(job.contact.meetAt-this.now)}
      return {code:'E',label:`交给${job.customer}`}
    }
    if(this.data.bike&&!v&&!this.atDoor&&this.bikeDistance<=2.35)return {code:'F',label:'骑上电动车'}
    if (!job) return this.free?undefined:{ code: 'E', label: '重新上线接单' }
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
    if (job.picked !== undefined) return { code: 'E', label: job.floor === 1 ? `交给${job.customer}` : '停车进小区' }
    if (job.ready > this.now && this.stopped)
      return { code: 'T', label: '等到出餐', detail: `−${duration(job.ready - this.now)}` }
    if (job.ready > this.now) return { code: 'E', label: '到店停车', detail: '餐品还在制作' }
    return { code: 'E', label: `取餐 ${orderName(job)}`, detail: job.food }
  }
}
