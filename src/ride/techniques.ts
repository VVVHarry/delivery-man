import type { RideTechnique } from './controller'

// Extension point: add an entry here when an additional riding skill is ready.
// Use KeyboardEvent.code strings. Factory instances belong to exactly one session.
interface TechniqueBinding {
  codes: string[]
  create: () => RideTechnique
}

const registered: TechniqueBinding[] = []

export const drivingKeys = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowLeft',
  'ArrowRight',
  'ArrowDown',
  'ArrowUp',
  'Space',
  'ShiftLeft',
  'ShiftRight',
  ...registered.flatMap((binding) => binding.codes),
])
export const ridingTechniques = () => registered.map((binding) => binding.create())
