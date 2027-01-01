// Compile every shader in the background. Asking for a result too early would freeze the page until it's done.
import * as THREE from 'three'
// three lists its programs without saying that each can be asked whether the driver has finished.
type Compiling = THREE.WebGLProgram & { isReady(): boolean }
const compiling = (p: THREE.WebGLProgram): p is Compiling => 'isReady' in p

interface Job {
  scene: THREE.Scene
  camera: THREE.Camera
  target: THREE.WebGLRenderTarget
  quads: THREE.Material[]
  last: THREE.Material[]
}
export async function warm(
  renderer: THREE.WebGLRenderer,
  { scene, camera, target, quads, last }: Job,
  progress: (p: number) => void,
) {
  const known = () => (renderer.info.programs ?? []).filter(compiling)
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    stage = new THREE.Scene(),
    end = new THREE.Scene(),
    tri = new THREE.PlaneGeometry(2, 2).deleteAttribute('normal')
  quads.forEach((m) => stage.add(new THREE.Mesh(tri, m)))
  last.forEach((m) => end.add(new THREE.Mesh(tri, m)))
  renderer.setRenderTarget(target)
  renderer.compile(scene, camera)
  renderer.compile(stage, flat)
  renderer.setRenderTarget(null)
  renderer.compile(end, flat)
  tri.dispose()
  // A lost context never reports ready. Carry on, and three compiles again when it comes back.
  while (!renderer.getContext().isContextLost()) {
    const ready = known().filter((p) => p.isReady()).length
    progress(ready / known().length)
    if (ready === known().length) break
    await rest(16)
  }
  performance.mark('compiled ' + known().length)
}
const rest = (ms = 0) => new Promise((r) => setTimeout(r, ms))
