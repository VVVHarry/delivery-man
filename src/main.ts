import * as T from 'three'
import { Sound } from './core/audio'
import { speeds, timeOf } from './core/clock'
import { changeCity, selected as selectedMap, type City } from './world/selection'
import { clamp, mod } from './core/math'
import { loadGame, loadSettings, save, type Settings } from './core/storage'
import { drivingKeys, ridingTechniques, mapInput } from './ride/techniques'
import { inCar } from './sim/lift'
import { currentBlock } from './sim/inside'
import { orderName } from './sim/dispatch'
import { Session, freshSave, type Cue, type RiderEvent } from './sim/session'
import { Hud } from './ui/hud'
import { showImpact } from './ui/impact'
import { initIcons, setIcon } from './ui/icons'
import { changeSetting, Panels, type Screen } from './ui/panels'
import { RideView } from './view/rideView'
import { TitleShot } from './view/title'
import { randomStart } from './world/explore'

const $ = (s: string) => document.querySelector<HTMLElement>(s)!
const menuPages: Screen[] = [
  'guide',
  'about',
  'settings',
  'reset',
  'pause',
  'map',
  'orders',
  'break',
  'record',
  'speed',
]
const config = loadSettings()
const sound = new Sound()
const hud = new Hud(),
  panels = new Panels()
const title = $('#title'),
  canvas = $('#world') as HTMLCanvasElement
const loading = $('#loading')
const frontButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('#home-actions button'))
const stack: Screen[] = []
const held = new Set<string>()
let home: TitleShot
let renderer: T.WebGLRenderer
let game: Session | undefined
let view: RideView | undefined
let pendingRestart = false
let progress = loadGame()
let last = performance.now(),
  lastSave = 0,
  lastMenu = 0
let toastTimer = 0
let selected = 0,
  revision = -1
let changing = false,
  dirty = true
let failedSave = false

function notice(message: string, cue: Cue = 'click', event?: RiderEvent) {
  const toast = $('#toast')
  clearTimeout(toastTimer)
  sound.play(cue)
  if (event) {
    showImpact(event, config.motion)
    if (event.kind !== 'spill') {
      toast.classList.remove('show')
      return
    }
  }
  toast.textContent = message
  toast.classList.add('show')
  toastTimer = window.setTimeout(() => toast.classList.remove('show'), cue === 'talk' ? 3860 : 2520)
}

function resize() {
  const ratio = Math.min(
    devicePixelRatio,
    config.low ? 1 : 1.65,
    Math.sqrt((config.low ? 1.16e6 : 3.12e6) / (innerWidth * innerHeight))
  )
  renderer.setPixelRatio(ratio)
  renderer.setSize(innerWidth, innerHeight, false)
  renderer.shadowMap.enabled = !config.low || !game
  home.resize(innerWidth, innerHeight)
  view?.resize(innerWidth, innerHeight)
  dirty = true
}

function settingsUI() {
  for (const b of document.querySelectorAll<HTMLElement>('#cities button'))
    b.setAttribute('aria-pressed', String(b.dataset.action === `city:${selectedMap}`))
  sound.active = config.sound
  sound.voice = config.voice
  sound.volume(config.volume)
  setIcon($('[data-action="audio"]'), config.sound ? 'sound' : 'mute', config.sound ? '静音' : '开启音效')
  const full = !!document.fullscreenElement
  setIcon($('[data-action="fullscreen"]'), full ? 'shrink' : 'expand', full ? '退出全屏' : '进入全屏')
  $('#start-label').textContent = progress ? '继续送餐' : '开始跑单'
  $('#restart-button').hidden = !progress
}

function persist() {
  if (!game || game.free) return
  progress = game.data
  if (!save(progress) && !failedSave) {
    notice('浏览器无法写入本地存档，本次进度仅保留在当前页面', 'alert')
    failedSave = true
  }
  lastSave = performance.now()
  revision = game.revision
}

function releaseKeys() {
  held.clear()
  document.querySelectorAll('.pressed').forEach((el) => el.classList.remove('pressed'))
  if (view) view.looking = false
  sound.quiet()
}

function display(page?: Screen) {
  if (!(page === 'map' || (!page && panels.screen === 'map'))) releaseKeys()
  if (page) {
    if (page === 'orders') game?.halt()
    persist()
    if (game) config.assist = game.assist
  } else stack.length = 0
  panels.paused = page === 'pause' || stack.includes('pause')
  panels.show(page, config, game, !!progress)
  title.hidden = !!game
  title.inert = !!page
  hud.root.hidden = !game || !!page
  $('#toast').classList.remove('show')
  dirty = true
  last = performance.now()
}

function open(page: Screen) {
  if (page === panels.screen) return
  if (panels.screen) stack.push(panels.screen)
  display(page)
}

function back() {
  display(stack.pop())
}

function start(restart = false, free = false, storm = false) {
  if (changing) return
  changing = true
  releaseKeys()
  loading.classList.remove('done')
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      try {
        const fresh = restart || free || !progress
        const data = fresh ? freshSave(randomStart(), storm) : progress
        game = new Session(data, notice, ridingTechniques(), undefined, free)
        game.assist = config.assist
        view ??= new RideView()
        view.resetLook()
        resize()
        hud.reset()
        display()
        persist()
        view.draw(renderer, game, 0, config.motion, config.low)
        last = performance.now()
        loading.classList.add('done')
        if (free) open('map')
        else sound.play('order')
      } catch (error) {
        showError(error)
      }
      changing = false
    })
  )
}

function capture(s: Session) {
  if (!s.photoMode || !view || !s.current) return
  // Capture the rendered hall before WebGL discards the frame. Only the
  // game canvas is read, never a webcam or the HUD.
  view.draw(renderer, s, 0, config.motion, config.low)
  const photo = document.createElement('canvas')
  photo.width = 432
  photo.height = 324
  const ctx = photo.getContext('2d')!
  const w = Math.min(canvas.width, (canvas.height * 4) / 3),
    h = (w * 3) / 4
  ctx.drawImage(canvas, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h, 0, 0, 432, 324)
  ctx.fillStyle = '#081528d9'
  ctx.fillRect(0, 296, 432, 28)
  ctx.font = 'bold 15px sans-serif'
  ctx.fillStyle = '#fbd844'
  ctx.fillText(`送达凭证   ${orderName(s.current)}    ${s.current.building} 号楼  ${s.current.address}`, 13, 315)
  ctx.fillStyle = 'white'
  ctx.fillText(timeOf(s.now, true), 350, 315)
  s.takePhoto(photo.toDataURL('image/jpeg', 0.78))
}

function playAction(act: string) {
  if (!game) return
  const before = game.now
  switch (act) {
    case 'Enter':
      game.skip()
      if (game.now > before) hud.skipped(game.now - before, config.motion)
      break
    case 'E':
      if (game.photoMode && !game.current?.photo) capture(game)
      else game.interact()
      break
    case 'P':
      capture(game)
      break
    case 'F':
      game.mount()
      break
    case 'Q':
      game.acknowledge()
      break
    case 'X':
      game.changeYardTarget()
      break
    case 'Y':
      game.helpKitchen()
      break
    case 'Z':
      game.liftButton(-1)
      break
    case 'V':
      game.liftButton(1)
      break
    case 'C':
      if (panels.screen === 'orders') display()
      game.contact()
      break
    case 'R':
      game.report()
      break
    case 'G':
      game.toggleAssist()
      config.assist = game.assist
      save(config)
      break
    case 'transfer':
      game.transfer()
      break
    case 'toggle':
      game.toggleOnline()
      break
  }
  if (panels.screen && ['transfer', 'toggle', 'Q', 'X', 'Y', 'C', 'R'].includes(act)) {
    panels.show(panels.screen, config, game)
  }
  if (game.revision !== revision) persist()
  dirty = true
}

function action(name: string) {
  if (changing) return
  if (name === 'audio') config.sound = !config.sound
  sound.active = config.sound
  sound.unlock()
  const [what, value, step] = name.split(':')
  if (what === 'free') return start(false, true)
  if (what === 'floor' && game) {
    game.floorButton(+value)
    persist()
    return
  }
  if (what === 'call' && game) {
    if (panels.screen) display()
    game.contact(+value)
    return
  }
  if (what === 'spill' && game && ['cancel', 'repay', 'continue'].includes(step)) {
    game.handleSpill(+value, step as 'cancel' | 'repay' | 'continue')
    persist()
    return
  }
  if (game?.free && ['orders', 'record', 'break'].includes(what)) return open('map')
  if (what === 'city') return changeCity(value as City)
  if (what === 'start' || what === 'restart') {
    pendingRestart = what === 'restart'
    return open('speed')
  }
  if (what === 'speed') {
    const rate = Number(value)
    if (!speeds.includes(rate)) return
    config.rate = rate
    save(config)
    return start(pendingRestart, false, !!document.querySelector<HTMLInputElement>('#storm')?.checked)
  }
  if (what === 'audio' || what === 'set') {
    if (what === 'set') {
      changeSetting(config, value as keyof Settings, Number(step))
      if (game) game.assist = config.assist
      if (value === 'swapKeys') releaseKeys()
      if (value === 'low') resize()
      panels.show('settings', config, game, !!progress)
    }
    settingsUI()
    if (config.sound) sound.unlock()
    sound.play('click')
    save(config)
    return
  }
  if (what === 'fullscreen') {
    const msg = () => notice('当前浏览器不支持全屏，请使用浏览器的全屏功能')
    if (document.fullscreenElement) void document.exitFullscreen().catch(msg)
    else if (document.documentElement.requestFullscreen)
      void document.documentElement.requestFullscreen().catch(msg)
    else msg()
    return
  }
  if (what.length > 1) sound.play('click')
  if (what === 'record' && game?.data.assessment) {
    game.data.assessment.read = true
    game.revision++
  }
  if (what === 'close') return back()
  if (menuPages.includes(what as Screen)) return open(what as Screen)
  if (!game) return
  if (what === 'order') {
    game.select(+value)
    if (panels.screen) panels.show(panels.screen, config, game)
    return
  }
  if (what === 'home') {
    persist()
    game = undefined
    $('#impact').replaceChildren()
    settingsUI()
    resize()
    return display()
  }
  if (what === 'resume') return display()
  if (what === 'overview') return hud.toggleOverview()
  if (what === 'finish-first') {
    display()
    return playAction('toggle')
  }
  if (what === 'lunch' || what === 'tomorrow') {
    display()
    game.rest(what === 'tomorrow')
    if (what === 'lunch' && game.data.online) sound.speak('resume')
    persist()
    return
  }
  if (
    ['reveal', 'replay', 'older', 'newer', 'zoom-in', 'zoom-out', 'locate', 'full-route', 'full-city'].includes(
      what
    )
  )
    return panels.action(what, game, config)
  playAction(what)
}

function choose(n: number, keyboard = true) {
  const list = frontButtons.filter((b) => !b.hidden)
  selected = mod(n, list.length)
  frontButtons.forEach((b) => b.classList.toggle('is-selected', b === list[selected]))
  if (keyboard) list[selected].focus()
}

function keyDown(e: KeyboardEvent) {
  if (e.ctrlKey || e.metaKey || e.altKey || changing) return
  if (e.target instanceof HTMLInputElement && e.target.type === 'search') {
    if (e.key === 'Escape') {
      e.target.blur()
      e.preventDefault()
    }
    if (e.key !== 'Escape') return
  }
  sound.unlock()
  const code = e.code
  const logical = mapInput(code, config.swapKeys)
  // Fast taps can fall entirely between two rendered frames. Recognise the
  // recenter chord on keydown as well as while the keys are held.
  if (game && (!panels.screen || panels.screen === 'map') && logical.startsWith('Look')) {
    const opposite: Record<string, string> = {
      LookUp: 'LookDown',
      LookDown: 'LookUp',
      LookLeft: 'LookRight',
      LookRight: 'LookLeft',
    }
    if (held.has(opposite[logical])) {
      held.add(logical)
      view?.keyboardLook(held, 0)
    }
  }
  if (
    game?.riding &&
    (!panels.screen || panels.screen === 'map') &&
    code.startsWith('Shift') &&
    !e.repeat &&
    !held.has(code)
  )
    game.rider.pressRush()
  if (code === 'Escape' && !e.repeat) {
    e.preventDefault()
    if (game && panels.screen !== 'pause') {
      stack.length = 0
      display('pause')
    } else if (panels.screen) action('close')
    return
  }
  if (panels.screen) {
    if (panels.screen === 'map' && drivingKeys.has(code) && !panels.freezes) {
      e.preventDefault()
      held.add(logical)
      return
    }
    if (panels.screen === 'map' && code === 'KeyG' && !e.repeat) {
      playAction('G')
      return
    }
    if (
      !e.repeat &&
      ((panels.screen === 'orders' && code === 'Tab') || (panels.screen === 'map' && code === 'KeyM'))
    ) {
      e.preventDefault()
      action('close')
    } else if (!e.repeat && panels.screen === 'orders' && ['KeyQ', 'KeyY', 'KeyC', 'KeyR'].includes(code)) {
      action(code.slice(3))
    } else if (!e.repeat && panels.screen === 'orders' && code.startsWith('Digit')) {
      const order = game?.data.orders.find((o) => o.part === +code.slice(5))
      if (order) action('order:' + order.id)
    } else if (code === 'Enter' && !(e.target instanceof HTMLButtonElement) && panels.screen === 'pause') {
      action('resume')
    }
    return
  }
  if (!game) {
    if (code === 'ArrowUp' || code === 'ArrowDown') {
      e.preventDefault()
      choose(selected + (code === 'ArrowUp' ? -1 : 1))
    }
    if (!e.repeat && code === 'Enter' && !(e.target instanceof HTMLButtonElement)) action('start')
    return
  }
  if (drivingKeys.has(code)) {
    e.preventDefault()
    held.add(logical)
    return
  }
  if (code === 'Tab') e.preventDefault()
  if (e.repeat) return
  if (code === 'KeyH') {
    hud.root.classList.toggle('minimal')
    return
  }
  const v = game.data.visit
  if (v?.car && inCar(v) && v.car.phase === 'open' && v.car.destination === undefined) {
    const c = v.car
    if (code.startsWith('Digit') || (code.startsWith('Numpad') && /\d$/.test(code))) {
      c.typed = (c.typed + code.at(-1)).slice(-2)
      return
    }
    if (code === 'Backspace') {
      c.typed = ''
      e.preventDefault()
      return
    }
    if ((code === 'Enter' || code === 'NumpadEnter') && c.typed) {
      const block = currentBlock(v)
      const floor = block.numbers.indexOf(Number(c.typed)) + 1
      if (floor || (c.typed === '0' && block.basement)) game.floorButton(floor)
      else notice('这栋楼没有这个楼层', 'alert')
      c.typed = ''
      e.preventDefault()
      return
    }
  }
  if (code === 'Enter' || code === 'NumpadEnter') {
    e.preventDefault()
    return playAction('Enter')
  }
  if (game.photoMode && code === 'KeyP') return playAction('P')
  if (code === 'BracketLeft' || code === 'BracketRight') {
    changeSetting(config, 'rate', code === 'BracketLeft' ? -1 : 1)
    save(config)
    notice(`全局时间 ×${config.rate}`)
    return
  }
  const menu: Record<string, string> = {
    Tab: 'orders',
    KeyM: 'map',
    KeyN: 'overview',
    KeyB: 'break',
    KeyP: 'pause',
  }
  if (code in menu) action(menu[code])
  else if (code.startsWith('Digit')) {
    const order = game.data.orders.find((o) => o.part === +code.slice(5))
    if (order) action('order:' + order.id)
  } else if (code.startsWith('Key')) action(code.slice(3))
}

function inputs() {
  frontButtons.forEach((el) => {
    const pick = () => {
      const list = frontButtons.filter((b) => !b.hidden)
      choose(list.indexOf(el), false)
    }
    el.onpointerenter = pick
    el.onfocus = pick
  })
  document.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]')
    if (!b || b.disabled) return
    if (e.detail > 0) b.blur()
    action(b.dataset.action!)
  })
  const pointers = new Map<number, string>()
  document.addEventListener('pointerdown', (e) => {
    sound.unlock()
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-hold]')
    if (!target || (panels.screen && panels.screen !== 'map')) return
    e.preventDefault()
    const code = target.dataset.hold!
    if (code === 'Rush' && game?.riding) game.rider.pressRush()
    pointers.set(e.pointerId, code)
    target.setPointerCapture(e.pointerId)
    target.classList.add('pressed')
    held.add(code)
  })
  const release = (e: PointerEvent) => {
    const code = pointers.get(e.pointerId)
    pointers.delete(e.pointerId)
    if (!code || [...pointers.values()].includes(code)) return
    held.delete(code)
    document.querySelectorAll(`[data-hold="${code}"]`).forEach((el) => el.classList.remove('pressed'))
  }
  document.addEventListener('pointerup', release)
  document.addEventListener('pointercancel', release)
  addEventListener('keydown', keyDown)
  addEventListener('keyup', (e) => held.delete(mapInput(e.code, config.swapKeys)))
  let cx = 0,
    cy = 0
  const pointer = new T.Vector2()
  const liftKey = (e: PointerEvent) => {
    const v = game?.data.visit
    if (!view || !v || panels.screen || game?.photoMode) return
    pointer.set((2 * e.clientX) / canvas.clientWidth - 1, 1 - (2 * e.clientY) / canvas.clientHeight)
    return view.hall.panel.pick(v, view.camera, pointer)
  }
  let tap: { id: number; x: number; y: number; key: string } | undefined
  canvas.addEventListener('pointerdown', (e) => {
    if (!view || panels.screen || !game || game.photoMode) return
    view.looking = true
    cx = e.clientX
    cy = e.clientY
    const key = liftKey(e)
    tap = key ? { id: e.pointerId, x: cx, y: cy, key } : undefined
    canvas.setPointerCapture(e.pointerId)
  })
  canvas.addEventListener('pointerup', (e) => {
    if (tap?.id === e.pointerId && liftKey(e) === tap.key) action(tap.key)
    tap = undefined
  })
  canvas.addEventListener('lostpointercapture', () => {
    tap = undefined
    if (view) view.looking = false
  })
  addEventListener('pointermove', (e) => {
    home.pointer.x = (e.clientX / innerWidth) * 2 - 1
    home.pointer.y = (e.clientY / innerHeight) * 2 - 1
    canvas.style.cursor = e.target === canvas && liftKey(e) ? 'pointer' : ''
    if (!view?.looking || !canvas.hasPointerCapture(e.pointerId)) return
    if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 6) return
    tap = undefined
    view.lookX = clamp(view.lookX - (e.clientX - cx) * 0.0075, -2.9, 2.9)
    view.lookY = clamp(view.lookY + (e.clientY - cy) * 0.005, -0.84, 0.72)
    cx = e.clientX
    cy = e.clientY
  })
  addEventListener('resize', resize)
  document.addEventListener('fullscreenchange', settingsUI)
  const pause = () => {
    releaseKeys()
    if (game && !panels.freezes) open('pause')
  }
  addEventListener('blur', pause)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause()
    last = performance.now()
  })
  addEventListener('pagehide', persist)
}

function frame(now: number) {
  const dt = clamp((now - last) / 1000, 0, 0.32)
  last = now
  if (game && view) {
    if (!panels.freezes && !changing) {
      game.step(dt, config.rate, held)
      sound.updateCall(game)
      sound.update(game)
      view.keyboardLook(held, dt)
      if (game.revision !== revision || now - lastSave > 3400) persist()
    }
    if (game.breakTime && !panels.paused && panels.screen !== 'break' && panels.screen !== 'record') {
      display('break')
      sound.speak(game.data.closed ? 'end' : 'lunch')
    }
    if (panels.screen === 'map' && game.locked) display()
    if (!panels.screen || panels.screen === 'map' || dirty) {
      view.draw(renderer, game, panels.freezes ? 0 : dt, config.motion, config.low)
      if (!panels.screen)
        hud.draw(
          game,
          view.guidance.projection(game, view.camera),
          config.rate,
          now,
          config.swapKeys,
          config.motion
        )
    }
    panels.update(game, config, now)
  } else if (dirty || (config.motion && !panels.screen && now - lastMenu >= 1000 / 50)) {
    home.draw(renderer, (now - lastMenu) / 1000, config.motion)
    lastMenu = now
  }
  dirty = false
  requestAnimationFrame(frame)
}

function showError(error: unknown) {
  console.error(error)
  loading.classList.remove('done')
  loading.textContent = '三维场景未能启动。请在支持 WebGL 2 的浏览器中打开，并启用硬件加速。'
}

async function main() {
  initIcons()
  panels.onJump = (site) => {
    if (!game?.free) return
    display()
    game.jump(site)
  }
  settingsUI()
  renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' })
  renderer.shadowMap.type = T.PCFSoftShadowMap
  await document.fonts.ready
  home = new TitleShot()
  resize()
  inputs()
  last = lastMenu = performance.now()
  frame(last)
  loading.classList.add('done')
}
main().catch(showError)
