import test from 'node:test'
import assert from 'node:assert/strict'
import { distance } from '../src/core/math'

// Each node:test file runs in a separate process. Set the map before loading
// the graph, just as opening index.html#xuhui does in a browser.
Object.defineProperty(globalThis, 'location', { value: { hash: '#xuhui' } })
const { network, places, shops } = await import('../src/world/city')
const { lotsOn, wallAt } = await import('../src/world/land')
const { point } = await import('../src/world/network')
const { Session, freshSave } = await import('../src/sim/session')
const { atRoom } = await import('../src/sim/inside')
const { atLift, inCar, skipLift } = await import('../src/sim/lift')
const { estate } = await import('../src/sim/estate')
const { atYardDoor } = await import('../src/sim/yard')
const { contactFloor } = await import('../src/sim/dispatch')

test('Shanghai rounds use distinct imported counters within a neighbourhood, with separate delivery stops', () => {
  for (const salt of [3, 4723, 11111, 91024]) {
    const s = new Session({ ...freshSave(), salt })
    const n = s.data.orders.length,
      stops = s.tasks
    assert.ok(n >= 4 && n <= 6)
    assert.ok(stops.slice(0, n).every((t) => t.pickup && shops.includes(t.place)))
    assert.ok(stops.slice(n).every((t) => !t.pickup && t.place.kind === 'tower'))
    for (const a of s.data.orders)
      for (const b of s.data.orders)
        if (a !== b) {
          const gap = distance(places[a.shop].door, places[b.shop].door)
          assert.ok(gap > 50 && gap < 850)
          assert.notEqual(a.home, b.home)
        }
  }
})

test('freestanding street furniture leaves the cycle lane clear and postboxes do not block an entire storefront', () => {
  let post = 0,
    schools = 0,
    shelters = 0
  for (const road of network.roads)
    for (const lot of lotsOn(road)) {
      if (!lot.facility) continue
      const p = point(road, lot.t, lot.side * road.cycle)
      assert.equal(wallAt(p.x, p.z), false)
      if (lot.facility === 'school') schools++
      if (lot.facility === 'bus') shelters++
      if (lot.facility === 'post') {
        post++
        const center = point(road, lot.t, lot.side * (road.half + 2.64))
        const beside = point(road, lot.t + 1.5, lot.side * (road.half + 2.64))
        assert.ok(wallAt(center.x, center.z) && !wallAt(beside.x, beside.z))
      }
    }
  assert.ok(post > 0 && schools > 0 && shelters > 0)
})

test('traffic clears a busy Xuhui junction and a full assisted run reaches the next round without teleportation', () => {
  const s = new Session({ ...freshSave(), salt: 928844 * 2 + 24541 })
  const d = s.data,
    n = d.orders.length
  const ahead = new Set(['KeyW'])
  s.assist = true
  for (let i = 0; i < 18000 && (d.lifetime < n || d.yard); i++) {
    const v = d.visit,
      y = d.yard,
      o = s.current
    if (s.locked) s.interact()
    else if (v) {
      if (v.complete) s.skip()
      else if (s.photoMode && !o?.photo) s.takePhoto('data:image/jpeg;base64,TEST')
      else if (v.car && skipLift(v, s.now) > 0) s.skip()
      else if (v.car && inCar(v) && !v.entered) s.floorButton(contactFloor(o!))
      else if (o && (atRoom(v, o) || (atLift(v) && !v.car && v.floor !== contactFloor(o)))) {
        if (o.trickEnd && o.trickEnd > s.now) s.skip()
        else s.interact()
      } else s.step(0.06, 4, ahead)
    } else if ((y && atYardDoor(y)) || (!y && s.atDoor)) {
      if (
        (y?.mounted && !y.returning) ||
        (!y && s.riding && o?.picked !== undefined && o.access !== 'gate' && !estate(o.home).rideIn)
      )
        s.mount()
      else if (s.call && !s.call.resolved) s.step(s.call.ends.at(-1)! + 0.1, 1)
      else if (o?.contact && o.contact.meetAt > s.now) s.skip()
      else if (s.waitingShop) s.skip()
      else if (y?.bike && y.returning) s.mount()
      else if (y?.returning || (o?.picked !== undefined && (o.access === 'open' || (!y && o.access === 'lobby'))))
        s.step(0.06, 4, ahead)
      else s.interact()
    } else if (!y && d.bike && s.bikeDistance < 2.36) s.mount()
    else if (s.canSkipLight) s.skip()
    else s.step(0.06, 4, ahead)
  }
  assert.equal(
    d.lifetime,
    n,
    JSON.stringify({
      now: s.now,
      pose: s.view,
      task: s.current?.id,
      access: s.current?.access,
      yard: d.yard?.home,
      returning: d.yard?.returning,
      floor: d.visit?.floor,
      prompt: s.prompt(),
      bike: s.bikeDistance,
      next: s.nav.turns[0],
    })
  )
  assert.ok(!d.yard && s.riding && d.stats.km > 1)
  assert.equal(s.bags, 0)
  assert.ok(d.orders.length >= 4)
})
