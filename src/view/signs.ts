import { mod, PI, TAU, type Point } from '../core/math'
import { departure, fromNode, heading, roadDistance, type Junction } from '../world/network'
import { decal, ink, Shapes } from './shapes'
import { streetCaption } from './streetNames'
import { LAMP } from './streetscape'

const width = 3.12
const height = 0.94
const bracket = 0.13
const steel = 0x8193a2

function sign(name: string, right: number) {
  return ink(`street:${name}:${right}`, 512, 152, (ctx) => {
    ctx.fillStyle = '#f6f7f5'
    ctx.fillRect(0, 0, 512, 152)
    ctx.fillStyle = '#0755b7'
    ctx.fillRect(0, 0, 512, 104)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = 'white'
    const chars = Array.from(name.replace(/\s/g, ''))
    const spacing = Math.min(76, 318 / chars.length)
    ctx.font = '500 61px "PingFang SC","Microsoft YaHei",sans-serif'
    chars.forEach((ch, i) => ctx.fillText(ch, 256 + (i - (chars.length - 1) / 2) * spacing, 54, spacing * 0.94))
    ctx.font = '500 37px "PingFang SC","Microsoft YaHei",sans-serif'
    ctx.fillText('北东南西'[(right + 2) % 4], 46, 53)
    ctx.fillText('北东南西'[right], 466, 53)

    ctx.fillStyle = '#152035'
    ctx.font = '30px "Helvetica Neue",sans-serif'
    ctx.fillText(streetCaption(name), 256, 130, 352)
    ctx.font = '34px "Helvetica Neue",sans-serif'
    ctx.fillText('NESW'[(right + 2) % 4], 46, 130)
    ctx.fillText('NESW'[right], 466, 130)
  })
}

function plaque(s: Shapes, name: string, yaw: number, centre: number) {
  const direction = mod(Math.round((yaw * 2) / PI), 4)
  s.box(steel, centre, 0, 0, width, height, 0.078)
  for (const side of [1, -1]) {
    const right = side === 1 ? direction : (direction + 2) % 4
    s.add(decal(sign(name, right), centre, 0, side * 0.043, width - 0.028, height - 0.026, side === 1 ? 0 : PI))
  }
}

export function roadSign(s: Shapes, at: Point, angle: number, name: string) {
  s.at(at.x, 3.32, at.z, angle, () => {
    s.cyl(LAMP, 0, -1.66, -0.11, 0.07, 3.32)
    plaque(s, name, PI / 2 - angle, 0)
  })
}

export function streetSigns(s: Shapes, n: Junction) {
  if (n.roads.length < 2 || (n.roads.length === 2 && n.roads[0].name === n.roads[1].name)) return
  const arms = n.roads.map((r) => ({ r, yaw: heading(r, departure(r, n)) })).sort((a, b) => a.yaw - b.yaw)
  for (let i = 0; i < arms.length; i++) {
    const a = arms[i],
      b = arms[(i + 1) % arms.length]
    const delta = mod(b.yaw - a.yaw, TAU)
    if (a.r.name === b.r.name || delta < 0.1 || delta > PI - 0.15) continue
    // Intersect the two pavement offsets, even on a skewed corner. Don't
    // invent a fourth street on the far side of a T junction.
    const offA = a.r.half + 1.75,
      offB = b.r.half + 1.75
    const alongA = (offB + Math.cos(delta) * offA) / Math.sin(delta)
    const alongB = (offA + Math.cos(delta) * offB) / Math.sin(delta)
    if (Math.min(alongA, alongB) < 0 || Math.max(alongA, alongB) > 34) continue
    if (Math.min(a.r.len / 2 - alongA, b.r.len / 2 - alongB) < width + bracket) continue
    const post = fromNode(a.r, n, alongA, offA)
    if (n.roads.some((r) => roadDistance(r, post) < r.half + 0.35)) continue

    s.cyl(LAMP, post.x, 2.18, post.z, 0.078, 4.36)
    s.cyl(steel, post.x, 4.37, post.z, 0.094, 0.105)
    // Local +X points away from the junction. Only the short end meets the post.
    for (const arm of [a, b]) {
      const y = arm === a ? 3.85 : 2.86
      s.at(post.x, y, post.z, PI / 2 - arm.yaw, () => {
        for (const dy of [-0.34, 0.34]) {
          s.cyl(steel, 0, dy, 0, 0.094, 0.073)
          s.box(steel, bracket / 2, dy, 0, bracket + 0.02, 0.071, 0.072)
        }
        plaque(s, arm.r.name, arm.yaw, bracket + width / 2)
      })
    }
  }
}
