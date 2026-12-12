import { PI,TAU } from '../core/math'
import {departure,heading,roadDistance,type Junction,type Road} from '../world/network'
import { signs } from '../world/metropolis'
import {decal,ink,Shapes} from './shapes'
import {LAMP} from './streetscape'

function sign(name:string,dir:number) {
  const labels=['北','东','南','西']
  const blue=dir%2?'#0964ae':'#087361'
  return ink(`street:${name}:${dir}`,512,128,ctx=>{
    ctx.fillStyle='#fffcf3';ctx.fillRect(0,0,512,128)
    ctx.fillStyle='#102034'
    ctx.font='900 65px "PingFang SC","Microsoft YaHei",sans-serif'
    ctx.textAlign='center'
    ctx.fillText(name,256,72,356)
    ctx.font='bold 28px Arial'
    ctx.fillText(signs[name]??'WAIMAI',256,112,348)
    for(const k of [-1,1]){
      const x=k>0?478:34
      const i=(dir+(k>0?0:2))%4
      ctx.fillStyle=blue;ctx.fillRect(x-34,0,68,128)
      ctx.fillStyle='#fff'
      ctx.font='bold 43px "PingFang SC",sans-serif';ctx.fillText(labels[i],x,65)
      ctx.font='bold 29px Arial';ctx.fillText('NESW'[i],x,105)
    }
  })
}

export function streetSigns(s:Shapes,n:Junction){
  if(n.roads.length<3)return
  const arms=n.roads.map(r=>({r,yaw:heading(r,departure(r,n))})).sort((a,b)=>a.yaw-b.yaw)
  // A T still has two far corners. Split its open sector with a virtual arm.
  if(arms.length===3){
    const gaps=arms.map((a,i)=>(arms[(i+1)%3].yaw-a.yaw+TAU)%TAU)
    const i=gaps.indexOf(Math.max(...gaps))
    arms.splice(i+1,0,{r:arms[(i+2)%3].r,yaw:arms[i].yaw+gaps[i]/2})
  }
  for(let i=0;i<arms.length;i++) {
    const a=arms[i],b=arms[(i+1)%arms.length]
    const delta=(b.yaw-a.yaw+TAU)%TAU
    const off=a.r.half+1.97
    const forward=(b.r.half+1.97+Math.cos(delta)*off)/Math.max(.12,Math.sin(delta))
    const x=n.x+Math.sin(a.yaw)*forward+Math.cos(a.yaw)*off
    const z=n.z-Math.cos(a.yaw)*forward+Math.sin(a.yaw)*off
    if(forward>34||n.roads.some(r=>roadDistance(r,{x,z})<r.half+.35))continue
    s.cyl(LAMP,x,2.154,z,.067,4.31)
    board(a.r,3.15)
    board(b.r,4.041)
    function board(r:Road,y:number){
      // The local X axis of the thin board follows the road's tangent.
      const angle=Math.atan2(-r.uz,r.ux)
      const dir=(Math.round(heading(r,1)*2/PI)+4)%4
      s.at(x,y,z,angle,()=>{
        s.box(0xdde2e8,0,0,0,3.52,.854,.088)
        for(const side of [-1,1])
          s.add(decal(sign(r.name,(dir+(side<0?2:0))%4),0,0,.049*side,3.43,.812,side>0?0:PI))
      })
    }
  }
}
