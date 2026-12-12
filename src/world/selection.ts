import survey from './xuhui.json'

export type City='yuchuan'|'xuhui'
export const xuhui=survey
export const cities={yuchuan:'外卖市',xuhui:'上海 · 徐汇'}
function choose():City {
  if(typeof location==='undefined')return 'yuchuan'
  const hash=location.hash.slice(1)
  if(hash==='xuhui'||hash==='yuchuan')return hash
  try {
    const last=localStorage.getItem('rider:city')
    if(last==='yuchuan'||last==='xuhui')return last
    if(localStorage.getItem('yuchuan:delivery:1'))return 'yuchuan'
  }catch { /* Some local files have no persistent storage. */ }
  return 'xuhui'
}
export const selected=choose()
export const isXuhui=selected==='xuhui'
export const cityName=cities[selected]
export function changeCity(city:City) {
  if(city===selected)return
  try{localStorage.setItem('rider:city',city)}catch{/* Hash works offline too. */}
  // Every map has its own path cache, instance buffers and local save.
  location.hash=city
  location.reload()
}
