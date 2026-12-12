import assert from 'node:assert/strict'
import test from 'node:test'
import { DAY, MORNING } from '../src/core/clock'
import { Session } from '../src/sim/session'
import { canCombine, dispatch } from '../src/sim/dispatch'
import { LANE, onStreet, places, network, START } from '../src/world/city'
import { waypoints } from '../src/world/navigation'
import { TrafficFlow } from '../src/sim/traffic'

const forward = new Set(['KeyW'])
const close = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 0.0001, `${actual} ≠ ${expected}`)

function reach(s: Session) {
  Object.assign(s.player, s.target!.stop)
  s.halt()
  s.nav.update(s.player, s.target, true)
}
function pair() {
  const s = new Session()
  reach(s)
  s.interact()
  reach(s)
  s.interact()
  s.advance(50)
  s.offer(true)
  return s
}
function lobby() {
  const s = pair()
  s.advance(240)
  reach(s)
  s.interact()
  s.interact()
  reach(s)
  s.interact()
  return s
}

test('same simulated duration produces the same acceleration, distance, traffic and deadline at any time scale', () => {
  const a = new Session(),
    b = new Session()
  const endpoint = b.current!.deadline
  a.step(1, 1, forward)
  b.step(1, 12, forward)
  close(a.now - MORNING, 1)
  close(b.now - MORNING, 12)
  assert.ok(b.player.z < a.player.z)
  close(b.player.speed, 12 * a.player.speed)
  a.step(11, 1, forward)
  close(a.player.z, b.player.z)
  close(a.player.speed, b.player.speed)
  assert.ok(a.traffic.actors.length > 10)
  for (const [i, actor] of a.traffic.actors.entries()) {
    close(actor.x, b.traffic.actors[i].x)
    close(actor.z, b.traffic.actors[i].z)
  }
  close(b.current!.deadline, endpoint)
  b.step(1, 24)
  close(b.now - MORNING, 36)
  a.step(2, 12)
  close(a.player.z, b.player.z)
  assert.ok(a.player.z < START.z)
})

test('braking manually and skipping consumes the remaining red phase once on every order', () => {
  const s = new Session(undefined, undefined, [], new TrafficFlow(false))
  s.advance(103)
  s.data.orders.push(dispatch(9, s.now, s.player, s.data.orders))
  const n = network.node(0, -5)
  Object.assign(s.player, { x: LANE, z: n.z + n.stop + 6, speed: 8 })
  s.step(1, 12, new Set(['Space']))
  assert.ok(s.stopped)
  const signal = s.canSkipLight
  assert.ok(signal)
  const before = s.now
  const remaining = s.data.orders.map((o) => o.deadline - before)
  const waited = s.data.stats.lights
  s.skip()
  assert.equal(s.light?.red, false)
  s.skip()
  close(s.now, before + signal.left)
  close(s.data.stats.lights, waited + signal.left)
  for (const [i, job] of s.data.orders.entries()) {
    close(job.deadline - s.now, remaining[i] - signal.left)
    close(job.times.light, waited + signal.left)
  }
})

test('report applies only to a waiting order; switching cards never resets a deadline', () => {
  const s = pair()
  reach(s)
  const [a, b] = s.data.orders
  const end = b.deadline,
    firstEnd = a.deadline
  s.report()
  s.report()
  assert.ok(a.extra > 0)
  assert.equal(a.deadline - firstEnd, a.extra)
  s.select(b.id)
  assert.equal(s.current!.deadline, end)
  s.select(a.id)
  s.skip()
  assert.equal(s.now, a.ready)
  assert.equal(b.times.shop, a.times.shop)
  s.interact()
  s.interact()
  assert.ok(s.data.orders.every((o) => o.picked !== undefined))
  assert.equal(s.current!.id, a.id)
})

test('a lift ride charges the second order too; accepted floor negotiation allows a real stair delivery', () => {
  const lift = lobby(),
    stair = lobby()
  assert.equal(lift.data.visit?.floor, 1)
  lift.step(1.1, 12, forward)
  lift.interact()
  const leave = lift.data.visit!.liftAt!
  lift.skip()
  close(lift.now, leave)
  lift.interact()
  assert.equal(lift.data.visit?.floor, 4)
  assert.ok(lift.data.orders[1].times.lift >= 270)

  stair.contact()
  assert.equal(stair.current?.contact?.floor, 2)
  stair.step(1, 12, new Set(['KeyD']))
  stair.step(5.2, 12, forward)
  assert.equal(stair.data.visit?.floor, 2)
  assert.equal(stair.prompt()?.label, '等待顾客')
  stair.skip()
  stair.interact()
  assert.equal(stair.data.stats.climbed, 1)
  assert.equal(stair.data.history[0].id, 9)
  assert.equal(stair.data.history[0].amount, 7)
  assert.equal(stair.current?.id, 10)
  assert.equal(stair.riding, true)
  assert.ok(stair.now < lift.now)
  const saved = new Session(JSON.parse(JSON.stringify(stair.data)))
  close(saved.now, stair.now)
  assert.equal(saved.current?.id, 10)
  assert.equal(saved.data.history[0].amount, 7)
})

test('late jobs survive midnight; breaks and a new shift are voluntary and preserve history', () => {
  const s = new Session()
  s.advance(3 * DAY + 3000)
  assert.equal(s.data.orders.length, 1)
  s.toggleOnline()
  assert.equal(s.rest(false), false)
  reach(s)
  s.interact()
  reach(s)
  s.interact()
  assert.equal(s.data.stats.income, 6)
  assert.equal(s.data.orders.length, 0)
  const at = s.now
  assert.ok(s.rest(false))
  assert.equal(s.now - at, 1800)
  assert.equal(s.data.stats.income, 6)
  assert.ok(s.current)
  s.toggleOnline()
  s.transfer()
  assert.ok(s.rest(true))
  assert.ok(s.now > at)
  assert.equal(s.now % DAY, MORNING)
  assert.equal(s.data.stats.income, 0)
  assert.equal(s.data.history[0].amount, 6)
  assert.ok(s.current)
})

test('a short detour is unsuitable if it would consume the current time margin', () => {
  const s = pair()
  const [active, extra] = s.data.orders
  assert.equal(canCombine(s.player, s.now, [active], extra), true)
  active.deadline = s.now + 10
  assert.equal(canCombine(s.player, s.now, [active], extra), false)
})

test('every restaurant can route to every home over roads and legal river crossings', () => {
  for (const shop of places.filter((p) => p.kind === 'shop')) {
    for (const home of places.filter((p) => p.kind !== 'shop')) {
      let p = shop.stop
      for (const turn of waypoints(p, home)) {
        for (let i = 0; i <= 100; i++) {
          const x = p.x + ((turn.x - p.x) * i) / 100,
            z = p.z + ((turn.z - p.z) * i) / 100
          assert.ok(onStreet(x, z), `${shop.name} → ${home.name} leaves road at ${x}, ${z}`)
        }
        p = turn
      }
      close(p.x, home.stop.x)
      close(p.z, home.stop.z)
    }
  }
})

test('continuous rides actually lead to fresh orders for hours, without a fixed end screen', () => {
  const s = new Session()
  s.assist = true
  const initial = s.now
  const districts = new Set<number>()
  for (let frame = 0; frame < 18001 && s.now - initial < 6 * 3600; frame++) {
    const signal = s.light
    const brake = signal?.red && signal.gap < 5.83
    s.step(0.1, 12, brake ? new Set(['Space']) : forward)
    if (s.data.offer) s.offer(false)
    if (s.locked) {
      s.interact()
      continue
    }
    if (s.canSkipLight || s.waitingShop) s.skip()
    if (s.data.visit) {
      if (!s.current!.contact) s.contact()
      s.interact()
      s.skip()
    } else if (s.atDoor && s.stopped) s.interact()
    if (s.data.history.length) districts.add(places[s.data.history[0].home].district)
  }
  assert.ok(s.now - initial >= 6 * 3600)
  assert.ok(s.data.stats.count >= 9)
  assert.ok(
    [...districts].some((d) => d >= 3),
    'never crossed the river'
  )
  assert.ok(s.current)
  for (const job of s.data.history)
    close(
      Object.values(job.times).reduce((a, b) => a + b, 0),
      job.delivered - job.created
    )
})
