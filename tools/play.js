// Paste into the page console (dev server): play() makes one careful drop, win() wins a whole password.
window.play = (want) => {
  const { sim: S, advance } = window.claw
  const near = S.toys
    .filter((t) => t.state === 'pile' && (!want || want(t.ch)))
    .map((t) => [t, t.body.translation()])
    .filter(([, p]) => Math.abs(p.x) < 2.8 && Math.abs(p.z) < 2 && !(p.x < -0.6 && p.z > -0.2))
    .sort((a, b) => b[1].y - a[1].y)
  if (!near.length) return 'none in reach'
  const [t, p] = near[0]
  for (let k = 0; k < 900; k++) {
    const dx = p.x - S.claw.x,
      dz = p.z - S.claw.z
    S.input.x = Math.max(-1, Math.min(1, dx * 2))
    S.input.z = Math.max(-1, Math.min(1, dz * 2))
    S.step()
    if (Math.hypot(dx, dz) < 0.06 && Math.hypot(S.claw.vx, S.claw.vz) < 0.1) break
  }
  S.input.x = S.input.z = 0
  S.drop()
  advance(20, (s) => s.claw.phase === 'ready')
  return t.ch + ' > ' + document.getElementById('password').value + ' | ' + document.getElementById('hint').textContent
}
// Win a whole password. Pass one to win those characters in that order, or nothing for any valid one.
window.win = async (word) => {
  const text = () => window.claw.form.value,
    ok = (t) => t.length >= 8 && /\d/.test(t) && /[^A-Z0-9]/.test(t)
  for (let i = 0; i < 120 && (word ? text() !== word : !ok(text())); i++) {
    await new Promise((r) => setTimeout(r, 30))
    const t = text()
    if (word && !word.startsWith(t)) {
      document.getElementById('back').click()
      window.claw.advance(3)
      continue
    }
    const said = window.play((c) =>
      word
        ? c === word[t.length]
        : t.length < 5 || (!/\d/.test(t) ? /\d/.test(c) : /[^A-Z0-9]/.test(t) || /[^A-Z0-9]/.test(c)),
    )
    if (said === 'none in reach') window.play()
  }
  return text()
}
