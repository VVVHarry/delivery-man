import street from '../../assets/sound/river-street.mp3'
import horn from '../../assets/sound/horn.mp3'
import directions from '../../assets/sound/directions.mp3'
import { DirectionVoice,speech,type VoiceKey } from './voice'
import type { Cue, Session } from '../sim/session'
import { motor } from '../sim/traffic'
import { clamp, distance, seeded, type Point } from './math'
import { hourOf, raining } from './clock'
import { network } from '../world/city'

function decode(ctx: AudioContext, uri: string) {
  const bytes = Uint8Array.from(atob(uri.slice(uri.indexOf(',') + 1)), (s) => s.charCodeAt(0))
  return ctx.decodeAudioData(bytes.buffer)
}
function layer(ctx: AudioContext, output: AudioNode, low: number, high: number) {
  const level = ctx.createGain(),
    pan = ctx.createStereoPanner()
  const hp = ctx.createBiquadFilter(),
    lp = ctx.createBiquadFilter()
  hp.type = 'highpass'
  hp.frequency.value = low
  lp.type = 'lowpass'
  lp.frequency.value = high
  level.gain.value = 0
  hp.connect(lp).connect(level).connect(pan).connect(output)
  return {
    loop(buffer: AudioBuffer) {
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.loop = true
      source.connect(hp)
      source.start(0, Math.random() * buffer.duration)
    },
    set(gain: number, side = 0, frequency = high) {
      level.gain.setTargetAtTime(gain, ctx.currentTime, 0.132)
      pan.pan.setTargetAtTime(side, ctx.currentTime, 0.105)
      lp.frequency.setTargetAtTime(frequency, ctx.currentTime, 0.127)
    },
  }
}
function mixer(ctx: AudioContext) {
  const output = ctx.createGain()
  output.gain.value = 0.79
  output.connect(ctx.destination)
  const city = layer(ctx, output, 90, 7100),
    tyres = layer(ctx, output, 95, 900)
  const wind = layer(ctx, output, 78, 476),
    rain = layer(ctx, output, 680, 4250),
    diesel = layer(ctx, output, 51, 216)
  const noise = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate)
  const samples = noise.getChannelData(0),
    random = seeded(1283)
  for (let i = 0; i < samples.length; i++) samples[i] = random() * 2 - 1
  const motorWash=layer(ctx,output,146,355)
  for (const band of [tyres, wind, rain, diesel,motorWash]) band.loop(noise)
  return { output, noise, city, tyres, wind, rain, diesel,motorWash }
}

// Loops use field ambience and filtered broadband noise. There is no
// speed-controlled oscillator; a quiet band of tyre and motor noise follows load.
export class Sound {
  voice=true
  private voiceBuffer?:AudioBuffer
  private narration=new DirectionVoice()
  private talking?:AudioBufferSourceNode
  private previous=-Infinity
  private pending?:VoiceKey
  private ctx?: AudioContext
  private mix?: ReturnType<typeof mixer>
  private horn?: AudioBuffer
  private enabled = true
  private gain = 0.75
  private stopped = true
  private lastMix = 0
  private lastHorn = 0
  private previousSpeed = 0
  private lastStart = -3

  get active() {
    return this.enabled
  }
  set active(on: boolean) {
    this.enabled = on
    this.volume(this.gain * 100)
  }
  volume(percent: number) {
    this.gain = percent / 100
    if (this.ctx && this.mix)
      this.mix.output.gain.setTargetAtTime(this.enabled ? this.gain : 0, this.ctx.currentTime, 0.025)
  }

  unlock() {
    if (!this.enabled || !window.AudioContext) return
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext())
      const mix = (this.mix = mixer(ctx))
      mix.output.gain.value = this.gain
      void decode(ctx, street).then((b) => mix.city.loop(b))
      void decode(ctx, horn).then((b) => (this.horn = b))
      void decode(ctx,directions).then(buffer=>this.voiceBuffer=buffer)
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }

  quiet() {
    if (this.stopped || !this.mix) return
    this.stopped = true
    this.previousSpeed = 0
    const m = this.mix
    for (const band of [m.city, m.wind, m.rain, m.tyres, m.diesel,m.motorWash]) band.set(0)
  }

  speak(key:VoiceKey){
    if(!this.voice||!this.enabled||!this.mix||!this.ctx)return
    if(!this.voiceBuffer){this.pending=key;return}
    const ctx=this.ctx
    const [offset,duration]=speech[key]
    const player=ctx.createBufferSource(),gain=ctx.createGain()
    player.buffer=this.voiceBuffer;gain.gain.value=.49
    player.connect(gain).connect(this.mix.output)
    this.talking?.stop()
    this.talking=player
    this.previous=ctx.currentTime+Number(duration)
    player.start(0,Number(offset),Number(duration))
  }

  private burst(from: number, to: number, length: number, strength: number) {
    if (!this.ctx || !this.mix) return
    const ctx = this.ctx,
      t = ctx.currentTime
    const sound = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      env = ctx.createGain()
    sound.buffer = this.mix.noise
    filter.type = 'bandpass'
    filter.Q.value = 3
    filter.frequency.setValueAtTime(from, t)
    filter.frequency.exponentialRampToValueAtTime(to, t + length)
    env.gain.setValueAtTime(0.0001, t)
    env.gain.linearRampToValueAtTime(strength, t + Math.min(0.06, length * 0.12))
    env.gain.exponentialRampToValueAtTime(0.0001, t + length)
    sound.connect(filter).connect(env).connect(this.mix.output)
    sound.start(t)
    sound.stop(t + length)
  }

  update(game: Session) {
    if(this.ctx&&this.enabled&&this.voice&&this.voiceBuffer){
      const next=this.narration.next(game)
      if(next)this.pending=next
      if(this.pending && (this.ctx.currentTime>this.previous+.24||['start','deliver','reroute','wrong','left','right'].includes(this.pending))){
        this.speak(this.pending)
        this.pending=undefined
      }
    }
    const flow = game.traffic
    if (!this.ctx || !this.mix || !this.enabled || game.data.visit) {
      flow.honks.length = 0
      this.quiet()
      return
    }
    const ctx = this.ctx,
      m = this.mix,
      p = game.player,
      t = ctx.currentTime
    if (!this.stopped && t - this.lastMix < 0.047) return
    this.stopped = false
    this.lastMix = t
    const pan = (b: Point) =>
      clamp(
        ((b.x - p.x) * Math.cos(p.yaw) + (b.z - p.z) * Math.sin(p.yaw)) / Math.max(4, distance(b, p)),
        -0.87,
        0.87
      )
    const call = flow.honks.pop()
    flow.honks.length = 0
    if (call && this.horn && t - this.lastHorn > 1.4) {
      const source = ctx.createBufferSource(),
        gain = ctx.createGain(),
        dir = ctx.createStereoPanner()
      source.buffer = this.horn
      source.playbackRate.value = call.heavy ? 0.755 : 0.94 + Math.random() * 0.115
      dir.pan.value = pan(call)
      gain.gain.value = 0.172 / (1 + distance(call, p) / 13)
      source.connect(gain).connect(dir).connect(m.output)
      source.start()
      this.lastHorn = t
    }
    const speed = game.riding ? Math.abs(p.speed) : 0
    if (speed > 0.34 && this.previousSpeed <= 0.34 && t - this.lastStart > 1.65) {
      this.burst(190, 670, 0.86, 0.12)
      this.lastStart = t
    }
    const load=clamp((speed-this.previousSpeed)*5,0,1)
    m.motorWash.set(speed>.15?.038+load*.033:0,0,260+Math.min(540,speed*43))
    this.previousSpeed = speed
    const hour = hourOf(game.now),
      wet = raining(game.now),
      road = network.nearest(p)
    const night = hour < 6 || hour > 21
    let loud = 0,
      side = 0,
      rumble = 0,
      truckSide = 0
    for (const car of flow.actors) {
      if (!motor(car)) continue
      const d = distance(car, p)
      if (d > 42) continue
      const weight = (0.15 + car.speed / 11) / (1 + (d / 6) ** 2)
      if (weight > loud) {
        loud = weight
        side = pan(car)
      }
      if (car.kind === 'truck' || car.kind === 'van') {
        const bass = weight + 0.28 / (1 + d * 0.17)
        if (bass > rumble) {
          rumble = bass
          truckSide = pan(car)
        }
      }
    }
    m.city.set((night ? 0.16 : 0.34) * (road.kind === 'alley' ? 0.71 : 1), 0, game.dizzy ? 1300 : 7050)
    m.wind.set(0.0013 * speed + 0.008 * Math.max(0, speed - 7.4), 0, 330 + speed * 47)
    m.tyres.set(loud * (wet ? 0.052 : 0.038) + (road.rough ? 0.0011 : 0.00052) * speed, side, 575 + loud * 1211)
    m.diesel.set(0.126 * rumble, truckSide, 148 + 109 * rumble)
    m.rain.set(wet ? 0.043 : 0)
  }

  play(cue: Cue) {
    if (!this.enabled || !this.ctx || !this.mix) return
    if (cue === 'fall') {
      this.burst(211, 68, 0.68, 0.52)
      this.burst(2260, 472, 0.43, 0.115)
      return
    }
    const notes = {
      order: [698, 1046],
      click: [548],
      talk: [540, 690],
      alert: [490, 392],
      done: [659, 830, 987, 1318],
      light: [960, 1440],
      floor: [784],
      police: [741, 546, 741],
    }[cue]
    const ctx = this.ctx,
      output = this.mix.output
    const length = cue === 'click' ? 0.048 : cue === 'talk' ? 0.124 : 0.265
    notes.forEach((note, i) => {
      const osc = ctx.createOscillator(),
        env = ctx.createGain()
      osc.frequency.value = note
      osc.type = 'triangle'
      const t = ctx.currentTime + i * (cue === 'police' ? 0.19 : 0.092)
      env.gain.setValueAtTime(0.0001, t)
      env.gain.exponentialRampToValueAtTime(cue === 'click' ? 0.015 : 0.041, t + 0.009)
      env.gain.exponentialRampToValueAtTime(0.0001, t + length)
      osc.connect(env).connect(output)
      osc.start(t)
      osc.stop(t + length)
    })
  }
}
