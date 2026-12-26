// Compile every shader in the background. Asking for a result too early would freeze the page until it's done.
import * as THREE from 'three'
export async function warm(renderer, { scene, camera, target, quads, last }, progress) {
  const known = () => renderer.info.programs
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), stage = new THREE.Scene(), end = new THREE.Scene(), tri = new THREE.PlaneGeometry(2, 2).deleteAttribute('normal')
  quads.forEach((m) => stage.add(new THREE.Mesh(tri, m)))
  last.forEach((m) => end.add(new THREE.Mesh(tri, m)))
  renderer.setRenderTarget(target)
  renderer.compile(scene, camera)
  renderer.compile(stage, flat)
  renderer.setRenderTarget(null)
  renderer.compile(end, flat)
  tri.dispose()
  for (;;) {
    const ready = known().filter((p) => p.isReady()).length
    progress(ready / known().length)
    if (ready === known().length) break
    await rest(16)
  }
  performance.mark('compiled ' + known().length)
}
const rest = (ms = 0) => new Promise((r) => setTimeout(r, ms))
