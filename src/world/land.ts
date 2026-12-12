import { seeded, type Point } from '../core/math'
import { districtAt, network, onRoad, type Place } from './city'
import { along,BANK,DEPTH,lateral,point,river,roadDistance,touchesRail,WIDTH,type Road } from './network'
import {isXuhui} from './selection'
import {directories, facadeAt,type Business} from './metropolis'

export interface Lot extends Point {
  t: number
  side: number
  yaw: number
  width: number
  depth: number
  floors: number
  venue?: Place
  frontage: boolean
  park: boolean
  seed: number
  signs:Business[]
}
const lots = new Map<number, Lot[]>()
/** Storefronts and map footprints are generated from the same frontage line. */
export function lotsOn(r: Road) {
  const existing = lots.get(r.id)
  if (existing) return existing
  const result: Lot[] = []
  lots.set(r.id, result)
  if (r.kind === 'bridge') return result
  const area = districtAt(point(r, r.len / 2)).id
  const rnd = seeded((r.id + 4) * 31415)
  for (const side of [-1, 1]) {
    if (r.a.j === r.b.j && Math.abs(r.a.j) === 1 && r.a.j * side < 0) continue
    const venues = (onRoad.get(r.id)??[]).filter(p=>p.side===side)
    const signs=(directories.get(r.id)??[]).filter(b=>b[6]===side&&roadDistance(r,{x:b[0],z:b[1]})<105)
    const park = !isXuhui&&!venues.length && rnd() < (area === 3 ? 0.15 : 0.06)
    const busy=!!venues.length||area===1||area===2||r.kind==='avenue'
    const gap=busy?13:16
    const positions=venues.map(p=>p.position)
    if(isXuhui){
      for(const business of signs){
        const t=Math.max(23,Math.min(r.len-23,business[5]))
        if(positions.every(other=>Math.abs(other-t)>12.5))positions.push(t)
      }
    } else for(let t=21;t<=r.len-21;t+=gap)if(positions.every(other=>Math.abs(other-t)>12.7))positions.push(t)
    for(const t of positions){
      const door=venues.find(p=>p.position===t)
      const width=busy||isXuhui?12.17:15.68
      const front = point(r, t, side * (r.half + 4.12))
      const yaw = Math.atan2(r.uz * side, -r.ux * side)
      const depth =isXuhui?6: 12 + rnd() * 4
      // At a triangular parcel reserve a sight line instead of putting a
      // rectangular facade through a diagonal street.
      if (
        !door &&
        [-0.46, 0.46].some((k) => {
          const corner = point(r, t + width * k, side * (r.half + 4.12 + depth * 0.71))
          return network.nearby(corner).some((adj) => adj !== r && roadDistance(adj, corner) < adj.half + 4)
        })
      )
        continue
      const height = [6, 3, 12, 4, 9, 8][area]
      result.push({
        ...front,
        t,
        width,
        depth,
        side,
        yaw,
        floors: door?.kind === 'tower' ? 6 : 1 + Math.floor(rnd() * (door ? 2 : height)),
        frontage: !!door || rnd() < (busy ? 0.94 : 0.55),
        park,
        venue: door,
        seed: Math.floor(rnd() * 1e7),
        signs:signs.filter(b=>positions.every(other=>Math.abs(b[5]-other)>=Math.abs(b[5]-t))),
      })
    }
  }
  return result
}

/** Sidewalks and grass are traversable. Test solid parcels and actual rail
 * runs separately; an asphalt boundary itself is not an obstacle. */
export function wallAt(x:number,z:number,radius=.43) {
  if(facadeAt(x,z,radius))return true
  const p={x,z}
  for(const r of network.nearby(p)){
    const t=along(r,p),s=lateral(r,p)
    if(Math.abs(s)<r.half+1||Math.abs(s)>r.half+22)continue
    for(const lot of lotsOn(r)){
      if(lot.park)continue
      const across=Math.abs(t-lot.t),depth=lot.side*s-r.half-4.12
      if(depth>lot.depth+.31+radius)continue
      if(across<=lot.width/2+radius&&depth>=-radius-.22)return true
      if(lot.venue?.kind==='shop' && across<1.92+radius && depth>=-1-radius)return true
      if(lot.venue?.kind==='tower'&&across<3.52+radius && depth>=-2.29-radius)return true
    }
  }
  return false
}

export function passable(x:number,z:number){
  const p={x,z}
  if(wallAt(x,z))return false
  if(network.open(p))return true
  if(Math.abs(x)>WIDTH+9||Math.abs(z)>DEPTH+9)return false
  if(!isXuhui){
    let i=1
    while(i<river.length-1&&river[i].x<x)i++
    const a=river[i-1],b=river[i]
    const bank=a.z+(b.z-a.z)*(x-a.x)/(b.x-a.x)
    if(Math.abs(z-bank)<BANK-13&&!network.open(p,true))return false
  }
  const roads=network.nearby(p)
  if(isXuhui && !roads.length && roadDistance(network.nearest(p),p)>100)return false
  for(const r of roads){
    const t=along(r,p),s=lateral(r,p)
    if(touchesRail(r,t,s))return false
  }
  return true
}
export function groundAt(p:Point) {
  const r=network.nearest(p)
  const edge=roadDistance(r,p)-r.half
  return network.height(p)+(edge>0?edge<4.2?.146:-.14:0)
}
