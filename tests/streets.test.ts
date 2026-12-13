import test from 'node:test'
import assert from 'node:assert/strict'
import { MORNING } from '../src/core/clock'
import { bearing, distance } from '../src/core/math'
import { Session, freshSave } from '../src/sim/session'
import { outcome } from '../src/sim/incidents'
import { agent, contact, TrafficFlow } from '../src/sim/traffic'
import { network, places, START } from '../src/world/city'
import { Navigation, roadLength } from '../src/world/navigation'
import { along, lateral, height, point, fromNode, departure, heading } from '../src/world/network'
import { lotsOn, passable, streetObjects, wallAt } from '../src/world/land'
import { crossingResult, redEntry, signalAt } from '../src/world/signals'

const forward = new Set(['KeyW'])
const n = network.node(0, -5)
const r = network.edge(0, -5, true)
const red = MORNING + 125
// Keep a randomly assigned kerbside stop from auto-braking a physics fixture.
const isolated = () =>
  new Session({ ...freshSave(), online: false, salt: 134 }, undefined, [], new TrafficFlow(false))

test('a near-side right is allowed, but turning after crossing is still a red-light violation', () => {
  const before = fromNode(r, n, n.stop + 0.1, -r.cycle)
  const next = fromNode(r, n, n.stop - 0.1, -r.cycle)
  const entry = redEntry(before, next, r, n, red)
  assert.ok(entry)
  assert.equal(crossingResult(entry, next), 'pending')
  const exit = network.edge(0, -5, false)
  assert.equal(crossingResult(entry, fromNode(exit, n, 8, exit.cycle)), 'clear')
  assert.equal(crossingResult(entry, { x: n.x + r.cycle, z: n.z - 2 }), 'violation')
  assert.equal(crossingResult(entry, { x: n.x + 10, z: n.z - 10 }), 'violation')
  assert.equal(redEntry(before, next, r, n, MORNING + 47), undefined)
})

test('same steering input, different timing: a rider turning at the near corner is not fined', () => {
  const turn = (when: number) => {
    const s = isolated()
    s.advance(red - s.now)
    Object.assign(s.player, fromNode(r, n, n.stop + 1, -r.cycle), { speed: 7.7 })
    s.step(when, 1, forward)
    s.step(0.91, 1, new Set(['KeyW', 'KeyD']))
    s.step(2.5, 1, forward)
    return s
  }
  const early = turn((n.stop - n.radius + 0.2) / 7.7),
    late = turn((n.stop + 2) / 7.7)
  assert.ok(early.player.x > n.x + n.radius)
  assert.equal(early.data.road.crossing, undefined)
  assert.equal(early.data.stats.violations, 0)
  assert.equal(late.data.stats.violations, 1)
  assert.equal(late.data.stats.fines, 10)
})

test('red no longer stops the vehicle; the officer intervenes only after a violation and the fine is paid once', () => {
  const s = isolated()
  s.advance(red - s.now)
  Object.assign(s.player, fromNode(r, n, n.stop + 1, -r.cycle), { speed: 7.7 })
  assert.ok(s.light?.red)
  s.step((n.stop + 2) / 7.7, 1, forward)
  assert.ok(s.player.z < n.z && s.player.speed > 7)
  assert.equal(s.data.stats.violations, 1)
  assert.ok(s.data.road.pursuit)
  const resume = new Session(JSON.parse(JSON.stringify(s.data)), undefined, [], new TrafficFlow(false))
  resume.step(3, 1, forward)
  assert.ok(resume.detained)
  assert.equal(resume.data.stats.income, -10)
  resume.interact()
  assert.equal(resume.data.stats.fines, 10)
  assert.ok(!resume.locked)
})

test('unattended lights do not issue tickets', () => {
  const s = isolated()
  const node = network.nodes.find((j) => j.lights && !j.police)!
  const road = node.roads[0]
  const dir = departure(road, node)
  while (!signalAt(node, road.vertical, s.now).red || signalAt(node, road.vertical, s.now).left < 60) s.advance(1)
  Object.assign(s.player, fromNode(road, node, node.stop + 1, -road.cycle), {
    yaw: heading(road, -dir),
    speed: 7.4,
  })
  s.step(3, 1, forward)
  assert.equal(s.data.stats.violations, 1)
  assert.equal(s.data.road.pursuit, undefined)
  assert.equal(s.data.stats.fines, 0)
})

test('cruising is below 30, boost is deliberate; a high-speed impact requires getting up and recovery', () => {
  const s = isolated()
  s.advance(40) // the long acceleration run crosses the first junction on green
  s.step(2.6, 1, forward)
  assert.ok(s.player.speed * 3.6 <= 30 && s.player.speed * 3.6 >= 25)
  s.step(1, 1, new Set(['KeyW', 'ShiftLeft']))
  assert.ok(s.player.speed * 3.6 <= 30)
  for (let i = 0; i < 60; i++) {
    s.step(0.083, 1, forward)
    s.step(0.068, 1, new Set(['KeyW', 'ShiftLeft']))
    if (i === 21) assert.ok(s.player.speed * 3.6 > 30 && s.player.speed * 3.6 < 40)
    assert.ok(s.player.speed * 3.6 <= 50)
  }
  assert.ok(s.player.speed * 3.6 > 40)
  assert.ok(s.rider.rushing)
  Object.assign(s.player, point(r, 21, -5.42), { yaw: -Math.PI / 2 })
  s.step(0.2, 1, new Set(['KeyW', 'ShiftLeft']))
  assert.equal(s.down?.kind, 'barrier')
  assert.equal(s.down?.severe, true)
  const z = s.player.z,
    now = s.now
  s.step(1, 1, forward)
  assert.equal(s.player.z, z)
  assert.ok(s.now > now)
  s.interact()
  assert.ok(!s.down && s.dizzy > 0)
  s.player.yaw = 0
  s.step(1, 1, forward)
  assert.ok(s.player.z < z)
  s.advance(190)
  assert.equal(s.dizzy, 0)
})

test('drivers brake, queue, sound horns and flash, then take a free passing gap', () => {
  const flow = new TrafficFlow(false)
  const first = agent('car', r, -1, 21, 1),
    second = agent('car', r, -1, 10, 2)
  flow.actors = [first, second]
  const p = { ...point(r, 48, -1.93), speed: 0, yaw: 0 }
  let waiting = false,
    blink = false,
    passed = false
  for (let i = 0; i < 780; i++) {
    const hit = flow.step(1 / 60, MORNING + i / 60, p, true)
    assert.equal(hit, undefined)
    waiting ||= flow.blockedCount === 2 && first.speed < 0.5 && second.speed < 0.5
    blink ||= first.flash > 0 && second.waiting > 1
    passed ||= first.s > 58 && Math.abs(first.offset) > 1.6
  }
  assert.ok(waiting && blink && passed)
  assert.ok(flow.honks.length > 0)
})

test('there is no automatic braking for a car and stationary steering follows real time', () => {
  const s = isolated()
  const car = agent('car', r, -1, 48, 12)
  car.speed = car.desired = car.cruise = 0
  s.traffic.actors = [car]
  Object.assign(s.player, fromNode(r, r.b, 32, car.lane), { speed: 7.5, yaw: car.yaw })
  s.step(1.4, 1, forward)
  assert.ok(s.player.speed > 7.4)
  s.step(0.8, 1, forward)
  assert.equal(s.down?.kind, 'vehicle')
  const a = isolated(),
    b = isolated(),
    tap = new Set(['KeyD'])
  a.step(0.5, 1, tap)
  b.step(0.5, 4, tap)
  assert.ok(a.player.yaw > 0.5)
  assert.ok(Math.abs(a.player.yaw - b.player.yaw) < 0.01)
  a.player.speed = b.player.speed = 28 / 3.6
  const curve = new Set(['KeyD', 'KeyW'])
  a.step(0.086, 1, curve)
  b.step(0.086, 4, curve)
  assert.ok(a.player.yaw > 0.01 && Math.abs(a.player.yaw - b.player.yaw) < 0.01)
})

test('a truck cannot brake in zero distance when the rider suddenly enters its path', () => {
  const s = isolated()
  const truck = agent('truck', r, -1, 31)
  s.traffic.actors = [truck]
  Object.assign(s.player, point(r, r.len - 36, -truck.lane))
  s.step(0.3, 1)
  assert.equal(s.down?.kind, 'truck')
  assert.ok(s.down?.severe)
})

test('two scooters: equal speed alongside is a brush; opposite velocities add', () => {
  const courier = agent('courier', r, -1, 45)
  courier.speed = 6
  const player = { x: courier.x, z: courier.z, yaw: courier.yaw, speed: 5.4 }
  assert.ok(contact(courier, player)?.minor)
  player.yaw += Math.PI
  const incident = contact(courier, player)!
  assert.equal(incident.minor, false)
  assert.ok(incident.speed > 11)
})

test('the same impact can unseat either rider; young and elderly pedestrians have different low-speed risks', () => {
  const hit = { kind: 'rider' as const, speed: 4.1, side: 1 }
  const theirFall = outcome(hit, false, () => 0.39)
  const myFall = outcome(
    hit,
    false,
    (() => {
      const rolls = [0.93, 0.01]
      return () => rolls.shift()!
    })()
  )
  assert.ok(theirFall.otherDown && !theirFall.riderDown)
  assert.ok(myFall.riderDown && !myFall.otherDown)
  const slow = { ...hit, speed: 4 / 3.6, kind: 'pedestrian' as const }
  assert.equal(outcome(slow, false, () => 0.32).seconds, 0)
  const elder = outcome({ ...slow, elderly: true }, false, () => 0.32)
  assert.ok(elder.otherDown && elder.compensation > 0 && elder.seconds > 0)
  assert.equal(outcome({ ...hit, kind: 'vehicle', speed: 1.9 }, false, () => 0).riderDown, false)
  assert.equal(outcome({ ...hit, kind: 'vehicle', speed: 8, normal: 0.12 }, false, () => 0.5).riderDown, false)
})

test('a pedestrian falls visibly and a single compensation and delay apply to the entire round', () => {
  const s = new Session({ ...freshSave(), salt: 134 }, undefined, [], new TrafficFlow(false))
  const a = agent('foot', r, -1, 45, 2)
  s.traffic.actors = [a]
  Object.assign(s.player, { x: a.x, z: a.z + 0.53, yaw: 0, speed: 6 })
  s.step(0.09, 1, forward)
  const injury = s.data.road.incident!
  assert.ok(injury.otherDown && a.reaction?.fallen)
  assert.equal(s.data.payroll.repairs, injury.compensation)
  assert.equal(s.data.stats.income, -injury.compensation)
  const before = s.now
  s.interact()
  assert.ok(!s.locked)
  assert.equal(s.data.stats.damages, injury.compensation)
  assert.equal(s.now - before, injury.seconds)
  assert.ok(s.data.orders.every((o) => o.times.incident >= injury.seconds))
})

test('a gentle stop at a wall stays solid, and recovery is protected by distance rather than a timer', () => {
  const s = isolated(),
    p = places[10]
  const yaw = bearing(p.stop, p.door)
  const pose = { x: p.door.x - Math.sin(yaw) * 1.72, z: p.door.z + Math.cos(yaw) * 1.72, yaw }
  Object.assign(s.player, pose, { speed: 1.4 })
  s.step(0.45, 1, forward)
  assert.ok(!s.down && passable(s.player.x, s.player.z))
  Object.assign(s.player, pose, { speed: 7.5 })
  s.step(0.45, 1, forward)
  assert.equal(s.down?.kind, 'wall')
  s.interact()
  const crash = { ...s.player }
  s.advance(20)
  s.player.speed = 7
  s.step(0.5, 1, forward)
  assert.equal(s.down, undefined)
  assert.ok(distance(crash, s.player) < 0.2 && passable(s.player.x, s.player.z))
  s.player.yaw = yaw + Math.PI
  s.step(1.4, 1, forward)
  assert.ok(distance(crash, s.player) > 2.8)
  assert.equal(s.data.road.clearFrom, undefined)
})

test('a pedestrian walks around a tree planter that stops a fast rider', () => {
  const tree = streetObjects(r).find((o) => o.kind === 'tree')!
  const t = along(r, tree),
    dir = Math.sign(lateral(r, tree))
  const s = isolated(),
    start = point(r, t, dir * r.cycle)
  Object.assign(s.player, start, { speed: 9, yaw: bearing(start, tree) })
  s.step(0.7, 1, forward)
  assert.equal(s.down?.kind, 'tree')
  assert.ok(passable(s.player.x, s.player.z))
  const walker = agent('foot', r, dir, (dir > 0 ? t : r.len - t) - 5)
  const flow = new TrafficFlow(false)
  flow.actors.push(walker)
  const distant = { x: 0, z: 0, yaw: 0, speed: 0 }
  for (let i = 0; i < 160; i++) {
    flow.step(1 / 15, MORNING + i / 15, distant, false)
    assert.ok(!wallAt(walker.x, walker.z, walker.halfWidth))
  }
  assert.ok((along(r, walker) - t) * dir > 3)
})

test('a late one-way notice reroutes around a real link without altering the base road graph', () => {
  const nav = new Navigation(),
    target = places[0]
  nav.update(START, target)
  const junction = START
  const shortest = roadLength(junction, target.center)
  const detour = nav.detour(junction, target, 'oneway')!
  assert.ok(detour.extra > 0)
  assert.ok(nav.remaining(junction) > shortest)
  assert.ok(nav.turns.every((p) => p.street !== detour.street))
  assert.equal(roadLength(junction, target.center), shortest)
})

test('riding against traffic near a staffed junction incurs a separate ticket', () => {
  const s = isolated()
  Object.assign(s.player, fromNode(r, n, 44, r.cycle), { speed: 6 })
  s.step(2.15, 1, forward)
  assert.equal(s.data.road.pursuit?.offense, '逆行')
  s.step(3, 1, new Set(['Space']))
  assert.equal(s.data.payroll.traffic, 10)
})

test('all venues have physical frontages, bridges have a continuous deck, and streets are not uniform', () => {
  const roads = network.roads
  const built = new Set(roads.flatMap(lotsOn).map((l) => l.venue?.id))
  assert.ok(places.every((p) => built.has(p.id)))
  assert.ok(roads.some((r) => r.diagonal))
  assert.ok(network.nodes.some((n) => n.roads.length === 3))
  assert.ok(roads.some((r) => r.rails.length > 0) && roads.some((r) => r.rails.length === 0))
  for (const bridge of roads.filter((r) => r.kind === 'bridge')) {
    assert.ok(height(bridge, bridge.len / 2) > 3)
    assert.ok(height(bridge, bridge.len) < 0.01)
  }
})
