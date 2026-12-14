import { angleDiff, bearing, clamp, distance, PI, TAU, type Point } from '../core/math'
import { hourOf, timeOf } from '../core/clock'
import { type Delivery } from '../sim/dispatch'
import type { Session } from '../sim/session'
import { districts, network, visiblePlaces } from '../world/city'
import { isXuhui, xuhui } from '../world/selection'
import { yardDoor, yardPath, type Yard } from '../sim/yard'
import { estate } from '../sim/estate'
import { BANK, DEPTH, WIDTH, point, river, roadDistance, type Road } from '../world/network'
import { lotsOn } from '../world/land'
import { signalAt } from '../world/signals'
import { waypoints } from '../world/navigation'

export const metres = (d: number) => (d >= 1000 ? `${(d / 1000).toFixed(2)} km` : `${Math.ceil(d)} m`)
export function estimate(game: Session) {
  const d = game.nav.remaining(game.player)
  const eta = d * (game.wet ? 0.31 : 0.235)
  return { distance: d, eta, clock: timeOf(game.now + eta) }
}
export function overview(path: Point[]) {
  const xs = path.map((p) => p.x),
    zs = path.map((p) => p.z)
  const x = Math.min(...xs),
    z = Math.min(...zs)
  const width = Math.max(...xs) - x,
    height = Math.max(...zs) - z
  return { x: x + width / 2, z: z + height / 2, width, height }
}
type Ctx = CanvasRenderingContext2D
function dot(ctx: Ctx, p: Point, r: number, c: string) {
  ctx.fillStyle = c
  ctx.beginPath()
  ctx.arc(p.x, p.z, r, 0, TAU)
  ctx.fill()
}
function paint(
  canvas: HTMLCanvasElement,
  center: Point,
  scale: number,
  yaw: number,
  offset: number,
  game?: Session
) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  const dpr = clamp(devicePixelRatio, 1, 2)
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
  }
  const ctx = canvas.getContext('2d')!
  const hour = game ? hourOf(game.now) : 21
  const dark = hour < 6 || hour >= 18.85
  const paper = dark ? '#26384e' : '#f0f2f4',
    text = dark ? '#f1f7ff' : '#384c63'
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.fillStyle = paper
  ctx.fillRect(0, 0, w, h)
  ctx.translate(w * 0.5, h * offset)
  ctx.rotate(-yaw)
  ctx.scale(scale, scale)
  ctx.translate(-center.x, -center.z)
  const range = (Math.hypot(w, h) * 0.72) / scale
  if (isXuhui) {
    const shape = (ring: number[][], color: string) => {
      ctx.beginPath()
      for (const [x, z] of ring) ctx.lineTo(x, z)
      ctx.closePath()
      ctx.fillStyle = color
      ctx.fill()
    }
    ctx.fillStyle = dark ? '#162538' : '#dde4ec'
    ctx.fillRect(-20000, -20000, 40000, 40000)
    shape(xuhui.boundary, paper)
    ctx.lineWidth = 1.2 / scale
    ctx.strokeStyle = dark ? '#557298' : '#acbacc'
    ctx.stroke()
    for (const [, p] of xuhui.parks) if (Array.isArray(p)) shape(p, dark ? '#32695b' : '#b6dfb7')
  } else
    for (const outer of [true, false]) {
      ctx.fillStyle = outer ? (dark ? '#40665d' : '#b9e8c6') : dark ? '#155572' : '#9bd9f6'
      const reach = BANK + (outer ? 20 : -13)
      ctx.beginPath()
      for (const n of river) ctx.lineTo(n.x, n.z - reach)
      for (let i = river.length - 1; i >= 0; i--) ctx.lineTo(river[i].x, river[i].z + reach)
      ctx.fill()
    }
  const local = network.roads.filter((r) => roadDistance(r, center) < range + 26)
  const levels: Road[][] = [[], [], []]
  for (const r of local) {
    levels[r.kind === 'alley' ? 0 : r.kind === 'street' ? 1 : 2].push(r)
    if (scale < 0.19) continue
    for (const lot of lotsOn(r)) {
      if (
        lot.facility === 'post' ||
        lot.facility === 'bus' ||
        lot.facility === 'drum' ||
        lot.facility === 'direction'
      )
        continue
      if (!lot.park && scale < 0.37) continue
      ctx.save()
      ctx.translate(lot.x, lot.z)
      ctx.rotate(-lot.yaw)
      ctx.fillStyle = lot.park
        ? dark
          ? '#32695b'
          : '#bfe8c7'
        : dark
          ? '#324962'
          : lot.frontage
            ? '#dfdfda'
            : '#dfe4e9'
      ctx.fillRect(-lot.width * 0.47, lot.park ? -37 : -lot.depth, lot.width * 0.94, lot.park ? 37 : lot.depth)
      ctx.restore()
    }
  }
  for (const border of [true, false])
    for (let k = 0; k < 3; k++) {
      ctx.strokeStyle = border
        ? dark
          ? '#162839'
          : '#bcc7d0'
        : k === 2
          ? dark
            ? '#a19470'
            : '#ffda83'
          : dark
            ? '#556f8d'
            : 'white'
      ctx.lineWidth = (clamp([8, 13, 20][k] * scale, [0.88, 1.63, 2.72][k], 32) + (border ? 1.24 : 0)) / scale
      ctx.beginPath()
      for (const r of levels[k]) {
        ctx.moveTo(r.a.x, r.a.z)
        ctx.lineTo(r.b.x, r.b.z)
      }
      ctx.stroke()
    }
  if (game) {
    const counts = new Map<Road, number>()
    for (const a of game.traffic.actors)
      if (a.kind !== 'foot' && (a.braking || a.blocked)) counts.set(a.road, (counts.get(a.road) || 0) + 1)
    for (const [r, n] of counts)
      if (n >= 2) {
        ctx.strokeStyle = n > 3 ? '#e75538' : '#f8992f'
        ctx.lineWidth = 3 / scale
        ctx.beginPath()
        ctx.moveTo(r.a.x, r.a.z)
        ctx.lineTo(r.b.x, r.b.z)
        ctx.stroke()
      }
  }
  const labels: Point[] = []
  function label(p: Point, name: string, size: number, angle = 0, color = text, dy = 0) {
    ctx.save()
    ctx.translate(p.x, p.z)
    ctx.rotate(angle + yaw)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `600 ${size / scale}px "PingFang SC", "Microsoft Yahei", sans-serif`
    ctx.lineWidth = 3 / scale
    ctx.strokeStyle = paper
    ctx.fillStyle = color
    ctx.strokeText(name, 0, dy / scale)
    ctx.fillText(name, 0, dy / scale)
    ctx.restore()
    labels.push(p)
  }
  if (scale < 0.54) {
    for (const d of districts) label(d, d.name, clamp(11 + scale * 14, 11, 18), 0, text, d.z > 0 ? 25 : -24)
    if (!isXuhui) label({ x: -145, z: 0 }, '外卖河', 11, 0, dark ? '#aecfe1' : '#337d9e')
  }
  function names() {
    for (const list of [levels[2], levels[1], levels[0]])
      for (const r of list) {
        const pos = point(r, r.len * 0.5)
        if (
          scale * r.len < 67 ||
          distance(pos, center) > range ||
          labels.some((p) => distance(p, pos) * scale < 58)
        )
          continue
        const angle = angleDiff(Math.atan2(r.uz, r.ux), yaw)
        label(
          pos,
          r.name,
          clamp(scale * 9, 10, 13),
          angle + (Math.abs(angle) > PI / 2 ? PI : 0),
          text,
          -9 - r.half * scale * 0.56
        )
      }
  }
  function line(path: Point[], tint: string, width = 5, arrows = false) {
    if (path.length < 2) return
    ctx.beginPath()
    for (const p of path) ctx.lineTo(p.x, p.z)
    ctx.lineWidth = (width + 2.43) / scale
    ctx.strokeStyle = arrows ? '#006966' : '#244566'
    ctx.stroke()
    ctx.lineWidth = width / scale
    ctx.strokeStyle = tint
    ctx.stroke()
    if (!arrows) return
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i],
        d = distance(a, b) * scale
      for (let j = 21; j < d - 5; j += 30) {
        ctx.save()
        ctx.translate(a.x + ((b.x - a.x) * j) / d, a.z + ((b.z - a.z) * j) / d)
        ctx.scale(1 / scale, 1 / scale)
        ctx.rotate(bearing(a, b) - PI / 2)
        ctx.lineWidth = 1.63
        ctx.strokeStyle = 'white'
        ctx.beginPath()
        ctx.moveTo(-2, -1.89)
        ctx.lineTo(0.5, 0)
        ctx.lineTo(-2, 1.89)
        ctx.stroke()
        ctx.restore()
      }
    }
  }
  return { ctx, range, label, line, names }
}

const previews = new WeakMap<Session, { revision: number; points: Point[] }>()
export function routePreview(game: Session) {
  if (!game.target) return []
  const existing = previews.get(game)
  if (existing?.revision === game.revision) return existing.points
  const stops = game.tasks
  const points: Point[] = [stops[0].place.stop]
  for (let i = 1; i < stops.length; i++) points.push(...waypoints(stops[i - 1].place.stop, stops[i].place))
  previews.set(game, { revision: game.revision, points })
  return points
}

export function drawMap(
  canvas: HTMLCanvasElement,
  game: Session,
  mini: boolean,
  zoom = 1,
  pan: Point = { x: 0, z: 0 },
  full = false
) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  if (!w || !h) return
  if (game.data.yard) return drawYard(canvas, game.data.yard)
  const p = game.player,
    goal = game.target,
    order = game.current
  const route = [p, ...game.nav.turns]
  const after = !mini || full ? routePreview(game) : []
  const bounds = full ? overview([...route, ...after]) : undefined
  const center = bounds ?? (mini ? p : pan)
  const scale = bounds
    ? Math.min(w / (bounds.width + 95), h / (bounds.height + 118), mini ? 1.22 : 3.5)
    : mini
      ? w / (224 + Math.abs(p.speed) * 9)
      : zoom * Math.min(w / (2 * WIDTH + 120), h / (2 * DEPTH + 165))
  const camera = mini && !full ? p.yaw : 0
  const { ctx, label, range, line, names } = paint(canvas, center, scale, camera, mini && !full ? 0.69 : 0.5, game)
  if (after.length) {
    ctx.setLineDash([6 / scale, 5 / scale])
    line(after, '#5da5ff', 3)
    ctx.setLineDash([])
  }
  line(route, '#19bf8c', mini ? 5.46 : 6.62, true)
  const captions: Point[] = []
  for (const place of visiblePlaces) {
    if (place.id >= 60 && order?.home !== place.id && scale < 0.42 && place.id % Math.ceil(0.86 / scale) !== 0)
      continue
    if (distance(center, place.stop) > range || goal === place) continue
    const active = order?.home === place.id
    const tint = place.kind === 'shop' ? '#f18a21' : '#407dcd'
    dot(ctx, place.stop, (active ? 6.9 : 3.8) / scale, 'white')
    dot(ctx, place.stop, (active ? 5.4 : 2.67) / scale, tint)
    if (
      ((!mini && scale > 0.51) || (mini && active && scale > 0.59)) &&
      (!goal || distance(place.stop, goal.stop) * scale > 58)
    ) {
      if (!active && captions.some((p) => distance(p, place.stop) * scale < 79)) continue
      captions.push(place.stop)
      const side = place.side > 0 ? -1 : 1
      label(place.stop, place.name, mini ? 10 : 12, 0, undefined, side * 14)
    }
  }
  if (goal) {
    dot(ctx, goal.stop, 8 / scale, 'white')
    dot(ctx, goal.stop, 6.5 / scale, goal.kind === 'shop' ? '#009270' : '#edac00')
    dot(ctx, goal.stop, 2.22 / scale, 'white')
    if (!mini || full) label(goal.stop, goal.name, mini ? 11 : 15, 0, undefined, -18)
    else if (estimate(game).distance * scale > 38) label(goal.stop, goal.name, 10.8, 0, undefined, -14)
  }
  names()
  if (scale > 0.39) {
    const street = network.nearest(p)
    for (const n of network.nodes) {
      if (!n.lights || distance(n, center) > range) continue
      const sign = signalAt(
        n,
        n.roads.includes(street) ? street.vertical : Math.abs(Math.cos(p.yaw)) > 0.707,
        game.now
      )
      dot(ctx, n, 4.6 / scale, '#1a3146')
      dot(ctx, n, 3.14 / scale, sign.red ? '#ff5748' : '#50f584')
    }
  }
  const blocked = game.nav.restriction
  if (blocked) {
    dot(ctx, blocked, 8 / scale, 'white')
    dot(ctx, blocked, 7 / scale, '#d32e23')
    label(blocked, '−', 15, 0, 'white')
  }
  if (!mini || full)
    game.tasks.forEach(({ place: stop, pickup }, i) => {
      dot(ctx, stop.stop, 10 / scale, '#132947')
      dot(ctx, stop.stop, 8.8 / scale, pickup ? '#56ebc6' : '#ffce36')
      ctx.save()
      ctx.translate(stop.stop.x, stop.stop.z)
      ctx.rotate(camera)
      ctx.font = `bold ${11 / scale}px Numeral,sans-serif`
      ctx.textAlign = 'center'
      ctx.fillStyle = '#122948'
      ctx.fillText(`${i + 1}`, 0, 4 / scale)
      ctx.restore()
    })
  if (game.data.bike) dot(ctx, game.data.bike, 5 / scale, '#fa6f44')
  ctx.save()
  ctx.translate(p.x, p.z)
  ctx.scale(1 / scale, 1 / scale)
  ctx.rotate(p.yaw)
  if (!full && scale > 0.4) {
    const fade = ctx.createRadialGradient(0, 0, 4, 0, 0, 45)
    fade.addColorStop(0, '#1785ff88')
    fade.addColorStop(1, '#1785ff00')
    ctx.fillStyle = fade
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.arc(0, 0, 45, -2.24, -0.9)
    ctx.fill()
  }
  ctx.beginPath()
  ctx.moveTo(0, -14)
  ctx.lineTo(10, 11)
  ctx.lineTo(0, 6)
  ctx.lineTo(-10, 11)
  ctx.closePath()
  ctx.strokeStyle = '#14386f'
  ctx.lineWidth = 5
  ctx.stroke()
  ctx.strokeStyle = 'white'
  ctx.lineWidth = 3.2
  ctx.stroke()
  ctx.fillStyle = '#087bf5'
  ctx.fill()
  ctx.restore()
  if (mini) {
    const dpr = clamp(devicePixelRatio, 1, 2)
    ctx.setTransform(dpr, 0, 0, dpr, 16, 16)
    dot(ctx, { x: 0, z: 0 }, 11, '#172e4d')
    ctx.rotate(-camera)
    ctx.fillStyle = '#ff775e'
    ctx.fillRect(-4, -10, 8, 2)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#fff'
    ctx.font = '11px Numeral,sans-serif'
    ctx.fillText('N', 0, 4.3)
  }
  return scale
}

function drawYard(canvas: HTMLCanvasElement, y: Yard) {
  const ctx = canvas.getContext('2d')!
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  const site = estate(y.home),
    { buildings, bounds, gate } = site
  const width = bounds.right - bounds.left,
    depth = bounds.front - bounds.back
  const s = Math.min(w / (width + 22), h / (depth + 31))
  if (canvas.width !== w * 2 || canvas.height !== h * 2) {
    canvas.width = w * 2
    canvas.height = h * 2
  }
  ctx.setTransform(2, 0, 0, 2, 0, 0)
  ctx.fillStyle = '#cae5c6'
  ctx.fillRect(0, 0, w, h)
  ctx.translate(w / 2 - ((bounds.left + bounds.right) * s) / 2, h / 2 - ((bounds.front + bounds.back) * s) / 2)
  ctx.scale(s, s)
  ctx.fillStyle = 'white'
  ctx.strokeStyle = 'white'
  ctx.lineWidth = 5.4
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (const [a, b] of site.paths) {
    ctx.moveTo(a.x, a.z)
    ctx.lineTo(b.x, b.z)
  }
  ctx.stroke()
  ctx.font = `bold ${Math.min(11, Math.max(7, 10 / s))}px sans-serif`
  ctx.textAlign = 'center'
  buildings.forEach(({ x, z, no, width, depth, yaw }) => {
    ctx.fillStyle = y.building === no ? '#d84f1d' : '#526c83'
    ctx.save()
    ctx.translate(x, z)
    ctx.rotate(-yaw)
    ctx.fillRect(-width / 2, -depth / 2, width, depth)
    ctx.restore()
    ctx.fillStyle = 'white'
    ctx.fillText(String(no), x, z + 2.8)
  })
  ctx.fillStyle = '#153449'
  ctx.fillText('门', gate.x, gate.z + 8)
  if (y.bike) dot(ctx, y.bike, 4.3 / s, '#2170d2')
  ctx.strokeStyle = '#008465'
  ctx.lineWidth = 2.6 / s
  ctx.beginPath()
  for (const p of [y.person, ...yardPath(y)]) ctx.lineTo(p.x, p.z)
  ctx.stroke()
  dot(ctx, yardDoor(y), 4.1 / s, '#eb6834')
  ctx.translate(y.person.x, y.person.z)
  ctx.rotate(y.person.yaw)
  ctx.scale(1 / s, 1 / s)
  ctx.fillStyle = '#1577eb'
  ctx.strokeStyle = 'white'
  ctx.lineWidth = 1.35
  ctx.beginPath()
  ctx.moveTo(0, -7)
  ctx.lineTo(4, 4)
  ctx.lineTo(0, 2)
  ctx.lineTo(-4, 4)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  return s
}

export function drawReplay(canvas: HTMLCanvasElement, job: Delivery, fraction: number) {
  const t = job.trace,
    w = canvas.clientWidth,
    h = canvas.clientHeight
  if (!w || !h || !t.length) return
  const b = overview(t),
    scale = Math.min(w / (b.width + 85), h / (b.height + 85), 3.8)
  const { ctx, line } = paint(canvas, b, scale, 0, 0.5)
  const at = job.created + (job.delivered - job.created) * fraction
  const n = t.findIndex((p) => p.at > at)
  const part = t.slice(0, n < 0 ? t.length : Math.max(1, n)),
    prev = part.at(-1)!
  let pos: Point = prev
  if (n > 0) {
    const ratio = clamp((at - prev.at) / (t[n].at - prev.at || 1), 0, 1)
    pos = { x: prev.x + (t[n].x - prev.x) * ratio, z: prev.z + (t[n].z - prev.z) * ratio }
  }
  line([...part, pos], '#ffcc26', 4)
  dot(ctx, t[0], 5.7 / scale, '#ffcc26')
  dot(ctx, t.at(-1)!, 8.2 / scale, '#53e4d0')
  dot(ctx, pos, 9 / scale, '#fff')
  dot(ctx, pos, 6.5 / scale, '#2e84ff')
  return prev
}
