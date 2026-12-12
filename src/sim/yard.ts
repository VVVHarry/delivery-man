import {angleDiff,bearing,clamp,distance,PI, type Point} from '../core/math'
import {controls,slide,type Keys,type Pose} from '../ride/controller'
import type { Order } from './dispatch'
import {places} from '../world/city'

export const gate={x:0,z:36}
export const buildings=[-22,0,22].flatMap(z=>[-30,-10,10,30].map(x=>({x,z:z-9})))
export const buildingNumber=(job:Order)=>Number(places[job.home].name.match(/(\d+)\s*(栋|舍)/)?.[1])||1+(job.id*7+job.home*5)%buildings.length
export interface Yard {
  home:number; building:number; person:Pose; returning:boolean
}
export const enterYard=(job:Order):Yard=>({
  home:job.home,building:buildingNumber(job),returning:false,person:{...gate,yaw:0,speed:0}
})
export function yardDoor(y:Yard) {
  const building=buildings[y.building-1]
  return y.returning?gate:{x:building.x,z:building.z+9}
}
export const atYardDoor=(y:Yard)=>distance(y.person,yardDoor(y))<3.6
export function yardOpen(x:number,z:number) {
  return Math.abs(x)<38 && z<38 && z>-36 &&
    !buildings.some(b=>Math.abs(x-b.x)<6.72&&Math.abs(z-b.z)<6.1)
}
export function yardPath(y:Yard):Point[] {
  const p=y.person,d=yardDoor(y)
  const streets=[-22,0,22,35]
  const nearest=streets.reduce((a,b)=>Math.abs(p.z-b)<Math.abs(p.z-a)?b:a)
  const way:Point[]=[]
  if(Math.abs(p.z-d.z)>1.65) {
    if(Math.abs(p.x)>1.3) {
      if(Math.abs(p.z-nearest)>1.15)way.push({x:p.x,z:nearest})
      way.push({x:0,z:nearest})
    }
    way.push({x:0,z:d.z})
  }
  way.push(d)
  return way.filter(q=>distance(p,q)>1.12)
}
export function walkYard(y:Yard,keys:Keys,dt:number,assist:boolean) {
  const {steer,throttle,reverse}=controls(keys)
  const p=y.person,aim=yardPath(y)[0]
  let speed=(throttle-reverse)*3.78
  if(assist&&throttle&&!steer){
    if(!aim||atYardDoor(y))speed=0
    else {
      const turn=angleDiff(bearing(p,aim),p.yaw)
      p.yaw+=clamp(turn,-dt*PI,dt*PI)
      if(Math.abs(turn)>.16)speed=0
    }
  }else p.yaw+=steer*dt*2.22
  p.speed=speed
  slide(p,Math.sin(p.yaw)*speed*dt,-Math.cos(p.yaw)*speed*dt,yardOpen)
}
