import test from 'node:test'
import assert from 'node:assert/strict'
import { MORNING } from '../src/core/clock'
import { Session } from '../src/sim/session'
import { agent, contact, TrafficFlow } from '../src/sim/traffic'
import { network, places } from '../src/world/city'
import { height, point, fromNode, departure, heading } from '../src/world/network'
import { lotsOn } from '../src/world/land'
import { crossingResult, redEntry, signalAt } from '../src/world/signals'

const forward = new Set(['KeyW'])
const n = network.node(0, -5)
const r = network.edge(0, -5, true)
const red = MORNING + 125
const isolated = () => new Session(undefined, undefined, [], new TrafficFlow(false))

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
    s.step(0.72, 1, new Set(['KeyW', 'KeyD']))
    s.step(2.5, 1, forward)
    return s
  }
  const early = turn(0.52),
    late = turn(2.25)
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
  s.step(2.24, 1, forward)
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
  s.step(2, 1, forward)
  assert.ok(s.player.speed * 3.6 <= 30 && s.player.speed * 3.6 >= 25)
  s.step(1, 1, new Set(['KeyW', 'ShiftLeft']))
  assert.ok(s.player.speed*3.6<=30)
  for(let i=0;i<22;i++){
    s.step(.083,1,forward)
    s.step(.068,1,new Set(['KeyW','ShiftLeft']))
  }
  assert.ok(s.player.speed*3.6>40)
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
    const hit = flow.step(1 / 60, MORNING + i /60, p, true)
    assert.equal(hit, undefined)
    waiting ||= flow.blockedCount === 2 && first.speed < 0.5 && second.speed < 0.5
    blink ||= first.flash > 0 && second.waiting > 1
    passed ||= first.s > 58 && Math.abs(first.offset) > 1.6
  }
  assert.ok(waiting && blink && passed)
  assert.ok(flow.honks.length > 0)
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

test('two scooters: equal speed alongside is a brush; opposite velocities add',()=>{
  const courier=agent('courier',r,-1,45)
  courier.speed=6
  const player={x:courier.x,z:courier.z,yaw:courier.yaw,speed:5.4}
  assert.ok(contact(courier,player)?.minor)
  player.yaw+=Math.PI
  const incident=contact(courier,player)!
  assert.equal(incident.minor,false)
  assert.ok(incident.speed>11)
})

test('riding against traffic near a staffed junction incurs a separate ticket',()=>{
  const s=isolated()
  Object.assign(s.player,fromNode(r,n,44,r.cycle),{speed:6})
  s.step(2.15,1,forward)
  assert.equal(s.data.road.pursuit?.offense,'逆行')
  s.step(3,1,new Set(['Space']))
  assert.equal(s.data.payroll.traffic,10)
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
