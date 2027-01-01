// Everything here is synthesised: a tired motor, a relay, wood on wood, and a small music box.
// The tune has eight notes, one for each letter of the shortest password. The seventh begs for the eighth.
export const TUNE = [74, 78, 81, 79, 76, 81, 85, 86]
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12)

// The page makes its own context on the first click. A recording passes an offline one and moves `at` along itself.
export function createSound({
  context = null,
  random = Math.random,
}: { context?: BaseAudioContext | null; random?: () => number } = {}) {
  // All set by start(), which runs before anything makes a noise.
  let ctx!: BaseAudioContext,
    out!: GainNode,
    noise!: AudioBuffer,
    on = !!context,
    at = 0,
    started = false
  let hum!: { g: GainNode; a: OscillatorNode; b: OscillatorNode; gear: OscillatorNode }
  const now = () => (context ? at : ctx.currentTime)
  function start() {
    if (started) return
    ctx = context ?? new AudioContext()
    started = true
    out = ctx.createGain()
    out.gain.value = context ? 0.8 : 0
    const room = ctx.createConvolver(),
      wet = ctx.createGain(),
      n = ctx.sampleRate * 0.7
    const ir = ctx.createBuffer(2, n, ctx.sampleRate)
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c)
      for (let i = 0; i < n; i++) d[i] = (random() * 2 - 1) * Math.exp(-i / (n * 0.14)) * (i < 200 ? i / 200 : 1)
    }
    room.buffer = ir
    wet.gain.value = 0.2
    // Many letters can land at once, so hold the peaks down.
    const lid = ctx.createDynamicsCompressor()
    lid.threshold.value = -9
    lid.ratio.value = 8
    lid.attack.value = 0.002
    lid.release.value = 0.12
    out.connect(lid)
    out.connect(room).connect(wet).connect(lid)
    lid.connect(ctx.destination)
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const d = noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = random() * 2 - 1
    const osc = (type: OscillatorType, f: number) => {
      const o = ctx.createOscillator()
      o.type = type
      o.frequency.value = f
      o.start()
      return o
    }
    const amp = (v: number) => {
      const g = ctx.createGain()
      g.gain.value = v
      return g
    }
    const band = (f: number, q: number, type: BiquadFilterType = 'bandpass') => {
      const b = ctx.createBiquadFilter()
      b.type = type
      b.frequency.value = f
      b.Q.value = q
      return b
    }
    const hiss = () => {
      const s = ctx.createBufferSource()
      s.buffer = noise
      s.loop = true
      s.start()
      return s
    }
    // Motor: two detuned saws through a small tin box, chopped by worn gear teeth.
    const g = amp(0),
      teeth = amp(0.7),
      box = band(420, 0.8),
      a = osc('sawtooth', 74),
      b = osc('square', 111.4),
      gear = osc('triangle', 19),
      bite = amp(0.3)
    gear.connect(bite).connect(teeth.gain)
    a.connect(box)
    b.connect(box)
    hiss().connect(band(1700, 1.4)).connect(amp(0.22)).connect(teeth)
    box.connect(teeth).connect(g).connect(out)
    // The lamps: mains hum with a faint fizz.
    const lamps = amp(0.011),
      fizz = amp(0.12)
    osc('sine', 100).connect(lamps)
    osc('sawtooth', 200).connect(band(1200, 2)).connect(fizz).connect(lamps)
    hiss().connect(band(5200, 3)).connect(fizz)
    lamps.connect(out)
    hum = { g, a, b, gear }
  }
  if (context) start()
  const burst = (freq: number, q: number, time: number, gain: number, delay = 0) => {
    const t = now() + delay,
      s = ctx.createBufferSource(),
      f = ctx.createBiquadFilter(),
      g = ctx.createGain()
    s.buffer = noise
    f.type = 'bandpass'
    f.frequency.value = freq
    f.Q.value = q
    g.gain.setValueAtTime(gain, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + time)
    s.connect(f).connect(g).connect(out)
    s.start(t, random() * 0.7, time + 0.02)
  }
  const tone = (freq: number, time: number, gain: number, type: OscillatorType = 'sine', delay = 0, bend = 1) => {
    const t = now() + delay,
      o = ctx.createOscillator(),
      g = ctx.createGain()
    o.type = type
    o.frequency.setValueAtTime(freq, t)
    o.frequency.exponentialRampToValueAtTime(freq * bend, t + time)
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(gain, t + 0.002)
    g.gain.exponentialRampToValueAtTime(0.0001, t + time)
    o.connect(g).connect(out)
    o.start(t)
    o.stop(t + time + 0.02)
  }
  // One tine of the music box: a pure note, a clangy overtone and the pin letting go.
  const tine = (m: number, gain = 1, delay = 0, long = 1.3) => {
    const f = hz(m)
    tone(f, long, 0.2 * gain, 'sine', delay)
    tone(f * 1.003, long * 0.8, 0.09 * gain, 'sine', delay)
    tone(f * 2, long * 0.5, 0.05 * gain, 'sine', delay)
    tone(f * 5.4, 0.16, 0.05 * gain, 'sine', delay)
    burst(5200, 4, 0.014, 0.16 * gain, delay)
  }
  const pad = (notes: number[], time: number, gain: number, delay = 0) =>
    notes.forEach((m) => tone(hz(m), time, gain, 'triangle', delay))
  const ready = () => on && started
  // Only a live context can be resumed or closed. A recording renders its own.
  const live = () => (ctx instanceof AudioContext ? ctx : null)
  const sound = {
    get on() {
      return on
    },
    set at(t: number) {
      at = t
    },
    toggle(to = !on) {
      start()
      on = to
      void live()?.resume()
      out.gain.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.03)
      return on
    },
    close() {
      if (started && !context) {
        started = false
        on = false
        void live()?.close()
      }
    },
    motor(level: number, pitch: number) {
      if (!ready()) return
      const t = now()
      hum.g.gain.setTargetAtTime(level * 0.24, t, 0.05)
      hum.a.frequency.setTargetAtTime(62 * pitch, t, 0.08)
      hum.b.frequency.setTargetAtTime(93.6 * pitch, t, 0.08)
      hum.gear.frequency.setTargetAtTime(15 * pitch * pitch, t, 0.08)
    },
    knock(force: number) {
      if (!ready()) return
      const v = Math.min(1, force / 1400) ** 0.7,
        p = 0.8 + random() * 0.5
      burst(620 * p, 5, 0.07, 1.5 * v)
      burst(1450 * p, 7, 0.035, v)
      tone(240 * p, 0.09, 0.4 * v, 'sine', 0, 0.8)
    },
    click() {
      if (ready()) {
        burst(2600, 3, 0.02, 0.5)
        burst(900, 4, 0.05, 0.6, 0.012)
        tone(130, 0.08, 0.4)
      }
    },
    clunk() {
      if (ready()) {
        burst(300, 3, 0.12, 1)
        tone(82, 0.16, 0.6, 'sine', 0, 0.7)
        burst(2100, 9, 0.09, 0.25, 0.01)
      }
    },
    // Three steel fingers meeting, not quite together.
    snap() {
      if (ready())
        [0, 0.021, 0.034].forEach((d, i) => {
          burst(2300 + i * 420, 9, 0.12, 1.3, d)
          tone(1180 + i * 170, 0.14, 0.13, 'triangle', d)
          burst(480, 3, 0.05, 1.3, d)
        })
    },
    // A letter won: the next note of the tune. In round two a wrong one is sour.
    note(i: number, right = true) {
      if (!ready()) return
      const m = TUNE[i % TUNE.length],
        up = i >= TUNE.length ? 12 : 0
      if (!right) {
        tine(m - 12, 0.9)
        tine(m - 13, 0.9, 0.02)
        return
      }
      tine(m + up)
      tine(m - 12 + up, 0.5, 0, 1.8)
      if (i === TUNE.length - 1) [90, 93, 98].forEach((n, k) => tine(n, 0.5, 0.1 + k * 0.07))
    },
    // It slipped: a little slide down, and it knows what it did.
    slip() {
      if (ready()) {
        tone(587, 0.36, 0.22, 'triangle', 0, 0.56)
        tone(592, 0.36, 0.14, 'sine', 0.01, 0.55)
        burst(1500, 2, 0.1, 0.35)
      }
    },
    miss() {
      if (ready()) {
        tone(196, 0.2, 0.22, 'triangle', 0, 0.9)
        tone(147, 0.34, 0.22, 'triangle', 0.16, 0.86)
      }
    },
    // Typing is not allowed.
    buzz() {
      if (ready())
        for (const d of [0, 0.13]) {
          tone(116, 0.1, 0.18, 'square', d)
          tone(123, 0.1, 0.15, 'sawtooth', d)
          burst(700, 2, 0.08, 0.35, d)
        }
    },
    // The whole tune in a hurry, or slower with everything under it.
    win(big?: boolean) {
      if (!ready()) return
      const gap = big ? 0.12 : 0.085
      TUNE.forEach((m, i) => tine(m, 0.8, i * gap))
      if (!big) return
      const end = TUNE.length * gap
      ;[
        [50, 57, 62, 66],
        [45, 57, 61, 64],
        [50, 62, 66, 69, 74],
      ].forEach((c, i) => pad(c, i === 2 ? 2.6 : 0.6, 0.06, i * gap * 4))
      ;[98, 93, 90, 93, 98, 102, 105, 110].forEach((m, i) => tine(m, 0.45, end + i * 0.06))
    },
    feed() {
      if (ready()) {
        burst(1900, 5, 0.03, 1.1)
        burst(520, 4, 0.05, 1.2, 0.015)
        burst(2600, 4, 0.02, 0.6, 0.06)
      }
    },
    tear() {
      if (ready()) for (let i = 0; i < 9; i++) burst(3200 + i * 240, 1.6, 0.03, 0.45 + 0.05 * i, i * 0.013)
    },
  }
  return sound
}
