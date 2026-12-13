import clips from './voice-clips.json'
import type { Session } from '../sim/session'

export type VoiceKey = keyof typeof clips
export const speech = clips

/** Offline turn instructions. Each distance is announced once per manoeuvre;
 * rerouting discards obsolete instructions rather than queueing them. */
export class DirectionVoice {
  private route = ''
  private round?: number
  private delivering = false
  private step = ''
  private seen = new Set<number>()
  private reroutes = 0
  private lastReroute = -Infinity
  private arrived = false
  private wrong = false
  private session?: Session
  next(game: Session): VoiceKey | undefined {
    const job = game.current
    const target = game.target
    if (this.session !== game) {
      this.session = game
      this.round = undefined
      this.route = ''
      this.delivering = false
      this.lastReroute = -Infinity
    }
    if (!job || !target || game.locked || game.data.visit) return
    const route = job.id + '/' + target.id
    if (this.route !== route) {
      const fresh = this.round !== game.data.round?.started || !this.route
      const delivery = job.picked !== undefined
      const transition = delivery && !this.delivering
      this.delivering = delivery
      this.arrived = false
      this.step = ''
      this.route = route
      this.round = game.data.round?.started
      this.reroutes = game.nav.reroutes
      return transition ? 'deliver' : fresh && !delivery ? 'start' : undefined
    }
    const wrong = (game.data.road.wrongMetres ?? 0) >= 8
    if (wrong && !this.wrong) {
      this.wrong = true
      return 'wrong'
    }
    this.wrong = wrong
    if (game.atDoor && !this.arrived) {
      this.arrived = true
      return target.kind === 'shop' ? 'pickup' : target.kind === 'tower' ? 'gate' : 'home'
    }
    if (game.nav.reroutes !== this.reroutes) {
      this.reroutes = game.nav.reroutes
      if (game.now - this.lastReroute > 15 && !game.atDoor) {
        this.step = ''
        this.lastReroute = game.now
        return 'reroute'
      }
    }
    const next = game.nav.instruction(game.player)
    if (!next || game.atDoor || game.stopped || !game.riding) return
    const { waypoint: w, len } = next
    const id = `${w.x}/${w.z}/${w.action}`
    if (this.step !== id) {
      this.step = id
      this.seen.clear()
    }
    if (w.action === 'reverse') {
      if (len < 55 && !this.seen.has(0)) {
        this.seen.add(0)
        return 'reverse'
      }
      return
    }
    for (const metres of [500, 200, 100, 50, 30]) {
      if (this.seen.has(metres) || len > metres + 5) continue
      this.seen.add(metres)
      if (len >= metres * 0.78) return `${w.action}${metres}` as VoiceKey
    }
    if (len < 14 && w.action !== 'arrive' && !this.seen.has(0)) {
      this.seen.add(0)
      return w.action
    }
  }
}
