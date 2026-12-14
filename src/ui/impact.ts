import { orderName } from '../sim/dispatch'
import type { RiderEvent, SpilledMeal } from '../sim/session'
import { icon } from './icons'

export const allowsMotion = (enabled: boolean) =>
  enabled && !matchMedia('(prefers-reduced-motion: reduce)').matches

export const lossMeter = (percent: number, before = 0) =>
  `<span class="loss-meter" aria-hidden="true"><i style="--before:${before / 100};transform:scaleX(${percent / 100})"></i></span>`

const bowl = `<svg viewBox="0 0 100 92" aria-hidden="true">
  <g class="tipping">
    <g transform="rotate(-33 52 43)" stroke="#101d37" stroke-width="4.5" stroke-linejoin="round">
      <path fill="#ffb324" d="M39 68h28v10H39z"/>
      <path fill="white" d="M16 36h74Q85 73 53 73T16 36Z"/>
      <path fill="#fa5235" stroke="none" d="M20 45h66q-2 7-6 11H26Z"/>
      <path fill="#ffdd43" d="M14 35q2-10 39-10t39 10q-2 9-39 9t-39-9Z"/>
      <path stroke="#101d37" stroke-linecap="round" d="M53 33 78 3M61 34 90 9"/>
      <path stroke="white" stroke-width="3" fill="none" d="M30 34q7-3 14-2"/>
    </g>
  </g>
  <path fill="#ffd33d" stroke="#101d37" stroke-width="3" stroke-linejoin="round" d="M37 49Q12 36 10 50q-1 6 8 9Q6 63 8 70q3 8 11 1t14-8q-6 16 2 17 9-1 6-14Z"/>
  <path fill="#fff" d="M18 26 4 12l21 9Zm15-9L28 1l10 13Z"/>
</svg>`

const brokenStar = `<svg viewBox="0 0 100 92" aria-hidden="true" stroke="#101d37" stroke-width="4" stroke-linejoin="round">
  <path class="star-left" fill="#ffda38" d="m45 4 7 14-12 22 10 4-13 23-21 10 5-27L2 31l28-4Z"/>
  <path class="star-right" fill="#ff9d28" d="m61 20 6 12 28 7-23 17 2 28-26-16 15-26-11-3Z"/>
  <path stroke="none" fill="#fff" d="m30 39-16-5 19-2 8-14-4 18Zm34-23 8-16 4 6Zm10 6 20-12-2 10Z"/>
  <path stroke="none" fill="#ffda38" d="m40 74 7 4-11 13ZM53 76l6 13-8-2Z"/>
</svg>`

function spilled(meals: SpilledMeal[]) {
  if (meals.length === 1) {
    const { number, food, before, total } = meals[0]
    return `<span class="impact-title"><strong>${before ? '再次打翻！' : '餐品打翻！'}</strong><b>${total}%</b></span>
      <span class="impact-detail">#${number}　${food}${before ? `　此前已洒 ${before}%` : ''}</span>${lossMeter(total, before)}`
  }
  return `<span class="impact-title"><strong>餐品打翻！</strong><b>${meals.length} 份</b></span>
    <span class="spill-breakdown">
      ${meals.map((m) => `<span>#${m.number} <b>${m.total}%</b>${lossMeter(m.total, m.before)}</span>`).join('')}
    </span>`
}

function message(event: RiderEvent) {
  if (event.kind === 'spill') return spilled(event.meals)
  if (event.kind === 'late') {
    const names = event.orders.map((o) => '#' + orderName(o))
    return `${icon('clock')}<strong>${names.length > 1 ? names.length + ' 单' : names[0]} 已超时</strong>
      <span>${names.length > 1 ? names.join('　') : '请联系顾客说明'}</span>`
  }
  const o = event.delivery
  return `<span class="impact-title"><strong>收到差评</strong><b>−¥${o.review}</b></span>
    ${o.complaint ? '<span class="complaint-stamp">投诉 +1</span>' : ''}
    <span class="impact-detail">#${orderName(o)}${o.spill ? `　洒出 ${o.spill}%` : ''}${o.late ? `　超时 −¥${o.late}` : ''}　实收 ¥${o.amount}</span>`
}

// Use real time, including when several deadlines pass in one simulation step.
function announce(el: HTMLElement, kind: string, animated: boolean, duration: number) {
  const root = document.getElementById('impact')!
  el.classList.add(kind)
  if (animated) el.classList.add('burst')
  // A clock warning and a spill can coexist. A new hit always starts immediately.
  root.querySelector('.' + kind)?.remove()
  root.append(el)
  const exit = el.animate(
    animated
      ? [
          { opacity: 1, transform: 'none', offset: 0.94 },
          { opacity: 0, transform: 'translateY(-.8em)' },
        ]
      : [{ opacity: 1 }, { opacity: 1 }],
    duration
  )
  exit.onfinish = () => el.remove()
}

export function showImpact(event: RiderEvent, motion: boolean) {
  const el = document.createElement('div')
  const animated = allowsMotion(motion)
  const late = event.kind === 'late'
  el.className = 'impact'
  el.innerHTML = `<div class="impact-plate">${message(event)}</div>`
  if (!late) {
    const art = document.createElement('span')
    art.className = 'impact-art'
    art.innerHTML = event.kind === 'spill' ? bowl : brokenStar
    if (animated) {
      for (let i = 0; i < 12; i++) {
        const shard = document.createElement('i')
        const angle = (i * Math.PI) / 6
        const radius = 4.1 + (i % 3) * 1.16
        shard.style.setProperty('--dx', `${radius * Math.cos(angle)}em`)
        shard.style.setProperty('--dy', `${radius * Math.sin(angle)}em`)
        shard.style.animationDelay = `${85 + (i % 4) * 32}ms`
        art.append(shard)
      }
    }
    el.append(art)
  }
  announce(el, event.kind, animated, late ? 2500 : 3400)
}

export interface RateChange {
  label: string
  from: number
  to: number
}

export function showRateChanges(changes: RateChange[], animated: boolean) {
  const el = document.createElement('div')
  el.innerHTML = changes
    .map(
      ({ label, from, to }) =>
        `<span class="${to > from ? 'worse' : 'better'}">${label}<span>${from}% ${icon('arrow')} <b>${to}%</b></span></span>`
    )
    .join('')
  announce(el, 'rate-changes', animated, 2850)
}

export function flashMetric(value: HTMLElement, worse: boolean) {
  const field = value.parentElement!
  const flare = document.createElement('i')
  flare.className = 'metric-flare'
  const color = worse ? '#ff705d' : '#51f1d1'
  flare.style.color = color
  field.querySelector('.metric-flare')?.remove()
  field.append(flare)
  const sweep = flare.animate([{ transform: 'translateX(-100%)' }, { transform: 'translateX(100%)' }], {
    duration: 660,
    easing: 'cubic-bezier(.22,1,.36,1)',
  })
  sweep.onfinish = () => flare.remove()
  value.getAnimations().forEach((a) => a.cancel())
  value.animate(
    [
      { transform: `translateY(${worse ? '.5em' : '-.5em'})`, opacity: 0.6 },
      { transform: 'scale(1.2) rotate(-3deg)', opacity: 1, color, offset: 0.21 },
      { transform: 'scale(.96)', color, offset: 0.45 },
      { transform: 'none' },
    ],
    { duration: 720, easing: 'ease-out' }
  )
}
