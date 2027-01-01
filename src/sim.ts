// The machine without its looks. Runs in the browser and, headless, in tools/odds.ts.
// One unit is 10 cm. Y is up, +Z faces the player.
import type Rapier from '@dimforge/rapier3d-compat'
import { ShapeUtils, Vector2 } from 'three'
import font, { type Point } from './font.ts'

export const ROOM = { x: 4, z: 3.2, top: 7.6 }
export const CHUTE = { x1: -1.62, z0: 0.82, wall: 2.25, t: 0.09 } // opening runs to the left and front glass
export const HOME = { x: -2.82, z: 1.98 }
export const REACH = { x: 2.85, z: 2.05 }
export const CLAW: {
  rest: number
  hinge: number
  drop: number
  path: [number, number][]
  width: number[]
  thick: number
  open: number
  angles: number[]
} = {
  rest: 6.35, // height of the hub at the top of its travel
  hinge: 0.44,
  drop: 0.24, // hinge below the hub centre
  path: [
    [0, 0],
    [0.6, -0.52],
    [0.66, -1.24],
    [-0.24, -1.98],
  ],
  width: [0.17, 0.2, 0.34],
  thick: 0.055,
  open: 0.62,
  angles: [Math.PI / 2, (Math.PI * 7) / 6, (Math.PI * 11) / 6],
}
export const DEPTH = font.depth
export const STEP = 1 / 120

const G = { wall: 1, toy: 2, claw: 4, hub: 8 }
const mask = (own: number, hits: number) => (own << 16) | hits
const cross = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

// Greedily merge the triangulated outline into convex pieces.
const cache = new Map<string, Point[][]>()
const vec = (p: Point) => new Vector2(p[0], p[1])
export function pieces(ch: string): Point[][] {
  const known = cache.get(ch)
  if (known) return known
  const g = font.glyphs[ch]
  const area = (c: Point[]) => Math.abs(ShapeUtils.area(c.map(vec)))
  const solids = g.coarse.filter((_, i) => g.solid[i]).map((c): { c: Point[]; holes: Point[][] } => ({ c, holes: [] }))
  g.coarse.forEach((c, i) => {
    if (!g.solid[i]) solids.sort((a, b) => area(b.c) - area(a.c))[0].holes.push(c)
  })
  const polys: Point[][] = []
  for (const { c, holes } of solids) {
    const v = [...c, ...holes.flat()]
    const tri = ShapeUtils.triangulateShape(
      c.map(vec),
      holes.map((h) => h.map(vec)),
    )
    for (const t of tri)
      polys.push(cross(v[t[0]], v[t[1]], v[t[2]]) > 0 ? t.map((i) => v[i]) : [t[2], t[1], t[0]].map((i) => v[i]))
  }
  const same = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-5
  const join = (p: Point[], q: Point[]): Point[] | undefined => {
    for (let i = 0; i < p.length; i++)
      for (let j = 0; j < q.length; j++) {
        if (!same(p[i], q[(j + 1) % q.length]) || !same(p[(i + 1) % p.length], q[j])) continue
        const out: Point[] = []
        for (let k = 1; k <= p.length; k++) out.push(p[(i + k) % p.length])
        for (let k = 2; k < q.length; k++) out.push(q[(j + k) % q.length])
        // A little concavity is invisible and saves a lot of colliders.
        const ok = out.every((_, k) => {
          const a = out[k],
            b = out[(k + 1) % out.length],
            c = out[(k + 2) % out.length]
          return cross(a, b, c) > -0.012
        })
        if (ok) return out
      }
  }
  for (let again = true; again;) {
    again = false
    search: for (let i = 0; i < polys.length; i++)
      for (let j = i + 1; j < polys.length; j++) {
        const m = join(polys[i], polys[j])
        if (m) {
          polys[i] = m
          polys.splice(j, 1)
          again = true
          break search
        }
      }
  }
  if (g.dowel) {
    const [x, a, b] = g.dowel
    polys.push([
      [x - 0.08, a],
      [x + 0.08, a],
      [x + 0.08, b],
      [x - 0.08, b],
    ])
  }
  cache.set(ch, polys)
  return polys
}

export function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const STOCK = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' + 'AEIOSRTNLE' + '0123456789' + '2470' + '!?&@#$*+' + '!'
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

export const TUNE = {
  squeeze: 260, // finger torque while closing
  carry: 110, // torque that is left once the claw reaches the top
  pity: 20, // extra carrying torque after each miss in a row
  friction: 0.5,
  tip: 1.3,
}

type Vec = { x: number; y: number; z: number }
type Quat = Vec & { w: number }
export type Phase = 'ready' | 'drop' | 'close' | 'lift' | 'carry' | 'settle' | 'release' | 'return'
export interface Toy {
  ch: string
  body: Rapier.RigidBody
  id: number
  state: 'pile' | 'chute' | 'out'
  t: number
  lifted?: boolean
  slick?: boolean
  calm?: boolean
  due?: number // until when the chute counts it for the claw
  home?: number // until when it is on its way back
}
export type SimEvent =
  | { type: Phase | 'bump' | 'slip' }
  | { type: 'knock'; force: number }
  | { type: 'prize' | 'gone'; toy: Toy }
  | { type: 'won' | 'lost'; took: number }
export interface Claw {
  x: number
  z: number
  vx: number
  vz: number
  cable: number
  speed: number
  phase: Phase
  t: number
  target: number
  misses: number
  tension: number
  grip: number
  wins: number
  took: number
}
/** A letter jumping back in from outside the glass. */
export interface Throw {
  at: Vec
  vx: number
  vy: number
}
export type Pile = (string | number)[][]
export interface SimOptions {
  seed?: number
  stock?: string
  pile?: Pile | null
  tune?: Partial<typeof TUNE>
}
export type Sim = ReturnType<typeof createSim>
const AXES = ['x', 'z'] as const

export function createSim(R: typeof Rapier, { seed = 1, stock = STOCK, pile = null, tune = {} }: SimOptions = {}) {
  const T = { ...TUNE, ...tune }
  const rnd = random(seed)
  const world = new R.World({ x: 0, y: -85, z: 0 })
  world.timestep = STEP
  world.numSolverIterations = 6
  const events: SimEvent[] = []
  const fixed = world.createRigidBody(R.RigidBodyDesc.fixed())
  const slab = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, f = 0.4) =>
    world.createCollider(
      R.ColliderDesc.cuboid((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2)
        .setTranslation((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
        .setFriction(f)
        .setCollisionGroups(mask(G.wall, G.toy | G.claw | G.hub)),
      fixed,
    )
  const { x, z, top } = ROOM,
    c = CHUTE
  slab(c.x1, x, -1, 0, -z, z, 0.6)
  slab(-x, c.x1, -1, 0, -z, c.z0, 0.6)
  slab(-x - 1, -x, -5, top + 4, -z - 1, z + 1, 0.12)
  slab(x, x + 1, -5, top + 4, -z - 1, z + 1, 0.12)
  slab(-x - 1, x + 1, -5, top + 4, -z - 1, -z, 0.12)
  slab(-x - 1, x + 1, -5, top + 4, z, z + 1, 0.12)
  slab(c.x1, c.x1 + c.t, -4, c.wall, c.z0, z, 0.05)
  slab(-x, c.x1 + c.t, -4, c.wall, c.z0 - c.t, c.z0, 0.05)

  const toys: Toy[] = []
  function addToy(ch: string, p: Vec, q: Quat) {
    const body = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(p.x, p.y, p.z)
        .setRotation(q)
        .setLinearDamping(0.05)
        .setAngularDamping(0.35)
        .setCcdEnabled(true),
    )
    for (const poly of pieces(ch)) {
      const pts = new Float32Array(poly.flatMap(([a, b]) => [a, b, DEPTH / 2, a, b, -DEPTH / 2]))
      const d = R.ColliderDesc.convexHull(pts)
      if (!d) continue
      world.createCollider(
        d
          .setDensity(0.62)
          .setFriction(T.friction)
          .setRestitution(0.12)
          .setCollisionGroups(mask(G.toy, 0xffff))
          .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
          .setContactForceEventThreshold(90),
        body,
      )
    }
    const toy: Toy = { ch, body, id: toys.length, state: 'pile', t: 0 }
    toys.push(toy)
    return toy
  }
  const turn = () => {
    // Uniform random rotation.
    const a = rnd(),
      b = rnd() * Math.PI * 2,
      d = rnd() * Math.PI * 2
    const s = Math.sqrt(1 - a),
      t = Math.sqrt(a)
    return { x: s * Math.sin(b), y: s * Math.cos(b), z: t * Math.sin(d), w: t * Math.cos(d) }
  }
  const inChute = (p: Vec) => p.x < c.x1 + 0.05 && p.z > c.z0 - 0.05
  function spot() {
    for (;;) {
      const p = { x: (rnd() * 2 - 1) * (x - 1), z: (rnd() * 2 - 1) * (z - 1) }
      if (!(p.x < c.x1 + 1.5 && p.z > c.z0 - 1.5)) return p
    }
  }

  // The hub hangs from a cable: it is a real pendulum, held up only by tension.
  const claw: Claw = {
    x: 1.1,
    z: -0.2,
    vx: 0,
    vz: 0,
    cable: 0,
    speed: 0,
    phase: 'ready',
    t: 0,
    target: 0,
    misses: 0,
    tension: 0,
    grip: 0,
    wins: 0,
    took: 0,
  }
  const hub = world.createRigidBody(
    R.RigidBodyDesc.dynamic()
      .setTranslation(claw.x, CLAW.rest, claw.z)
      .setLinearDamping(0.55)
      .setAngularDamping(3.2)
      .setCanSleep(false)
      .setAdditionalSolverIterations(6),
  )
  world.createCollider(
    R.ColliderDesc.cylinder(0.3, 0.36)
      .setMass(5)
      .setFriction(0.3)
      .setCollisionGroups(mask(G.hub, G.toy | G.wall)),
    hub,
  )
  const fingers = CLAW.angles.map((a) => {
    const e = { x: Math.cos(a), z: Math.sin(a) }
    const at = { x: e.x * CLAW.hinge, y: -CLAW.drop, z: e.z * CLAW.hinge }
    const body = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(claw.x + at.x, CLAW.rest + at.y, claw.z + at.z)
        .setCanSleep(false)
        .setAngularDamping(1)
        .setAdditionalSolverIterations(6),
    )
    const w = -a
    for (let i = 0; i < 3; i++) {
      const [ax, ay] = CLAW.path[i],
        [bx, by] = CLAW.path[i + 1]
      const len = Math.hypot(bx - ax, by - ay),
        tilt = Math.atan2(by - ay, bx - ax)
      // Rotation: tilt around local Z, then yaw into the finger's direction.
      const cy = Math.cos(w / 2),
        sy = Math.sin(w / 2),
        cz = Math.cos(tilt / 2),
        sz = Math.sin(tilt / 2)
      const m = (ax + bx) / 2
      world.createCollider(
        R.ColliderDesc.cuboid(len / 2 + 0.02, CLAW.thick, CLAW.width[i] / 2)
          .setTranslation(m * e.x, (ay + by) / 2, m * e.z)
          .setRotation({ x: sy * sz, y: sy * cz, z: cy * sz, w: cy * cz })
          .setMass(0.22)
          .setFriction(i === 2 ? T.tip : 0.35)
          .setCollisionGroups(mask(G.claw, G.toy | G.wall)),
        body,
      )
    }
    const joint = world.createImpulseJoint(
      R.JointData.revolute(at, { x: 0, y: 0, z: 0 }, { x: -e.z, y: 0, z: e.x }),
      hub,
      body,
      true,
    ) as Rapier.RevoluteImpulseJoint
    joint.setContactsEnabled(false)
    joint.setLimits(-0.06, CLAW.open + 0.04)
    joint.configureMotorModel(R.MotorModel.ForceBased)
    return { a, e, body, joint, angle: CLAW.open }
  })
  function motor(target: number, force: number) {
    claw.grip = force
    for (const f of fingers) {
      f.joint.configureMotorPosition(target, 420, 26)
      f.joint.setMotorMaxForce(force)
    }
  }
  motor(CLAW.open, 120)

  const input = { x: 0, z: 0 }
  const go = (phase: Phase) => {
    claw.phase = phase
    claw.t = 0
    events.push({ type: phase })
  }
  function drop() {
    if (claw.phase !== 'ready') return false
    claw.wins = 0
    go('drop')
    return true
  }
  // Wood grips the claw, and would grip the fingertips and the chute's edge just as well on the way out.
  // So a letter turns slippery when the claw lets go, until it is won or back in the pile.
  function slick(t: Toy, on: boolean) {
    if (!!t.slick === on) return
    t.slick = on
    for (let i = 0; i < t.body.numColliders(); i++) {
      const c = t.body.collider(i)
      c.setFriction(on ? 0 : T.friction)
      c.setFrictionCombineRule(on ? R.CoefficientCombineRule.Min : R.CoefficientCombineRule.Average)
    }
  }
  const held = () => {
    // A letter is being carried when it is well above the pile and close to the claw.
    const h = hub.translation()
    return toys.filter((t) => {
      if (t.state !== 'pile') return false
      const p = t.body.translation()
      return p.y > h.y - 3.1 && p.y < h.y && Math.hypot(p.x - h.x, p.z - h.z) < 1.5
    })
  }

  function drive(tx: number, tz: number, max: number) {
    // The trolley accelerates like a small motor on rails.
    for (const k of AXES) {
      const want = k === 'x' ? tx : tz,
        v = `v${k}` as const
      claw[v] += clamp(want * max - claw[v], -17 * STEP, 17 * STEP)
      claw[k] += claw[v] * STEP
    }
  }
  const seek = (tx: number, tz: number) => {
    const dx = tx - claw.x,
      dz = tz - claw.z
    drive(clamp(dx * 1.5, -1, 1), clamp(dz * 1.5, -1, 1), 3.1)
    return Math.hypot(dx, dz) < 0.05 && Math.hypot(claw.vx, claw.vz) < 0.12
  }

  // Notice the claw losing everything on the way over, for the sound of it.
  let had = 0,
    looks = 0
  function watch() {
    if (++looks % 8) return
    const n = held().length
    if (had && !n) events.push({ type: 'slip' })
    had = n
  }
  function control() {
    claw.t += STEP
    if (['carry', 'settle'].includes(claw.phase) || (claw.phase === 'lift' && claw.cable < 0.7)) watch()
    else had = 0
    const h = hub.translation()
    const slack = CLAW.rest - claw.cable - h.y // negative when the hub is resting on something
    switch (claw.phase) {
      case 'ready': {
        drive(input.x, input.z, 2.7)
        for (const k of AXES) {
          const lim = REACH[k],
            v = `v${k}` as const
          if (Math.abs(claw[k]) > lim) {
            if (Math.abs(claw[v]) > 1.2) events.push({ type: 'bump' })
            claw[k] = clamp(claw[k], -lim, lim)
            claw[v] = 0
          }
        }
        break
      }
      case 'drop':
        drive(0, 0, 0)
        if (claw.t < 0.25) break
        claw.speed = Math.min(claw.speed + 14 * STEP, 5.2)
        claw.cable += claw.speed * STEP
        if (slack < -0.16 || claw.cable > CLAW.rest - 2.12) {
          claw.speed = 0
          go('close')
          motor(-0.06, T.squeeze)
        }
        break
      case 'close':
        // Let some cable out so the claw digs in under its own weight.
        if (claw.t < 0.2) claw.cable = Math.min(claw.cable + 0.8 * STEP, CLAW.rest - 1.9)
        if (claw.t > 0.95) go('lift')
        break
      case 'lift': {
        claw.speed = Math.min(claw.speed + 5 * STEP, 3)
        claw.cable = Math.max(0, claw.cable - claw.speed * STEP)
        const up = 1 - claw.cable / (CLAW.rest - 2)
        const end = T.carry + T.pity * Math.min(claw.misses, 5)
        motor(-0.06, T.squeeze + (end - T.squeeze) * clamp(up * 1.5, 0, 1))
        if (claw.cable === 0) {
          claw.speed = 0
          // The jolt at the top of the travel is where prizes are lost.
          hub.applyImpulse({ x: (rnd() - 0.5) * 3, y: -4, z: (rnd() - 0.5) * 3 }, true)
          go('carry')
          const got = held()
          for (const t of toys) t.lifted = got.includes(t)
          claw.took = got.length
        }
        break
      }
      case 'carry':
        if (claw.t < 0.35) drive(0, 0, 0)
        else if (seek(HOME.x, HOME.z) && claw.t > 0.9) go('settle')
        break
      case 'settle':
        drive(0, 0, 0)
        if (claw.t > 0.35) {
          motor(CLAW.open, 120)
          // Only what it lifted is the claw's. A letter just put back may be falling past.
          for (const t of held())
            if (t.lifted) {
              t.due = time + 3
              slick(t, true)
            }
          go('release')
        }
        break
      case 'release':
        if (claw.t > 1.5) {
          if (claw.wins) claw.misses = 0
          else claw.misses++
          events.push({ type: claw.wins ? 'won' : 'lost', took: claw.took })
          go('return')
        }
        break
      case 'return':
        if (seek(-0.2, 0.2) || claw.t > 2.2) go('ready')
        break
    }
  }

  function tether() {
    const p = hub.translation(),
      q = hub.rotation(),
      v = hub.linvel(),
      w = hub.angvel()
    // Eye bolt at the top of the hub.
    const up = { x: 2 * (q.x * q.y - q.w * q.z), y: 1 - 2 * (q.x * q.x + q.z * q.z), z: 2 * (q.y * q.z + q.w * q.x) }
    const eye = { x: p.x + up.x * 0.45, y: p.y + up.y * 0.45, z: p.z + up.z * 0.45 }
    const drumY = CLAW.rest + 0.45 + 1.0
    const dx = claw.x - eye.x,
      dy = drumY - eye.y,
      dz = claw.z - eye.z
    const d = Math.hypot(dx, dy, dz),
      len = 1.0 + claw.cable
    const n = { x: dx / d, y: dy / d, z: dz / d }
    const rate = v.x * n.x + v.y * n.y + v.z * n.z
    const lift = claw.phase === 'lift' ? claw.speed : claw.phase === 'drop' ? -claw.speed : 0
    const M = 5.7
    const f = d > len ? Math.max(0, M * (1500 * (d - len) + 55 * (lift - rate))) : 0
    claw.tension = f
    const a = f * STEP
    hub.applyImpulseAtPoint({ x: n.x * a, y: n.y * a, z: n.z * a }, eye, true)
    // The cable resists twist, and side bracing calms the swing while the trolley moves.
    const yaw = 2 * Math.atan2(q.y, q.w)
    const y = Math.atan2(Math.sin(yaw), Math.cos(yaw))
    hub.applyTorqueImpulse({ x: 0, y: (-y * 30 - w.y * 5) * STEP, z: 0 }, true)
    const calm = 2.2 * M * STEP
    hub.applyImpulse({ x: (claw.vx - v.x) * calm, y: 0, z: (claw.vz - v.z) * calm }, true)
  }

  const queue = new R.EventQueue(true)
  let time = 0,
    lastKnock = 0
  function step() {
    time += STEP
    control()
    tether()
    world.step(queue)
    let knock = 0
    queue.drainContactForceEvents((e) => (knock = Math.max(knock, e.maxForceMagnitude())))
    if (knock > 140 && time - lastKnock > 0.045) {
      lastKnock = time
      events.push({ type: 'knock', force: knock })
    }
    const hq = hub.rotation()
    for (const f of fingers) {
      // Joint angle from the relative rotation around the hinge axis.
      const q = f.body.rotation()
      const rx = hq.w * q.x - hq.x * q.w - hq.y * q.z + hq.z * q.y
      const rz = hq.w * q.z - hq.x * q.y + hq.y * q.x - hq.z * q.w
      const rw = hq.w * q.w + hq.x * q.x + hq.y * q.y + hq.z * q.z
      f.angle = 2 * Math.atan2(rx * -f.e.z + rz * f.e.x, rw)
    }
    for (const t of toys) {
      if (t.state === 'out') continue
      const p = t.body.translation()
      if (t.slick && t.state === 'pile' && (t.due ?? 0) < time) slick(t, false)
      if (t.state === 'pile' && p.y < 0.9 && inChute(p)) {
        // Whatever the claw let go of counts. A letter that rolls in while letters are going home does not, so in it goes again.
        if (!((t.due ?? 0) > time) && (time < shut || (t.home ?? 0) > time)) {
          giveBack(t)
          continue
        }
        t.due = 0
        t.state = 'chute'
        t.t = 0
        claw.wins++
        events.push({ type: 'prize', toy: t })
      } else if (t.state === 'chute') {
        t.t += STEP
        t.body.applyImpulse({ x: 0, y: -0.25, z: 0 }, true)
        if (p.y < -3.2 || t.t > 1.6) {
          t.state = 'out'
          t.body.setEnabled(false)
          events.push({ type: 'gone', toy: t })
        }
      } else if (t.state === 'pile' && !t.body.isSleeping()) {
        // Wedged letters can tremble for ever. Thicken the air around the ones that are nearly still.
        const v = t.body.linvel(),
          w = t.body.angvel()
        const calm =
          Math.hypot(v.x, v.y, v.z) < 0.6 &&
          Math.hypot(w.x, w.y, w.z) < 1.6 &&
          Math.hypot(p.x - claw.x, p.z - claw.z) + (claw.cable > 0.5 ? 0 : 9) > 2.2
        if (calm !== t.calm) {
          t.calm = calm
          t.body.setLinearDamping(calm ? 9 : 0.05)
          t.body.setAngularDamping(calm ? 14 : 0.35)
        }
      }
      if (t.state === 'pile' && (p.y < -6 || p.y > top + 5)) giveBack(t)
    }
  }
  let shut = 0
  // A place to fall from that is clear of the claw.
  function clear() {
    let p = spot()
    for (let i = 0; i < 30 && Math.hypot(p.x * 0.8 - claw.x, p.z * 0.8 - claw.z) < 1.9; i++) p = spot()
    return { x: p.x * 0.8, y: 6.1, z: p.z * 0.8 }
  }
  // Letters that jumped in keep the speed they arrived with.
  function giveBack(t: Toy, thrown?: Throw) {
    if (thrown) shut = time + 3
    t.home = time + 3
    t.due = 0
    t.lifted = false
    slick(t, false)
    const p = spot()
    t.state = 'pile'
    if (thrown) {
      t.body.setEnabled(true)
      t.body.setTranslation(thrown.at, true)
      t.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true)
      t.body.setLinvel({ x: thrown.vx, y: thrown.vy, z: 0 }, true)
      t.body.setAngvel({ x: rnd() * 4 - 2, y: rnd() * 4 - 2, z: thrown.vx > 0 ? -5 : 5 }, true)
      return
    }
    t.body.setEnabled(true)
    t.body.setTranslation({ x: p.x * 0.8, y: top + 0.4 + rnd(), z: p.z * 0.8 }, true)
    t.body.setRotation(turn(), true)
    t.body.setLinvel({ x: 0, y: -3, z: 0 }, true)
    t.body.setAngvel({ x: rnd() * 6 - 3, y: rnd() * 6 - 3, z: rnd() * 6 - 3 }, true)
  }

  if (pile)
    for (const [ch, ...rest] of pile) {
      const n = rest.map(Number)
      addToy(String(ch), { x: n[0], y: n[1], z: n[2] }, { x: n[3], y: n[4], z: n[5], w: n[6] })
    }
  else {
    const order = [...stock].map((ch) => [rnd(), ch] as const).sort((a, b) => a[0] - b[0])
    order.forEach(([, ch], i) => {
      const p = spot()
      addToy(ch, { x: p.x, y: 1 + i * 0.32, z: p.z }, turn())
    })
  }
  const save = () =>
    toys.map((t): (string | number)[] => {
      const p = t.body.translation(),
        q = t.body.rotation()
      return [t.ch, ...[p.x, p.y, p.z, q.x, q.y, q.z, q.w].map((n) => +n.toFixed(4))]
    })
  return {
    world,
    toys,
    claw,
    hub,
    fingers,
    input,
    events,
    step,
    drop,
    giveBack,
    clear,
    held,
    save,
    tune: T,
    get time() {
      return time
    },
  }
}
