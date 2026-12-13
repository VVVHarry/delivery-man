import * as T from 'three'
import type { Point } from '../core/math'

// View through a real aperture: carry the camera's offset and direction
// into the adjacent scene, so the perspective changes while walking past.
export class Doorway {
  private buffer = new T.WebGLRenderTarget(576, 432)
  private eye = new T.PerspectiveCamera()
  private near = new T.Plane()
  private clip = new T.Vector4()
  private corner = new T.Vector4()
  private plane = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.ShaderMaterial({
      uniforms: { image: { value: this.buffer.texture } },
      vertexShader: `varying vec4 clipPos;
      void main(){clipPos=projectionMatrix*modelViewMatrix*vec4(position,1.0);gl_Position=clipPos;}`,
      fragmentShader: `varying vec4 clipPos;
      uniform sampler2D image;
      void main(){gl_FragColor=texture2D(image,clipPos.xy/clipPos.w*.5+.5);
        #include <colorspace_fragment>
      }`,
    })
  )
  clear() {
    this.plane.removeFromParent()
  }
  // Make the threshold the near plane of the second camera. In particular
  // this cuts away the back of the building when looking out from its lobby.
  private clipAt(exit: Point, rotation: number) {
    const eye = this.eye
    eye.updateMatrixWorld()
    const nx = -Math.sin(rotation),
      nz = -Math.cos(rotation)
    this.near.setComponents(nx, 0, nz, -nx * exit.x - nz * exit.z).applyMatrix4(eye.matrixWorldInverse)
    const { normal, constant } = this.near
    const c = this.clip.set(normal.x, normal.y, normal.z, constant)
    const m = eye.projectionMatrix.elements
    this.corner.set((Math.sign(c.x) + m[8]) / m[0], (Math.sign(c.y) + m[9]) / m[5], -1, (1 + m[10]) / m[14])
    const dot = c.dot(this.corner)
    if (dot <= 0.001) return false
    c.multiplyScalar(2 / dot)
    m[2] = c.x
    m[6] = c.y
    m[10] = c.z + 1
    m[14] = c.w
    eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert()
    return true
  }
  draw(
    renderer: T.WebGLRenderer,
    source: T.Scene,
    camera: T.PerspectiveCamera,
    at: Point,
    yaw: number,
    width: number,
    height: number,
    next: T.Scene,
    exit: Point,
    rotation = 0
  ) {
    this.clear()
    const x = camera.position.x - at.x,
      z = camera.position.z - at.z
    const normal = x * Math.sin(yaw) + z * Math.cos(yaw)
    if (normal < 0.02 || x * x + z * z > 24 * 24) return
    const dx = x * Math.cos(yaw) - z * Math.sin(yaw)
    this.eye.copy(camera, false)
    this.eye.rotation.y += rotation - yaw
    this.eye.position.set(
      exit.x + dx * Math.cos(rotation) + normal * Math.sin(rotation),
      camera.position.y,
      exit.z - dx * Math.sin(rotation) + normal * Math.cos(rotation)
    )
    if (!this.clipAt(exit, rotation)) return
    const canvas = renderer.domElement
    const scale = Math.min(1, 1080 / Math.max(canvas.width, canvas.height))
    this.buffer.setSize(Math.round(canvas.width * scale), Math.round(canvas.height * scale))
    const prior = renderer.getRenderTarget()
    const shadows = renderer.shadowMap.autoUpdate
    try {
      renderer.shadowMap.autoUpdate = false
      renderer.setRenderTarget(this.buffer)
      renderer.render(next, this.eye)
    } finally {
      renderer.setRenderTarget(prior)
      renderer.shadowMap.autoUpdate = shadows
    }
    this.plane.position.set(at.x, height / 2 + 0.06, at.z)
    this.plane.rotation.y = yaw
    this.plane.scale.set(width, height, 1)
    source.add(this.plane)
  }
}
