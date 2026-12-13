import assert from 'node:assert/strict'
import test from 'node:test'
import { seeded } from '../src/core/math'
import { mapInput } from '../src/ride/techniques'
import { Session, freshSave } from '../src/sim/session'
import { TrafficFlow } from '../src/sim/traffic'
import { homes, network, places } from '../src/world/city'
import { Navigation } from '../src/world/navigation'
import { along, fromNode, lateral, point } from '../src/world/network'
import { streetObjects, passable } from '../src/world/land'
import { estate, roomName, floorName } from '../src/sim/estate'
import { lobby, doorAt, walkInside } from '../src/sim/inside'
import { advanceLift, callLift, carLevel, inCar, pressFloor, skipLift } from '../src/sim/lift'
import { monthly, settle, spillMeals, phoneClips, callFor } from '../src/sim/work'
import { orderName } from '../src/sim/dispatch'

const shift = () => new Session({ ...freshSave(), salt: 781 }, undefined, [], new TrafficFlow(false))

test('sub-order identity survives a transfer and the next dispatch has a new parent', () => {
  const s = shift()
  const [one, two] = s.data.orders
  assert.equal(orderName(one), '1-1')
  s.transfer()
  assert.equal(orderName(two), '1-2')
  assert.equal(s.current, two)
  while (s.data.batch === 1) s.transfer()
  assert.equal(orderName(s.current!), '2-1')
})

test('a fall can only spill meals on board; a severe fall spoils more and silence guarantees a bad review', () => {
  const s = shift()
  const [o, later] = s.data.orders
  o.picked = s.now
  o.character = 'patient'
  let light = 0,
    heavy = 0
  const rng = seeded(1554)
  for (let i = 0; i < 200; i++) {
    const mild = structuredClone(o),
      bad = structuredClone(o)
    spillMeals([mild, later], false, rng)
    spillMeals([bad, later], true, rng)
    light += mild.spill ?? 0
    heavy += bad.spill ?? 0
    assert.ok((bad.spill ?? 0) <= 100)
  }
  assert.ok(heavy > light * 2 && light > 0)
  assert.equal(later.spill, undefined)
  o.spill = 14
  assert.equal(settle(o, s.now).review, 2)
  s.contact()
  assert.ok(!o.explained)
  const duration = s.call!.ends.at(-1)!
  s.step(duration * 0.6, 4)
  assert.ok(!o.explained)
  s.step(duration * 0.42, 4)
  assert.ok(o.explained && s.data.lastCall)
  assert.equal(settle(o, s.now).review, 0)
})

test('cancellation pays the meal; reimbursement retains the delivery fee exactly once', () => {
  for (const remedy of ['cancel', 'repay'] as const) {
    const s = shift(),
      o = s.current!
    o.picked = s.now
    o.spill = 77
    s.data.handling = o.id
    const before = monthly(s.data.payroll)
    s.handleSpill(o.id, remedy)
    assert.equal(s.data.history.length, 0)
    s.contact()
    s.step(s.call!.ends.at(-1)! + 0.1, 1)
    const other = s.data.orders[1].deadline
    s.handleSpill(o.id, remedy)
    s.handleSpill(o.id, remedy)
    const amount = (remedy === 'repay' ? o.fee : 0) - o.price
    assert.equal(monthly(s.data.payroll), before + amount)
    assert.equal(s.data.stats.income, amount)
    assert.equal(s.data.history.length, 1)
    assert.equal(s.current!.deadline, other)
    assert.equal(s.data.payroll.meals, o.price)
  }
})

test('phone dialogue uses actual recorded clips across personalities, including the silent guest', () => {
  const s = shift(),
    o = s.current!
  o.picked = s.now
  for (const character of ['patient', 'strict', 'urgent', 'pelican'] as const) {
    o.character = character
    const c = callFor(o, s.now, 1)
    assert.ok(c.ends[3] > 4)
    c.audio.forEach((key, i) => {
      if (character === 'pelican' && i % 2) {
        assert.match(c.lines[i], /^……/)
        return
      }
      assert.ok(phoneClips[key][1] > 0.4)
      assert.equal(c.lines[i], phoneClips[key][2])
    })
  }
})

test('five calls cycle through five recorded rider greetings; spilled meals retain review counts after reload', () => {
  const s = shift(),
    o = s.current!
  o.picked = s.now
  const recordings = new Set<string>()
  for (let i = 0; i < 5; i++) {
    const call = callFor(o, s.now, 1)
    recordings.add(call.audio[0])
    assert.ok(phoneClips[call.audio[0]])
  }
  assert.equal(recordings.size, 5)
  s.data.orders = [o]
  s.data.online = false
  Object.assign(o, { floor: 1, character: 'patient', access: 'open', handoff: 'meet', spill: 35 })
  Object.assign(s.player, places[o.home].stop)
  s.interact()
  assert.equal(s.data.badReviews, 1)
  const restored = new Session(structuredClone(s.data), undefined, [], new TrafficFlow(false))
  assert.equal(restored.data.badReviews, 1)
})

test('fast-forwarding the kitchen does not truncate a call; each spill survives and settles independently', () => {
  const s = shift(),
    d = s.data
  const [first, second, shop] = d.orders
  first.picked = second.picked = s.now
  first.spill = 70
  second.spill = 20
  d.handling = first.id
  s.select(shop.id)
  Object.assign(s.player, places[shop.shop].stop)
  shop.ready = s.now + 50
  s.contact()
  s.step(0.75, 4)
  const cursor = s.call!.elapsed
  s.skip()
  assert.equal(s.now, shop.ready)
  assert.equal(s.call!.elapsed, cursor)
  assert.ok(!first.explained && !second.explained)
  s.step(s.call!.ends.at(-1)!, 4)
  assert.ok(first.explained && !second.explained)
  s.handleSpill(first.id, 'repay')
  const restored = new Session(JSON.parse(JSON.stringify(d)), undefined, [], new TrafficFlow(false))
  assert.equal(restored.current?.id, shop.id)
  assert.equal(restored.damaged?.id, second.id)
  assert.equal(restored.data.history[0].callResult, first.callResult)
  assert.equal(restored.data.lastCall, d.lastCall)
  restored.handleSpill(second.id, 'continue')
  assert.equal(settle(restored.data.orders.find((o) => o.id === second.id)!, restored.now).review, 2)
  assert.equal(restored.data.payroll.meals, first.price)
})

test('only the cabin takes floor requests; other passengers stop the car before the chosen floor', () => {
  const h = homes.find((h) => estate(h.id).buildings[0].floors > 8 && estate(h.id).buildings[0].basement)!
  const s = shift(),
    v = lobby({ ...s.current!, home: h.id, building: 1 })
  v.person.z = -1.68
  let now = s.now
  assert.ok(callLift(v, now, false, 1))
  assert.equal(pressFloor(v, 8, now), false)
  const c = v.car!
  while (c.phase === 'waiting') {
    now += skipLift(v, now)
    advanceLift(v, now)
  }
  c.passengers = 4
  v.person.z = -4.65
  assert.ok(pressFloor(v, 8, now))
  assert.ok(c.stops.length >= 2)
  now += 1.26
  advanceLift(v, now)
  const halfway = carLevel(c, (c.start + c.end) / 2)
  assert.ok(halfway > 1 && halfway < c.to)
  now += skipLift(v, now)
  advanceLift(v, now)
  assert.ok(v.floor > 1 && v.floor < 8 && c.phase === 'open')
  for (let i = 0; i < 8 && c.destination !== undefined; i++) {
    now += skipLift(v, now)
    advanceLift(v, now)
  }
  assert.equal(v.floor, 8)
  assert.equal(c.destination, undefined)
})

test('a missed car can be recalled, ridden to B1 and left on foot in a building with skipped numbers', () => {
  const h = homes.find((h) => {
    const b = estate(h.id).buildings[0]
    return h.kind === 'tower' && b.basement && !b.numbers.includes(4)
  })!
  const job = { ...shift().current!, home: h.id, building: 1, floor: 4 }
  const b = estate(h.id).buildings[0]
  const v = lobby(job)
  v.person.z = -1.85
  let now = 36000
  const down = () => {
    assert.ok(callLift(v, now, false, -1))
    for (let i = 0; i < 6 && v.car?.phase === 'waiting'; i++) {
      now += skipLift(v, now)
      advanceLift(v, now)
    }
    assert.equal(v.car?.phase, 'open')
  }
  down()
  now += 19
  assert.equal(advanceLift(v, now), 'depart')
  assert.ok(!v.car)
  down()
  const w = new Set(['KeyW']),
    reverse = new Set(['KeyS'])
  for (let i = 0; i < 70; i++) walkInside(v, job, w, 1 / 60, 1 / 60, false)
  assert.ok(inCar(v))
  assert.ok(pressFloor(v, 0, now))
  now += skipLift(v, now)
  advanceLift(v, now)
  assert.equal(floorName(b, v.floor), 'B1')
  for (let i = 0; i < 94; i++) walkInside(v, job, reverse, 1 / 60, 1 / 60, false)
  assert.ok(!inCar(v) && !v.car)
  assert.ok(!callLift(v, now, false, -1))
  assert.ok(callLift(v, now, false, 1))
  assert.equal(floorName(b, job.floor), '5')
})

test('residential door counts, opposite doors, omitted floor and unit labels agree with delivery addresses', () => {
  let floors = false,
    units = false
  for (const h of homes) {
    const site = estate(h.id)
    for (const b of site.buildings) {
      if (site.style !== 'clinic' && site.style !== 'studio') assert.ok(b.rooms <= 5)
      assert.ok(b.numbers.length === b.floors && b.units.length === b.rooms)
      if (!b.numbers.includes(4)) floors = true
      if (b.rooms >= 4 && !b.units.includes(4)) {
        units = true
        assert.equal(roomName(b, 1, 4), '105室')
      }
      assert.equal(doorAt(b, 2).yaw - doorAt(b, 1).yaw, Math.PI)
    }
  }
  assert.ok(floors && units)
})

test('opposite kerb requires a junction U-turn, but moving across the same lane does not announce a reroute', () => {
  const target = places[10],
    r = network.roads[target.street]
  const p = point(r, target.position - 6 * target.side, -target.side * r.cycle)
  const nav = new Navigation()
  nav.update(p, target, true)
  assert.equal(nav.instruction(p)?.waypoint.action, 'reverse')
  const turn = nav.turns.find((p) => p.action === 'reverse')!
  const t = along(r, turn)
  assert.ok(t < r.a.stop || t > r.len - r.b.stop)
  for (let i = 0; i < 16; i++)
    nav.update(point(r, along(r, p) - i * target.side, -target.side * (i % 2 ? 1 : 7)), target)
  assert.equal(nav.reroutes, 0)
  assert.ok(lateral(r, nav.turns.at(-1)!) * target.side > 0)
})

test('input swap, deferred reverse, extended red light waiting and solid street furniture', () => {
  assert.equal(mapInput('KeyA', false), 'LookLeft')
  assert.equal(mapInput('ArrowUp', false), 'KeyW')
  assert.equal(mapInput('KeyA', true), 'KeyA')
  assert.equal(mapInput('ArrowUp', true), 'LookUp')
  const s = shift(),
    brake = new Set(['KeyS'])
  s.player.speed = 6
  s.step(0.95, 4, brake)
  assert.equal(s.player.speed, 0)
  s.step(0.9, 4, brake)
  assert.ok(s.player.speed < 0)
  const n = network.node(0, -5),
    r = network.edge(0, -5, true)
  s.advance(125 - (s.now - s.data.shiftStart))
  Object.assign(s.player, fromNode(r, n, n.stop + 19, -r.cycle), { speed: 0, yaw: 0 })
  assert.ok(s.canSkipLight)
  const props = network.roads.flatMap(streetObjects)
  for (const type of ['tree', 'bench', 'hedge']) {
    const obj = props.find((t) => t.kind === type)!
    assert.equal(passable(obj.x, obj.z), false)
  }
})
