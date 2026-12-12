import survey from './metropolis.json'
import { isXuhui } from './selection'
import { type Point } from '../core/math'

type BuildingData=[number,string,number,number[]]
export type Business=[number,number,string,number,number,number,number]
export type Viaduct=[string,number,number,number[][]]
const city=survey as unknown as {
  buildings:BuildingData[];businesses:Business[];elevated:Viaduct[];signs:Record<string,string>
}
export const signs=city.signs
export const businesses=isXuhui?city.businesses:[]
export const viaducts=isXuhui?city.elevated:[]
export const directories=new Map<number,Business[]>()
for(const shop of businesses) {
  const id=shop[4]
  if(!directories.has(id))directories.set(id,[])
  directories.get(id)!.push(shop)
}

export interface Volume extends Point {
  id:number
  name:string
  height:number
  ring:number[]
  left:number; right:number; top:number; bottom:number
}
export const buildings:Volume[]=[]
const cells=new Map<number,Volume[]>()
export const towers=new Map<number,Volume[]>()
const key=(i:number,j:number)=>i*1024+j
function store(m:Map<number,Volume[]>,k:number,b:Volume){
  if(!m.has(k))m.set(k,[])
  m.get(k)!.push(b)
}
if(isXuhui)for(const [height,name,,ring]of city.buildings){
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
  for(let i=0;i<ring.length;i+=2){
    left=Math.min(left,ring[i]);right=Math.max(right,ring[i])
    top=Math.min(top,ring[i+1]);bottom=Math.max(bottom,ring[i+1])
  }
  const b={x:(left+right)/2,z:(top+bottom)/2,id:buildings.length,name,height,ring,left,right,top,bottom}
  buildings.push(b)
  store(towers,key(Math.floor(b.x/120),Math.floor(b.z/120)),b)
  for(let i=Math.floor((left-1)/32);i<=Math.floor((right+1)/32);i++)
    for(let j=Math.floor((top-1)/32);j<=Math.floor((bottom+1)/32);j++)store(cells,key(i,j),b)
}
export function localBlocks(p:Point,reach:number){
  const active=new Map<number,Volume[]>()
  for(let i=Math.floor((p.x-reach)/120);i<=Math.floor((p.x+reach)/120);i++)
    for(let j=Math.floor((p.z-reach)/120);j<=Math.floor((p.z+reach)/120);j++){
      const k=key(i,j),list=towers.get(k)
      if(list)active.set(k,list)
    }
  return active
}

// A circle against the actual extruded ring, including the exterior strip.
// The inside test also prevents slipping through a concave footprint at a seam.
export function overlaps(b:Volume,x:number,z:number,radius:number) {
  if(x<b.left-radius||x>b.right+radius||z<b.top-radius||z>b.bottom+radius)return false
  const v=b.ring
  let inside=false
  for(let i=0,j=v.length-2;i<v.length;j=i,i+=2) {
    const u=v[j],w=v[j+1],dx=v[i]-u,dz=v[i+1]-w
    if((w>z)!==(v[i+1]>z)&&x<u+(z-w)*dx/dz)inside=!inside
    const t=Math.max(0,Math.min(1,((x-u)*dx+(z-w)*dz)/(dx*dx+dz*dz||1)))
    if((x-u-t*dx)**2+(z-w-t*dz)**2<=radius*radius)return true
  }
  return inside
}
export function facadeAt(x:number,z:number,radius=.43) {
  const nearby=cells.get(key(Math.floor(x/32),Math.floor(z/32)))
  return nearby?.find(b=>overlaps(b,x,z,radius))
}
