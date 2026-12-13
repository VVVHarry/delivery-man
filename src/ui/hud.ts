import { dayOf, hourOf, mmss, period, timeOf } from '../core/clock'
import { clamp, distance, angleDiff, bearing } from '../core/math'
import { callIndex } from '../sim/work'
import { cityName } from '../world/selection'
import { yardDoor, yardPath } from '../sim/yard'
import { contactFloor, instructions, destination, locationOf, orderName, type Order } from '../sim/dispatch'
import { currentBlock, onStairs } from '../sim/inside'
import { floorName } from '../sim/estate'
import { atLift, carLevel, floorKeys, floorLit, inCar, minFloor } from '../sim/lift'
import type { Session } from '../sim/session'
import { districtAt, network, places } from '../world/city'
import type { TargetProjection } from '../view/guidance'
import { icon, type Icon } from './icons'
import { drawMap, estimate, metres } from './map'

function routeSymbol(turn?: string) {
  if (turn === 'reverse')
    return '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M25 29V13a9 9 0 0 0-18 0v9m-5-5 5 6 6-6" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round"/></svg>'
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
  `<button data-action="${action}" aria-label="${name}" title="${name}">${icon(ic)}<span>${name}</span><kbd>${code}</kbd></button>`
const hold = (code: string, name: string, ic: Icon) =>
  `<button data-hold="${code}" aria-label="${name}">${icon(ic)}</button>`

function orderLine(o: Order, active: boolean) {
  const pickup = o.picked === undefined
  const drop = pickup ? destination(o) : locationOf(o)
  const address =
    o.access !== 'open' || contactFloor(o) !== o.floor || o.floor === 1 ? '' : `${o.building}号楼 ${o.address} · `
  const place =
    active && !pickup && address ? `${places[o.home].name}<span> ${o.building}号楼 ${o.address}</span>` : drop
  return `<button class="ticket ${active ? 'current' : ''} ${pickup ? 'collecting' : 'carrying'} ${o.spill ? 'spilled' : ''}" data-action="order:${o.id}" ${active ? 'aria-current="step"' : ''}>
    <span class="leg take"><strong>${orderName(o)}</strong><b>取</b><span>${places[o.shop].name}</span>${pickup ? '' : icon('check')}</span>
    <span class="leg drop"><b>送</b><span>${place}</span>${o.spill ? `<em>洒 ${o.spill}%</em>` : ''}<time id="remain-${o.id}"></time></span>
    ${active ? `<small>${pickup ? o.food : `<span>${address}</span>${instructions(o)}`}</small>` : ''}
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
  private reviews?: number
  private activeTicket?: number
  feedback(text: string, review: boolean, motion: boolean) {
    const el = get(review ? 'review-event' : 'skip-event')
    el.getAnimations().forEach((a) => a.cancel())
    el.textContent = text
    el.hidden = false
    const animate = motion && !matchMedia('(prefers-reduced-motion: reduce)').matches
    const animation = el.animate(
      [
        { opacity: animate ? 0 : 1, transform: animate ? 'translateY(10px) scale(.94)' : 'none' },
        { opacity: 1, transform: 'none', offset: 0.15 },
        { opacity: 1, transform: 'none', offset: 0.83 },
        { opacity: 0, transform: 'none' },
      ],
      { duration: 1800, easing: 'ease-out' }
    )
    animation.onfinish = () => {
      el.hidden = true
    }
  }
  toggleOverview() {
    this.overview = !this.overview
    this.nextMap = 0
  }
  constructor() {
    this.root.innerHTML = `
      <div class="status-rail">
        <div class="stats">
          <button id="when" data-action="settings" aria-label="设置时间流速">
            <span id="weather"></span><time id="time"></time><small id="rate"></small>
          </button>
          <div id="district"></div>
          <button id="earnings" data-action="record" aria-label="查看本班记录"></button>
          <div id="review-count"></div><div id="review-event" role="status" hidden></div>
          <button id="assessment" data-action="record" hidden></button>
        </div>
        <div id="radio" hidden></div>
        <div id="kitchen" hidden></div>
        <div id="conversation" hidden aria-live="polite"></div>
        <div id="red" hidden></div>
        <div id="condition" role="status" hidden></div>
        <div id="find-bike" hidden></div>
        <div id="phone-result" hidden></div>
        <div id="damage" hidden></div>
        <div id="lift-panel" hidden></div>
      </div>
      <div class="tasks">
        <button id="manifest" data-action="orders" hidden></button>
        <div id="task-list"></div>
      </div>
      <div id="photo" hidden></div>
      <div id="marker" hidden></div>
      <div id="prompt" aria-live="polite"></div>
      <div id="skip-event" role="status" hidden></div>
      <div class="mini">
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
    const list = get('task-list')
    const fade = () =>
      list.classList.toggle('more-below', list.scrollTop + list.clientHeight < list.scrollHeight - 1)
    list.addEventListener('scroll', fade, { passive: true })
    new ResizeObserver(fade).observe(list)
  }
  reset() {
    this.reviews = undefined
    this.activeTicket = undefined
    get('task-list').scrollTop = 0
    for (const id of ['review-event', 'skip-event']) {
      get(id)
        .getAnimations()
        .forEach((a) => a.cancel())
      get(id).hidden = true
    }
    this.startHint = true
    this.overview = false
    this.nextMap = 0
    this.revision = -1
  }
  draw(
    game: Session,
    projection: TargetProjection | undefined,
    rate: number,
    stamp: number,
    swapped = false,
    motion = true
  ) {
    const d = game.data,
      now = d.now,
      job = game.current
    const visiting = d.visit
    const count = get('review-count')
    count.hidden = game.free
    count.textContent = `累计差评　${d.badReviews}`
    if (this.reviews !== undefined && d.badReviews > this.reviews)
      this.feedback(`收到差评 +${d.badReviews - this.reviews}`, true, motion)
    this.reviews = d.badReviews
    const pickup = job?.picked === undefined
    this.root.classList.toggle('indoors', !!visiting)
    this.root.classList.toggle('photograph', game.photoMode)
    this.root.classList.toggle('onbike', game.riding && !game.locked)
    this.root.classList.toggle('fallen', !!game.down)
    this.root.classList.toggle('injured', game.dizzy > 0 && !game.down)
    this.root.classList.toggle('rush', game.rider.rushing)
    this.root.classList.toggle('pursuit', !!game.data.road.pursuit)
    if (Math.abs(game.player.speed) > 1 || d.stats.km > 0 || visiting) this.startHint = false
    get('time').textContent = timeOf(now, true)
    get('rate').textContent = `×${rate}`
    html(get('weather'), icon(game.wet ? 'rain' : hourOf(now) < 6 || hourOf(now) > 18.7 ? 'moon' : 'sun'))
    const nextShift = hourOf(now) < 13.5 ? '13:30 午休' : d.lunch === 'due' ? '午休前收尾' : '20:00 下班'
    html(
      get('district'),
      `第 ${dayOf(now)} 天 · ${d.storm ? '暴雨爆单' : period(now)}<span> / ${districtAt(d.person).name}</span><small>${nextShift}</small>`
    )
    const convo = get('conversation'),
      c = game.call
    convo.hidden = !c || c.resolved
    if (c && !c.resolved) {
      const i = callIndex(c)
      html(
        convo,
        `<small>${icon('contact')} ${c.name} · 通话中</small><div><b>${i % 2 ? c.name : '周禾'}</b>　${c.lines[i]}</div>`
      )
    }
    const result = get('phone-result')
    result.hidden = !d.lastCall
    if (d.lastCall) html(result, `${icon('contact')}<span>${d.lastCall}</span>`)
    const problem = game.damaged,
      damage = get('damage')
    damage.hidden = !problem || game.locked || (!!c && !c.resolved)
    if (problem && !damage.hidden) {
      html(
        damage,
        `<b>${orderName(problem)}　洒出 ${problem.spill}% · 餐价 ¥${problem.price}</b>
        <div>${
          problem.explained
            ? `<button data-action="spill:${problem.id}:cancel">取消自购 −¥${problem.price}</button>
          <button data-action="spill:${problem.id}:repay">赔付重下 −¥${problem.price} · 保留 ¥${problem.fee}</button>`
            : `<button data-action="call:${problem.id}"><kbd>C</kbd> 联系顾客说明</button>`
        }
        <button data-action="spill:${problem.id}:continue">${problem.explained ? '继续送餐' : '暂不解释 · 送达必差评'}</button></div>`
      )
    }
    const bike = get('find-bike')
    const parked = d.yard ? d.yard.bike : d.bike
    bike.hidden = !parked || !!d.visit
    if (parked && !bike.hidden) {
      const angle = angleDiff(bearing(game.view, parked), game.view.yaw)
      html(
        bike,
        `<span style="transform:rotate(${angle.toFixed(2)}rad)">${icon('up')}</span> 电动车 ${game.bikeDistance.toFixed(1)} m`
      )
    }
    html(
      get('earnings'),
      game.free
        ? `${icon('route')} 自由骑行 · ${d.stats.km.toFixed(2)} km`
        : `${icon('cash')} ${d.stats.income < 0 ? '−' : ''}¥${Math.abs(d.stats.income)}<span></span>${icon('bag')} ${d.stats.count} 单`
    )
    this.root.classList.toggle('free', game.free)
    const radio = get('radio')
    radio.hidden = !d.round || d.round.ack || game.locked || !!d.yard || !job || game.atDoor || !!c
    if (this.revision !== game.revision) {
      this.revision = game.revision
      const manifest = get('manifest'),
        round = d.round
      manifest.hidden = !job
      if (job)
        html(
          manifest,
          `${icon('route')} 第 ${job.batch} 单 <span>${round?.size ?? d.orders.length} 联单 · 在箱 ${game.bags} · 剩 ${game.tasks.length} 站</span>${icon('right')}`
        )
      get('task-list').classList.toggle('crowded', d.orders.length > 6)
      get('task-list').innerHTML = game.free
        ? '<button class="offline teleport" data-action="map">M　地图选点传送　›</button>'
        : d.orders.length
          ? d.orders.map((o) => orderLine(o, o === job)).join('')
          : d.yard
            ? '<button class="offline" data-action="record">本趟已送齐 · 查看记录 ›</button>'
            : '<button class="offline" data-action="break">已暂停派单　去休息 ›</button>'
      if (job?.id !== this.activeTicket) {
        this.activeTicket = job?.id
        get('task-list').querySelector('.current')?.scrollIntoView({ block: 'nearest' })
      }
      const list = get('task-list')
      list.classList.toggle('more-below', list.scrollTop + list.clientHeight < list.scrollHeight - 1)
      if (round && !round.ack) {
        const street = (id: number) => network.roads[places[id].street].name
        html(
          radio,
          `<div><small>站点派单　${round.size} 联单 · ${round.size * 2} 站</small>
          <b>${street(round.from)} ${icon('arrow')} ${street(round.to)}</b><span>请在滴声后回复</span></div>
          <button data-action="Q"><kbd>Q</kbd> 收到</button>`
        )
      }
      const assessment = get('assessment'),
        a = d.assessment
      assessment.hidden = !a || a.read
      if (a) html(assessment, `考核 ${a.score} 分 · 超时 ${a.late}%　›`)
    }
    for (const o of d.orders) {
      const clock = get(`remain-${o.id}`)
      if (clock) remaining(clock, o.deadline, now)
    }
    const kitchen = get('kitchen')
    kitchen.hidden = !game.waitingShop || !!game.call
    if (job && !kitchen.hidden) {
      const progress = clamp((now - job.created) / (job.ready - job.created || 1), 0, 1)
      html(
        kitchen,
        `<div><b>${orderName(job)} · ${places[job.shop].name}</b><small>熟悉度 ${d.regulars[job.shop] ?? 0}/5</small></div>
        <progress value="${Math.floor(progress * 100)}" max="100"></progress><span>${job.assisted ? '刚帮店员打了下手' : 'Y 帮忙打包 · 耗时 8 秒'}　${job.extra ? '已报备' : 'R 报备'}</span>`
      )
    }
    if (!visiting && stamp > this.nextMap) {
      drawMap(this.mini, game, true, 1, undefined, this.overview)
      const step = game.nav.instruction(d.person)
      const turn = step?.waypoint.action
      const next = turn === 'arrive' ? (game.target?.name ?? '') : step?.road.name
      const cmd =
        turn === 'reverse'
          ? '路口掉头'
          : turn === 'arrive'
            ? pickup
              ? '取餐'
              : '送达'
            : turn === 'left'
              ? '左转'
              : '右转'
      html(
        get('mini-nav'),
        step
          ? `${routeSymbol(turn)}<span><b>${metres(step.len)}</b>　${cmd}<small>${next}</small></span>`
          : `${icon('map')} ${network.nearest(game.player).name}`
      )
      const { distance: trip, clock } = estimate(game)
      html(get('dist'), `${icon('map')} ${job ? `${metres(trip)} <small>${clock} 到</small>` : cityName}`)
      if (d.yard) {
        const y = d.yard
        const toward = angleDiff(bearing(y.person, yardPath(y)[0]), y.person.yaw)
        html(
          get('mini-nav'),
          `<span style="transform:rotate(${toward.toFixed(2)}rad)">${icon('up')}</span> ${y.returning ? (y.bike ? '停车处' : '小区出口') : y.building + ' 号楼'} · ${Math.ceil(distance(y.person, yardDoor(y)))} m`
        )
        html(get('dist'), places[y.home].name)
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
    const incident = d.road.incident
    const message = incident
      ? `${incident.label} · ${incident.otherDown ? (incident.riderDown ? '双方倒地' : '对方倒地') : incident.riderDown ? '你摔倒了' : '停车处理'}`
      : game.down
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
      const skip = prompt.code === 'Enter'
      const shown = swapped
        ? prompt.code
        : (({ W: '↑', A: '←', S: '↓', D: '→' } as Record<string, string>)[prompt.code] ?? prompt.code)
      call = `<button class="action-cue ${skip ? 'skip-time' : ''} ${moving ? 'move-cue' : ''}" ${moving ? `data-hold="${key}"` : `data-action="${prompt.code}"`}>
        ${skip ? icon('clock') : ''}<kbd>${prompt.code === 'Space' ? '空格' : shown}</kbd> <span>${prompt.label}</span> ${prompt.detail ? '<small></small>' : ''}
      </button>`
    } else if (this.startHint && game.riding && !d.road.pursuit) {
      call = `<div class="first-hint"><span><kbd>${swapped ? 'W' : '↑'}</kbd> 前进</span><span><kbd>${swapped ? 'A D' : '← →'}</kbd> 转向</span><span><kbd>${swapped ? '方向键' : 'WASD'}</kbd> 环顾</span></div>`
    }
    html(get('prompt'), call)
    // Preserve the button under a finger while the countdown changes.
    if (prompt?.detail) get('prompt').querySelector('small')!.textContent = prompt.detail
    let extra = ''
    if (game.waitingShop && !job?.extra) extra += control('R', '报备等餐', 'alert')
    if (game.waitingShop && !job?.assisted) extra += control('Y', '帮忙打包', 'bag')
    if (job && !d.yard?.returning)
      extra += control('C', problem ? '说明洒餐' : pickup ? '联系商家' : '联系顾客', 'contact')
    if (game.riding || d.yard || d.bike)
      extra += control('G', game.assist ? '辅助开启' : visiting ? '辅助找门' : '辅助转向', 'steering')
    if (d.yard && !visiting && job?.home === d.yard.home)
      extra += control('X', d.yard.returning ? '找楼号' : '找出口', 'route')
    if (!visiting && (!d.yard || d.yard.bike || game.riding))
      extra += control('F', game.riding ? '下车' : '上车', 'helmet')
    if (game.riding)
      extra += `<span class="shift-tip">${game.rider.effort > 0 ? `加力 ${Math.round(game.rider.effort)}` : '连按赶单'} <kbd>Shift</kbd></span>`
    if (game.photoMode) extra = job?.photo ? control('R', '重拍', 'back') : ''
    html(get('context-buttons'), game.locked ? '' : extra)
    get('context-buttons').classList.toggle('assisted', game.assist)
    const lift = get('lift-panel'),
      photo = get('photo')
    photo.hidden = !game.photoMode
    if (game.photoMode && job)
      html(
        photo,
        job.photo
          ? `<img alt="送达照片预览" src="${job.photo}">`
          : `<div class="finder"><span>${job.address} · 送达凭证</span></div>`
      )
    lift.hidden = !visiting || (!atLift(visiting) && !inCar(visiting)) || game.photoMode || !!visiting.alighting
    if (visiting) {
      const order = game.visitOrder!
      const floor = visiting.complete ? 1 : contactFloor(order)
      const block = currentBlock(visiting),
        car = visiting.car
      const inside = inCar(visiting)
      const at = inside ? Math.round(carLevel(car!, now)) : visiting.floor
      const status = onStairs(visiting)
        ? '楼梯间'
        : inside
          ? '轿厢'
          : car?.phase === 'waiting'
            ? '候梯 ' + mmss(car.end - now)
            : visiting.floor === floor
              ? '已到目标层'
              : '电梯厅'
      html(
        get('floor-hud'),
        `<b>${floorName(block, at)}F</b><span>${status} / 共 ${block.floors} 层<br>${visiting.complete ? '已送达 · 下楼取车' : `目标 ${floorName(block, floor)} 楼 · ${floor === order.floor ? order.address : '电梯口'}`}</span>`
      )
      const boarded = inside && !lift.classList.contains('in-cabin')
      lift.classList.toggle('in-cabin', inside)
      lift.classList.toggle('travelling', inside && car?.destination !== undefined)
      if (!lift.hidden) {
        if (inside && car) {
          const levels = floorKeys(block)
          const stops = levels
            .filter((f) => floorLit(car, f))
            .sort((a, b) => (a - b) * car.direction)
            .map((f) => floorName(block, f))
          html(
            lift,
            `<small>电梯　<b>${floorName(block, at)} F</b>　${car.destination !== undefined ? '已选 ' + floorName(block, car.destination) : '输入 ' + (car.typed || '楼号') + ' ↵'}</small>
          ${stops.length ? `<span class="next-stops">停靠 ${stops.join(' › ')}</span>` : ''}
          <div class="floor-keys" style="--cols:${Math.ceil(Math.sqrt(levels.length))}">${levels.map((f) => `<button data-action="floor:${f}" ${f === at || car.destination !== undefined ? 'disabled' : ''} aria-pressed="${floorLit(car, f)}" aria-label="${floorName(block, f)} 楼${f === floor ? '，目标楼层' : ''}" class="${floorLit(car, f) ? 'pressed-floor' : ''} ${f === floor ? 'requested' : ''}">${floorName(block, f)}</button>`).join('')}</div>`
          )
          if (boarded) lift.querySelector('.requested')?.scrollIntoView({ block: 'center' })
        } else if (car)
          html(
            lift,
            `<small>${car.direction > 0 ? '上行' : '下行'} · ${car.phase === 'open' ? '请进轿厢' : `候梯 ${visiting.crowd} 人`}</small>
          <b>${floorName(block, Math.round(carLevel(car, now)))} F</b>${car.missed ? `<span>　已等 ${car.missed} 趟</span>` : ''}`
          )
        else
          html(
            lift,
            `<small>呼叫电梯</small>
          <div>${visiting.floor < block.floors ? `<button data-action="V" aria-label="呼叫上行电梯">${icon('up')} V</button>` : ''}
          ${visiting.floor > minFloor(block) ? `<button data-action="Z" aria-label="呼叫下行电梯">${icon('down')} Z</button>` : ''}</div>`
          )
      }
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
          : turn === 'reverse'
            ? 'back'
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
    const symbol = direction === 'back' ? routeSymbol('reverse') : icon(direction)
    html(el, `<span>${symbol}</span><strong>${metres(step.len)}</strong>`)
  }
}
