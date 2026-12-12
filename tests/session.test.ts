import test from 'node:test'
import assert from 'node:assert/strict'
import {AFTERNOON, CLOSING, DAY, LUNCH, MORNING,speeds} from '../src/core/clock'
import {budgetFor,canCombine,dispatch} from '../src/sim/dispatch'
import {Session} from '../src/sim/session'
import {TrafficFlow} from '../src/sim/traffic'
import {callIndex,monthly,settle,type Access} from '../src/sim/work'
import {atYardDoor} from '../src/sim/yard'
import {network,places,shops,homes} from '../src/world/city'
import {fromNode,point} from '../src/world/network'
import {passable} from '../src/world/land'
import {waypoints} from '../src/world/navigation'
import {DirectionVoice} from '../src/core/voice'

const w=new Set(['KeyW'])
const close=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-5,`${a} ≠ ${b}`)
const newShift=()=>new Session(undefined,undefined,[],new TrafficFlow(false))
function reach(s:Session){
  s.halt()
  Object.assign(s.player,s.target!.stop)
  s.nav.update(s.player,s.target,true)
}
function pair(){
  const s=newShift()
  s.data.salt=447
  reach(s);s.interact()
  reach(s);s.interact()
  s.advance(5)
  s.offer(true)
  assert.equal(s.data.orders.length,2)
  return s
}
function residential(access:Access='open') {
  const s=pair()
  s.advance(60)
  reach(s);s.interact();s.interact()
  s.current!.access=access
  s.current!.character='urgent'
  reach(s);s.interact()
  s.assist=true
  return s
}
function walkToMarker(s:Session){
  for(let i=0;i<540&&!atYardDoor(s.data.yard!);i++)s.step(.1,1,w)
  assert.ok(atYardDoor(s.data.yard!))
}

test('one normal second gives full takeoff; 4× runs the same motion and clock in a quarter second',()=>{
  assert.deepEqual(speeds,[1,1.5,2,3,4])
  const normal=new Session(),fast=new Session()
  assert.ok(normal.riding)
  normal.step(1,1,w);fast.step(.25,4,w)
  assert.ok(normal.player.speed>4.5)
  close(normal.now,MORNING+1);close(fast.now,normal.now)
  close(fast.player.z,normal.player.z)
  normal.traffic.actors.forEach((a,i)=>close(a.x,fast.traffic.actors[i].x))
})

test('manual red-light wait is paid once on both jobs',()=>{
  const s=pair(),n=network.node(0,-5),r=network.edge(0,-5,true)
  Object.assign(s.player,fromNode(r,n,n.stop+6,-r.cycle),{speed:8})
  s.step(1,1,new Set(['Space']))
  const remaining=s.canSkipLight!.left
  const before=s.now,times=s.data.orders.map(o=>o.deadline-s.now)
  s.skip();s.skip()
  close(s.now-before,remaining)
  s.data.orders.forEach((o,i)=>close(o.deadline-s.now,times[i]-remaining))
})

test('travel distance, preparation, weather, workload and handoff change the deadline',()=>{
  const short=budgetFor(100,250,10,1,false,0)
  assert.ok(budgetFor(150,250,10,1,false,0)>short)
  assert.ok(budgetFor(100,850,10,1,false,0)>short)
  assert.ok(budgetFor(100,250,110,4,true,1)>short)
  const s=newShift()
  const far=dispatch(8,s.now,places[25].stop,[])
  assert.ok(far.allowance>s.current!.allowance)
  const both=pair()
  const [a,b]=both.data.orders
  assert.ok(canCombine(both.player,both.now,[a],b))
  const end=a.deadline
  reach(both);both.report();both.report()
  assert.ok(a.extra>0)
  assert.equal(a.deadline,end+a.extra)
  both.select(b.id);both.select(a.id)
  assert.equal(both.current!.deadline,end+a.extra)
  a.deadline=both.now+5
  assert.equal(canCombine(both.player,both.now,[a],b),false)
})

test('courtyard, lobby, lift, physical return to gate and bike; later orders keep counting',()=>{
  const s=residential()
  assert.ok(s.data.yard&&!s.data.visit&&s.data.bike)
  const start=s.now
  walkToMarker(s);s.interact()
  assert.equal(s.data.visit?.floor,1)
  s.step(1.1,1,w);s.interact();s.skip();s.interact()
  assert.equal(s.data.visit?.floor,4)
  s.step(.7,1,w);s.interact()
  assert.equal(s.data.history[0].id,9)
  assert.ok(s.data.yard?.returning && !s.riding)
  assert.equal(s.current?.id,10)
  assert.ok(s.current!.times.lift>=48)
  assert.ok(s.now-start>60)
  walkToMarker(s);s.interact()
  assert.ok(!s.riding)
  s.mount()
  assert.ok(s.riding)
  const job=s.data.history[0]
  close(Object.values(job.times).reduce((a,b)=>a+b,0),job.delivered-job.created)
})

test('walking away does not summon the parked scooter',()=>{
  const s=newShift()
  s.mount();s.step(1.4,1,w)
  const z=s.player.z
  assert.ok(s.bikeDistance>3)
  s.mount()
  assert.ok(!s.riding)
  close(s.player.z,z)
  Object.assign(s.player,s.data.bike)
  s.mount();assert.ok(s.riding)
})

test('a timed call has no effect until the customer answers; urgent and strict reviews differ',()=>{
  const s=residential()
  const o=s.current!,late=o.deadline+65
  assert.equal(settle(o,late).review,2)
  s.contact()
  assert.equal(callIndex(s.call!,s.now),0)
  s.advance(3)
  assert.equal(callIndex(s.call!,s.now),1)
  assert.equal(o.contact,undefined)
  s.advance(6.1)
  assert.ok(s.call?.resolved)
  assert.equal(o.contact?.floor,2)
  assert.equal(settle(o,late).review,0)
  assert.equal(settle({...o,character:'strict'},late).review,2)
  assert.equal(settle({...o,character:'patient',contact:undefined},late).review,0)
  walkToMarker(s);s.interact()
  s.step(1,1,new Set(['KeyD']))
  s.step(5.5,1,w)
  assert.equal(s.data.visit?.floor,2)
  assert.equal(s.data.stats.climbed,1)
})

test('rare gate and lobby restrictions involve different walks and require waiting for the owner',()=>{
  for(const access of ['gate','lobby'] as const){
    const s=residential(access)
    if(access==='lobby'){walkToMarker(s);s.interact()}
    assert.equal(!!s.data.yard,access==='lobby')
    assert.ok(s.call)
    s.advance(10)
    assert.equal(s.prompt()?.code,'T')
    s.skip()
    assert.equal(s.prompt()?.code,'E')
    s.interact()
    assert.equal(s.data.history[0].id,9)
  }
})

test('scheduled lunch, automatic close, next day and a single monthly base salary',()=>{
  const s=newShift()
  s.current!.character='strict'
  reach(s);s.interact()
  s.advance(LUNCH-MORNING)
  assert.equal(s.data.online,false)
  reach(s);s.interact()
  assert.ok(s.breakTime)
  assert.equal(s.data.payroll.reviews,2)
  assert.equal(s.data.payroll.late,3)
  const earned=monthly(s.data.payroll)
  close(earned,3000+s.data.stats.income)
  s.rest(false);assert.equal(s.now,AFTERNOON)
  s.advance(CLOSING-AFTERNOON+100)
  assert.ok(s.data.closed)
  assert.equal(s.now,CLOSING)
  assert.ok(s.data.handover>=1)
  s.rest(true)
  assert.equal(s.now,DAY+MORNING)
  assert.ok(s.current&&s.riding)
  assert.equal(monthly(s.data.payroll),earned)
  s.data.now=29*DAY+CLOSING-1
  s.step(2,1)
  s.rest(true)
  assert.equal(s.data.payroll.bank,earned)
  assert.equal(monthly(s.data.payroll),3000)
})

test('new order, pickup and deviation trigger distinct navigation prompts',()=>{
  const s=newShift(),voice=new DirectionVoice()
  assert.equal(voice.next(s),'start')
  reach(s);s.interact();assert.equal(voice.next(s),'deliver')
  const r=network.edge(0,-5,false)
  Object.assign(s.player,point(r,60,r.cycle))
  s.nav.update(s.player,s.target)
  assert.equal(voice.next(s),'reroute')
  assert.notEqual(voice.next(s),'reroute')
})

test('shop routes through the city reach their stops without cutting through railings',()=>{
  for(const [i,shop] of shops.entries()){
    const home=homes[(i*7+5)%homes.length]
    let last=shop.stop
    for(const turn of waypoints(last,home)){
      for(let n=0;n<=45;n++){
        const x=last.x+(turn.x-last.x)*n/45,z=last.z+(turn.z-last.z)*n/45
        assert.ok(passable(x,z),`${shop.name} → ${home.name}`)
      }
      last=turn
    }
    close(last.x,home.stop.x);close(last.z,home.stop.z)
  }
})
