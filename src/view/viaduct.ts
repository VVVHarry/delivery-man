import * as T from 'three'
import {pillars,spans} from '../world/viaduct'
import {PI} from '../core/math'
import {Shapes,lettering,decal} from './shapes'

/** Elevated centre lines are deliberately separate from the riding graph. */
export function elevatedRoads() {
  const group=new T.Group()
  const cells=new Map<number,Shapes>()
  function tile(x:number,z:number){
    const key=Math.floor(x/220)*1024+Math.floor(z/220)
    if(!cells.has(key))cells.set(key,new Shapes())
    return cells.get(key)!
  }
  for(const {x,z,yaw,length,width,height} of spans) {
    const s=tile(x,z)
    s.at(x,height,z,yaw,()=>{
      const d=length+1.8
      s.box(0x8f9ba6,0,-.58,0,width+.57,1.15,d)
      s.box(0x444f61,0,.04,0,width,.15,d)
      for(const k of [-1,1]){
        s.box(0x687983,k*width*.309,-1.39,0,width*.209,.738,d)
        s.box(0xc0c8cc,k*width*.5,.43,0,.47,1.12,d)
        s.box(0x446b85,k*(width*.5+.24),-.181,0,.061,.352,d)
        s.box(0xf0c45e,k*(width*.5-.47),.137,0,.08,.03,length)
      }
      for(let i=-length/2;i<length/2-3;i+=6)s.box(0xf3f5ee,0,.139,i+1.5,.124,.034,2.85)
    })
  }
  for(const {x,z,height,yaw,name,label} of pillars){
    const s=tile(x,z)
    s.at(x,0,z,yaw,()=>{
      s.cyl(0xb3b7b8,0,(height-2)*.5,0,.82,height-2,10)
      s.cyl(0x849096,0,.24,0,1.12,.51,10)
      for(let k=0;k<4;k++)s.cyl(k%2?0xeeb43b:0x263747,0,.68+k*.264,0,.86,.273,10)
      s.box(0x73848d,0,height-2.1,0,10.7,1.04,1.71)
      for(const k of [-1,1])s.box(0x9fa8ad,k*1.83,height-3.08,0,4.62,.854,1.57,0,0,k*.39)
      if(label)for(const k of [-1,1])s.add(decal(lettering(name,'#ffffff','#107264',576,122),0,height-2.07,k*.877,6.625,.921,k>0?0:PI))
    })
  }
  for(const tile of cells.values())group.add(tile.finish())
  return group
}
