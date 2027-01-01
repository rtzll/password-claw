// Switch the machine off, empty it, take its picture and note where the bulbs are.
const { scene, camera, renderer, composer, shoot, sim, key, bloom, THREE, aim } = window.claw
const { framing } = await import('../src/framing.ts')
const f = framing(innerWidth, innerHeight, { right: 0, top: innerHeight })
// Room around the machine for the soft edges, and a claw that has opened and stopped swinging.
f.scale *= Math.hypot(f.distance, 5.1) / Math.hypot(f.distance * 1.13, 5.1)
f.distance *= 1.13
window.claw.advance(3)
window.claw.distance = f.distance
aim.y = f.aim
camera.aspect = innerWidth / innerHeight
camera.setViewOffset(
  innerWidth,
  innerHeight,
  (0.5 - f.cx) * innerWidth,
  (0.5 - f.cy) * innerHeight,
  innerWidth,
  innerHeight,
)
camera.updateMatrixWorld()
key.intensity = 0
scene.traverse((o) => {
  if (o.renderOrder === -1) o.visible = false
})
renderer.toneMappingExposure = 0.55
sim.toys.forEach((t) => (t.state = 'out'))
window.claw.place(true)
scene.traverse((o) => {
  if (!(o instanceof THREE.Mesh)) return
  const m: unknown = o.material
  if (m instanceof THREE.MeshBasicMaterial && !m.map) m.color.setRGB(0.1, 0.055, 0.025)
  if (m instanceof THREE.ShaderMaterial && m.uniforms.uOn) m.uniforms.uOn.value = 0.1
})
window.claw.dim(0.1)
shoot(0)
const bulbs = window.claw.bulbs.map((p) => {
  const v = new THREE.Vector3(...p).project(camera)
  return [((v.x + 1) / 2) * 900, ((1 - v.y) / 2) * 1000].map((n) => +n.toFixed(1))
})
const c = document.createElement('canvas')
c.width = 1350
c.height = 1500
const g = c.getContext('2d')!
g.drawImage(renderer.domElement, 0, 0, 1350, 1500)
// Soft sides, so the picture melts into the dark.
g.globalCompositeOperation = 'destination-in'
for (const [x0, x1] of [
  [0, 1350],
  [1350, 0],
]) {
  const l = g.createLinearGradient(x0, 0, x1, 0)
  l.addColorStop(0, '#0000')
  l.addColorStop(0.03, '#0000')
  l.addColorStop(0.085, '#000')
  g.fillStyle = l
  g.fillRect(0, 0, 1350, 1500)
}
const top = g.createLinearGradient(0, 0, 0, 1500)
top.addColorStop(0, '#0000')
top.addColorStop(0.04, '#000')
top.addColorStop(0.93, '#000')
top.addColorStop(1, '#0000')
g.fillStyle = top
g.fillRect(0, 0, 1350, 1500)
export default await (
  await fetch('http://127.0.0.1:5198', {
    method: 'POST',
    body: JSON.stringify({
      image: c.toDataURL('image/webp', 0.82),
      plan: {
        x: +(f.cx * 900).toFixed(1),
        y: +(f.cy * 1000).toFixed(1),
        aim: f.aim,
        scale: +f.scale.toFixed(3),
        bulbs,
      },
    }),
  })
).text()
