import { dayOf, duration, mmss, period, raining, speeds, timeOf } from '../core/clock'
import { clamp, type Point } from '../core/math'
import type { Settings } from '../core/storage'
import { categories, contactFloor, orderName, type Delivery } from '../sim/dispatch'
import type { Session } from '../sim/session'
import { DEPTH, places, WIDTH } from '../world/city'
import { routeLength, waypoints } from '../world/navigation'
import { html, remaining } from './hud'
import { icon, type Icon } from './icons'
import { drawMap, drawReplay, metres, overview } from './map'
import {cityName,isXuhui} from '../world/selection'
import {monthly,schedule} from '../sim/work'
import {findPlaces,highlights,type Destination} from '../world/explore'

export type Screen = 'pause' | 'settings' | 'guide' | 'about' | 'map' | 'orders' | 'record' | 'break' | 'reset' | 'speed'
const titles: Record<Screen, string> = {
  pause: '暂停',
  settings: '游戏设置',
  guide: '操作指南',
  about: '关于游戏',
  map: cityName+'地图',
  orders: '我的订单',
  record: '本班记录',
  break: '休息与收工',
  reset: '重新开始',
  speed: '时间流速',
}
const el = (id: string) => document.getElementById(id)!
const button = (action: string, label: string, i?: Icon, bright = false, disabled = false) =>
  `<button class="command${bright ? ' bright' : ''}" data-action="${action}" ${disabled ? 'disabled' : ''}>${i ? icon(i) : ''}${label}</button>`
const stat = (text: string, value: string) =>
  `<div class="stat"><small>${text}</small><strong>${value}</strong></div>`

function stats(game: Session) {
  const { now, stats: s, shiftStart } = game.data
  return `<div class="overview">
    ${stat('本班收入', '¥' + s.income)}${stat('送达', `${s.count} 单`)}${stat('准时', `${s.onTime} 单`)}
    ${stat('班次时长', duration(now - shiftStart))}
  </div>`
}

function speedChoice() {
  const notes: Record<number, string> = { 1: '真实节奏', 1.5: '稍快', 2: '两倍', 3: '快进', 4: '最快' }
  return `<section class="speed-pick">
    <h3>这一班跑多快？</h3>
    <p>时间流速会同时加快城市、车流和订单计时。转向手感和镜头抖动只按真实时间计算，不会因为倍速变得敏感。</p>
    <div class="speed-grid">${speeds
      .map(
        (rate) =>
          `<button data-action="speed:${rate}" class="speed-choice"><b>×${rate}</b><small>${notes[rate]}</small></button>`
      )
      .join('')}</div>
    <p class="quiet">每次开始或继续送餐都会先询问。游戏内也可以随时用 [ ] 调整。</p>
  </section>`
}

function pause(game: Session) {
  const d = game.data
  if(game.free)return `<div class="pause-grid"><nav class="pause-nav">
    ${button('close','继续骑行','play',true)}${button('map','选点传送','map')}
    ${button('settings','游戏设置','gear')}${button('home','返回主菜单','home')}</nav>
    <div class="shift"><h3>${cityName}　自由骑行</h3><p>已骑行 ${d.stats.km.toFixed(2)} 公里</p>按 M 搜索商户、道路或地标，也可以直接点击地图选择落点。</div></div>`
  return `<div class="pause-grid">
    <nav class="pause-nav">
      ${button('close', '继续跑单', 'play', true)}
      ${button('record', '本班记录', 'route')}
      ${button('break', '休息与收工', 'cup')}
      ${button('guide', '操作指南', 'pad')}
      ${button('settings', '游戏设置', 'gear')}
      ${button('home', '保存并返回主菜单', 'home')}
    </nav>
    <div class="shift">
      <h3>第 ${dayOf(d.now)} 天　${timeOf(d.now)}　/　${period(d.now)}</h3>
      <div class="roster">${schedule}</div>
      ${stats(game)}
      <p class="quiet">闯红灯 ${d.stats.violations} 次　·　罚款 ¥${d.stats.fines}　·　摔倒 ${d.stats.falls} 次</p>
      <p>${d.online ? '接单中' : '已暂停派单'} · ${d.orders.length} 单进行中</p>
      ${button('toggle', d.online ? '暂停派单' : '恢复派单', d.online ? 'pause' : 'play')}
      <p class="quiet">暂停时，城市和所有订单的时间都会停下。</p>
    </div>
  </div>`
}

const settingsRows = [
  ['rate', '时间流速', '城市、车流和订单同步变速；转向手感和镜头抖动仍按真实时间。'],
  ['assist', '辅助转向', '按住 W 沿路线行驶，手动转向可随时接管。'],
  ['volume', '游戏音量', '街道实录、轮胎、风雨、鸣笛与系统提示。'],
  ['voice','语音导航','离线普通话播报：来单、前方转弯、偏航和到达。'],
  ['motion', '镜头动态', '转弯倾斜、摔倒翻转和眩晕摇晃。关闭后保留灰雾提示。'],
  ['low', '画面质量', '流畅模式降低远景细节、分辨率和阴影开销。'],
] as const

function settings(config: Settings, canReset: boolean) {
  const current = {
    rate: `×${config.rate}`,
    assist: config.assist ? '开' : '关',
    volume: config.sound ? `${config.volume}%` : '静音',
    voice:config.voice?'开':'关',
    motion: config.motion ? '开' : '关',
    low: config.low ? '流畅' : '高清',
  }
  return `<div class="option-list">
    ${settingsRows
      .map(
        ([id, title, desc]) => `
      <div class="option-row">
        <div><b>${title}</b><p class="quiet">${desc}</p></div>
        <div class="slider-set">
          <button data-action="set:${id}:-1" aria-label="${title} 上一项">${icon('left')}</button>
          <button data-action="set:${id}:1" aria-label="${title} ${current[id]}">${current[id]}</button>
          <button data-action="set:${id}:1" aria-label="${title} 下一项">${icon('right')}</button>
        </div>
      </div>`
      )
      .join('')}
    <div class="options-tail">
      <span>游戏内 30 分钟 ≈ 现实 ${duration(1800 / config.rate)}</span>
      ${canReset ? button('reset', '重新开始') : ''}
    </div>
  </div>`
}

export function changeSetting(cfg: Settings, key: keyof Settings, step: number) {
  if (key === 'rate') cfg.rate = speeds[(speeds.indexOf(cfg.rate) + step + speeds.length) % speeds.length]
  else if (key === 'volume') {
    const value = ((cfg.sound ? cfg.volume : 0) + step * 25 + 125) % 125
    cfg.sound = value !== 0
    if (value) cfg.volume = value
  } else cfg[key] = !cfg[key]
}

const bindings = [
  ['W / ↑', '加速、步行前进'],
  ['连按 Shift', '骑行中连续发力加速'],
  ['N', '小地图全览 / 跟车'],
  ['[ / ]', '切换全局时间倍率'],
  ['S / ↓', '减速，按住后退'],
  ['A D / ← →', '转向，楼内左右移'],
  ['空格', '刹车'],
  ['鼠标拖动', '环顾，松开回正'],
  ['G', '切换辅助转向'],
  ['F', '下车 / 车旁上车'],
  ['E', '取餐、进楼、交餐、乘梯'],
  ['T', '跳过等待，照常扣时'],
  ['C', '联系商家或顾客'],
  ['R', '报备等餐申请补时'],
  ['Q / X', '接下 / 转出顺路单'],
  ['1 2 3', '切换在手订单'],
  ['Tab', '订单与派单开关'],
  ['M', '展开城市地图'],
  ['Esc', '暂停、休息与收工'],
]
function guide() {
  return `<div class="guide-grid">
    <div class="manual">
      <h3>出发前</h3>
      <p>沿黄色箭头到取餐点 ${icon('bag')}，再去送餐点 ${icon('pin')}。对准标记会自动刹停，按 E 交接。</p>
      <p><em>红灯不会替你刹车。</em>按空格停在白线前，按 T 快进。靠右直接右转要让行；穿过路口再转算闯灯，有交警时可能被拦下扣 ¥10。</p>
      <p>正常速度约 25–30 km/h。按住 W 并反复轻按 Shift 累积提速，长按无效。可穿过草地或骑上路沿。摔倒按 E 扶车。逆行也会被查。</p>
      <p>进小区先停车，按 G 辅助步行找楼号。交餐后走出小区，到车旁按 F。按 C 给顾客打电话，等通话结束确认交接地点。</p>
      <p>进楼后，往前走到货梯前按 E，或向右沿楼梯上楼。按 C 试试和顾客商量在哪层碰面。</p>
      <p>${schedule}。按 B 查工资。展开地图仍能骑行。</p>
      <p class="quiet">触屏：按住方向键操作。右侧双箭头赶单，旁边是刹车。点小地图底部的「全览」可以预览整段路线。</p>
    </div>
    <div class="bindings">${bindings.map(([k, v]) => `<div><kbd>${k}</kbd><span>${v}</span></div>`).join('')}</div>
  </div>`
}
function about() {
  return `<article class="about-copy">
    <h3>骑手的下一单</h3><p class="quiet">IB 中文 A · 语言与文学　/　新闻特稿改编</p>
    <p>阿飞在医院等了好几趟电梯，后来还有六单一起超时。顾客看到一个迟迟不动的光点，骑手看到的是整箱快要迟到的午餐。</p>
    <p>上海徐汇：道路、区界及高架来自 © OpenStreetMap 贡献者（ODbL 1.0），经 Geofabrik 提供。建筑和商户结合 Overture Maps 基金会数据，楼高缺失时估算。店面、小区内部和交通为游戏化呈现。</p>
    <p>你是刚换片区的骑手周禾。送完一单后，从暂停菜单打开「本班记录」，站在顾客这边看一眼，刚才地图上那个点为什么停住了？</p>
    <p>取材：赖祐萱《外卖骑手，困在系统里》，《人物》，2020 年 9 月。外卖市、人物、派单、计时与报酬为游戏设定，不代表现行平台条款。</p>
    <p class="quiet">3D 渲染：Three.js　 /　字体：得意黑、Exo 2</p>
  </article>`
}
function rest(game: Session) {
  const d = game.data,
    picked = d.orders.filter((o) => o.picked !== undefined).length
  const blocked = !!d.orders.length
  const book=d.payroll
  return `<div class="rest-copy"><div class="roster">${schedule}</div>${stats(game)}
    <div class="payroll"><h3>第 ${book.month} 月 · 预计工资　¥${monthly(book)}</h3>
      <p>月薪 ¥${book.base}　＋　配送费 ¥${book.fees}（${book.count} 单）</p>
      <p>超时 −¥${book.late}　差评 −¥${book.reviews}　交通罚款 −¥${book.traffic}　刮擦赔偿 −¥${book.repairs}</p>
      <small>本站模拟规则 · 每 30 天结薪，往月已结 ¥${book.bank}。超时扣 ¥1–3，差评另扣 ¥2。</small>
    </div>
    <p class="quiet">骑行 ${d.stats.km.toFixed(1)} 公里　·　等红灯 ${duration(d.stats.lights)}　·　爬楼 ${d.stats.climbed} 层　·　休息 ${d.stats.breaks} 次</p>
    ${
      d.closed?`<h3>20:00　已下班</h3><p>今天共送达 ${d.stats.count} 单。${d.handover?`剩余 ${d.handover} 单已交接夜班，不扣款。`:''}</p>
        <div class="commands">${button('tomorrow','次日 10:00 上班','sun',true)}${button('home','保存并返回主菜单','home')}</div>`:
      d.lunch==='due'&&!blocked?`<h3>午休时间</h3><p>已停止派单，14:30 继续。</p>${button('lunch','休息至 14:30','cup',true)}`:blocked
        ? `<h3>手上还有 ${d.orders.length} 单</h3>
      <p>${d.online ? '先暂停派单，送完手上的餐就可以休息。' : '已暂停派单，送完最后一单就可以休息。'}
      ${picked < d.orders.length ? '没取的餐也可以在订单里转出。' : ''}</p>
      <div class="commands">${d.online ? button('finish-first', '暂停派单，先送完', 'bag', true) : button('resume', '继续配送', 'play', true)}
      ${picked < d.orders.length ? button('orders', '查看订单', 'order') : ''}</div>`
        : `<h3>这一趟辛苦了，周禾。</h3><p>休息后原地继续，或明天 10:00 重新出发。</p>
      <div class="commands">${button('lunch', '休息 30 分钟', 'cup', true)}${button('tomorrow', '收工，开始下一班', 'moon')}</div>`
    }
    ${button('record', '回看配送记录', 'route')}
  </div>`
}
function orders(game: Session) {
  const d = game.data
  return `<div class="order-header">
    <span>${d.online ? '正在接单' : '已暂停派单'}　${d.orders.length} / 3</span>
    ${button('toggle', d.online ? '暂停派单' : '恢复派单', d.online ? 'pause' : 'play')}
  </div>
  ${d.orders
    .map((o, i) => {
      const taking = o.picked === undefined
      const active = o.id === d.active
      const note = o.contact
        ? `${o.customer}：${o.contact.reply}`
        : o.floor > 1
          ? '进楼交付，按 C 可联系顾客'
          : '店外交接'
      return `<div class="bill ${active ? 'chosen' : ''}">
      <button class="select-job" data-action="order:${o.id}">
        <span>${i + 1}</span>
        <span class="job-body"><b>${orderName(o)}　${o.food}</b>
          <span>${places[o.shop].name}　→　${places[o.home].name} ${o.address}</span>
          <small>${taking ? '待取餐' : `送往 ${o.floor > 1 ? `${contactFloor(o)} 楼` : '门口'}`}　/　${timeOf(o.deadline,true)} 前送达　/　¥${o.fee}　${o.metres?metres(o.metres)+' · 限时 '+mmss(o.allowance):''} ${o.extra ? '　已补时 ' + duration(o.extra) : ''}</small>
        </span>
        <span class="clock" id="bill-${o.id}"></span>
      </button>
      ${
        active
          ? `<div class="bill-actions">
        <div><span id="status-${o.id}"></span><span class="quiet">${note}</span></div>
        <div class="commands">${button('C', taking ? '联系店家' : '联系顾客', 'contact')}
        ${game.waitingShop && !o.extra ? button('R', '报备等餐') : ''}
        ${taking ? button('transfer', '转出此单') : ''}</div>
      </div>`
          : ''
      }
    </div>`
    })
    .join('')}
  ${
    d.offer
      ? `<div class="order-header"><span>顺路单　${places[d.offer.shop].name} → ${places[d.offer.home].name}　+¥${d.offer.fee}</span>
    <div class="commands">${button('Q', '接单', undefined, true)}${button('X', '转出')}</div></div>`
      : ''
  }
  <div class="orders-tail">
    ${button('break', '休息与收工', 'cup')}
    ${button('resume', d.orders.length ? '跟随当前导航' : '返回街道', 'route', true)}
  </div>`
}
function mapView(game: Session) {
  const job = game.current
  return `${game.free?`<div class="explore"><aside>
    <h3>去哪里骑？</h3><p>点击地图即可传送到附近车道</p>
    <input id="search" type="search" aria-label="搜索骑行地点" placeholder="搜索商户、道路、地标" autocomplete="off">
    <div id="results"></div>
  </aside>`:''}<div class="map-wrap">
    <canvas id="map" aria-label="城市路网"></canvas>
    ${isXuhui?'<span class="osm">© OpenStreetMap 贡献者 · ODbL</span>':''}
    <div class="map-options">
      <button data-action="zoom-in" aria-label="放大" title="放大">${icon('plus')}</button>
      <button data-action="zoom-out" aria-label="缩小" title="缩小">${icon('minus')}</button>
      <button data-action="locate" aria-label="定位自己" title="定位自己">${icon('pin')}</button>
    </div>
    <div class="map-guide">${game.free?'':`<button data-action="full-route">路线全览</button>`}<button data-action="full-city">全城</button><span>● 商家</span><span>● 收餐点</span></div>
  </div>
  ${game.free?'</div>':''}
  <div class="map-tail">${job ? `${places[job.shop].name}　→　${places[job.home].name}` : cityName} <b id="map-live"></b>
  <span class="quiet">低头看图仍在移动 · M 返回视野</span></div>
  <div class="map-driving"><button data-hold="KeyA" aria-label="左转">${icon('left')}</button>
    <button data-hold="KeyD" aria-label="右转">${icon('right')}</button>
    <button data-hold="Space" aria-label="刹车">${icon('pause')}</button>
    <button data-hold="KeyW" aria-label="前进">${icon('up')}</button></div>`
}
function recordView(game: Session, i: number, revealed: boolean) {
  const history = game.data.history,
    order = history[i]
  if (!order) return `${stats(game)}<p class="empty">完成第一单后，这里会留下你的路线和等候时间。</p>`
  const delta = order.deadline - order.delivered
  return `<div class="replay-paging">
    <button data-action="older" aria-label="上一单" ${i === history.length - 1 ? 'disabled' : ''}>${icon('left')}</button>
    <div>${orderName(order)}　${places[order.shop].name} → ${places[order.home].name}</div>
    <button data-action="newer" aria-label="下一单" ${i === 0 ? 'disabled' : ''}>${icon('right')}</button>
  </div>
  <div class="replay">
    <div class="tracking">
      <h3>${revealed ? '骑手视角' : '顾客视角'}</h3>
      <canvas id="replay" aria-label="配送轨迹回放"></canvas>
      <div id="playback"></div>
      <button class="command" data-action="replay">${icon('play')}重播</button>
    </div>
    <div class="receipt">
      <div class="summary">第 ${dayOf(order.delivered)} 天　${timeOf(order.created)} — ${timeOf(order.delivered)}　/　实收 ¥${order.amount}</div>
      <h3>这趟用了 ${duration(order.delivered - order.created)}</h3>
      ${
        revealed
          ? `<dl>${Object.entries(order.times)
              .map(
                ([key, value]) =>
                  `<div><dt>${categories[key as keyof typeof categories]}</dt><dd>${mmss(Math.round(value))}</dd></div>`
              )
              .join('')}</dl>`
          : `<p>在地图上，等餐、等红灯、爬楼都像停在原地。你在那几分钟里，做了什么？</p>`
      }
      ${button('reveal', revealed ? '切换到顾客视角' : '看看骑手在忙什么', 'route', !revealed)}
      <div class="comparison">
        <b>配送时限　${mmss(order.deadline-order.created)}　·　${order.verdict??'已送达'}</b>
        <p class="${delta < 0 ? 'urgent' : ''}">${delta < 0 ? '超时' : '提前'} ${mmss(delta)}　超时扣 ¥${order.late??0}　差评扣 ¥${order.review??0}</p>
        ${button('break','查看工资明细','cash')}
      </div>
    </div>
  </div>`
}

export class Panels {
  onJump?:(site:Destination)=>void
  private matches=highlights
  private search(value:string) {
    this.matches=findPlaces(value)
    const out=el('results')
    out.replaceChildren()
    for(const dest of this.matches){
      const b=document.createElement('button')
      b.textContent=dest.name
      b.onclick=()=>this.onJump?.(dest)
      out.appendChild(b)
    }
    if(!this.matches.length)out.textContent='未找到，试试路名'
  }
  root = el('panel')
  screen?: Screen
  private pan: Point = { x: 0, z: 0 }
  private zoom = 1
  private scale = 1
  private overview = false
  private index = 0
  private revealed = false
  private replayStart = 0
  private revision = 0
  private last = 0
  constructor() {
    let last: Point | undefined
    let origin:Point|undefined
    this.root.addEventListener('input',e=>{
      if(e.target instanceof HTMLInputElement)this.search(e.target.value)
    })
    this.root.addEventListener('keydown',e=>{
      if(e.target instanceof HTMLInputElement&&e.key==='Enter'&&!e.isComposing&&this.matches[0])this.onJump?.(this.matches[0])
    })
    this.root.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).id !== 'map') return
      this.overview = false
      last = { x: e.clientX, z: e.clientY }
      origin=last
      this.root.setPointerCapture(e.pointerId)
    })
    this.root.addEventListener('pointermove', (e) => {
      if (!last) return
      this.pan.x = clamp(this.pan.x - (e.clientX - last.x) / this.scale, -WIDTH, WIDTH)
      this.pan.z = clamp(this.pan.z - (e.clientY - last.z) / this.scale, -DEPTH, DEPTH)
      last = { x: e.clientX, z: e.clientY }
      this.last = 0
    })
    this.root.addEventListener('pointerup',e=>{
      if(!origin||!last||!this.root.querySelector('#search')||Math.hypot(origin.x-e.clientX,origin.z-e.clientY)>6)return
      const r=el('map').getBoundingClientRect()
      this.onJump?.({name:'地图落点',x:this.pan.x+(e.clientX-r.left-r.width/2)/this.scale,
        z:this.pan.z+(e.clientY-r.top-r.height/2)/this.scale})
    })
    this.root.addEventListener('lostpointercapture', () => {last=origin=undefined})
    this.root.addEventListener(
      'wheel',
      (e) => {
        if (this.screen !== 'map') return
        this.adjustZoom(Math.sign(-e.deltaY))
        e.preventDefault()
      },
      { passive: false }
    )
  }
  get freezes() {
    return !!this.screen && this.screen !== 'map' && this.screen !== 'orders'
  }

  show(screen: Screen | undefined, config: Settings, game?: Session, hasSave = false) {
    const before = this.screen
    this.screen = screen
    this.root.hidden = !screen
    if (!screen) {
      this.root.replaceChildren()
      return
    }
    if (screen !== before) {
      this.index = 0
      this.revealed = false
      this.replayStart = performance.now()
      this.pan = { x: 0, z: 0 }
      this.zoom = 1
      this.overview = screen === 'map' && !!game?.current
    }
    this.revision = game?.revision ?? 0
    this.last = 0
    const body = () => {
      if (screen === 'guide') return guide()
      if (screen === 'about') return about()
      if (screen === 'settings') return settings(config, hasSave && !game)
      if (screen === 'speed') return speedChoice()
      if (screen === 'reset')
        return `<section class="reset">
        <h3>从第一单重新出发？</h3>
        <p>这会清除当前浏览器里的跑单进度与记录。游戏设置将会保留。</p>
        <div class="commands">${button('close', '取消', undefined, true)}${button('restart', '确认重新开始')}</div>
      </section>`
      if (!game) return ''
      if (screen === 'pause') return pause(game)
      if (screen === 'orders') return orders(game)
      if (screen === 'map') return mapView(game)
      if (screen === 'record') return recordView(game, this.index, this.revealed)
      if (screen === 'break') return rest(game)
    }
    const top = this.root.querySelector('.sheet-main')?.scrollTop || 0
    const focus = (document.activeElement as HTMLElement)?.dataset.action
    this.root.dataset.screen = screen
    this.root.setAttribute('aria-label', titles[screen])
    this.root.innerHTML = `<div class="sheet">
      <div class="sheet-head">
        <h2>${titles[screen]}</h2>
        ${this.freezes ? '' : '<span id="live-clock"></span>'}
        <button data-action="close" class="close" aria-label="返回">${icon('close')}<span>Esc</span></button>
      </div>
      <div class="sheet-main">${body()}</div>
    </div>`
    if(screen==='map'&&game?.free)this.search('')
    if (before === screen) {
      this.root.querySelector('.sheet-main')!.scrollTop = top
      if (focus)
        this.root.querySelector<HTMLButtonElement>(`[data-action="${focus}"]`)?.focus({ preventScroll: true })
    }
  }

  private adjustZoom(step: number) {
    this.overview = false
    this.zoom = clamp(this.zoom * (step > 0 ? 1.46 : 0.685), 1, 48)
    if (this.zoom === 1) this.pan = { x: 0, z: 0 }
    this.last = 0
  }

  action(name: string, game: Session, config: Settings) {
    if (name === 'zoom-in') this.adjustZoom(1)
    if (name === 'zoom-out') this.adjustZoom(-1)
    if (name === 'locate') {
      this.overview = false
      this.zoom = 4.7
      this.pan = { x: game.player.x, z: game.player.z }
    }
    if (name === 'full-route') this.overview = true
    if (name === 'full-city') {
      this.overview = false
      this.zoom = 1
      this.pan = { x: 0, z: 0 }
    }
    if (this.screen !== 'record') return
    if (name === 'older' || name === 'newer') {
      this.index = clamp(this.index + (name === 'older' ? 1 : -1), 0, game.data.history.length - 1)
      this.revealed = false
    }
    if (name === 'reveal') this.revealed = !this.revealed
    this.replayStart = performance.now()
    this.show('record', config, game)
  }

  update(game: Session, config: Settings, now: number) {
    if (!this.screen) return
    if (!this.freezes) {
      if (game.revision !== this.revision) this.show(this.screen, config, game)
      el('live-clock').textContent = `${timeOf(game.now, true)} · ${game.free?'自由骑行':'计时中'}`
      if (this.screen === 'orders')
        for (const o of game.data.orders) {
          remaining(el('bill-' + o.id), o.deadline, game.now)
          if (game.current === o) {
            const dist = routeLength([game.player, ...waypoints(game.player, game.target!)])
            const wait = o.ready > game.now ? `预计出餐 ${mmss(o.ready - game.now)}` : '已出餐'
            html(
              el('status-' + o.id),
              `距${o.picked === undefined ? '取餐点' : '收餐点'} ${metres(dist)} · ${o.picked === undefined ? wait : o.customer}${raining(game.now) ? ' · 雨天' : ''}　`
            )
          }
        }
    }
    if (now - this.last < 45) return
    this.last = now
    if (this.screen === 'map') {
      const canvas = el('map') as HTMLCanvasElement
      el('map-live').textContent=`${metres(game.nav.remaining(game.player))}　${Math.round(Math.abs(game.view.speed)*3.6)} km/h`
      this.scale = drawMap(canvas, game, false, this.zoom, this.pan, this.overview) ?? 1
      if (this.overview) {
        const path = [game.player, ...game.nav.turns]
        const job = game.current
        if (job && job.picked === undefined && game.target)
          path.push(...waypoints(game.target.stop, places[job.home]))
        const { x, z } = overview(path)
        this.pan = { x, z }
        this.zoom =
          this.scale / Math.min(canvas.clientWidth / (2 * WIDTH + 120), canvas.clientHeight / (2 * DEPTH + 165))
      }
    }
    if (this.screen === 'record' && game.data.history.length) this.replay(game.data.history[this.index], now)
  }

  private replay(o: Delivery, now: number) {
    const t = clamp((now - this.replayStart) / 9200, 0, 1)
    const sample = drawReplay(el('replay') as HTMLCanvasElement, o, t)
    if (!sample) return
    const action = this.revealed
      ? categories[sample.action] + (sample.floor ? ` · ${sample.floor} 楼` : '')
      : !o.picked || sample.at < o.picked
        ? '骑手正在取餐'
        : '骑手正在配送'
    el('playback').textContent =
      `${timeOf(o.created + (o.delivered - o.created) * t, true)}　${t === 1 ? '已送达' : action}`
  }
}
