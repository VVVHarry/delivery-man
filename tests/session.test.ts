import test from 'node:test'
import assert from 'node:assert/strict'
import { AFTERNOON, CLOSING, DAY, LUNCH, MORNING, speeds } from '../src/core/clock'
import { Session, freshSave, type RiderEvent } from '../src/sim/session'
import { TrafficFlow } from '../src/sim/traffic'
import { callIndex, monthly, recentPerformance, settle, type Access } from '../src/sim/work'
import { atYardDoor, enterYard, walkYard } from '../src/sim/yard'
import { estate } from '../src/sim/estate'
import { atRoom, HUB, RADIUS, END_Z, elevation, LEVEL } from '../src/sim/inside'
import { atLift, inCar } from '../src/sim/lift'
import { bearing, distance } from '../src/core/math'
import { network, places, shops, homes } from '../src/world/city'
import { fromNode, point } from '../src/world/network'
import { passable } from '../src/world/land'
import { waypoints } from '../src/world/navigation'
import { DirectionVoice } from '../src/core/voice'

const w = new Set(['KeyW'])
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-5, `${a} ≠ ${b}`)
const newShift = (salt = 37841, storm = false) =>
  new Session({ ...freshSave(undefined, storm), salt }, undefined, [], new TrafficFlow(false))
function reach(s: Session) {
  s.halt()
  Object.assign(s.player, s.target!.stop)
  s.nav.update(s.player, s.target, true)
}
function collect(s: Session) {
  const count = s.data.orders.length
  for (let i = 0; i < count; i++) {
    assert.equal(s.current!.picked, undefined)
    reach(s)
    if (s.waitingShop) s.skip()
    s.interact()
    assert.equal(s.bags, i + 1)
  }
  assert.ok(s.current!.picked)
  assert.equal(s.current!.dropRank, 0)
}
function residential(access: Access = 'open', ride = true) {
  const s = newShift()
  collect(s)
  const home = homes.find((p) => p.kind === 'tower' && estate(p.id).rideIn === ride)!
  Object.assign(s.current!, {
    home: home.id,
    building: 1,
    floor: 2,
    address: '202室',
    access,
    character: 'urgent',
    handoff: access === 'open' ? 'photo' : 'meet',
  })
  reach(s)
  s.assist = true
  if (access === 'gate') s.interact()
  else {
    if (!ride) s.mount()
    for (let i = 0; i < 100 && !s.data.yard; i++) s.step(0.03, 1, w)
  }
  return s
}
function walkToMarker(s: Session) {
  for (let i = 0; i < 1200 && s.data.yard && !s.data.visit && !atYardDoor(s.data.yard); i++) {
    if (s.locked) s.interact()
    else s.step(0.05, 4, w)
  }
  assert.ok(!s.data.yard || s.data.visit || atYardDoor(s.data.yard))
}
function enter(s: Session) {
  walkToMarker(s)
  if (s.riding) {
    s.mount()
    walkToMarker(s)
  }
  if (s.current!.access === 'lobby') s.interact()
  else if (!s.data.visit) s.step(0.03, 1, w)
}

test('one normal second gives full takeoff; 4× runs the same motion and clock in a quarter second', () => {
  assert.deepEqual(speeds, [1, 1.5, 2, 3, 4])
  const data = { ...freshSave(), salt: 9642 }
  const normal = new Session(data),
    fast = new Session(structuredClone(data))
  assert.ok(normal.riding)
  normal.step(1, 1, w)
  fast.step(0.25, 4, w)
  assert.ok(normal.player.speed > 2.8 && normal.player.speed < 4)
  close(normal.now, MORNING + 1)
  close(fast.now, normal.now)
  close(fast.player.z, normal.player.z)
  normal.traffic.actors.forEach((a, i) => close(a.x, fast.traffic.actors[i].x))
})

test('a stopped scooter reverses on the first reverse press, while a moving one keeps the hold protection', () => {
  const reverse = new Set(['KeyS'])
  const parked = newShift()
  parked.step(1 / 60, 1, reverse)
  assert.ok(parked.player.speed < 0 && parked.player.speed > -0.1)
  parked.step(0.3, 1, new Set())
  parked.step(1, 1, new Set(['Space']))
  assert.equal(Math.abs(parked.player.speed), 0)
  parked.step(1 / 60, 1, reverse)
  assert.ok(parked.player.speed < 0)

  const moving = newShift()
  moving.player.speed = 6
  for (let i = 0; i < 120 && moving.player.speed > 0; i++) moving.step(1 / 60, 1, reverse)
  assert.equal(moving.player.speed, 0)
  moving.step(1.2, 1, reverse)
  assert.equal(moving.player.speed, 0)
  moving.step(0.06, 1, reverse)
  assert.ok(moving.player.speed < 0)
})

test('manual red-light wait is paid once on all jobs', () => {
  const s = newShift(),
    n = network.node(0, -5),
    r = network.edge(0, -5, true)
  s.advance(125)
  Object.assign(s.player, fromNode(r, n, n.stop + 6, -r.cycle), { speed: 8 })
  s.step(1, 1, new Set(['Space']))
  const remaining = s.canSkipLight!.left
  const before = s.now,
    times = s.data.orders.map((o) => o.deadline - s.now)
  s.skip()
  s.skip()
  close(s.now - before, remaining)
  s.data.orders.forEach((o, i) => close(o.deadline - s.now, times[i] - remaining))
})

test('one dispatch contains a whole round; the selected route always collects before delivering', () => {
  for (const storm of [false, true]) {
    const s = newShift(24913, storm),
      jobs = s.data.orders,
      n = jobs.length
    assert.ok(storm ? n >= 11 && n <= 14 : n >= 4 && n <= 6)
    assert.equal(new Set(jobs.map((o) => o.shop)).size, n)
    assert.equal(new Set(jobs.map((o) => places[o.shop].name)).size, n)
    assert.equal(new Set(jobs.map((o) => o.home)).size, n)
    assert.equal(s.tasks.length, n * 2)
    assert.ok(jobs.every((o) => o.created === s.now && o.ready < o.deadline))
    assert.equal(s.wet, storm)
    s.select(jobs.at(-1)!.id)
    assert.equal(s.tasks[0].order.id, s.current!.id)
    collect(s)
    assert.ok(s.tasks.every((t) => !t.pickup))
    assert.equal(s.tasks.length, n)
    assert.ok(s.tasks.every((t, i) => !i || t.order.deadline >= s.tasks[i - 1].order.deadline))
    assert.equal(s.data.nextId, 8 + n)
  }
})

test('only the reported meal gains time, while helping the kitchen builds lasting rapport', () => {
  const both = newShift()
  const [a, b] = both.data.orders
  const end = a.deadline
  const other = b.deadline
  reach(both)
  both.report()
  both.report()
  assert.ok(a.extra > 0)
  assert.equal(a.deadline, end + a.extra)
  both.helpKitchen()
  both.helpKitchen()
  close(both.now, MORNING + 8)
  assert.equal(both.data.regulars[a.shop], 1)
  assert.equal(b.deadline, other)
  close(b.times.travel + b.times.shop, 8)
  both.select(b.id)
  both.select(a.id)
  assert.equal(both.current!.deadline, end + a.extra)
})

test('ride into an estate, park, call a busy lift, photograph a bag and ride back; other clocks keep counting', () => {
  const s = residential()
  const first = s.current!
  assert.ok(s.data.yard && !s.data.visit && s.riding)
  const start = s.now
  walkToMarker(s)
  assert.equal(s.prompt()?.code, 'F')
  s.mount()
  assert.ok(s.data.yard.bike)
  enter(s)
  const v = s.data.visit!
  assert.equal(v.floor, 1)
  s.step(1.94, 1, w)
  assert.ok(atLift(v))
  s.interact()
  const car = v.car!
  car.full = 2
  const firstArrival = car.end
  s.floorButton(2)
  assert.equal(car.destination, undefined)
  s.skip()
  s.skip()
  assert.equal(car.missed, 2)
  assert.equal(v.floor, 1)
  close(car.end, firstArrival + car.cycle * 2)
  s.skip()
  for (let i = 0; i < 100 && !inCar(v); i++) s.step(0.04, 1, w)
  assert.ok(inCar(v))
  s.floorButton(2)
  assert.equal(v.floor, 1)
  assert.equal(car.phase, 'closing')
  s.skip()
  assert.equal(v.floor, 2)
  s.interact()
  assert.equal(first.placed, undefined)
  for (let i = 0; i < 500 && !atRoom(v, first); i++) s.step(0.05, 2, w)
  s.interact()
  assert.equal(s.prompt()?.code, 'P')
  s.interact()
  assert.equal(s.data.history.length, 0)
  s.takePhoto('data:image/jpeg;base64,abcd')
  s.report()
  assert.equal(s.prompt()?.code, 'P')
  s.takePhoto('data:image/jpeg;base64,1234')
  s.interact()
  assert.equal(s.data.history[0].id, first.id)
  assert.ok(s.data.history[0].photo)
  assert.ok(s.data.visit?.complete)
  s.skip()
  assert.ok(s.data.yard?.returning && !s.riding)
  assert.notEqual(s.current?.id, first.id)
  assert.ok(s.current!.times.lift >= car.cycle * 3)
  assert.ok(s.now - start > 60)
  walkToMarker(s)
  s.mount()
  assert.ok(s.riding)
  walkToMarker(s)
  if (s.data.yard) s.step(0.03, 1, w)
  assert.equal(s.data.yard, undefined)
  assert.ok(s.riding)
  const job = s.data.history[0]
  close(
    Object.values(job.times).reduce((a, b) => a + b, 0),
    job.delivered - job.created
  )
})

test('walking away does not summon the parked scooter', () => {
  const s = newShift()
  s.mount()
  s.step(1.4, 1, w)
  const z = s.player.z
  assert.ok(s.bikeDistance > 3)
  s.mount()
  assert.ok(!s.riding)
  close(s.player.z, z)
  Object.assign(s.player, s.data.bike)
  s.mount()
  assert.ok(s.riding)
})

test('a timed call has no effect until the customer answers; urgent and strict reviews differ', () => {
  const s = residential()
  const o = s.current!,
    late = o.deadline + 65
  assert.equal(settle(o, late).review, 2)
  s.contact()
  assert.equal(callIndex(s.call!), 0)
  const firstLine = s.call!.ends[0] + 0.01
  s.step(firstLine, 1)
  assert.equal(callIndex(s.call!), 1)
  assert.equal(o.contact, undefined)
  s.step(s.call!.ends.at(-1)! - firstLine + 0.1, 1)
  assert.ok(s.call?.resolved)
  assert.equal(o.contact?.floor, 2)
  assert.equal(settle(o, late).review, 0)
  assert.equal(settle({ ...o, character: 'strict' }, late).review, 2)
  assert.equal(settle({ ...o, character: 'patient', contact: undefined }, late).review, 0)
})

test('stairs pass the requested floor without a camera jump, then descend to the same landing', () => {
  const s = residential('open', false)
  assert.ok(s.data.bike && !s.riding)
  enter(s)
  const v = s.data.visit!
  s.assist = false
  function walk(x: number, z: number) {
    for (let i = 0; i < 560 && distance(v.person, { x, z }) > 0.11; i++) {
      const before = elevation(v),
        p = { ...v.person }
      v.person.yaw = bearing(p, { x, z })
      s.step(1 / 60, 1, w)
      assert.ok(Math.abs(elevation(v) - before) < 0.05 && distance(p, v.person) < 0.08)
    }
    assert.ok(distance(v.person, { x, z }) < 0.12)
  }
  function flight(reverse = false) {
    const k = reverse ? -1 : 1
    walk(HUB - k * RADIUS, 1)
    walk(HUB - k * RADIUS, END_Z - 1)
    walk(HUB + k * RADIUS, END_Z - 1)
    walk(HUB + k * RADIUS, 1)
  }
  flight()
  flight()
  assert.equal(v.floor, 3)
  close(elevation(v), 2 * LEVEL)
  assert.equal(s.data.stats.climbed, 2)
  flight(true)
  s.step(0.1, 1)
  assert.equal(v.floor, 2)
  close(elevation(v), LEVEL)
  assert.ok(!v.stair)
  flight(true)
  walk(0, 1)
  walk(0, 3.5)
  assert.equal(s.data.visit, undefined)
  s.changeYardTarget()
  s.assist = true
  walkToMarker(s)
  if (s.data.yard) s.step(0.03, 1, w)
  assert.ok(!s.riding && !s.data.yard)
  for (let i = 0; i < 130 && s.bikeDistance > 2.35; i++) s.step(0.05, 2, w)
  assert.equal(s.prompt()?.code, 'F')
  s.mount()
  assert.ok(s.riding)
})

test('the same turn lasts the same time on foot and on a scooter in different compounds', () => {
  for (const ride of [false, true]) {
    const chosen = homes.find((h) => h.kind === 'tower' && estate(h.id).rideIn === ride)!
    const s = newShift(),
      o = { ...s.current!, home: chosen.id, building: 1 }
    const y = enterYard(o, true),
      fast = structuredClone(y),
      right = new Set(['KeyD'])
    for (let i = 0; i < 60; i++) walkYard(y, right, 1 / 60, false)
    for (let i = 0; i < 240; i++) walkYard(fast, right, 1 / 60, false, 1 / 240)
    close(y.person.yaw, fast.person.yaw)
    assert.equal(y.mounted, ride)
    assert.ok(y.residents.length > 5)
  }
})

test('pelican customer stays silent and comes back after a bounded delay', () => {
  const s = residential()
  enter(s)
  const o = s.current!
  Object.assign(o, { character: 'pelican', handoff: 'meet', trick: 'circle' })
  s.contact()
  assert.ok(s.call!.lines[1].startsWith('……') && s.call!.lines[3].startsWith('……'))
  s.step(10, 1)
  assert.equal(o.contact, undefined)
  const v = s.data.visit!
  for (let i = 0; i < 100 && !atLift(v); i++) s.step(0.05, 1, w)
  s.liftButton(1)
  while (v.car?.phase === 'waiting') s.skip()
  for (let i = 0; i < 100 && !inCar(v); i++) s.step(0.05, 1, w)
  s.floorButton(2)
  s.skip()
  for (let i = 0; i < 200 && !atRoom(v, o); i++) s.step(0.05, 2, w)
  s.interact()
  assert.equal(s.prompt()?.code, 'Enter')
  s.skip()
  s.interact()
  assert.equal(s.data.history[0].id, o.id)
})

test('one collision reports the whole spill, including the prior loss on an already damaged meal', () => {
  const events: RiderEvent[] = []
  const s = new Session(
    { ...freshSave(), salt: 37841 },
    (_, __, event) => {
      if (event) events.push(event)
    },
    [],
    new TrafficFlow(false)
  )
  const packed = s.data.orders.slice(0, 4)
  for (const o of packed) Object.assign(o, { food: '汤面', picked: s.now })
  packed[0].spill = 12
  const p = places[10]
  const yaw = bearing(p.stop, p.door)
  Object.assign(s.player, {
    x: p.door.x - Math.sin(yaw) * 1.72,
    z: p.door.z + Math.cos(yaw) * 1.72,
    yaw,
    speed: 11.4,
  })
  s.step(0.45, 1, w)
  assert.equal(events.length, 1)
  assert.equal(events[0].kind, 'spill')
  const { meals } = events[0]
  assert.ok(meals.length > 1)
  assert.equal(meals[0].before, 12)
  assert.ok(meals[0].total > 12 && meals[0].total <= 100)
  assert.deepEqual(
    meals.map((m) => [m.number, m.total]),
    packed.filter((o) => o.spill).map((o) => [`1-${o.part}`, o.spill])
  )
  s.interact()
  assert.equal(events.length, 1)
})

test('a skip warns about all expired orders, but only settlement changes the live rates', () => {
  const events: RiderEvent[] = []
  const notify = (_: string, __: string, e?: RiderEvent) => {
    if (e) events.push(e)
  }
  const s = new Session({ ...freshSave(), salt: 37841 }, notify, [], new TrafficFlow(false))
  const d = s.data
  const [first, second] = d.orders
  first.deadline = s.now + 4
  second.deadline = s.now + 8
  s.advance(12)
  s.advance(1)
  assert.equal(events.length, 1)
  assert.equal(events[0].kind, 'late')
  assert.deepEqual(
    events[0].orders.map((o) => o.id),
    [first.id, second.id]
  )
  assert.equal(recentPerformance(d.history).jobs.length, 0)

  Object.assign(first, { picked: s.now, floor: 1, access: 'open', character: 'patient', spill: 60 })
  reach(s)
  s.interact()
  const { late, poor, complaints } = recentPerformance(d.history)
  assert.deepEqual([late, poor, complaints], [100, 100, 100])
  assert.equal(events[1].kind, 'review')
  assert.equal(events[1].delivery.id, first.id)
  assert.equal(events[1].delivery.review, 2)
  assert.ok(events[1].delivery.complaint)
  new Session(structuredClone(d), notify, [], new TrafficFlow(false))
  assert.equal(events.length, 2)
})

test('five settled meals trigger a scored review and the remaining order survives a reload', () => {
  const s = newShift()
  assert.equal(s.data.orders.length, 6)
  collect(s)
  for (let i = 0; i < 5; i++) {
    const job = s.current!
    Object.assign(job, {
      floor: 1,
      handoff: 'meet',
      character: i === 0 ? 'strict' : 'patient',
      access: 'open',
      deadline: i < 2 ? s.now - 90 : s.now + 90,
    })
    reach(s)
    s.interact()
    if (i < 4) assert.equal(s.data.assessment, undefined)
  }
  const result = s.data.assessment!
  assert.ok(result.score < 100 && result.score > 0)
  assert.equal(result.accepted, 6)
  assert.equal(result.late, 40)
  assert.equal(result.poor, 20)
  assert.equal(result.complaints, 20)
  const restored = new Session(JSON.parse(JSON.stringify(s.data)))
  assert.deepEqual(restored.data.assessment, result)
  assert.equal(restored.data.orders.length, 1)
  assert.equal(restored.bags, 1)
  Object.assign(restored.current!, { floor: 1, handoff: 'meet', character: 'patient', access: 'open' })
  reach(restored)
  restored.interact()
  assert.ok(restored.data.orders.length >= 4)
  assert.equal(restored.bags, 0)
  const live = recentPerformance(restored.data.history)
  assert.deepEqual([live.jobs.length, live.late, live.poor, live.complaints], [5, 20, 0, 0])
  assert.deepEqual(restored.data.assessment, result)
})

test('rare gate and lobby restrictions involve different walks and require waiting for the owner', () => {
  for (const access of ['gate', 'lobby'] as const) {
    const s = residential(access)
    const id = s.current!.id
    if (access === 'lobby') enter(s)
    assert.equal(!!s.data.yard, access === 'lobby')
    assert.ok(s.call)
    s.step(s.call!.ends.at(-1)! + 0.25, 1)
    assert.equal(s.prompt()?.code, 'Enter')
    s.skip()
    assert.equal(s.prompt()?.code, 'E')
    s.interact()
    assert.equal(s.data.history[0].id, id)
  }
})

test('scheduled lunch, automatic close, next day and a single monthly base salary', () => {
  const s = newShift()
  s.toggleOnline()
  while (s.data.orders.length > 1) s.transfer()
  Object.assign(s.current!, { character: 'strict', access: 'open', floor: 1, handoff: 'meet' })
  s.advance(400)
  reach(s)
  s.interact()
  s.advance(LUNCH - MORNING)
  assert.equal(s.data.online, false)
  reach(s)
  s.interact()
  assert.ok(s.breakTime)
  assert.equal(s.data.payroll.reviews, 2)
  assert.equal(s.data.payroll.late, 3)
  const earned = monthly(s.data.payroll)
  close(earned, 3000 + s.data.stats.income)
  s.rest(false)
  assert.equal(s.now, AFTERNOON)
  s.advance(CLOSING - AFTERNOON + 100)
  assert.ok(s.data.closed)
  assert.equal(s.now, CLOSING)
  assert.ok(s.data.handover >= 1)
  s.rest(true)
  assert.equal(s.now, DAY + MORNING)
  assert.ok(s.current && s.riding)
  assert.equal(monthly(s.data.payroll), earned)
  s.data.now = 29 * DAY + CLOSING - 1
  s.step(2, 1)
  s.rest(true)
  assert.equal(s.data.payroll.bank, earned)
  assert.equal(monthly(s.data.payroll), 3000)
})

test('new order, pickup and deviation trigger distinct navigation prompts', () => {
  const s = newShift(),
    voice = new DirectionVoice()
  assert.equal(voice.next(s), 'start')
  collect(s)
  assert.equal(voice.next(s), 'deliver')
  const r = network.edge(0, -5, false)
  Object.assign(s.player, point(r, 60, r.cycle))
  s.nav.update(s.player, s.target)
  assert.equal(voice.next(s), 'reroute')
  assert.notEqual(voice.next(s), 'reroute')
})

test('shop routes through the city reach their stops without cutting through railings', () => {
  for (const [i, shop] of shops.entries()) {
    const home = homes[(i * 7 + 5) % homes.length]
    let last = shop.stop
    for (const turn of waypoints(last, home)) {
      for (let n = 0; n <= 45; n++) {
        const x = last.x + ((turn.x - last.x) * n) / 45,
          z = last.z + ((turn.z - last.z) * n) / 45
        assert.ok(passable(x, z), `${shop.name} → ${home.name}`)
      }
      last = turn
    }
    close(last.x, home.stop.x)
    close(last.z, home.stop.z)
  }
})
