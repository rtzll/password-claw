// The two moments worth a fuss. After Continue the won letters take a bow on top of the board and jump back into the machine.
// After the second round the sign turns over and a golden ticket feeds out. Everything runs on the machine's own clock.
import type * as THREE from 'three'
import type { createSound } from './sound.ts'
import type { createTicket, Facts } from './ticket.ts'
import type { Toy } from './sim.ts'

const clamp = (x: number) => Math.max(0, Math.min(1, x)),
  mix = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (x: number) => {
  x = clamp(x)
  return x * x * (3 - 2 * x)
}

/** A letter lifted off the page, where it lay, so it can cross to the machine. */
export interface Actor {
  toy: Toy
  el: HTMLElement
  x: number
  y: number
  size: number
  lean: number
}
export interface Stage {
  rail: number
  zoom: number
  turn: boolean
}
export interface Landing {
  x: number
  y: number
  size: number
  drop: (vy?: number, vx?: number) => void
}
type Performer = Actor & {
  up: number
  hop: number
  go: number
  fly: number
  to: Landing
  knocked: boolean
  spin: number
  foot: number
  gone?: boolean
}
type Prize = {
  from: number
  end: () => void
  step: number
  swapped: boolean
  torn?: boolean
  done?: boolean
  settled?: number
}
interface Attribute {
  count: number
  getX(i: number): number
  setXYZ(i: number, x: number, y: number, z: number): void
  needsUpdate: boolean
}
// Only what the show touches, so the tests can stand in for the machine.
interface Props<T> {
  lamps: { geometry: { attributes: Record<string, unknown> } }
  sign: { uniforms: Record<string, { value: unknown }> }
  words: T
  winner: T
  key: { intensity: number }
  gain: { value: THREE.Vector2 }
  ticket: {
    mesh: { visible: boolean }
    print: ReturnType<typeof createTicket>['print']
    place: ReturnType<typeof createTicket>['place']
  }
  sound: Pick<ReturnType<typeof createSound>, 'win' | 'knock' | 'feed' | 'tear'>
  landing: (t: Toy) => Landing
  still: boolean
}

export function createShow<T>({
  lamps,
  sign,
  words: _words,
  winner,
  key,
  gain,
  ticket,
  sound,
  landing,
  still,
}: Props<T>) {
  // ---- Bulbs: one mesh, coloured per bulb so they can run in turn.
  const colours = lamps.geometry.attributes.color as Attribute,
    at = lamps.geometry.attributes.position as Attribute,
    bulb: number[] = []
  for (let i = 0; i < at.count; i++) bulb.push(Math.max(0, Math.min(5, Math.round((at.getX(i) + 3.25) / 1.3))))
  const power = key.intensity,
    base = gain.value.clone(),
    lit = Array<number>(6).fill(1)
  let clock = 0,
    chase: { from: number; for: number } | null = null
  function lights(dt: number) {
    let settled = true
    const t = chase ? clock - chase.from : 0,
      k = chase ? smooth(t / 0.15) * (1 - smooth((t - chase.for) / 0.5)) : 0
    for (let i = 0; i < 6; i++) {
      // A gap runs along the row, about two steps wide.
      const p = (((i - t * 9) % 6) + 6) % 6,
        want = mix(1, p < 2 ? 0.16 : 1.35, k)
      lit[i] += (want - lit[i]) * (1 - Math.exp(-dt * 26))
      if (Math.abs(lit[i] - 1) > 0.002) settled = false
    }
    if (settled && !chase) return
    if (chase && t > chase.for + 0.7) chase = null
    if (!chase && settled) lit.fill(1)
    for (let i = 0; i < at.count; i++) colours.setXYZ(i, lit[bulb[i]], lit[bulb[i]], lit[bulb[i]])
    colours.needsUpdate = true
    // The room follows the bulbs a little. Kept gentle: only the small bulbs really flash.
    const all = lit.reduce((a, b) => a + b) / 6,
      warm = mix(1, all, 0.35) + 0.1 * k
    key.intensity = power * warm
    gain.value.copy(base).multiplyScalar(warm)
  }
  const run = (seconds: number) => {
    if (!still) chase = { from: clock, for: seconds }
  }

  // ---- The parade: photographs of the letters cross from the page to the machine and turn back into the real ones.
  let parade: { cast: Performer[]; zoom: number; from: number; end: () => void; over: number } | null = null
  let queue: { toys: Toy[]; from: number; sent: number; end: () => void; over: number } | null = null
  function bow(cast: Actor[], { rail, zoom, turn }: Stage, end: () => void) {
    run(still ? 0 : 2.5)
    sound.win()
    if (still) {
      // No parade: the letters just turn up in the machine, one after another.
      for (const c of cast) c.el.remove()
      queue = { toys: cast.map((c) => c.toy), from: clock, sent: 0, end, over: Math.max(1.8, cast.length * 0.17 + 0.6) }
      return
    }
    const n = cast.length,
      gap = (i: number) => 0.075 * i - 0.0035 * i * i
    const troupe = cast.map((c, i): Performer => {
      // The one nearest the machine leaves first.
      const k = turn ? n - 1 - i : i
      return Object.assign(c, {
        up: 0.42 + gap(k) * 0.9,
        hop: 0.4 + (k % 3) * 0.02,
        go: 1.72 + gap(k) * 1.75,
        fly: 0.62,
        to: landing(c.toy),
        knocked: false,
        spin: (turn ? 1 : i % 2 ? 1 : -1) * Math.PI * 2,
        foot: rail - c.size * 0.44,
      })
    })
    parade = { cast: troupe, zoom, from: clock, end, over: Math.max(...troupe.map((c) => c.go + c.fly)) + 0.75 }
  }
  function walk(p_: NonNullable<typeof parade>) {
    const { cast, zoom, from } = p_,
      t = clock - from
    for (const c of cast) {
      if (c.gone) continue
      let { x, y } = c,
        sx = 1,
        sy = 1,
        turn = c.lean,
        size = 1
      if (t < c.up) {
        // Crouch before the hop.
        const q = smooth((t - c.up + 0.13) / 0.13)
        sy = 1 - 0.18 * q
        sx = 1 + 0.12 * q
      } else if (t < c.up + c.hop) {
        const p = (t - c.up) / c.hop
        y = mix(c.y, c.foot, p) - 4 * 34 * zoom * p * (1 - p)
        turn = mix(c.lean, 0, p)
        sy = 1.08
        sx = 0.95
      } else if (t < c.go) {
        if (!c.knocked) {
          c.knocked = true
          sound.knock(520)
        }
        y = c.foot
        turn = 0
        const land = t - c.up - c.hop,
          squash = Math.exp(-land * 11) * Math.cos(land * 24) * 0.24
        // The bow, all together, then a crouch before the jump.
        const b = smooth((t - 1.16) / 0.16) * (1 - smooth((t - 1.42) / 0.18)),
          q = smooth((t - c.go + 0.12) / 0.12)
        sy = 1 - squash - 0.34 * b - 0.24 * q
        sx = 1 + squash * 0.6 + 0.1 * b + 0.13 * q
      } else {
        const p = clamp((t - c.go) / c.fly),
          rise = Math.max(70 * zoom, (c.foot - c.to.y) * 0.18)
        x = mix(c.x, c.to.x, p)
        y = mix(c.foot, c.to.y, p) - 4 * rise * p * (1 - p)
        size = mix(1, c.to.size / c.size, p)
        turn = c.spin * smooth(p * 0.9 + 0.1 * p)
        sy = 1 + 0.12 * (1 - p)
        sx = 1 - 0.08 * (1 - p)
        if (p === 1) {
          c.gone = true
          c.el.remove()
          c.to.drop((c.to.y - c.foot + 4 * rise) / c.fly, (c.to.x - c.x) / c.fly)
          continue
        }
      }
      // Feet stay put when a letter squashes.
      const s = c.size * size
      c.el.style.transform = `translate(${x - c.size / 2}px, ${y - c.size / 2 + (1 - sy) * s * 0.44}px) rotate(${turn}rad) scale(${size * sx}, ${size * sy})`
    }
    if (t > p_.over) {
      const { end } = p_
      parade = null
      end()
    }
  }

  function refill(q: NonNullable<typeof queue>) {
    const t = clock - q.from
    while (q.sent < q.toys.length && t >= q.sent * 0.17) landing(q.toys[q.sent++]).drop()
    if (t > q.over) {
      queue = null
      q.end()
    }
  }

  // ---- The sign goes dark, turns over and starts again.
  let prize: Prize | null = null
  const OUT = 0.55,
    PRINT = 1.25,
    TEAR = 0.85,
    STEPS = 9
  function win(facts: Facts, end: () => void) {
    ticket.print(facts)
    run(OUT + PRINT + TEAR + 0.4)
    sound.win(true)
    prize = { from: clock, end, step: -1, swapped: false }
    if (still) {
      sign.uniforms.uWords.value = winner
      ticket.place(1, 1, clock)
      ticket.mesh.visible = true
      prize.done = true
      end()
    }
  }
  function reward(prize: Prize) {
    const t = clock - prize.from
    if (prize.done) {
      ticket.place(1, 1, still ? 0 : clock - (prize.settled ?? clock))
      return
    }
    if (t > 0.16 && !prize.swapped) {
      prize.swapped = true
      sign.uniforms.uWords.value = winner
    }
    sign.uniforms.uOn.value =
      t < 0.16
        ? mix(1, 0.05, smooth(t / 0.12))
        : mix(0.05, 1, smooth((t - 0.24) / 0.1)) * (t > 0.24 ? 1 + 0.35 * Math.exp(-(t - 0.24) * 3) : 1)
    if (t < OUT) return
    ticket.mesh.visible = true
    // Fed out in jerks, like the real thing.
    const p = clamp((t - OUT) / PRINT) * STEPS,
      whole = Math.min(STEPS, Math.floor(p)),
      out = Math.min(1, (whole + smooth((p - whole) * 1.7)) / STEPS)
    if (whole !== prize.step && whole < STEPS) {
      prize.step = whole
      sound.feed()
    }
    const f = (t - OUT - PRINT - 0.12) / TEAR
    if (f > 0 && !prize.torn) {
      prize.torn = true
      sound.tear()
    }
    ticket.place(out, clamp(f), 0)
    if (f >= 1) {
      prize.done = true
      prize.settled = clock
      prize.end()
    }
  }
  return {
    bow,
    win,
    get busy() {
      return !!parade || !!queue || !!(prize && !prize.done)
    },
    step(dt: number) {
      clock += dt
      lights(dt)
      if (parade) walk(parade)
      if (queue) refill(queue)
      if (prize) reward(prize)
    },
  }
}
