import * as T from 'three'
import { hourOf } from '../core/clock'
import { bearing, distance, PI, seeded } from '../core/math'
import type { Session } from '../sim/session'
import { buildings, yardDoor,yardPath } from '../sim/yard'
import { decal,lettering,Shapes,WHITE } from './shapes'
import { bushes, lamp, tree } from './streetscape'
import { person } from './people'

function residence(s:Shapes,n:number) {
  const color=[0xeec18e,0xe5ded0,0xe6c9b5,0xacc4d1][n%4]
  s.box(color,0,10,0,13,20,11)
  s.box(0x715445,0,1.68,0,13.1,3.35,11.13)
  s.box(0x504948,0,20.14,0,13.64,.34,11.59)
  for(let floor=1;floor<=5;floor++) {
    const y=1.71+floor*3.29
    for(const side of [-1,1]){
      for(const x of [-4.36,0,4.36]){
        s.box(0x43718b,x,y,5.53*side,2.68,1.96,.13)
        s.box(WHITE,x,y,5.62*side,.119,2,.118)
        s.box(WHITE,x,y-.89,5.869*side,3.29,.17,1.03)
        s.box(0x567688,x,y-.38,6.329*side,3.16,.826,.082)
      }
      for(const z of [-2.36,2.36])s.box(0x477088,6.51*side,y,z,.12,1.827,2.125)
    }
  }
  s.box(0x24384a,0,1.47,5.689,2.847,2.94,.29)
  for(const k of [-1,1])s.box(0x6d939f,k*.645,1.716,5.875,1.162,2.011,.12)
  s.box(0x365368,0,3.075,6.03,4.27,.224,1.83)
  s.add(decal(lettering(`${n} 号楼`,'white','#175575',342,135),0,3.734,5.828,2.41,1.063))
  s.add(decal(lettering(String(n),'#fff','#276c80',182,168),0,12.26,-5.8,2.1,2,PI))
  for(const k of [-1,1])s.add(decal(lettering(`${n} 号楼`,'white','#21627b'),6.57*k,4.125,0,3.3,1.18,k*PI/2))
}
export class CourtyardView{
  scene=new T.Scene()
  private directions=new T.InstancedMesh(new T.BoxGeometry(.7,.048,.269),new T.MeshBasicMaterial({color:0xffca1f}),56)
  private ring=new T.Mesh(new T.RingGeometry(1.08,1.38,30),new T.MeshBasicMaterial({color:0x16e9bc,side:T.DoubleSide}))
  private customer:T.Group
  private sky=new T.HemisphereLight(0xfff8ef,0xb9b0ab,2.41)
  private matrix=new T.Matrix4()
  constructor(){
    const s=new Shapes(),rand=seeded(1634)
    s.box(0x76b065,0,-.11,0,85,.21,86)
    for(const x of [-20,0,20])s.box(0xb9bab7,x,0,0,x===0?7:4.5,.035,80)
    for(const z of [-22,0,22,35])s.box(0xd2caba,0,.018,z,80,.033,5.24)
    for(const k of [-1,1]) {
      s.box(0xcebba3,40*k,1,0,.521,2,80)
      s.box(0xcebba3,0,1,k*40,80,2,.521)
      for(let i=-37;i<38;i+=6)tree(s,38.46*k,0,i,5+rand()*2.62,i)
      for(const z of [-27,-6,16,30]) {
        lamp(s,3.71*k,z,-k*PI/2)
        tree(s,17.95*k,0,z,6.2+rand()*2.1,z+35)
      }
      for(const x of [8.5,25.87]){
        bushes(s,k*x,.01,28.8,7,86)
        s.box(0x9f5c39,k*x,.521,27.72,3.31,.17,.65)
        for(const dir of [-1,1])s.box(0x374356,k*x+dir,.256,27.71,.173,.52,.52)
      }
    }
    buildings.forEach((b,i)=>s.at(b.x,0,b.z,0,()=>residence(s,i+1)))
    for(const x of [-3,3])s.box(0x555e63,x,2.177,37,.76,4.36,.63)
    s.box(0x344761,0,4.39,37,7.66,1.24,1.02)
    s.add(decal(lettering('小区出口','white','#144f61'),0,4.4,36.459,5.86,1,PI))
    s.at(2.41,.04,34,PI,()=>person(s,4,0x203d52))
    const customer=new Shapes();person(customer,3,0xe88146);this.customer=customer.finish(false,false)
    const sun=new T.DirectionalLight(0xffe6c0,1.79)
    sun.position.set(-6,9,3)
    this.scene.background=new T.Color(0x93d6ff)
    this.ring.rotation.x=-PI/2
    this.directions.frustumCulled=false
    this.scene.add(this.sky,sun,s.finish(false,false),this.ring,this.directions,this.customer)
  }
  draw(renderer:T.WebGLRenderer,camera:T.PerspectiveCamera,game:Session,look:number,pitch:number){
    const yard=game.data.yard!,p=yard.person,goal=yardDoor(yard),job=game.current
    const night=hourOf(game.now)>18.62
    this.sky.intensity=night?1.06:2.41
    ;(this.scene.background as T.Color).set(night?0x3b4866:0xa3d9ff)
    this.customer.visible=!yard.returning&&job?.access==='lobby'&&!!job.contact&&job.contact.meetAt<=game.now
    this.customer.position.set(goal.x,.045,goal.z-1.56)
    this.ring.position.set(goal.x,.096,goal.z)
    let last=p as {x:number;z:number},n=0
    for(const to of yardPath(yard)){
      const length=distance(last,to)
      for(let i=1.45;i<length&&n<56;i+=2.49) {
        this.matrix.makeRotationY(-bearing(last,to)).setPosition(last.x+(to.x-last.x)*i/length,.066,last.z+(to.z-last.z)*i/length)
        this.directions.setMatrixAt(n++,this.matrix)
      }
      last=to
    }
    this.directions.count=n;this.directions.instanceMatrix.needsUpdate=true
    camera.position.set(p.x,1.656,p.z)
    camera.rotation.set(pitch-.117,-p.yaw-look,0,'YXZ')
    renderer.render(this.scene,camera)
  }
}
