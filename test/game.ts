// The real form, celebrations and claw, wired together as src/main.ts does it. Only drawing, sound and page layout are stood in for.
import { readFileSync } from 'node:fs'
import R from '@dimforge/rapier3d-compat'
import { GlobalWindow } from 'happy-dom'
import * as THREE from 'three'
import { createForm } from '../src/form.ts'
import { createShow, type Actor, type Stage } from '../src/show.ts'
import { CHUTE, CLAW, createSim, STEP, type Pile, type Sim, type Throw, type Toy } from '../src/sim.ts'

const quiet = console.warn
console.warn = () => {}
await R.init()
console.warn = quiet
const page =
  readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(/<main>[\s\S]*<\/main>/)![0] +
  '<div id="stage"></div>'

// One page for all runs, emptied each time. It stands in for the browser's layout and animation too.
const window = new GlobalWindow({ url: 'http://localhost/' }),
  { HTMLElement } = window
// happy-dom's types are its own, not the DOM library's.
Object.assign(globalThis, { document: window.document })
Object.defineProperties(HTMLElement.prototype, {
  getBoundingClientRect: { configurable: true, value: () => ({ left: 0, top: 0, width: 400, height: 500 }) },
  offsetWidth: { configurable: true, get: () => 400 },
  animate: {
    configurable: true,
    value: () => ({
      cancel() {},
      set onfinish(f: () => void) {
        f()
      },
    }),
  },
})

// Some letters are won already, so the interesting part is near. The rest lie flat, clear of the chute.
const REST = 'FG2A'
const flat = { x: -Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 }
const spots = (start: string): Pile =>
  Array.from(start + REST, (ch, i) => [
    ch,
    -0.2 + (i % 3) * 1.6,
    0.4 + Math.floor(i / 12),
    -2 + Math.floor((i % 12) / 3) * 1.3,
    flat.x,
    flat.y,
    flat.z,
    flat.w,
  ])
const piles: Record<string, Pile> = {}
const settled = (start: string) =>
  (piles[start] ??= (() => {
    const s = createSim(R, { seed: 1, pile: spots(start) })
    for (let i = 0; i < 2 / STEP; i++) s.step()
    return s.save()
  })())

export interface Clock {
  advanceMs(ms: number): unknown
}

export class Game {
  first: string | null = null
  problems: [name: string, why: string][] = []
  busy = 0
  window = window
  clock: Clock
  sim: Sim
  show: ReturnType<typeof createShow<number>>
  form: ReturnType<typeof createForm>
  home: Map<Toy, number> // when each letter was last sent back to the pile
  cargo: Toy | null = null // what the claw is bringing
  constructor(clock: Clock, { start = 'AB1C!DE', still = false } = {}) {
    this.clock = clock
    document.body.innerHTML = page
    const sim = (this.sim = createSim(R, { seed: 2, pile: settled(start) }))
    const nothing = () => {}
    this.show = createShow<number>({
      lamps: { geometry: { attributes: { color: {}, position: { count: 0 } } } },
      key: { intensity: 1 },
      gain: { value: new THREE.Vector2(1, 1) },
      sign: { uniforms: { uWords: { value: 0 }, uOn: { value: 1 } } },
      words: 0,
      winner: 1,
      ticket: { mesh: { visible: false }, print: nothing, place: nothing },
      sound: { win: nothing, knock: nothing, feed: nothing, tear: nothing },
      still,
      landing: (t: Toy) => {
        const at = sim.clear()
        return { x: 600, y: 300, size: 60, drop: () => this.goHome(t, { at, vx: 2, vy: -8 }) }
      },
    })
    this.form = createForm({
      giveBack: (t: Toy) => this.goHome(t),
      bow: (cast: Actor[], stage: Stage, end: () => void) => this.show.bow(cast, stage, end),
      win: (end: () => void) => this.show.win({ tries: 1, number: '0' }, end),
      save: nothing,
      focus: nothing,
      picture: () => document.createElement('canvas'),
      still,
    })
    this.home = new Map()
    this.hand(start)
  }
  // Letters straight into the password, skipping the claw.
  hand(word: string) {
    for (const ch of word) {
      const t = this.sim.toys.find((t) => t.ch === ch && t.state === 'pile')
      if (!t) {
        this.problems.push(['no-letter-lost', `${ch} is missing from the pile`])
        return
      }
      t.state = 'out'
      t.body.setEnabled(false)
      this.form.add(t)
    }
  }
  // Press Continue, watch the show, and win all but the last letter again.
  ahead() {
    this.submit()
    this.run(6, () => !this.bowing)
    this.hand(this.first!.slice(0, -1))
  }
  $<T extends HTMLElement = HTMLElement>(id: string) {
    return document.getElementById(id) as T
  }
  goHome(t: Toy, thrown?: Throw) {
    this.home.set(t, this.sim.time)
    this.sim.giveBack(t, thrown)
  }
  get title() {
    return this.$('title').textContent
  }
  get bowing() {
    return this.title === 'Password accepted'
  }
  get value() {
    return this.form.value
  }
  letters(state: Toy['state']) {
    return this.sim.toys.filter((t) => t.state === state)
  }

  // The claw has just lifted a letter, right above the chute. The real code takes it from here.
  carry(ch: string) {
    const { sim } = this,
      t = sim.toys.find((t) => t.ch === ch && t.state === 'pile')!
    const x = (CHUTE.x1 - 4) / 2,
      z = (CHUTE.z0 + 3.2) / 2
    Object.assign(sim.claw, { x, z, vx: 0, vz: 0, cable: 0, speed: 0, phase: 'lift', t: 0, wins: 0 })
    // Move the entire assembly. Leaving the fingers behind makes the joint
    // solver fling the hub sideways and can release the letter outside the chute.
    const place = (body: R.RigidBody, at: R.Vector) => {
      body.setTranslation(at, true)
      body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true)
      body.setLinvel({ x: 0, y: 0, z: 0 }, true)
      body.setAngvel({ x: 0, y: 0, z: 0 }, true)
    }
    place(sim.hub, { x, y: CLAW.rest, z })
    for (const { body, e } of sim.fingers)
      place(body, { x: x + e.x * CLAW.hinge, y: CLAW.rest - CLAW.drop, z: z + e.z * CLAW.hinge })
    this.cargo = t
    this.hold()
  }
  hold() {
    // Just below the fingertips: any higher, or at an angle, and it can catch. Grip is tools/odds.ts's job.
    const h = this.sim.hub.translation(),
      { body } = this.cargo!
    body.setTranslation({ x: h.x, y: h.y - 2.6, z: h.z }, true)
    body.setRotation(flat, true)
    body.setLinvel({ x: 0, y: 0, z: 0 }, true)
    body.setAngvel({ x: 0, y: 0, z: 0 }, true)
  }
  // A letter on its way back to the pile rolls into the chute. Rare, but it happened.
  tumble(t: Toy) {
    // Start inside the opening. A random rotation can spawn a wide letter
    // embedded in all four walls, blocking the next delivery.
    t.body.setTranslation({ x: (CHUTE.x1 - 4) / 2, y: 1.2, z: (CHUTE.z0 + 3.2) / 2 }, true)
    t.body.setRotation(flat, true)
    t.body.setAngvel({ x: 0, y: 0, z: 0 }, true)
    t.body.setLinvel({ x: 0, y: -2, z: 0 }, true)
  }
  returning() {
    return this.letters('pile').filter((t) => t !== this.cargo && this.sim.time - (this.home.get(t) ?? -9) < 2)
  }

  run(seconds: number, until?: () => unknown) {
    const { sim, show, form } = this
    for (let i = 0; i < seconds / STEP; i++) {
      const { cargo } = this,
        before = cargo?.body.translation().y
      if (cargo && ['lift', 'carry', 'settle'].includes(sim.claw.phase)) this.hold()
      sim.step()
      show.step(STEP)
      for (const e of sim.events.splice(0)) {
        if (e.type === 'prize') {
          if (e.toy !== cargo && sim.time - (this.home.get(e.toy) ?? -9) < 3)
            this.problems.push(['only-the-claw-wins', `${e.toy.ch} counted as won while it was going back to the pile`])
          if (e.toy === cargo) this.cargo = null
          form.add(e.toy)
        } else if (e.type === 'lost') form.lost(e.took, sim.claw.misses)
      }
      // Letters don't jump up by themselves: the chute refused one the claw had brought.
      if (this.cargo && this.cargo.body.translation().y - before! > 2) {
        this.problems.push(['the-claw-delivers', `${this.cargo.ch} was brought by the claw but sent back`])
        this.cargo = null
      }
      if (this.cargo && sim.claw.phase === 'return') {
        this.problems.push(['the-claw-delivers', `${this.cargo.ch} never arrived`])
        this.cargo = null
      }
      this.busy = show.busy ? this.busy + STEP : 0
      this.clock.advanceMs(STEP * 1000)
      if (until?.()) break
    }
  }
  submit() {
    if (this.$<HTMLButtonElement>('submit').disabled) return
    if (!this.first) this.first = this.value
    this.$('form').dispatchEvent(new this.window.Event('submit', { cancelable: true }) as unknown as Event)
  }
  close() {
    this.sim.world.free()
  }
}
