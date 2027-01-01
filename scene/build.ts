// node scene/build.ts [model] [bake] [room] [board]   (no names: everything)
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const base = dirname(dirname(fileURLToPath(import.meta.url))),
  work = join(base, '.work')
mkdirSync(work, { recursive: true })
mkdirSync(join(base, 'public'), { recursive: true })
const session = 'claw-' + process.pid
interface Reply {
  first_error?: unknown
  error?: unknown
  result?: unknown
}
export const ba = (...a: string[]): Reply =>
  JSON.parse(
    execFileSync('ba', ['--session', session, ...a], {
      cwd: base,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
      maxBuffer: 1 << 28,
    }),
  )
export const call = (c: string, o: object) => ba(c, '--json', JSON.stringify(o))
const run = (f: string, params: object = {}) => {
  const r = ba('script', 'scene/' + f, '--root', base, '--timeout_ms', '1200000', '--params', JSON.stringify(params))
  if (r.first_error || r.error) throw Error(JSON.stringify(r.first_error || r.error))
  console.log(f, JSON.stringify(r.result).slice(0, 1500))
}
const only = process.argv.slice(2).filter((a) => a !== '--quick')
const want = (n: string) => !only.length || only.includes(n)
try {
  if (want('model')) {
    call('session.reset', { width: 960, height: 960, fps: 24 })
    run('machine.js')
    call('session.save', { path: join(work, 'machine-' + Date.now() + '.blend') })
    call('export.glb', { path: join(work, 'machine.glb') })
    for (const [n, l, t] of [
      ['front', [0, -27, 6], [0, 0, 4.6]],
      ['three', [-13, -20, 10], [0, 0, 4]],
      ['panel', [0, -14, 6], [0, -4.6, -0.6]],
    ])
      call('render.frame', {
        path: join(work, n + '.png'),
        preset: 'workbench',
        view: { location: l, target: t, lens: 50 },
        width: 900,
        height: 900,
        attach: 'none',
      })
    call('render.frame', {
      path: join(work, 'claw.png'),
      preset: 'workbench',
      view: { location: [22, 32, -0.2], target: [22, 40, -0.8], lens: 40 },
      width: 900,
      height: 600,
      attach: 'none',
    })
  }
  if (want('bake')) {
    if (!want('model'))
      call('session.open', {
        path: join(
          work,
          readdirSync(work)
            .filter((f) => /^machine-\d+\.blend$/.test(f))
            .sort()
            .at(-1)!,
        ),
      })
    run('bake.js', { dir: work, quick: process.argv.includes('--quick') })
  }
  if (want('room')) {
    call('session.reset', { width: 1920, height: 1200, fps: 24 })
    run('room.js', { out: join(work, 'room.png') })
  }
  if (want('board')) {
    call('session.reset', { width: 960, height: 960, fps: 24 })
    run('board.js', {
      dir: join(work, 'board'),
      plans: JSON.parse(readFileSync(join(base, 'scene/board.json'), 'utf8')),
      margin: 14,
      samples: process.argv.includes('--quick') ? 24 : 160,
    })
  }
} catch (e) {
  console.error(String((e as Error).message).slice(0, 300))
  process.exitCode = 1
} finally {
  ba('session.shutdown')
}
