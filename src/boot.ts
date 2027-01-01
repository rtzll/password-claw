// The first thing to run: hang the board, show a still of the machine with its lamps off, then fetch the real one.
import { boardLayout, framing } from './framing.ts'
import still from './still.json'
import black from '@fontsource/archivo-black/files/archivo-black-latin-400-normal.woff2?url'

const form = document.getElementById('form') as HTMLFormElement,
  wait = document.getElementById('wait') as HTMLElement,
  root = document.documentElement
// Every listener outside the form hangs on this, so a teardown can drop them all at once.
export const life = new AbortController()
// The sign and the plate are drawn with this, so they have to wait for it.
const face = new FontFace('Archivo Black', `url(${black})`)
document.fonts.add(face)
export const lettering = face.load()
export function layout() {
  const b = boardLayout(innerWidth, innerHeight)
  root.dataset.board = b.name
  root.style.setProperty('--zoom', String(b.zoom))
  const f = framing(innerWidth, innerHeight, form.getBoundingClientRect())
  // The still was taken from another distance, so line them up at the machine's front face rather than its middle.
  const front = (s: number, h: number) => {
    const d = h / (2 * f.t * s),
      size = h / (2 * f.t * (d - 3.7))
    return { size, drop: (3.7 * 5.1 * size) / d }
  }
  const now = front(f.scale, innerHeight),
    then = front(still.scale, 1000),
    k = now.size / then.size
  wait.style.transform = `translate(${f.cx * innerWidth - still.x * k}px, ${f.cy * innerHeight + now.drop - (still.y + then.drop + (still.aim - f.aim) * then.size) * k}px) scale(${k})`
  return f
}
const bulbs = still.bulbs.map(([x, y]) => {
  const i = document.createElement('i')
  i.style.left = x + 'px'
  i.style.top = y + 'px'
  wait.append(i)
  return i
})
// Bulbs come on as the machine really loads. The last one waits for the first finished picture.
let lit = 0
export function progress(p: number) {
  const n = Math.min(bulbs.length, Math.floor(p * bulbs.length + 1e-6))
  while (lit < n) bulbs[lit++].className = 'on'
}
layout()
performance.mark('board and still')
addEventListener('resize', layout, { signal: life.signal })
wait.hidden = false
import('./main.ts').catch((e: unknown) => {
  console.error(e)
  document.getElementById('hint')!.textContent = document.createElement('canvas').getContext('webgl2')
    ? 'Out of order. Reload to try again.'
    : 'The machine needs WebGL 2, which this browser has turned off.'
})
