import { mod, pad } from './math'

export const DAY = 24 * 3600
export const MORNING = 11 * 3600 + 30 * 60
export const speeds = [1, 6, 12, 18, 24]
// At 12×, one real second has the original riding feel. At every other
// setting, advance the same simulation, including acceleration and steering.
export const BASE_RATE = 12
export const motionTime = (worldSeconds: number) => worldSeconds / BASE_RATE

export const hourOf = (seconds: number) => mod(seconds, DAY) / 3600
export const dayOf = (seconds: number) => Math.floor(seconds / DAY) + 1
export const mmss = (seconds: number) => {
  const value = Math.ceil(Math.abs(seconds))
  return `${pad(Math.floor(value / 60))}:${pad(value % 60)}`
}
export function timeOf(seconds: number, detailed = false) {
  const t = Math.floor(mod(seconds, DAY))
  return `${pad(Math.floor(t / 3600))}:${pad(Math.floor(t / 60) % 60)}${detailed ? ':' + pad(t % 60) : ''}`
}
export function duration(seconds: number) {
  const s = Math.ceil(seconds)
  if (s < 60) return s + ' 秒'
  if (s < 3600) return `${Math.floor(s / 60)} 分 ${pad(s % 60)} 秒`
  return `${Math.floor(s / 3600)} 小时 ${Math.floor(s / 60) % 60} 分`
}
export function period(now: number) {
  const h = hourOf(now)
  if (h < 6) return '深夜'
  if (h < 10) return '早餐时段'
  if (h < 11) return '上午'
  if (h < 13.5) return '午高峰'
  if (h < 17) return '午后'
  if (h < 20) return '晚高峰'
  return '夜宵时段'
}
export function raining(now: number) {
  const h = hourOf(now)
  return (h >= 13.75 && h < 14.5) || (h >= 17.65 && h < 18.68)
}
