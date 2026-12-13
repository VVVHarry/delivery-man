import * as T from 'three'
import { floorName, type Block } from '../sim/estate'
import { currentBlock, LEVEL, type Visit } from '../sim/inside'
import { atLift, CABIN, floorKeys, floorLit, inCar, minFloor, type Lift } from '../sim/lift'
import { canvas2D, decal, lettering, Shapes, texture } from './shapes'

const callX = -1.47,
  callY = 1.37,
  callPitch = 0.194,
  callZ = CABIN + 0.274
const width = 0.97,
  height = 1.06,
  centre = 1.313,
  panelZ = CABIN - 0.15

export function hallButtons(s: Shapes, b: Block, floor: number) {
  s.box(0x425567, callX, callY, CABIN + 0.151, 0.363, 0.899, 0.119)
  for (const sign of [-1, 1]) {
    if (floor + sign < minFloor(b) || floor + sign > b.floors) continue
    const y = callY + sign * callPitch
    s.cyl(0xced8dd, callX, y, CABIN + 0.24, 0.147, 0.058, 20, 1, Math.PI / 2)
    s.add(decal(lettering(sign === 1 ? '▲' : '▼', '#173548', '#cfdbdf', 80, 74), callX, y, callZ, 0.19, 0.18))
  }
}

// The lit labels, the passenger's hand and pointer picking all refer to the
// same physical keys. Only the labels use the building's public floor numbers.
export class LiftPanel {
  private ctx = canvas2D(776, 848)
  private image = texture(this.ctx)
  private buttons: { x: number; y: number; floor: number }[] = []
  private radius = 0
  private block?: Block
  private previous = ''
  private ray = new T.Raycaster()
  readonly board = decal(new T.MeshBasicMaterial({ map: this.image }), 1.4, centre, panelZ, 0.56, height, Math.PI)
  readonly lamp = decal(lettering('▲', '#332916', '#ffbd44', 80, 74), callX, 0, callZ + 0.01, 0.2, 0.19)

  update(b: Block, c: Lift | undefined) {
    this.lamp.visible = !!c && c.phase === 'waiting'
    if (c && this.lamp.visible) {
      this.lamp.position.y = callY + c.direction * callPitch
      this.lamp.rotation.z = c.direction > 0 ? 0 : Math.PI
    }
    const key = c ? `${c.phase}:${c.to}/${c.stops.join(',')}` : ''
    if (this.block === b && key === this.previous) return
    this.previous = key
    if (this.block !== b) {
      this.block = b
      const floors = floorKeys(b)
      const cols = Math.ceil(Math.sqrt(floors.length)),
        rows = Math.ceil(floors.length / cols)
      const pitch = Math.min(0.215, (width - 0.058) / cols, (height - 0.06) / rows)
      this.radius = 0.46 * pitch
      this.buttons = floors.map((floor, i) => ({
        x: ((i % cols) - (cols - 1) / 2) * pitch,
        y: centre + ((rows - 1) / 2 - Math.floor(i / cols)) * pitch,
        floor,
      }))
    }
    const ctx = this.ctx
    ctx.fillStyle = '#253849'
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `${Math.round(790 * this.radius)}px Numeral, sans-serif`
    for (const button of this.buttons) {
      const lit = c && floorLit(c, button.floor)
      const x = ctx.canvas.width / 2 + button.x * 800,
        y = ctx.canvas.height / 2 - (button.y - centre) * 800
      const disc = (radius: number, color: string) => {
        ctx.fillStyle = color
        ctx.beginPath()
        ctx.arc(x, y, this.radius * 800 * radius, 0, Math.PI * 2)
        ctx.fill()
      }
      disc(1, lit ? '#ffd846' : '#162536')
      disc(0.9, lit ? '#ffe88a' : '#a9bdcc')
      disc(0.81, lit ? '#ffae20' : '#e4e9ed')
      ctx.fillStyle = '#0d2940'
      ctx.fillText(floorName(b, button.floor), x, y, this.radius * 1160)
    }
    this.image.needsUpdate = true
  }

  key(floor: number) {
    const key = this.buttons.find((b) => b.floor === floor)
    if (key) return { x: 1.4 - (key.x * 0.56) / width, y: key.y }
  }

  pick(v: Visit, camera: T.PerspectiveCamera, pointer: T.Vector2) {
    const inside = inCar(v),
      c = v.car
    if (inside ? c?.phase !== 'open' || c.destination !== undefined : !atLift(v) || !!c) return
    this.ray.setFromCamera(pointer, camera)
    const { origin, direction } = this.ray.ray
    if (inside ? direction.z <= 0.01 : direction.z >= -0.01) return
    const dist = ((inside ? panelZ : callZ) - origin.z) / direction.z
    if (dist <= 0) return
    const x = origin.x + dist * direction.x,
      y = origin.y + dist * direction.y - (v.floor - 1) * LEVEL
    if (inside) {
      const local = ((1.4 - x) * width) / 0.56
      const key = this.buttons.find((k) => Math.hypot(k.x - local, k.y - y) <= this.radius * 1.07)
      if (key && key.floor !== v.floor) return `floor:${key.floor}`
    } else {
      const b = currentBlock(v),
        sign = y > callY ? 1 : -1
      if (
        Math.hypot(x - callX, y - callY - sign * callPitch) > 0.174 ||
        v.floor + sign < minFloor(b) ||
        v.floor + sign > b.floors
      )
        return
      return sign === 1 ? 'V' : 'Z'
    }
  }
}
