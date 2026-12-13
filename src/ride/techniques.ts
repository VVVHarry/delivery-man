import type { RideTechnique } from './controller'

// Extension point: add an entry here when an additional riding skill is ready.
// Use KeyboardEvent.code strings. Factory instances belong to exactly one session.
interface TechniqueBinding {
  codes: string[]
  create: () => RideTechnique
}

const registered: TechniqueBinding[] = []

// Physical keys are translated only once. Touch controls send the same
// logical movement inputs, independently of the selected keyboard layout.
const axes = ['Up', 'Left', 'Down', 'Right']
const letters = ['KeyW', 'KeyA', 'KeyS', 'KeyD']
export function mapInput(code: string, swapped: boolean) {
  const letter = letters.indexOf(code)
  const axis = letter >= 0 ? letter : code.startsWith('Arrow') ? axes.indexOf(code.slice(5)) : -1
  if (axis < 0) return code
  return letter >= 0 === swapped ? letters[axis] : 'Look' + axes[axis]
}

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
