import { dayOf, duration } from '../core/clock'
import {seeded} from '../core/math'
import {places} from '../world/city'
import type {Order} from './dispatch'

export const BASE_PAY=3000
export const schedule='10:00 上班　13:30–14:30 午休　20:00 下班'
export type Character='patient'|'urgent'|'strict'
export type Access='open'|'gate'|'lobby'
export interface Call {
  id:number; start:number; name:string; lines:string[]; result:string
  agreement?:NonNullable<Order['contact']>; resolved:boolean
}
export const periodNumber=(now:number)=>Math.ceil(dayOf(now)/30)
export function ledger(now:number,bank=0){
  return {month:periodNumber(now),base:BASE_PAY,fees:0,late:0,reviews:0,traffic:0,repairs:0,count:0,bank}
}
export type Ledger=ReturnType<typeof ledger>
export const monthly=(book:Ledger)=>book.base+book.fees-book.late-book.reviews-book.traffic-book.repairs
export function settle(job:Order,now:number){
  const behind=Math.max(0,now-job.deadline)
  const late=behind>300?3:behind>60?2:behind>0?1:0
  const complaint=behind>0&&(job.character==='strict'||(job.character==='urgent'&&!job.contact))
  const review=complaint?2:0
  const verdict=complaint?'差评':behind&&job.contact?'顾客已谅解':behind?'顾客未追究':'好评'
  return {late,review,verdict,amount:job.fee-late-review}
}
export const callIndex=(c:Call,now:number)=>Math.min(c.lines.length,Math.floor((now-c.start)/2.25))
export function callFor(job:Order,now:number,level:number):Call {
  const rnd=seeded(Math.floor(now*100)+job.id*3187)
  const choose=(a:string,b:string)=>rnd()<.5?a:b
  if(job.picked===undefined){
    const time=job.ready-now
    const done=time<7
    return {id:job.id,name:places[job.shop].name,start:now,resolved:false,lines:[
      `您好，我是来拿 ${job.id} 号的骑手。`,done?'已经装好了，来侧面取餐口吧。':`还要 ${duration(time)} 左右，前面有几单。`,
      done?'好，我来核对尾号。':'麻烦分装一下，我先看下一趟的路。','好嘞，路上慢点。'
    ],result:done?'餐品可以领取':'到店久候可以按 R 报备'}
  }
  const strict=job.character==='strict',urgent=job.character==='urgent'
  const floor=job.access==='gate'||job.access==='lobby'?1:
    strict||job.floor===1?job.floor:Math.max(level,Math.ceil(job.floor/2))
  const where=job.access==='gate'?'小区门口':job.access==='lobby'?'一楼门厅':
    job.floor===1?'店门口':floor===job.floor?`${job.address} 门口`:`${floor} 楼楼梯口`
  const reply=strict?`我去${where}等，晚了我还是会按实际情况评价。`:
    urgent?`行，那我在${where}等你，路上注意安全。`:`没关系，我在${where}接你。`
  const wait=job.access!=='open'?26+Math.floor(rnd()*34):7*(job.floor-floor)
  const reason=job.access==='gate'?'门岗说外卖不能进，能来门口接一下吗？':
    job.access==='lobby'?'楼里不让骑手上去，您方便下楼吗？':
    job.floor===1?'我到店门口的时候，麻烦您来接一下。':
    floor<job.floor?`电梯要排队，咱们能在 ${floor} 楼碰面吗？`:'我会按备注送到您门口。'
  return {id:job.id,name:job.customer,start:now,resolved:false,
    lines:[`您好，我是送${job.food.split(' + ')[0]}的骑手。`,
      strict?choose('我赶时间，晚了我会投诉的。','说好几点到就得几点到。'):urgent?choose('我马上要开会了，怎么还没到？','我一直在等，能快点吗？'):choose('辛苦啦，路上还顺利吗？','你好，我能听见。'),
      (now>job.deadline?'抱歉，耽误您了。':'')+reason, reply],
    result:`约在${where}交接 · ${strict?'对方仍要求准时':urgent?'对方接受了解释':'对方表示理解'}`,
    agreement:{reply,floor,meetAt:job.contact?.meetAt??now+9+wait}}
}
