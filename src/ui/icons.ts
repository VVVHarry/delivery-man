const paths = {
  play: '<path fill="currentColor" stroke-width="1.4" d="M5.4 3.5c0-.95.9-1.43 1.75-.96l14 8.42c.85.49.85 1.58 0 2.08l-14 8.42c-.85.47-1.75 0-1.75-.96Z"/>',
  pause: '<path stroke-width="4.4" d="M7 4v16M17 4v16"/>',
  pad: '<path d="M8 5h8c3.7 0 4.7 3.4 5.6 8.7.59 3.4-.16 5.5-2.12 5.5-1.6 0-3.2-2.08-4.63-3.2h-5.7c-1.43 1.12-3.03 3.2-4.63 3.2-1.96 0-2.71-2.1-2.12-5.5C3.3 8.4 4.3 5 8 5Zm-.35 3.72v4.21M5.57 10.8h4.16m5.44.91h.01m2.56-2.54h.02"/>',
  gear: '<path d="m10 2-.58 2.31-2.1 1.22-2.36-.63-2.1 3.65 1.7 1.72v3.01l-1.7 1.9 2.1 3.64 2.36-.63 2.1 1.22L10 22h4l.58-2.59 2.1-1.22 2.36.63 2.1-3.64-1.7-1.9v-3.01l1.7-1.72-2.1-3.65-2.36.63-2.1-1.22L14 2z"/><circle cx="12" cy="12" r="3.65"/>',
  sound: '<path d="M3 9h4l5-4v14l-5-4H3ZM16 8.2a6 6 0 0 1 0 7.6M19 5a10 10 0 0 1 0 14"/>',
  mute: '<path d="M3 9h4l5-4v14l-5-4H3Zm13.2.2 5.6 5.6m0-5.6-5.6 5.6"/>',
  expand: '<path d="M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6"/>',
  shrink: '<path d="M3 9h6V3m6 0v6h6m-18 6h6v6m6 0v-6h6"/>',
  info: '<circle cx="12" cy="12" r="9.3"/><path d="M12 16v-4.5m0-3.5v-.1"/>',
  close: '<path d="m5 5 14 14M19 5 5 19"/>',
  back: '<path d="M20 12H4m7-7-7 7 7 7"/>',
  arrow: '<path d="M4 12h16m-7-7 7 7-7 7"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  left: '<path d="m15 5-7 7 7 7"/>',
  up: '<path d="m5 15 7-7 7 7"/>',
  down: '<path d="m5 9 7 7 7-7"/>',
  sun: '<circle cx="12" cy="12" r="4.5" fill="currentColor" stroke="none"/><path d="M3 12H1.7M22.3 12H21M12 3V1.7M12 22.3V21M5.8 5.8l-1-1m14.4 14.4-1-1M5.8 18.2l-1 1M19.2 4.8l-1 1"/>',
  moon: '<path d="M20.6 15A9 9 0 0 1 9 3.4 9 9 0 1 0 20.6 15Z"/>',
  rain: '<path d="M19 14.5a4.3 4.3 0 0 0-1-8.44A7.1 7.1 0 0 0 4.44 8 3.5 3.5 0 0 0 5 14.63M8 15l-2 5m7-5-2 5m7-5-2 5"/>',
  route:
    '<circle cx="5" cy="6" r="2.5"/><circle cx="19" cy="18" r="2.5"/><path d="M8 6h9a3 3 0 1 1 0 6H7a3 3 0 1 0 0 6h9"/>',
  map: '<path d="m2.6 5 6.2-2.1L15 5l6.4-2v16L15 21l-6.2-2.1L2.6 21ZM9 3v16m6-14v16"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  order: '<path d="M8 4H5v17h14V4h-3M9 3h6v3H9Zm0 8h6m-6 5h5"/>',
  cash: '<path d="M21 8H5a2 2 0 1 1 0-4h13v4M3 6v12a2 2 0 0 0 2 2h16V8m0 5h-6v3h6"/>',
  bag: '<path d="M5 8h14l1.6 13H3.4L5 8ZM9 10V6a3 3 0 0 1 6 0v4"/>',
  pin: '<path d="M19.8 10c0 5-7.8 12-7.8 12S4.2 15 4.2 10a7.8 7.8 0 0 1 15.6 0Z"/><circle cx="12" cy="10" r="2.45"/>',
  flag: '<path d="M5 21V4c4-3.8 8 3.8 15 0v10c-7 3.8-11-3.8-15 0"/>',
  cup: '<path d="M3 8h14v7c0 8-14 8-14 0Zm14 1h2a3 3 0 0 1 0 6h-2M6 2v2m5-2v2"/>',
  home: '<path d="m2 11 10-9 10 9m-17-1v11h5v-7h4v7h5V10"/>',
  contact:
    '<path d="M21 17c0 3-1 4-4 4C10 20 4 14 3 7c0-3 1-4 4-4l2.5 4.5-1.25 2.75a15 15 0 0 0 5.5 5.5l2.75-1.25Z"/>',
  alert: '<path d="M12 3 1.8 21h20.4ZM12 9v5m0 3v.05"/>',
  spill:
    '<path fill="currentColor" stroke="none" d="M10.3 1.2C8 5.5 3 10.1 3 14.4a7.3 7.3 0 0 0 14.6 0c0-4.3-5-8.9-7.3-13.2Z"/><path d="M19.5 3v5m0 3v.1" stroke-width="3"/><path stroke="#591227" d="M10.3 10v4m0 3.2v.1"/>',
  wait: '<path d="m3 5 8.5 7L3 19Zm10 0 8.5 7-8.5 7Z"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  helmet: '<path d="M21 12a9 9 0 0 0-18 0v7h14l1-3h-6l-3-4ZM7 16v2"/>',
  steering:
    '<circle cx="12" cy="12" r="9.3"/><circle cx="12" cy="12" r="2.3"/><path d="M3 10 10 12m4 0 7-2m-9 4v7"/>',
  plus: '<path d="M12 4v16M4 12h16"/>',
  minus: '<path d="M4 12h16"/>',
}

export type Icon = keyof typeof paths
export const icon = (name: Icon) =>
  `<svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`

export function riderFace(level: number) {
  const face = [
    'M13 29q3-6 6 0m10 0q3-6 6 0M18 35q6 6 12 0',
    'M16 27v3m16-3v3M19 37l10-2',
    'M12 26l6-2m12 0 6 2M16 29v2m16-2v2M18 38q6-5 12 0',
    'M13 25l6 4-6 2m22-6-6 4 6 2M18 39q6-9 12 0',
  ][level]
  return `<svg aria-hidden="true" viewBox="0 0 48 48" fill="currentColor">
    <path d="M3 22C3-5 45-5 45 22v9h-3C39 51 9 51 6 31H3Z"/>
    <path fill="var(--ink)" d="M2 18h44v4H2zM22 4h8l-5 5h5l-10 8 3-6h-5Z"/>
    <path d="M2 17h44l2 3H0Z"/>
    <path d="${face}" fill="none" stroke="var(--ink)" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.8"/>
    ${level < 2 ? '' : '<path fill="#9feaff" stroke="var(--ink)" stroke-width="1.6" d="M41 23q-9 11 0 11t0-11Z"/>'}
  </svg>`
}

export function setIcon(el: HTMLElement, name: Icon, label?: string) {
  el.innerHTML = icon(name)
  if (label) {
    el.setAttribute('aria-label', label)
    el.title = label
  }
}

export function initIcons() {
  document.querySelectorAll<HTMLElement>('[data-icon]').forEach((el) => setIcon(el, el.dataset.icon as Icon))
}
