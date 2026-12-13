import * as T from 'three'
import { clamp, PI, seeded, TAU } from '../core/math'
import { Shapes, V } from './shapes'

const gradient = `
  varying vec3 ray;
  uniform vec3 zenith;
  uniform vec3 horizon;
  uniform vec3 sunColor;
  uniform vec3 sun;
  void main() {
    vec3 r = normalize(ray);
    float t = pow(smoothstep(-.04, .55, r.y), .46);
    vec3 c = mix(horizon, zenith, t);
    float mu = max(dot(sun, r), 0.);
    c += sunColor * (pow(mu, 10.)*.18+pow(mu, 100.)*.25+smoothstep(.9986,.999,mu));
    gl_FragColor = vec4(c, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

const day = [0x238df2, 0xd5f3ff, 0xf4faff, 0xfff0cd, 0xafa5bf]
const dusk = [0x737bf4, 0xffae78, 0xffc6c0, 0xff9e53, 0xa18593]
const night = [0x0c173c, 0x475387, 0x8caffc, 0x9ab7ff, 0x807aa9]

export class Sky {
  sun = new T.DirectionalLight(0xfff2d7, 2.27)
  hemi = new T.HemisphereLight(0xf5faff, 0xb7a6bc, 2.05)
  dome: T.Mesh<T.SphereGeometry, T.ShaderMaterial>
  clouds: T.Group
  fog: T.Fog
  private offset = V(-32, 46, 16)
  private temp = new T.Color()
  darkness = 0

  constructor(scene: T.Scene, title = false) {
    this.fog = new T.Fog(0xbbe3f4, title ? 12 : 56, title ? 154 : 270)
    scene.fog = this.fog
    const sky = new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: {
        sun: { value: V(-0.52, 0.38, -0.73).normalize() },
        zenith: { value: new T.Color(day[0]) },
        horizon: { value: new T.Color(day[1]) },
        sunColor: { value: new T.Color(0xffedaa) },
      },
      vertexShader: `varying vec3 ray;
        void main(){
          ray = position;
          gl_Position = (projectionMatrix*modelViewMatrix*vec4(position, 1.)).xyww;
        }`,
      fragmentShader: gradient,
    })
    this.dome = new T.Mesh(new T.SphereGeometry(340, 24, 10), sky)
    this.dome.frustumCulled = false
    this.dome.renderOrder = -100
    this.sun.castShadow = true
    const extent = title ? 7 : 46
    this.sun.shadow.camera.left = this.sun.shadow.camera.bottom = -extent
    this.sun.shadow.camera.right = this.sun.shadow.camera.top = extent
    this.sun.shadow.camera.far = 135
    this.sun.shadow.camera.updateProjectionMatrix()
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.normalBias = title ? 0.004 : 0.031
    this.sun.shadow.bias = title ? -0.000045 : -0.0002
    this.sun.shadow.radius = 2
    this.sun.position.copy(this.offset)

    const rand = seeded(782)
    const clouds = new Shapes()
    for (let i = 0; i < 34; i++) {
      const angle = ((i + rand()) * TAU) / 34
      const w = 6 + rand() * 18
      clouds.at(186 * Math.sin(angle), 18 + rand() * 76, 186 * Math.cos(angle), angle, () => {
        clouds.ball(0xeaf7ff, 0, 0, 0, 1.46 * w, w * 0.18, w * 0.63, 1)
        for (let j = -2; j <= 2; j++) {
          const r = (rand() * 0.26 + 0.34) * w
          clouds.ball(0xffffff, j * w * 0.45, r * 0.3, rand() * w * 0.25, r, r * (0.87 - Math.abs(j) * 0.17), r, 1)
        }
      })
    }
    this.clouds = clouds.finish(false, false, new T.MeshLambertMaterial({ flatShading: true, fog: false }))
    scene.add(this.dome, this.hemi, this.sun, this.sun.target, this.clouds)
  }

  move(x: number, z: number, elapsed: number) {
    this.dome.position.set(x, 0, z)
    this.clouds.position.set(x, 0, z)
    this.clouds.rotation.y = elapsed * 0.0014
    // Quantise the shadow volume to avoid shimmering on distant edges.
    const target = this.sun.target.position
    target.set(Math.round(x / 6) * 6, 0, Math.round(z / 6) * 6)
    this.sun.position.copy(this.offset).add(target)
  }

  time(hour: number, rain: number, storm = false) {
    const duskAmount = clamp((Math.abs(hour - 12.25) - 4.5) / 1.65, 0, 1)
    const dark = (this.darkness = clamp((Math.abs(hour - 12.25) - 6.15) / 1.26, 0, 1))
    const mix = (target: T.Color, i: number) =>
      target
        .set(day[i])
        .lerp(this.temp.set(dusk[i]), duskAmount)
        .lerp(this.temp.set(night[i]), dark)
        .lerp(this.temp.set(storm ? 0x516681 : 0x71879f), rain * (storm ? 0.87 : 0.62))
    const uni = this.dome.material.uniforms
    mix(uni.zenith.value, 0)
    mix(uni.horizon.value, 1)
    mix(this.hemi.color, 2)
    mix(this.sun.color, 3)
    mix(this.hemi.groundColor, 4)
    this.hemi.intensity = 2.08 - dark * 1.03 - rain * 0.26
    this.sun.intensity = (2.28 - dark * 1.8) * (1 - rain * 0.78)
    if (storm) {
      this.clouds.visible = rain < 0.55
      this.hemi.intensity += rain * 0.39
    } else this.clouds.visible = true
    this.fog.color.copy(uni.horizon.value).lerp(uni.zenith.value, 0.105)
    this.fog.far = 261 - rain * 77 - dark * 62
    uni.sunColor.value.copy(this.sun.color).multiplyScalar(1 - rain * 0.83)
    uni.sun.value.set(Math.sin(((hour - 12) * PI) / 12), 0.83 - duskAmount * 0.7 + dark * 0.29, -0.55).normalize()
  }
}
