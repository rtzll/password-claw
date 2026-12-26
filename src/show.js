// The two moments worth a fuss. After Continue the won letters take a bow on top of the board and jump back into the machine.
// After the second round the sign turns over and a golden ticket feeds out. Everything runs on the machine's own clock.
import * as THREE from 'three'

const clamp = (x) => Math.max(0, Math.min(1, x)), mix = (a, b, t) => a + (b - a) * t
const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x) }

export function createShow({ lamps, sign, words, winner, key, gain, ticket, sound, landing, still }) {
  // ---- Bulbs: one mesh, coloured per bulb so they can run in turn.
  const colours = lamps.geometry.attributes.color, at = lamps.geometry.attributes.position, bulb = []
  for (let i = 0; i < at.count; i++) bulb.push(Math.max(0, Math.min(5, Math.round((at.getX(i) + 3.25) / 1.3))))
  const power = key.intensity, base = gain.value.clone(), lit = Array(6).fill(1)
  let clock = 0, chase = null
  function lights(dt) {
    let settled = true
    const t = chase ? clock - chase.from : 0, k = chase ? smooth(t / 0.15) * (1 - smooth((t - chase.for) / 0.5)) : 0
    for (let i = 0; i < 6; i++) {
      // A gap runs along the row, about two steps wide.
      const p = (((i - t * 9) % 6) + 6) % 6, want = mix(1, p < 2 ? 0.16 : 1.35, k)
      lit[i] += (want - lit[i]) * (1 - Math.exp(-dt * 26))
      if (Math.abs(lit[i] - 1) > 0.002) settled = false
    }
    if (settled && !chase) return
    if (chase && t > chase.for + 0.7) chase = null
    if (!chase && settled) lit.fill(1)
    for (let i = 0; i < at.count; i++) colours.setXYZ(i, lit[bulb[i]], lit[bulb[i]], lit[bulb[i]])
    colours.needsUpdate = true
    // The room follows the bulbs a little. Kept gentle: only the small bulbs really flash.
    const all = lit.reduce((a, b) => a + b) / 6, warm = mix(1, all, 0.35) + 0.1 * k
    key.intensity = power * warm
    gain.value.copy(base).multiplyScalar(warm)
  }
  const run = (seconds) => { if (!still) chase = { from: clock, for: seconds } }

  // ---- The parade: photographs of the letters cross from the page to the machine and turn back into the real ones.
  let parade = null, queue = null
  function bow(cast, { rail, zoom, turn }, end) {
    run(still ? 0 : 2.5)
    sound.win()
    if (still) {
      // No parade: the letters just turn up in the machine, one after another.
      for (const c of cast) c.el.remove()
      queue = { toys: cast.map((c) => c.toy), from: clock, sent: 0, end, over: Math.max(1.8, cast.length * 0.17 + 0.6) }
      return
    }
    const n = cast.length, gap = (i) => 0.075 * i - 0.0035 * i * i
    cast.forEach((c, i) => {
      // The one nearest the machine leaves first.
      const k = turn ? n - 1 - i : i
      Object.assign(c, {
        up: 0.42 + gap(k) * 0.9, hop: 0.40 + (k % 3) * 0.02, go: 1.72 + gap(k) * 1.75, fly: 0.62,
        to: landing(c.toy), knocked: false, spin: (turn ? 1 : i % 2 ? 1 : -1) * Math.PI * 2, foot: rail - c.size * 0.44,
      })
    })
    parade = { cast, zoom, from: clock, end, over: Math.max(...cast.map((c) => c.go + c.fly)) + 0.75 }
  }
  function walk() {
    const { cast, zoom, from } = parade, t = clock - from
    for (const c of cast) {
      if (c.gone) continue
      let { x, y } = c, sx = 1, sy = 1, turn = c.lean, size = 1
      if (t < c.up) {
        // Crouch before the hop.
        const q = smooth((t - c.up + 0.13) / 0.13)
        sy = 1 - 0.18 * q; sx = 1 + 0.12 * q
      } else if (t < c.up + c.hop) {
        const p = (t - c.up) / c.hop
        y = mix(c.y, c.foot, p) - 4 * 34 * zoom * p * (1 - p)
        turn = mix(c.lean, 0, p)
        sy = 1.08; sx = 0.95
      } else if (t < c.go) {
        if (!c.knocked) { c.knocked = true; sound.knock(520) }
        y = c.foot
        turn = 0
        const land = t - c.up - c.hop, squash = Math.exp(-land * 11) * Math.cos(land * 24) * 0.24
        // The bow, all together, then a crouch before the jump.
        const b = smooth((t - 1.16) / 0.16) * (1 - smooth((t - 1.42) / 0.18)), q = smooth((t - c.go + 0.12) / 0.12)
        sy = 1 - squash - 0.34 * b - 0.24 * q; sx = 1 + squash * 0.6 + 0.10 * b + 0.13 * q
      } else {
        const p = clamp((t - c.go) / c.fly), rise = Math.max(70 * zoom, (c.foot - c.to.y) * 0.18)
        x = mix(c.x, c.to.x, p)
        y = mix(c.foot, c.to.y, p) - 4 * rise * p * (1 - p)
        size = mix(1, c.to.size / c.size, p)
        turn = c.spin * smooth(p * 0.9 + 0.1 * p)
        sy = 1 + 0.12 * (1 - p); sx = 1 - 0.08 * (1 - p)
        if (p === 1) {
          c.gone = true
          c.el.remove()
          c.to.drop(((c.to.y - c.foot) + 4 * rise) / c.fly, (c.to.x - c.x) / c.fly)
          continue
        }
      }
      // Feet stay put when a letter squashes.
      const s = c.size * size
      c.el.style.transform = `translate(${x - c.size / 2}px, ${y - c.size / 2 + (1 - sy) * s * 0.44}px) rotate(${turn}rad) scale(${size * sx}, ${size * sy})`
    }
    if (t > parade.over) { const { end } = parade; parade = null; end() }
  }

  function refill() {
    const t = clock - queue.from
    while (queue.sent < queue.toys.length && t >= queue.sent * 0.17) landing(queue.toys[queue.sent++]).drop()
    if (t > queue.over) { const { end } = queue; queue = null; end() }
  }

  // ---- The sign goes dark, turns over and starts again.
  let prize = null
  const OUT = 0.55, PRINT = 1.25, TEAR = 0.85, STEPS = 9
  function win(facts, end) {
    ticket.print(facts)
    run(OUT + PRINT + TEAR + 0.4)
    sound.win(true)
    prize = { from: clock, end, step: -1, swapped: false }
    if (still) { sign.uniforms.uWords.value = winner; ticket.place(1, 1, clock); ticket.mesh.visible = true; prize.done = true; end() }
  }
  function reward(dt) {
    const t = clock - prize.from
    if (prize.done) { ticket.place(1, 1, still ? 0 : clock - prize.settled); return }
    if (t > 0.16 && !prize.swapped) { prize.swapped = true; sign.uniforms.uWords.value = winner }
    sign.uniforms.uOn.value = t < 0.16 ? mix(1, 0.05, smooth(t / 0.12)) : mix(0.05, 1, smooth((t - 0.24) / 0.1)) * (t > 0.24 ? 1 + 0.35 * Math.exp(-(t - 0.24) * 3) : 1)
    if (t < OUT) return
    ticket.mesh.visible = true
    // Fed out in jerks, like the real thing.
    const p = clamp((t - OUT) / PRINT) * STEPS, whole = Math.min(STEPS, Math.floor(p)), out = Math.min(1, (whole + smooth((p - whole) * 1.7)) / STEPS)
    if (whole !== prize.step && whole < STEPS) { prize.step = whole; sound.feed() }
    const f = (t - OUT - PRINT - 0.12) / TEAR
    if (f > 0 && !prize.torn) { prize.torn = true; sound.tear() }
    ticket.place(out, clamp(f), 0)
    if (f >= 1) { prize.done = true; prize.settled = clock; prize.end() }
  }
  return {
    bow, win,
    get busy() { return !!parade || !!queue || !!(prize && !prize.done) },
    step(dt) { clock += dt; lights(dt); if (parade) walk(); if (queue) refill(); if (prize) reward(dt) },
  }
}
