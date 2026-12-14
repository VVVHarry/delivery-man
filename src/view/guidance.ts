import * as T from 'three'
import { distance, PI, type Point } from '../core/math'
import type { Session } from '../sim/session'
import { V } from './shapes'
import { network } from '../world/city'

export function chevron() {
  const path = new T.Shape()
  path.moveTo(-0.713, -0.32)
  path.lineTo(0, 0.23)
  path.lineTo(0.713, -0.32)
  path.lineTo(0.713, 0.112)
  path.lineTo(0, 0.666)
  path.lineTo(-0.713, 0.112)
  path.closePath()
  return new T.ShapeGeometry(path).rotateX(-PI / 2)
}
export interface TargetProjection {
  left: number
  top: number
  edge: -1 | 0 | 1
}

export class Guidance {
  group = new T.Group()
  private trail = new T.InstancedMesh(
    chevron(),
    new T.MeshBasicMaterial({ color: 0xffdb2d, transparent: true, opacity: 0.89 }),
    36
  )
  private glow = new T.Mesh(
    new T.CylinderGeometry(2.68, 2.68, 0.72, 32, 1, true),
    new T.MeshBasicMaterial({
      color: 0xffd723,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: T.DoubleSide,
    })
  )
  private ring = new T.Mesh(new T.RingGeometry(2.47, 2.683, 40), new T.MeshBasicMaterial({ color: 0xffdf29 }))
  private matrix = new T.Matrix4()
  constructor() {
    this.trail.frustumCulled = false
    this.ring.rotation.x = -PI / 2
    this.group.add(this.trail, this.glow, this.ring)
  }

  update(session: Session, t: number) {
    const target = session.target
    this.group.visible = !!target && !session.locked
    if (!target || session.locked) return
    const job = session.current!
    const tint = job.picked === undefined ? 0x29f1ce : 0xffd323
    this.trail.material.color.set(tint)
    this.glow.material.color.set(tint)
    this.ring.material.color.set(tint)
    this.ring.position.set(target.stop.x, 0.046, target.stop.z)
    this.glow.position.set(target.stop.x, 0.241 + 0.073 * Math.sin(t * 3), target.stop.z)
    let n = 0,
      d = 4.4
    let prev: Point = session.player
    for (const b of session.nav.turns) {
      const len = distance(prev, b)
      const x = (b.x - prev.x) / (len || 1),
        z = (b.z - prev.z) / (len || 1)
      for (; d < len && n < 36; d += 5.2) {
        const px = prev.x + x * d,
          pz = prev.z + z * d
        if (distance({ x: px, z: pz }, target.stop) < 3) break
        this.matrix.makeRotationY(Math.atan2(-x, -z)).setPosition(px, network.height({ x: px, z: pz }) + 0.088, pz)
        this.trail.setMatrixAt(n++, this.matrix)
      }
      if (n >= 36) break
      prev = b
      d = Math.max(2.6, d - len)
    }
    this.trail.count = n
    this.trail.instanceMatrix.needsUpdate = true
  }

  projection(game: Session, camera: T.PerspectiveCamera): TargetProjection | undefined {
    if (!game.target || game.atDoor || game.data.visit || game.locked) return
    const anchor = game.nav.instruction(game.player)?.waypoint
    if (!anchor) return
    const pos = V(anchor.x, network.height(anchor) + 2.02, anchor.z).applyMatrix4(camera.matrixWorldInverse)
    const side = pos.x < 0 ? -1 : 1
    if (pos.z > -0.1) return { left: side < 0 ? 0.06 : 0.94, top: 0.51, edge: side }
    pos.applyMatrix4(camera.projectionMatrix)
    const edge = Math.abs(pos.x) > 0.82 ? side : 0
    return {
      left: edge ? (edge < 0 ? 0.06 : 0.94) : 0.5 + pos.x * 0.5,
      top: edge ? 0.51 : 0.49 - pos.y * 0.5,
      edge,
    }
  }
}
