import { dayOf, hourOf, mmss, period, raining, timeOf } from '../core/clock'
import { clamp, distance,angleDiff,bearing } from '../core/math'
import {callIndex} from '../sim/work'
import {cityName,isXuhui} from '../world/selection'
import {yardDoor} from '../sim/yard'
import { contactFloor, locationOf, orderName, type Order } from '../sim/dispatch'
import { onStairs, type Session } from '../sim/session'
import { districtAt, network, places } from '../world/city'
import type { TargetProjection } from '../view/guidance'
import { icon, type Icon } from './icons'
import { drawMap, estimate, metres } from './map'

function routeSymbol(turn?: string) {
  const d = turn === 'left' || turn === 'right' ? 'M8 29V17Q8 11 14 11H27M21 4l7 7-7 7' : 'M16 29V4M7 13l9-9 9 9'
  return `<svg aria-hidden="true" viewBox="0 0 32 32" width="32" height="32"><path transform="${turn === 'left' ? 'translate(32 0) scale(-1 1)' : ''}" d="${d}" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/></svg>`
}

const cache = new WeakMap<HTMLElement, string>()
export function html(el: HTMLElement, content: string) {
  if (cache.get(el) === content) return
  el.innerHTML = content
  cache.set(el, content)
}
const get = (id: string) => document.getElementById(id)!
const control = (code: string, name: string, ic: Icon, action = code) =>
  `<button data-action="${action}">${icon(ic)}<span>${name}</span><kbd>${code}</kbd></button>`
const hold = (code: string, name: string, ic: Icon) =>
  `<button data-hold="${code}" aria-label="${name}">${icon(ic)}</button>`

function orderLine(o: Order, active: boolean, index: number) {
  const pickup = o.picked === undefined
  return `<button class="task${active ? ' active' : ''}${pickup ? ' pickup' : ''}" data-action="order:${o.id}">
    <span class="phase">${pickup ? '取' : '送'}</span>
    <span class="task-info"><b>${locationOf(o)}</b><small>${orderName(o)}　${o.food}</small></span>
    <span class="clock" id="remain-${o.id}"></span><kbd>${index + 1}</kbd>
  </button>`
}

export function remaining(el: HTMLElement, deadline: number, now: number) {
  const left = deadline - now
  el.classList.toggle('urgent', left <= 45)
  el.textContent = (left < 0 ? '+' : '') + mmss(left)
  el.title = left < 0 ? '已超时' : '剩余时间'
}

export class Hud {
  root = get('hud')
  private mini: HTMLCanvasElement
  private nextMap = 0
  private revision = -1
  private startHint = true
  private overview = false
  toggleOverview() {
    this.overview = !this.overview
    this.nextMap = 0
  }
  constructor() {
    this.root.innerHTML = `
      <div class="stats">
        <button id="when" data-action="settings" aria-label="设置时间流速">
          <span id="weather"></span><time id="time"></time><small id="rate"></small>
        </button>
        <div id="district"></div>
        <button id="earnings" data-action="record" aria-label="查看本班记录"></button>
      </div>
      <div class="tasks">
        <div id="task-list"></div>
        <div id="offer"></div>
      </div>
      <div id="marker" hidden></div>
      <div id="red" hidden></div>
      <div id="condition" role="status" hidden></div>
      <div id="prompt" aria-live="polite"></div>
      <div id="conversation" hidden aria-live="polite"></div>
      <div id="find-bike" hidden></div>
      <div class="mini">${isXuhui?'<span class="attribution">© OpenStreetMap</span>':''}
        <button data-action="map" aria-label="打开城市地图" id="mini-nav"></button>
        <button data-action="map" class="map-port" aria-label="打开城市地图"><canvas id="mini"></canvas></button>
        <div class="map-readout"><button id="dist" data-action="map"></button><button id="wide" data-action="overview" title="N 切换路线全览"></button></div>
      </div>
      <nav class="shortcuts" aria-label="跑单操作">
        <div id="context-buttons"></div>
        ${control('Tab', '订单', 'order', 'orders')}
        ${control('Esc', '暂停', 'pause', 'pause')}
      </nav>
      <div class="touch-pad">
        <div class="steer">${hold('KeyA', '向左', 'left')}${hold('KeyD', '向右', 'right')}</div>
        <div class="pedals">${hold('KeyS', '减速后退', 'down')}${hold('KeyW', '向前', 'up')}</div>
        <div class="boost">${hold('Space', '刹车', 'pause')}${hold('Rush', '加速赶单', 'wait')}</div>
      </div>
      <div id="floor-hud"></div>
    `
    this.mini = get('mini') as HTMLCanvasElement
  }
  reset() {
    this.startHint = true
    this.overview = false
    this.nextMap = 0
    this.revision = -1
  }
  draw(game: Session, projection: TargetProjection | undefined, rate: number, stamp: number) {
    const d = game.data,
      now = d.now,
      job = game.current
    const visiting = d.visit
    const pickup = job?.picked === undefined
    this.root.classList.toggle('indoors', !!visiting)
    this.root.classList.toggle('onbike', game.riding && !game.locked)
    this.root.classList.toggle('fallen', !!game.down)
    this.root.classList.toggle('injured', game.dizzy > 0 && !game.down)
    this.root.classList.toggle('rush', game.rider.rushing)
    this.root.classList.toggle('pursuit', !!game.data.road.pursuit)
    if (Math.abs(game.player.speed) > 1 || d.stats.km > 0 || visiting) this.startHint = false
    get('time').textContent = timeOf(now, true)
    get('rate').textContent = `×${rate}`
    html(get('weather'), icon(raining(now) ? 'rain' : hourOf(now) < 6 || hourOf(now) > 18.7 ? 'moon' : 'sun'))
    const nextShift=hourOf(now)<13.5?'13:30 午休':d.lunch==='due'?'午休前收尾':'20:00 下班'
    html(get('district'), `第 ${dayOf(now)} 天 · ${period(now)}<span> / ${districtAt(d.person).name}</span><small>${nextShift}</small>`)
    const convo=get('conversation'),c=game.call
    convo.hidden=!c
    if(c){
      const i=callIndex(c,now)
      html(convo,`<small>${icon('contact')} ${c.name} · ${c.resolved?'通话结束':'通话中'}</small><div>${c.resolved?c.result:`<b>${i%2?c.name:'周禾'}</b>　${c.lines[i]}`}</div>`)
    }
    const bike=get('find-bike')
    bike.hidden=!d.bike||!!d.yard||!!d.visit
    if(d.bike&&!bike.hidden) {
      const angle=angleDiff(bearing(d.person,d.bike),d.person.yaw)
      html(bike,`<span style="transform:rotate(${angle.toFixed(2)}rad)">${icon('up')}</span> 电动车 ${game.bikeDistance.toFixed(1)} m`)
    }
    html(
      get('earnings'),
      game.free?`${icon('route')} 自由骑行 · ${d.stats.km.toFixed(2)} km`:`${icon('cash')} ${d.stats.income < 0 ? '−' : ''}¥${Math.abs(d.stats.income)}<span></span>${icon('bag')} ${d.stats.count} 单`
    )
    this.root.classList.toggle('free',game.free)
    if (this.revision !== game.revision) {
      this.revision = game.revision
      get('task-list').innerHTML = game.free?'<button class="offline teleport" data-action="map">M　地图选点传送　›</button>':d.orders.length
        ? d.orders.map((o, i) => orderLine(o, o === job, i)).join('')
        : '<button class="offline" data-action="break">已暂停派单　去休息 ›</button>'
      const offer = d.offer
      get('offer').innerHTML = offer
        ? `
        <div class="offer-name">${icon('route')} 顺路单 +¥${offer.fee}　<small id="offer-time"></small></div>
        <div>${places[offer.shop].name} → ${places[offer.home].name}</div>
        <div class="bid"><button data-action="Q"><kbd>Q</kbd> 接单</button><button data-action="X"><kbd>X</kbd> 转出</button></div>`
        : ''
    }
    if (d.offer) get('offer-time').textContent = mmss(Math.max(0, d.offerAt - now))
    d.orders.forEach((o) => remaining(get(`remain-${o.id}`), o.deadline, now))
    if (!visiting && stamp > this.nextMap) {
      drawMap(this.mini, game, true, 1, undefined, this.overview)
      const step = game.nav.instruction(d.person)
      const turn = step?.waypoint.action
      const next = turn === 'arrive' ? (game.target?.name ?? '') : step?.road.name
      const cmd = turn === 'arrive' ? (pickup ? '取餐' : '送达') : turn === 'left' ? '左转' : '右转'
      html(
        get('mini-nav'),
        step
          ? `${routeSymbol(turn)}<span><b>${metres(step.len)}</b>　${cmd}<small>${next}</small></span>`
          : `${icon('map')} ${network.nearest(game.player).name}`
      )
      const { distance, clock } = estimate(game)
      html(get('dist'), `${icon('map')} ${job ? `${metres(distance)} <small>${clock} 到</small>` : cityName}`)
      if(d.yard){
        const y=d.yard
        html(get('mini-nav'),`${icon('pin')} ${y.returning?'小区出口':y.building+' 号楼'} · ${Math.ceil(Math.hypot(y.person.x-yardDoor(y).x,y.person.z-yardDoor(y).z))} m`)
        html(get('dist'),places[y.home].name)
      }
      html(get('wide'), `${this.overview ? '跟车' : '全览'}`)
      this.nextMap = stamp + 65
    }
    this.marker(game, projection, pickup)
    const signal = game.light
    const red = get('red')
    red.hidden = !signal || game.atDoor
    if (signal) {
      red.classList.toggle('green', !signal.red)
      const turn = game.nav.instruction(game.player)?.waypoint
      const label =
        turn?.action === 'right' && distance(turn, signal.node) < signal.node.stop ? '右转注意让行' : '空格刹车'
      red.textContent = `${signal.red ? '红灯' : '绿灯'}${signal.red && !game.stopped ? ' · ' + label : ''}`
    }
    const condition = get('condition')
    const message = game.down
      ? game.down.severe
        ? '重摔 · 订单仍在计时'
        : '摔倒 · 订单仍在计时'
      : game.detained
        ? '交警拦停 · 订单仍在计时'
        : d.road.pursuit
          ? '交警示意靠边停车'
          : game.rider.rushing
            ? '超过 30 km/h · 制动距离增加'
            : game.dizzy > 0
              ? '头晕 · 视野恢复中'
              : game.traffic.blockedCount >= 2 && game.stopped && game.riding
                ? '后方车辆排队中'
                : ''
    condition.hidden = !message
    if (message) condition.textContent = message
    const prompt = game.prompt()
    let call = ''
    if (prompt) {
      const moving = ['W', 'S', 'A', 'D', 'Space'].includes(prompt.code)
      const key = prompt.code === 'Space' ? 'Space' : `Key${prompt.code}`
      call = `<button class="action-cue ${moving ? 'move-cue' : ''}" ${moving ? `data-hold="${key}"` : `data-action="${prompt.code}"`}>
        <kbd>${prompt.code === 'Space' ? '空格' : prompt.code}</kbd> <span>${prompt.label}</span> ${prompt.detail ? '<small></small>' : ''}
      </button>`
    } else if (this.startHint && game.riding && !d.road.pursuit) {
      call = `<div class="first-hint"><span><kbd>W</kbd> 前进</span><span><kbd>A</kbd><kbd>D</kbd> 转向</span><span><kbd>空格</kbd> 刹车</span></div>`
    }
    html(get('prompt'), call)
    // Preserve the button under a finger while the countdown changes at 24×.
    if (prompt?.detail) get('prompt').querySelector('small')!.textContent = prompt.detail
    let extra = ''
    if (game.waitingShop && !job?.extra) extra += control('R', '报备等餐', 'alert')
    if (job&&!d.yard?.returning) extra += control('C', pickup ? '联系商家' : '联系顾客', 'contact')
    if (game.riding||d.yard&&!visiting) extra += control('G', game.assist ? '辅助开启' : '辅助转向', 'steering')
    extra += control('F', visiting ? '回到楼下' :d.yard?'切换出口':game.riding ? '下车' : '上车', 'helmet')
    if (game.riding) extra += `<span class="shift-tip">${game.rider.effort>0?`加力 ${Math.round(game.rider.effort)}`:'连按赶单'} <kbd>Shift</kbd></span>`
    html(get('context-buttons'), game.locked ? '' : extra)
    get('context-buttons').classList.toggle('assisted', game.assist)
    if (visiting && job) {
      const floor = contactFloor(job)
      const status =
        visiting.floor === floor
          ? '交餐层'
          : onStairs(visiting)
            ? '爬楼中'
            : visiting.liftAt
              ? visiting.liftAt > now
                ? '候梯 ' + mmss(visiting.liftAt - now)
                : '货梯已到'
              : visiting.floor === 1
                ? '一楼大厅'
                : '楼梯间'
      html(get('floor-hud'), `<b>${visiting.floor}F</b><span>${status}<br>目标 ${floor} 楼</span>`)
    }
  }

  private marker(game: Session, p: TargetProjection | undefined, pickup: boolean) {
    const el = get('marker')
    el.hidden = !p
    if (!p) return
    const step = game.nav.instruction(game.player)!
    const turn = step.waypoint.action
    const turning = turn !== 'arrive'
    const direction =
      p.edge < 0
        ? 'left'
        : p.edge > 0
          ? 'right'
          : turning
            ? turn === 'right'
              ? 'right'
              : 'left'
            : pickup
              ? 'bag'
              : 'pin'
    el.classList.toggle('mint', !pickup && !turning)
    el.style.left = `${p.left * 100}%`
    el.style.top = `${clamp(p.top, 0.34, 0.634) * 100}%`
    html(el, `<span>${icon(direction)}</span><strong>${metres(step.len)}</strong>`)
  }
}
