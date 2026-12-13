import { clamp } from '../core/math'
import type { Collision } from './traffic'

export interface Outcome {
  riderDown: boolean
  otherDown: boolean
  severe: boolean
  compensation: number
  seconds: number
  label: string
}

// Game tuning, not real-world injury cutoffs or a compensation schedule.
// Even a small relative speed can unbalance a pedestrian. A tangential brush
// transfers less momentum than a frontal impact at the same closing speed.
export function outcome(hit: Collision, wet: boolean, random: () => number): Outcome {
  const relative = hit.speed * 3.6
  const speed = hit.normal === undefined ? relative : Math.min(relative, hit.normal * 3.6 * 0.78 + relative * 0.22)
  const result: Outcome = {
    riderDown: false,
    otherDown: false,
    severe: false,
    compensation: 0,
    seconds: 0,
    label: '轻碰',
  }
  const loseBalance = (start: number, span: number) =>
    random() < clamp((speed - start + (wet ? 1.8 : 0)) / span, 0, 1)
  switch (hit.kind) {
    case 'pedestrian': {
      result.label = hit.elderly ? '碰到年长行人' : '碰到行人'
      result.otherDown = hit.elderly ? loseBalance(1, 5) : loseBalance(7, 9)
      result.riderDown = loseBalance(16, 19)
      if (result.otherDown) {
        result.compensation = Math.round((hit.elderly ? 78 : 24) + speed * (hit.elderly ? 6 : 4))
        result.seconds = Math.round((hit.elderly ? 110 : 54) + speed * 2.5)
      } else if (speed >= (hit.elderly ? 3 : 8)) {
        result.seconds = 12
        result.compensation = hit.elderly ? 18 : 5
      }
      break
    }
    case 'rider': {
      result.label = '与两轮车相碰'
      if (relative < 8) break
      result.otherDown = loseBalance(8, 16)
      result.riderDown = loseBalance(9, 16)
      if (result.otherDown) result.seconds = 36 + Math.round(speed)
      break
    }
    case 'truck':
    case 'vehicle': {
      result.label = hit.kind === 'truck' ? '碰到货车' : '碰到汽车'
      if (speed < 8) break
      result.riderDown = speed >= 13 || loseBalance(9, 5)
      if (random() < clamp((speed - 7) / 27, 0.04, 0.91)) {
        result.compensation = Math.round(9 + speed * 1.65)
        result.seconds = 25 + Math.round(speed)
      }
      break
    }
    case 'tree':
    case 'wall':
      result.label = hit.kind === 'tree' ? '撞到树干' : '碰到外墙'
      result.riderDown = speed >= 10
      break
    case 'kerb':
    case 'barrier':
      result.label = hit.kind === 'kerb' ? '压弯失衡' : '撞到隔离栏'
      result.riderDown = speed >= 10
      break
  }
  result.severe = result.riderDown && (hit.kind === 'truck' || speed > (wet ? 23 : 30))
  if (result.riderDown) result.seconds += result.severe ? 36 : 14
  return result
}
