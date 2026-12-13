import { PI } from '../core/math'
import type { Lot } from '../world/land'
import { decal, lettering, NAVY, Shapes, WHITE } from './shapes'

function publicBuilding(s: Shapes, name: string, medical: boolean) {
  const preschool = name.includes('幼儿园')
  const levels = medical ? 7 : preschool ? 3 : 5
  const paint = medical ? 0x278586 : preschool ? 0xf6954a : 0xa3583b
  const width = 12,
    roof = levels * 3.41
  s.box(0xeee3c7, 0, roof / 2, -4.15, width, roof, 4.25)
  s.box(paint, 0, roof, -4.15, width + 0.23, 0.46, 4.63)
  for (let j = 0; j < levels; j++) {
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * 2.24,
        y = j * 3.41 + 1.85
      s.box(0x47718b, x, y, -1.978, 1.94, 2.037, 0.172)
      s.box(WHITE, x, y, -1.853, 0.089, 2.041, 0.087)
      s.box(WHITE, x, y + 0.476, -1.851, 1.971, 0.092, 0.076)
      if (!medical)
        s.box(preschool ? [0xf4b03e, 0xe87761, 0x62ad8e][i % 3] : paint, x, y - 1.138, -1.296, 2.22, 0.893, 0.157)
    }
    s.box(0xe3d4c1, 0, 3.41 * j + 0.198, -1.623, 12, 0.263, 1.41)
  }
  for (const k of [-1, 1]) {
    s.box(paint, 5.79 * k, roof / 2, -1.53, 0.376, roof, 0.883)
    s.box(0x8e8276, 3.39 * k, 1.619, 0, 0.57, 3.24, 0.66)
    s.box(0xe4dbcb, 4.84 * k, 0.855, 0, 2.27, 1.71, 0.418)
    for (let i = 0; i < 7; i++) s.box(NAVY, k * (3.78 + i * 0.339), 1.951, 0, 0.057, 0.94, 0.091)
    s.box(NAVY, k * 4.84, 2.257, 0, 2.19, 0.049, 0.077)
  }
  for (let i = -9; i <= 9; i++) s.box(0x4b5860, i * 0.334, 0.92, 0.033, 0.052, 1.71, 0.071)
  for (const y of [0.25, 1.58]) s.box(0x5b6977, 0, y, 0.062, 6.31, 0.083, 0.094)
  s.box(paint, 0, 3.496, 0, 9.34, 1.056, 1.09)
  s.box(0xf1e6ce, 0, 4.084, 0, 9.56, 0.156, 1.29)
  s.add(decal(lettering(name, '#fff', medical ? '#167075' : '#913a2e', 576, 73), 0, 3.514, 0.553, 8.69, 0.873))
  if (medical) {
    for (const k of [-1, 1])
      s.box(0x178672, 0, roof + 1.21, -1.719, k > 0 ? 2.18 : 0.771, k > 0 ? 0.76 : 2.18, 0.21)
  } else {
    s.cyl(0xd3d5d3, -4.5, 5.28, -0.89, 0.058, 10.56)
    s.box(0xd84634, -3.451, 9.674, -0.848, 2.1, 1.29, 0.051)
    s.add(decal(lettering('慢行  学生通道', '#26364a', '#ffd354', 282, 66), 4.79, 1.056, 0.223, 2.08, 0.512))
  }
}

function templeGate(s: Shapes, name: string) {
  s.box(0xe9ac41, 0, 1.787, -1.24, 12, 3.57, 2.47)
  for (let i = -1; i <= 1; i++) {
    const x = i * 3.68
    s.box(0x67271d, x, 1.64, 0.038, 2.846, 3.28, 0.16)
    for (const k of [-1, 1]) {
      s.box(0x9e3727, x + k * 0.668, 1.55, 0.152, 1.278, 2.995, 0.161)
      s.cyl(0xe3ad4e, x + k * 0.186, 1.48, 0.251, 0.093, 0.11, 8, 1, PI / 2)
      s.cyl(0x9e3828, x + k * 1.494, 1.94, 0.348, 0.168, 3.82, 10)
      s.cyl(0xd9bb8d, x + k * 1.494, 0.315, 0.348, 0.282, 0.55)
    }
  }
  for (let j = 0; j < 2; j++) {
    const w = j ? 7.84 : 12.18,
      y = 3.62 + j * 1.72
    s.box(0x883b22, 0, y, -1.23, w, 0.399, 3.29)
    for (const k of [-1, 1]) {
      s.box(0x35444b, 0, y + 0.71, -1.25 + k * 1.21, w + 0.31, 0.235, 2.71, k * 0.373)
      for (const end of [-1, 1])
        s.box(
          0x46565e,
          k * (w / 2 - 0.166),
          y + 0.446,
          -1.24 + end * 2.24,
          1.76,
          0.247,
          0.72,
          end * 0.28,
          0,
          k * 0.411
        )
    }
    s.box(0xd6a149, 0, y + 1.28, -1.25, w - 0.16, 0.19, 0.28)
    if (!j) s.box(0xeaab41, 0, y + 1.24, -1.27, 7.22, 1.17, 2.746)
  }
  s.add(decal(lettering(name, '#ffd673', '#452a25', 284, 91), 0, 3.67, 1.283, 2.28, 0.666))
}

/** All bus, post and service objects are in the same metre units as the bike. */
export function facility(s: Shapes, lot: Lot, busStop: (s: Shapes, name: string) => void) {
  const name = lot.caption!
  switch (lot.facility) {
    case 'bus':
      s.at(0, 0.13, 0, 0, () => busStop(s, name.replace(/公交站$/, '')))
      return
    case 'post':
      s.cyl(0x176046, 0, 0.255, 1.48, 0.325, 0.256, 16)
      s.cyl(0x078254, 0, 0.81, 1.48, 0.258, 1.076, 16)
      s.cyl(0x0b634a, 0, 1.365, 1.48, 0.316, 0.15, 16, 0.59)
      s.box(0x0c302a, 0, 1.185, 1.724, 0.378, 0.076, 0.044)
      s.add(decal(lettering('邮 政', '#ffdf76', '#08744c', 146, 58), 0, 0.951, 1.749, 0.363, 0.144))
      return
    case 'drum':
      s.cyl(0x34789d, 0, 0.59, 1.48, 0.3, 0.9, 14)
      for (const y of [0.18, 0.46, 0.785, 1.012]) s.cyl(0x284859, 0, y, 1.48, 0.316, 0.04, 14)
      return
    case 'direction':
      s.cyl(0x62605a, 0, 1.33, 1.48, 0.068, 2.66)
      s.box(0x70472d, 0, 2.479, 1.48, 3.11, 0.678, 0.148)
      s.add(decal(lettering(name, '#ffeec1', '#70472d'), 0, 2.48, 1.561, 2.87, 0.56))
      return
    case 'fuel':
      s.box(0xe8e5d9, 0, 4.79, -2.25, 12.14, 0.543, 7.49)
      s.box(0xba4734, 0, 5.17, -2.25, 12.17, 0.216, 7.55)
      s.add(decal(lettering(name, '#bd3925', 'white'), 0, 4.78, 1.506, 4.6, 0.496))
      for (const k of [-1, 1]) {
        s.box(0xbfc8cc, k * 3.14, 2.26, -2.25, 0.662, 4.52, 0.755)
        s.box(0xf9f4df, k * 3.14, 0.911, -1.899, 0.942, 1.77, 0.616)
        s.box(NAVY, k * 3.14, 1.34, -1.573, 0.718, 0.431, 0.061)
        s.box(0xd64328, k * 3.14, 0.617, -1.568, 0.94, 0.546, 0.059)
      }
      return
    case 'school':
    case 'hospital':
      publicBuilding(s, name, lot.facility === 'hospital')
      return
    case 'temple':
      templeGate(s, name)
  }
}

export function longhuaPagoda(s: Shapes) {
  s.cyl(0xaa9381, 0, 0.69, 0, 10.02, 1.38, 8, 0.966)
  for (let i = 0; i < 7; i++) {
    const y = 1.36 + i * 4.67,
      r = 6.89 - i * 0.493
    s.cyl(0xefc996, 0, y + 1.89, 0, r, 3.8, 8, 0.973)
    for (let j = 0; j < 8; j++)
      s.at(0, y, 0, (j * PI) / 4 + PI / 8, () => {
        s.box(0x642a22, 0, 1.703, r * 0.932, r * 0.32, 2.649, 0.224)
        for (const k of [-1, 1]) s.cyl(0xa23f2e, k * r * 0.28, 1.87, r * 0.904, 0.166, 3.73)
        s.box(0x9a4132, 0, 3.15, r * 0.94, r * 0.74, 0.25, 0.451)
        s.box(0x383e4b, 0, 3.746, r + 0.68, r * 0.92, 0.324, 2.82, 0.379)
      })
    s.cyl(0x873e25, 0, y + 0.174, 0, r + 1.09, 0.29, 8)
    s.cyl(0x434850, 0, y + 3.945, 0, r + 2.48, 1.413, 8, 0.593)
  }
  s.cyl(0xb89251, 0, 36.979, 0, 0.61, 6.357, 10, 0.12)
  for (let i = 0; i < 7; i++) s.cyl(0xe2b968, 0, 34.71 + i * 0.571, 0, 1.171 - i * 0.114, 0.184, 12)
}
