import {distance,clamp,type Point} from '../core/math'
import {network} from './city'
import {along,point,roadDistance} from './network'
import {viaducts} from './metropolis'

export interface DeckPiece extends Point {
  yaw:number; length:number; name:string; height:number; width:number
}
export const spans:DeckPiece[]=[]
export const pillars:(Point&{yaw:number;height:number;name:string;label:boolean})[]=[]
for(const [name,height,width,line] of viaducts) {
  let next=17
  for(let i=1;i<line.length;i++){
    const [x,z]=line[i-1],[x2,z2]=line[i]
    const length=Math.hypot(x2-x,z2-z)
    if(length<.5)continue
    const yaw=Math.atan2(x2-x,z2-z)
    spans.push({x:(x+x2)*.5,z:(z+z2)*.5,yaw,length,width,height,name})
    while(next<length) {
      const p={x:x+(x2-x)*next/length,z:z+(z2-z)*next/length}
      next+=32
      const road=network.nearest(p),t=clamp(along(road,p),0,road.len)
      const pos=roadDistance(road,p)<road.half+2?point(road,t):p
      if((t<road.a.stop||t>road.len-road.b.stop)&&roadDistance(road,p)<road.half+3)continue
      if(network.nearby(pos).some(r=>r!==road&&roadDistance(r,pos)<r.half+1.2))continue
      if(pillars.some(b=>distance(b,pos)<17))continue
      pillars.push({...pos,height,yaw,name,label:pillars.length%3===0})
    }
    next-=length
  }
}
