// Winning, putting back, confirming and finishing, in any order and at awkward moments.
// Shared by password.tear.ts and calm.tear.ts.
import { assert, choice, expect, host, test, type Choice } from '@anomaly/tear/mbt'
import type { Toy } from '../src/sim.ts'
import { Game } from './game.ts'

type Act =
  | { op: 'win'; ch: string } // the claw brings a letter and we wait for it
  | { op: 'carry'; ch: string } // the claw is on its way with one, and time stands still
  | { op: 'tumble'; ch: string }
  | { op: 'wait'; ms: number }
  | { op: 'ahead' } // to one letter before the end: too far for random play to get to
  | { op: 'back' | 'show' | 'submit' | 'type' }

interface Seen {
  title: string
  password: string
  first: string | null
  busy: boolean
  claw: string
  canSubmit: boolean
  pile: string
}
interface Said {
  title: string
  password: string
  hint: string | null
}

const sorted = (s: string) => [...s].sort().join('')
const valid = (s: string) => s.length >= 8 && /\d/.test(s) && /[^A-Z0-9]/.test(s)

export const rules = (id: string, start: string, still: boolean) => {
  const game = host<Game, Act, Said, Seen>({
    clock: 'virtual',
    // The clock is virtual, as asked for above.
    open: (ctx) => new Game(ctx.clock!, { start, still }),
    act(g, a) {
      if (a.op === 'win') {
        g.carry(a.ch)
        g.run(7, () => !g.cargo && g.sim.claw.phase === 'ready')
      }
      if (a.op === 'carry') g.carry(a.ch)
      if (a.op === 'tumble') g.tumble(g.returning().find((t) => t.ch === a.ch)!)
      if (a.op === 'wait') g.run(a.ms / 1000)
      if (a.op === 'ahead') g.ahead()
      if (a.op === 'back') g.$('back').click()
      if (a.op === 'show') g.$('show').click()
      if (a.op === 'submit') g.submit()
      if (a.op === 'type')
        g.$('password').dispatchEvent(
          new g.window.KeyboardEvent('keydown', { key: 'x', cancelable: true }) as unknown as Event,
        )
      return { title: g.title, password: g.value, hint: g.$('hint').textContent }
    },
    observe: (g) => ({
      title: g.title,
      password: g.value,
      first: g.first,
      busy: g.show.busy || g.bowing,
      claw: g.sim.claw.phase,
      canSubmit: !g.$<HTMLButtonElement>('submit').disabled,
      pile: g
        .letters('pile')
        .map((t) => t.ch)
        .sort()
        .join(''),
    }),
    close: (g) => g.close(),
  })

  // What an app's game and its latest observation are to choices() and check().
  const of = (w: { apps: { game: unknown } }) => w.apps.game as Game

  return test<Act, unknown, { game: typeof game }>({
    id,
    maxSteps: 28,
    hosts: { game },
    choices(w): Choice<Act>[] {
      const g = of(w),
        out: Choice<Act>[] = [
          choice<Act>({ op: 'wait', ms: 400 }, 2),
          choice<Act>({ op: 'wait', ms: 2500 }, 2),
          choice<Act>({ op: 'show' }),
          choice<Act>({ op: 'type' }),
        ]
      const pile = [...new Set(g.letters('pile').map((t: Toy) => t.ch))].sort()
      if (!g.cargo && g.sim.claw.phase === 'ready') {
        const next = g.first?.startsWith(g.value) ? g.first[g.value.length] : null
        // One letter short is where it gets interesting: finish it, rightly or wrongly.
        const last = g.value.length === (g.first?.length ?? 8) - 1
        if (next && pile.includes(next)) out.push(choice<Act>({ op: 'win', ch: next }, last ? 24 : 12))
        for (const ch of pile.slice(0, 3))
          out.push(choice<Act>({ op: 'win', ch }, last ? 4 : 1), choice<Act>({ op: 'carry', ch }, 2))
      }
      for (const t of g.returning().slice(0, 1)) out.push(choice<Act>({ op: 'tumble', ch: t.ch }, 2))
      if (!g.$<HTMLButtonElement>('back').disabled)
        out.push(choice<Act>({ op: 'back' }, g.first && !g.first.startsWith(g.value) ? 8 : 1))
      const open = !g.$<HTMLButtonElement>('submit').disabled
      if (open) out.push(choice<Act>({ op: 'submit' }, !g.first || g.value.length === g.first.length ? 24 : 1))
      if (open && !g.first && !g.cargo && g.sim.claw.phase === 'ready' && g.sim.time > 0)
        out.push(choice<Act>({ op: 'ahead' }, 24))
      return out
    },
    act(w, a) {
      w.hosts.game.send(a)
    },
    check(w) {
      const g = of(w),
        s = w.snapshots.game as Seen,
        over = s.title === 'Account created'
      for (const [name, why] of g.problems) assert(false, name, why)
      assert(g.busy < 6, 'celebrations-end', 'a celebration ran for more than six seconds')
      if (over) expect(s.password, 'account-needs-a-match').toEqual(s.first ?? '')
      if (s.busy || over) return
      const away = [...g.letters('out'), ...g.letters('chute')].map((t) => t.ch).join('')
      expect(sorted(away), 'no-letter-lost').toEqual(sorted(s.password))
      expect(s.canSubmit, 'button-matches-rules').toEqual(s.first ? s.password.length > 0 : valid(s.password))
      if (s.first)
        for (const ch of new Set(s.first)) {
          const have = [...(s.pile + s.password)].filter((c) => c === ch).length,
            need = [...s.first!].filter((c) => c === ch).length
          assert(have >= need, 'can-be-won-again', `needs ${need} of ${ch}, only ${have} left`)
        }
    },
  })
}
