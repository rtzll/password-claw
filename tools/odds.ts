// Plays the machine without a screen and reports how often a careful player wins.
// node tools/odds.ts [games] [key=value ...]     node tools/odds.ts --piles 1 20 prints settled piles
import R from '@dimforge/rapier3d-compat'
import { createSim, pieces, random, REACH, CHUTE, STOCK, STEP, type Pile } from '../src/sim.ts'
await R.init()
const args = process.argv.slice(2)
if (args[0] === '--piles') {
  // Search seeds from..to and keep only piles that come to a dead stop. Prints JSON lines.
  for (let seed = Number(args[1]); seed < Number(args[2]); seed++) {
    const s = createSim(R, { seed })
    for (let i = 0; i < 120 * 14; i++) s.step()
    const pile = s.save().filter((_, i) => s.toys[i].state === 'pile')
    const top = Math.max(...pile.map((p) => Number(p[2])))
    if (pile.length < 57 || top > 4.3) continue
    const t = createSim(R, { seed: 5, pile })
    for (let i = 0; i < 360; i++) t.step()
    const asleep = t.toys.filter((k) => k.body.isSleeping()).length
    if (asleep > pile.length - 5) console.log(JSON.stringify(t.save()))
  }
  process.exit()
}
const n = Number(args[0]) || 40
const from = +(args.find((a) => a.startsWith('from='))?.slice(5) ?? 0)
const tune = Object.fromEntries(
  args
    .slice(1)
    .map((a) => a.split('='))
    .map(([k, v]) => [k, +v]),
)
const piles = (await import('../src/piles.json', { with: { type: 'json' } })).default as unknown as Pile[]
const parts = [...new Set(STOCK)].map((c) => pieces(c).length)
let tally = { drops: 0, stray: 0, letters: 0, touched: 0, lifted: 0, won: 0, multi: 0 },
  time = 0,
  worst = 0,
  seconds = 0,
  streaks = []
const rnd = random(99 + from)
for (let g = 0; g < n; g++) {
  const s = createSim(R, { seed: from + g + 1, pile: piles[(from + g) % piles.length], tune })
  let streak = 0
  for (let k = 0; k < 6; k++) {
    // Aim at a letter near the top, with the error of a human hand.
    const tops = s.toys
      .filter((t) => t.state === 'pile')
      .map((t) => ({ t, p: t.body.translation() }))
      .filter(
        ({ p }) =>
          Math.abs(p.x) < REACH.x && Math.abs(p.z) < REACH.z && !(p.x < CHUTE.x1 + 1.2 && p.z > CHUTE.z0 - 1.2),
      )
      .sort((a, b) => b.p.y - a.p.y)
    const { p } = tops[Math.floor(rnd() * 6)]
    s.claw.x = p.x + (rnd() - 0.5) * 0.5
    s.claw.z = p.z + (rnd() - 0.5) * 0.5
    s.hub.setTranslation({ x: s.claw.x, y: s.hub.translation().y, z: s.claw.z }, true)
    for (const f of s.fingers)
      f.body.setTranslation(
        { x: s.claw.x + f.e.x * 0.44, y: s.hub.translation().y - 0.24, z: s.claw.z + f.e.z * 0.44 },
        true,
      )
    for (let i = 0; i < 60; i++) s.step()
    s.events.length = 0
    s.drop()
    tally.drops++
    let took = 0,
      wins = 0
    for (let i = 0; i < 120 * 14; i++) {
      const t0 = performance.now()
      s.step()
      const d = performance.now() - t0
      time += d
      worst = Math.max(worst, d)
      seconds += STEP
      for (const e of s.events.splice(0)) {
        if (e.type === 'carry') took = s.claw.took
        if (e.type === 'prize') wins++
      }
      if (s.claw.phase === 'ready') break
    }
    if (took) tally.lifted++
    if (wins) {
      tally.won++
      streaks.push(streak)
      streak = 0
    } else streak++
    if (wins > 1) tally.multi++
    if (wins && !took) tally.stray++
    tally.letters += wins
  }
}
console.log(
  tally,
  'win',
  ((tally.won / tally.drops) * 100).toFixed(0) + '%',
  'reached top',
  ((tally.lifted / tally.drops) * 100).toFixed(0) + '%',
)
console.log(
  'ms/step',
  (time / (seconds / STEP)).toFixed(2),
  'worst',
  worst.toFixed(1),
  's per go',
  (seconds / tally.drops).toFixed(1),
  'colliders',
  parts.reduce((a, b) => a + b, 0),
  'max',
  Math.max(...parts),
)
