import * as THREE from 'three'
import R from '@dimforge/rapier3d-compat'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { N8AOPass } from 'n8ao'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import piles from './piles.json'
import { createSim, random, CLAW, CHUTE, ROOM, STEP, type Sim, type Toy } from './sim.ts'
import { letterGeometry, letterMaterial, PAINT } from './letters.ts'
import { surfaces } from './surface.ts'
import { createForm } from './form.ts'
import { createShow, type Actor, type Landing, type Stage } from './show.ts'
import { createSound } from './sound.ts'
import { createTicket, type Spaced } from './ticket.ts'
import { createPace } from './pace.ts'
import { warm } from './warm.ts'
import { FOV } from './framing.ts'
import { layout, lettering, life, progress } from './boot.ts'

const query = new URLSearchParams(location.search)
const canvas = document.getElementById('view') as HTMLCanvasElement
const { signal } = life
const small = matchMedia('(pointer: coarse)').matches
const still = matchMedia('(prefers-reduced-motion: reduce)').matches || query.has('calm')

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: query.has('shot'),
})
renderer.toneMapping = THREE.AgXToneMapping
renderer.toneMappingExposure = 1.15
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 160)

// ---- A lost context ----------------------------------------------------------
// Phones take the graphics card away from tabs in the background. three rebuilds programs, buffers and textures
// by itself; what was drawn on the card (the reflection maps) has to be drawn again here.
let lost = false,
  running = false,
  raf = 0
canvas.addEventListener(
  'webglcontextlost',
  (e) => {
    e.preventDefault()
    lost = true
    cancelAnimationFrame(raf)
  },
  { signal },
)
canvas.addEventListener(
  'webglcontextrestored',
  () => {
    lost = false
    reflect()
    if (running) start()
    else if (document.documentElement.dataset.ready) shoot()
  },
  { signal },
)

// ---- Load -------------------------------------------------------------------
const base = import.meta.env.BASE_URL
const pictures = new THREE.TextureLoader()
const picture = async (
  n: string,
  {
    repeat = false,
    srgb = false,
    mip = true,
    flip = true,
  }: { repeat?: boolean; srgb?: boolean; mip?: boolean; flip?: boolean } = {},
) => {
  const t = await pictures.loadAsync(base + n)
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.generateMipmaps = mip
  if (!mip) t.minFilter = THREE.LinearFilter
  t.flipY = flip
  t.anisotropy = 8
  return t
}
let pmrem = new THREE.PMREMGenerator(renderer)
{
  // Compiled for a linear target, which is what the reflection maps are drawn into.
  const linear = new THREE.WebGLRenderTarget(1, 1)
  renderer.setRenderTarget(linear)
  pmrem.compileEquirectangularShader()
  renderer.setRenderTarget(null)
  linear.dispose()
}
const panoramas: { data: Uint16Array<ArrayBuffer>; w: number; h: number; target: THREE.WebGLCubeRenderTarget }[] = []
function equirect({ data, w, h }: { data: Uint16Array<ArrayBuffer>; w: number; h: number }) {
  // Half floats: filtering 32-bit floats is not something every phone can do.
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType)
  t.mapping = THREE.EquirectangularReflectionMapping
  t.minFilter = t.magFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}
function prefilter(source: Parameters<typeof equirect>[0], into?: THREE.WebGLCubeRenderTarget) {
  // The prefiltered map is a cube, whatever the return type says.
  const t = equirect(source),
    target = pmrem.fromEquirectangular(t, into) as THREE.WebGLCubeRenderTarget
  t.dispose()
  return target
}
async function panorama(n: string) {
  const b = await (await fetch(base + n + '.rgbe')).arrayBuffer()
  const [w, h] = new Uint16Array(b, 0, 2),
    src = new Uint8Array(b, 4),
    data = new Uint16Array(w * h * 4),
    // oxlint-disable-next-line typescript/unbound-method -- a plain function
    half = THREE.DataUtils.toHalfFloat
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = ((h - 1 - y) * w + x) * 4,
        o = (y * w + x) * 4,
        e = 2 ** (src[i + 3] - 128) / 255
      data[o] = half(src[i] * e)
      data[o + 1] = half(src[i + 1] * e)
      data[o + 2] = half(src[i + 2] * e)
      data[o + 3] = half(1)
    }
  const target = prefilter({ data, w, h })
  panoramas.push({ data, w, h, target })
  return target.texture
}
function reflect() {
  pmrem.dispose()
  pmrem = new THREE.PMREMGenerator(renderer)
  for (const p of panoramas) prefilter(p, p.target)
  pmrem.dispose()
}
// Files light the first two bulbs, shaders the next three.
function counted<const T extends readonly unknown[]>(jobs: T) {
  let n = 0
  return jobs.map(async (j) => {
    const r = await j
    progress((++n / jobs.length) * 0.34)
    return r
  }) as unknown as { -readonly [K in keyof T]: Promise<Awaited<T[K]>> }
}
const [, model, noise, wood, glassMap, edges, wear, fill, bounce, roomMap, inside, outside] = await Promise.all(
  counted([
    R.init(),
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(base + 'machine.glb'),
    picture('noise.webp', { repeat: true }),
    picture('wood.webp', { repeat: true }),
    picture('glass.webp', { repeat: true }),
    picture('edges.png'),
    // The model's texture coordinates come from glTF, which counts rows from the top.
    picture('wear.webp', { flip: false }),
    picture('fill.webp', { flip: false }),
    picture('bounce.webp', { flip: false }),
    picture('room.webp', { srgb: true }),
    panorama('inside'),
    panorama('outside'),
    lettering,
  ]),
)
pmrem.dispose()
scene.environment = outside
performance.mark('files')

// ---- Machine ----------------------------------------------------------------
const { make, shared } = surfaces({ noise, wood, wear, fill, bounce, inside })
const parts: Record<string, THREE.Object3D> = {}
let lamps!: THREE.Mesh
const isMesh = (o: THREE.Object3D): o is THREE.Mesh<THREE.BufferGeometry, THREE.Material> => o instanceof THREE.Mesh
const standard = (o: THREE.Mesh) => o.material as THREE.MeshStandardMaterial
// The model's own materials only carry names. Ours replace them.
const placeholders = new Set<THREE.Material>()
model.scene.updateMatrixWorld(true)
// oxlint-disable-next-line unicorn/no-useless-spread -- a copy: the loop moves children out
for (const o of [...model.scene.children]) {
  const fixed = o.name === 'Case'
  o.position.set(0, 0, 0)
  o.traverse((m) => {
    if (!isMesh(m)) return
    const n = m.material.name
    placeholders.add(m.material)
    m.material = make(n, fixed)
    if (n === 'Lamp') {
      lamps = m
      m.geometry.setAttribute(
        'color',
        new THREE.BufferAttribute(new Float32Array(m.geometry.attributes.position.count * 3).fill(1), 3),
      )
    }
    if (!fixed && n !== 'Lamp') standard(m).envMap = ['Stick', 'Button'].includes(o.name) ? outside : inside
    m.castShadow = !['Lamp', 'Sign'].includes(n)
    m.receiveShadow = true
  })
  parts[o.name] = o
}
for (const m of placeholders) m.dispose()
scene.add(parts.Case, parts.Beam, parts.Trolley, parts.Hub, parts.Stick, parts.Button)
const fingers = CLAW.angles.map((a, i) => {
  const pivot = new THREE.Group(),
    f = i ? parts.Finger.clone() : parts.Finger
  f.rotation.y = -a
  pivot.add(f)
  scene.add(pivot)
  return pivot
})
parts.Stick.position.set(-2.35, -0.55, 4.8)
parts.Button.position.set(2.35, -0.5, 4.8)
let buttonGlow: THREE.MeshStandardMaterial | undefined
parts.Button.traverse((m) => {
  if (!isMesh(m)) return
  buttonGlow = standard(m)
  buttonGlow.emissive = new THREE.Color('#ff1200')
  buttonGlow.emissiveIntensity = 0
})

// Hoist cable: twisted strands drawn once, repeated along its length.
const strand = document.createElement('canvas')
strand.width = strand.height = 64
{
  const g = strand.getContext('2d')!,
    im = g.createImageData(64, 64)
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      const v = Math.abs(Math.sin(((x + y) / 64) * Math.PI * 4)) ** 0.6 * 150 + Math.random() * 26 + 12
      im.data.set([v, v * 0.96, v * 0.9, 255], (y * 64 + x) * 4)
    }
  g.putImageData(im, 0, 0)
}
const strandMap = new THREE.CanvasTexture(strand)
strandMap.wrapS = strandMap.wrapT = THREE.RepeatWrapping
strandMap.colorSpace = THREE.SRGBColorSpace
const cable = new THREE.Mesh(
  new THREE.CylinderGeometry(0.045, 0.045, 1, 12, 1, true).translate(0, -0.5, 0),
  new THREE.MeshStandardMaterial({
    color: '#6b655c',
    map: strandMap,
    bumpMap: strandMap,
    bumpScale: 1.2,
    metalness: 0.45,
    roughness: 0.62,
    envMap: inside,
  }),
)
cable.castShadow = true
scene.add(cable)

// The sign: enamel lettering on milk glass, lit unevenly from behind.
function drawn(w: number, h: number, paint: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  paint(c.getContext('2d')!, w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}
const spaced: Spaced = (g, s, x, y, gap) => {
  const w = [...s].reduce((a, c) => a + g.measureText(c).width + gap, -gap)
  let at = x - w / 2
  g.textAlign = 'left'
  for (const c of s) {
    g.fillText(c, at, y)
    at += g.measureText(c).width + gap
  }
}
const lettered = (big: string, little: string, gap: number) =>
  drawn(2048, 512, (g, w, h) => {
    g.fillStyle = '#fff'
    g.fillRect(0, 0, w, h)
    g.fillStyle = '#000'
    g.textBaseline = 'alphabetic'
    g.font = '262px "Archivo Black"'
    spaced(g, big, w / 2, 314, gap)
    g.fillRect(96, 372, w - 192, 5)
    g.font = '56px "Archivo Black"'
    spaced(g, little, w / 2, 448, 12)
  })
const words = lettered('PASSWORDS', 'ONE TRY  ·  ONE CHARACTER', 10),
  winner = lettered('WINNER', 'ONE ACCOUNT  ·  NO REFUNDS', 34)
const sign = new THREE.Mesh(
  new THREE.PlaneGeometry(7.9, 1.94),
  new THREE.ShaderMaterial({
    uniforms: { uWords: { value: words }, uNoise: { value: noise }, uOn: { value: 1 } },
    vertexShader:
      'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */ `varying vec2 v; uniform sampler2D uWords, uNoise; uniform float uOn;
      void main(){
        vec2 p = v * vec2(4.07, 1.);
        vec3 n = texture2D(uNoise, p * .23).rgb, f = texture2D(uNoise, p * 1.1).rgb;
        float ink = 1. - texture2D(uWords, v).r;
        // Old transfer letters: pinholes and a few flakes.
        ink *= 1. - .92 * smoothstep(.86, .90, f.g * .72 + n.g * .28);
        float lamps = 0.;
        for (int i = 0; i < 4; i++) { vec2 d = p - vec2(.52 + float(i) * 1.01, .52 + .05 * sin(float(i) * 9.)); lamps += (i == 2 ? .66 : 1.) * exp(-dot(d, d) * 4.6); }
        float edge = smoothstep(0., .16, v.y) * smoothstep(0., .16, 1. - v.y) * smoothstep(0., .035, v.x) * smoothstep(0., .035, 1. - v.x);
        float dirt = smoothstep(.45, .95, n.r) * .34 + (1. - edge) * .5 + smoothstep(.6, 1., texture2D(uNoise, p * vec2(.9, .06)).g) * .2;
        vec3 milk = mix(vec3(1., .50, .17), vec3(1., .73, .40), clamp(lamps, 0., 1.)) * (.42 + 1.0 * lamps) * (1. - dirt * .72) * mix(.9, 1.06, f.r);
        vec3 red = vec3(.17, .010, .006) * (.35 + lamps);
        gl_FragColor = vec4(mix(milk, red, ink) * uOn, 1.);
      }`,
  }),
)
sign.position.set(0, 8.35 + 1.525, 3.823)
scene.add(sign)

const plate = new THREE.Mesh(
  new THREE.PlaneGeometry(2.62, 1.3),
  new THREE.MeshStandardMaterial({
    color: '#050302',
    roughness: 0.75,
    envMapIntensity: 0.3,
    transparent: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    alphaMap: drawn(1024, 508, (g, w, h) => {
      g.fillStyle = '#000'
      g.fillRect(0, 0, w, h)
      g.fillStyle = '#fff'
      g.textBaseline = 'middle'
      g.textAlign = 'left'
      g.font = '112px "Archivo Black"'
      ;['MOVE', 'DROP', 'REMEMBER'].forEach((t, i) => {
        g.fillText(i + 1 + '', 96, 114 + i * 142)
        g.fillText(t, 226, 114 + i * 142)
      })
    }),
  }),
)
plate.material.alphaMap!.colorSpace = THREE.NoColorSpace
plate.rotation.x = -Math.PI / 2
plate.position.set(0, -0.62 + 0.088, 4.8)
scene.add(plate)

// ---- Glass ------------------------------------------------------------------
function pane(
  w: number,
  h: number,
  at: [number, number, number],
  turn: number,
  { seed = 0, amount = 1, rim = 0 } = {},
) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: {
        uEnv: { value: outside },
        uGlass: { value: glassMap },
        uSize: { value: new THREE.Vector3(w, h, seed) },
        uAmount: { value: new THREE.Vector2(amount, rim) },
        uWindow: { value: new THREE.Vector3(5.5, -3, rim ? 0 : 1) },
      },
      vertexShader:
        'varying vec2 v; varying vec3 vP, vN; void main(){ v = uv; vec4 p = modelMatrix * vec4(position, 1.); vP = p.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: /* glsl */ `#include <common>
        varying vec2 v; varying vec3 vP, vN; uniform samplerCube uEnv; uniform sampler2D uGlass; uniform vec3 uSize, uWindow; uniform vec2 uAmount;
        void main(){
          vec3 e = normalize(vP - cameraPosition), n = normalize(vN);
          if (dot(e, n) > 0.) n = -n;
          vec2 p = v * uSize.xy * .125 + uSize.z;
          vec3 g = texture2D(uGlass, p).rgb, h = texture2D(uGlass, p * 2.3 + .3).rgb;
          // Hands reach the lower half, dust settles at the edges.
          float hands = mix(1., .32, smoothstep(.25, .8, v.y));
          float smear = g.r * hands * uAmount.x;
          vec2 b = min(v, 1. - v) * uSize.xy;
          float edge = exp(-min(b.x, b.y) * 3.2);
          float f = .04 + .96 * pow(1. - abs(dot(e, n)), 5.);
          vec3 r = reflect(e, n + vec3(g.r - .3, h.r - .3, 0.) * .006);
          vec3 sky = textureLod(uEnv, r, smear * 2.5).rgb * f * 1.7;
          // The tall window behind the player, as a reflection that slides over the glass.
          vec3 hit = vP + r * ((46. - vP.z) / max(r.z, .05));
          vec2 q = (hit.xy - uWindow.xy) / vec2(5.2, 9.);
          q.x += q.y * .10;
          vec2 a = smoothstep(vec2(1.03), vec2(.95), abs(q)), m = smoothstep(vec2(.035), vec2(.085), abs(fract(q * vec2(1., 1.5) + .5 * vec2(1., 1.)) - .5) * vec2(1., .67) * 1.);
          float win = a.x * a.y * m.x * m.y * step(.05, r.z) * uWindow.z;
          sky += vec3(.17, .33, .66) * win * (.085 + f) * (.75 + .5 * h.r + smear * 1.4) * mix(.55, 1.15, smoothstep(-1., 1., q.y));
          float haze = smear * .040 + edge * .035 * (.4 + h.r) + g.g * .030 + h.b * .10 + g.b * .10;
          vec3 lit = vec3(1., .66, .36) * haze * (.35 + .65 * v.y) * 1.25;
          float side = smoothstep(.045, .02, min(b.x, b.y)) * uAmount.y;
          lit += vec3(.35, .42, .30) * side * .35;
          gl_FragColor = vec4(sky + lit, haze * .5 + f * .6 + side * .3);
        }`,
    }),
  )
  m.position.set(...at)
  m.rotation.y = turn
  m.renderOrder = 5
  m.userData.glass = true
  scene.add(m)
}
const { x: rx, z: rz } = ROOM
pane(8, 8.3, [0, 4.15, rz + 0.33], 0, { seed: 0.13 })
for (const s of [-1, 1]) pane(6.4, 8.3, [s * (rx + 0.33), 4.15, 0], Math.PI / 2, { seed: s * 0.4 + 0.5, amount: 0.6 })
pane(rx + CHUTE.x1, 2.1, [(-rx + CHUTE.x1) / 2, 1.15, CHUTE.z0 - 0.05], 0, { seed: 0.7, amount: 1.6, rim: 1 })
pane(rz - CHUTE.z0, 2.1, [CHUTE.x1 + 0.05, 1.15, (rz + CHUTE.z0) / 2], Math.PI / 2, { seed: 0.2, amount: 1.6, rim: 1 })

// ---- Room and light -----------------------------------------------------------
const backdrop = new THREE.Mesh(
  new THREE.PlaneGeometry(1, 1),
  new THREE.MeshBasicMaterial({ map: roomMap, depthWrite: false, toneMapped: true }),
)
backdrop.renderOrder = -1
backdrop.position.set(0, 5, -38)
scene.add(backdrop)
const key = new THREE.SpotLight(new THREE.Color(1, 0.72, 0.42), 315, 0, 1.12, 0.8, 2)
key.position.set(0.5, 7.9, 2.2)
key.target.position.set(-0.1, 0, -0.5)
key.castShadow = true
key.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
key.shadow.camera.near = 0.6
key.shadow.camera.far = 14
key.shadow.bias = -0.0006
key.shadow.normalBias = 0.025
key.shadow.radius = 4
scene.add(key, key.target)

// ---- Letters ------------------------------------------------------------------
const seedOf = +(query.get('seed') ?? Math.floor(Math.random() * 1e6))
const sim = createSim(R, { seed: seedOf, pile: piles[seedOf % piles.length] })
const rnd = random(seedOf + 5)
// Deal the colours evenly, then shuffle, so no corner turns all red.
const dealt = sim.toys
  .map((_, i) => [rnd(), PAINT[i % PAINT.length]] as const)
  .sort((a, b) => a[0] - b[0])
  .map((p) => p[1])
// All the letters in one batch, so a full machine costs one draw per pass instead of one per letter.
const paint = letterMaterial(
  { edges, noise, wood },
  sim.toys.map((t, i) => ({ ch: t.ch, colour: dealt[i] })),
  rnd,
)
paint.material.envMap = inside
const shapes = [...new Set(sim.toys.map((t) => t.ch))]
const total = (count: (g: THREE.BufferGeometry) => number) => shapes.reduce((a, ch) => a + count(letterGeometry(ch)), 0)
const letters = new THREE.BatchedMesh(
  sim.toys.length,
  total((g) => g.attributes.position.count),
  total((g) => g.index!.count),
  paint.material,
)
const shapeId = new Map(shapes.map((ch) => [ch, letters.addGeometry(letterGeometry(ch))]))
// An instance's number is its letter's place in sim.toys.
for (const t of sim.toys) letters.addInstance(shapeId.get(t.ch)!)
letters.castShadow = letters.receiveShadow = true
letters.frustumCulled = false // each letter is still culled on its own
scene.add(letters)

const ticket = createTicket({ noise, camera, spaced })
scene.add(ticket.mesh)
for (const t of [winner, ticket.map]) renderer.initTexture(t)

// ---- Picture ------------------------------------------------------------------
// With contact shadows the scene is drawn into that pass's own multisampled target, so the composer's need no samples.
const occlude = !small && !query.has('noao')
const composer = new EffectComposer(
  renderer,
  new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: occlude ? 0 : 4 }),
)
let ao: N8AOPass | null = null
if (!occlude) composer.addPass(new RenderPass(scene, camera))
else {
  // Contact shadows between letters. This pass also draws the scene itself.
  ao = new N8AOPass(scene, camera, 4, 4)
  ao.beautyRenderTarget.samples = 4
  Object.assign(ao.configuration, {
    aoRadius: 0.95,
    distanceFalloff: 0.7,
    intensity: 3.2,
    gammaCorrection: false,
    halfRes: true,
    aoSamples: 16,
    denoiseSamples: 6,
    denoiseRadius: 8,
  })
  composer.addPass(ao)
}
const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.16, 0.7, 0.95)
composer.addPass(bloom)
const output = new OutputPass()
composer.addPass(output)
const film = new ShaderPass({
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uAspect: { value: 1 },
    uCentre: { value: new THREE.Vector2(0.5, 0.5) },
  },
  vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: /* glsl */ `varying vec2 v; uniform sampler2D tDiffuse; uniform float uTime, uAspect; uniform vec2 uCentre;
    float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main(){
      vec2 d = (v - uCentre) * vec2(uAspect, 1.);
      vec3 c = texture2D(tDiffuse, v).rgb;
      c = mix(c, c * c * (3. - 2. * c), .42);
      c = max(vec3(0.), mix(vec3(dot(c, vec3(.3, .6, .1))), c, 1.22));
      c *= mix(1., .42, smoothstep(.42, 1.25, length(d)));
      float g = h(gl_FragCoord.xy + fract(uTime) * 619.) + h(gl_FragCoord.xy * 1.37 + fract(uTime * 1.7) * 311.) - 1.;
      float l = dot(c, vec3(.3, .6, .1));
      c += g * .026 * (1. - .6 * l);
      gl_FragColor = vec4(c, 1.);
    }`,
})
composer.addPass(film)

// ---- Framing --------------------------------------------------------------------
const eye = new THREE.Vector3(),
  aim = new THREE.Vector3(0, 4.05, 0),
  look = { x: 0, y: 0, tx: 0, ty: 0 }
let distance = 30,
  detail = 1
const pace = createPace()
function frame() {
  const w = innerWidth,
    h = innerHeight
  const ratio = Math.min(devicePixelRatio, small ? 1.75 : 2, Math.sqrt(2.1e6 / (w * h))) * detail
  renderer.setPixelRatio(ratio)
  renderer.setSize(w, h, false)
  composer.setPixelRatio(ratio)
  composer.setSize(w, h)
  const f = layout(),
    { t, cx, cy } = f
  distance = f.distance
  camera.aspect = w / h
  aim.y = f.aim
  camera.setViewOffset(w, h, (0.5 - cx) * w, (0.5 - cy) * h, w, h)
  film.uniforms.uAspect.value = w / h
  film.uniforms.uCentre.value.set(cx, 1 - cy)
  const depth = distance + 38,
    ph = 2 * t * depth * 1.12,
    pw = Math.max(ph * 1.6, ph * (w / h))
  backdrop.scale.set(pw, pw / 1.6, 1)
  backdrop.position.x = (0.5 - cx) * 2 * t * depth * (w / h)
  backdrop.position.y = aim.y - (0.5 - cy) * 2 * t * depth - 3
}
addEventListener('resize', frame, { signal })
const observer = new ResizeObserver(() => {
  if (innerWidth <= innerHeight) frame()
})
observer.observe(document.getElementById('form')!)
frame()

// ---- Input ----------------------------------------------------------------------
const sound = createSound()
const speaker = document.getElementById('sound') as HTMLButtonElement
const hear = (to?: boolean) => speaker.setAttribute('aria-pressed', String(sound.toggle(to)))
let asked = localStorage.getItem('sound')
speaker.addEventListener(
  'click',
  () => {
    hear()
    asked = sound.on ? 'on' : 'off'
    localStorage.setItem('sound', asked)
  },
  { signal },
)
const keys = new Set<string>(),
  drag = { on: false, id: 0, x: 0, y: 0, sx: 0, sy: 0 }
const KEYS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  KeyA: [-1, 0],
  KeyD: [1, 0],
  KeyW: [0, -1],
  KeyS: [0, 1],
}
let press = 0
// Photograph one letter under the machine's own lamp, for the tray on the board.
const booth = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 6),
  plateSize = 144
const developed = new THREE.WebGLRenderTarget(plateSize, plateSize, { type: THREE.HalfFloatType, samples: 4 })
function portrait(t: Toy) {
  const c = document.createElement('canvas'),
    n = t.id,
    raw = new Uint16Array(plateSize * plateSize * 4)
  c.width = c.height = plateSize
  // The sitter is its own instance in the batch, moved to the booth and back, so no second program is needed.
  const kept = letters.getMatrixAt(n, new THREE.Matrix4()),
    shown = sim.toys.map((_, i) => letters.getVisibleAt(i))
  const pose = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-0.03, -0.02, 0)).setPosition(0.3, 4.2, -0.2)
  const hidden: THREE.Object3D[] = []
  for (const o of scene.children)
    if (o !== letters && !(o instanceof THREE.Light) && o !== key.target && o.visible) {
      o.visible = false
      hidden.push(o)
    }
  shown.forEach((_, i) => letters.setVisibleAt(i, i === n))
  letters.setMatrixAt(n, pose)
  const shape = letterGeometry(t.ch)
  shape.computeBoundingBox()
  const box = shape.boundingBox!.clone().applyMatrix4(pose),
    mid = box.getCenter(new THREE.Vector3()),
    r = Math.max(box.max.x - box.min.x, box.max.y - box.min.y) / 2 + 0.03
  Object.assign(booth, { left: -r, right: r, top: r, bottom: -r })
  booth.updateProjectionMatrix()
  booth.position.set(mid.x, mid.y, mid.z + 3)
  renderer.setRenderTarget(developed)
  renderer.setClearColor(0, 0)
  renderer.clear()
  renderer.render(scene, booth)
  renderer.readRenderTargetPixels(developed, 0, 0, plateSize, plateSize, raw)
  renderer.setRenderTarget(null)
  renderer.setClearColor(0, 1)
  letters.setMatrixAt(n, kept)
  shown.forEach((v, i) => letters.setVisibleAt(i, v))
  hidden.forEach((o) => (o.visible = true))
  const g = c.getContext('2d')!,
    im = g.createImageData(plateSize, plateSize),
    // oxlint-disable-next-line typescript/unbound-method -- a plain function
    half = THREE.DataUtils.fromHalfFloat
  for (let y = 0; y < plateSize; y++)
    for (let x = 0; x < plateSize; x++) {
      const i = ((plateSize - 1 - y) * plateSize + x) * 4,
        o = (y * plateSize + x) * 4,
        a = Math.min(1, half(raw[i + 3]))
      // The same grade as the film pass, near enough.
      const rgb = [0, 1, 2].map((k) => {
          const v = 1 - Math.exp(-(half(raw[i + k]) / (a || 1)) * 1.5)
          return v * 0.58 + v * v * (3 - 2 * v) * 0.42
        }),
        grey = rgb[0] * 0.3 + rgb[1] * 0.6 + rgb[2] * 0.1
      for (let k = 0; k < 3; k++) im.data[o + k] = 255 * Math.max(0, grey + (rgb[k] - grey) * 1.15) ** 0.4545
      im.data[o + 3] = a * 255
    }
  g.putImageData(im, 0, 0)
  return c
}
let tries = 0
// Where a letter coming back should reach the glass, on the screen and in the machine.
const mark = new THREE.Vector3()
function landing(t: Toy): Landing {
  const at = sim.clear(),
    px = (x: number, y: number) => {
      mark.set(x, y, at.z).project(camera)
      return [((mark.x + 1) / 2) * innerWidth, ((1 - mark.y) / 2) * innerHeight]
    }
  const [x, y] = px(at.x, at.y),
    unit = px(at.x + 1, at.y)[0] - x,
    g = letterGeometry(t.ch)
  g.computeBoundingBox()
  const b = g.boundingBox!
  return {
    x,
    y,
    size: (Math.max(b.max.x - b.min.x, b.max.y - b.min.y) + 0.06) * unit,
    drop: (vy = 0, vx = 0) => {
      sim.giveBack(t, {
        at,
        vx: THREE.MathUtils.clamp(vx / unit, -2, 5),
        vy: THREE.MathUtils.clamp(-vy / unit, -12, -2),
      })
    },
  }
}
const show = createShow({
  lamps,
  sign: sign.material,
  words,
  winner,
  key,
  gain: shared.uGain,
  ticket,
  sound,
  landing,
  still,
})
// The picture behind the button: the winner's sign, the machine and the ticket, without the form.
function save() {
  if (lost) return
  shoot(performance.now())
  canvas.toBlob(
    (b) => {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(b!)
      a.download = 'golden-ticket.jpg'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 5000)
    },
    'image/jpeg',
    0.92,
  )
}
const form = createForm({
  picture: portrait,
  still,
  giveBack: (t: Toy) => sim.giveBack(t),
  bow: (cast: Actor[], stage: Stage, end: () => void) => show.bow(cast, stage, end),
  win: (end: () => void) => show.win({ tries, number: String(100000 + Math.floor(Math.random() * 899999)) }, end),
  save,
  focus: () => canvas.focus(),
  buzz: () => {
    if (!sound.on && asked !== 'off') hear(true)
    sound.buzz()
  },
  signal,
})
// On the dev server, add ?cheat to the address to win a whole password with one press. For looking at the endings.
let word: string | null = null
function cheat() {
  if (show.busy || form.value) return
  const pile = sim.toys.filter((t) => t.state === 'pile'),
    take = (ok: (t: Toy) => boolean) => pile.splice(pile.findIndex(ok), 1)[0]
  const won = word
    ? [...word].map((c) => take((t) => t.ch === c))
    : [/[A-Z]/, /[A-Z]/, /\d/, /[A-Z]/, /[^A-Z0-9]/, /[A-Z]/, /\d/, /[A-Z]/].map((r) => take((t) => r.test(t.ch)))
  won.forEach((t) => {
    t.state = 'out'
    t.body.setEnabled(false)
    form.add(t)
  })
  word = form.value
}
function drop() {
  press = 1
  // An arcade machine makes noise when you touch it, unless you've told it not to.
  if (!sound.on && asked !== 'off') hear(true)
  if (import.meta.env.DEV && query.has('cheat')) return cheat()
  if (sim.drop()) {
    sound.click()
    tries++
  }
}
addEventListener(
  'keydown',
  (e) => {
    const target = e.target as HTMLElement
    if (e.metaKey || e.ctrlKey || e.altKey || target.id === 'email') return
    const inField = target.id === 'password'
    if (KEYS[e.code] && !(inField && e.code.startsWith('Key'))) {
      keys.add(e.code)
      e.preventDefault()
    } else if (e.code === 'Space' && target.tagName !== 'BUTTON') {
      e.preventDefault()
      if (!e.repeat) drop()
    }
  },
  { signal },
)
addEventListener('keyup', (e) => keys.delete(e.code), { signal })
addEventListener(
  'blur',
  () => {
    keys.clear()
    drag.on = false
  },
  { signal },
)
const ray = new THREE.Raycaster(),
  spot = new THREE.Vector2(),
  bulk = new THREE.Sphere(new THREE.Vector3(2.35, -0.35, 4.8), small ? 1.1 : 0.8)
const overButton = (e: PointerEvent) => {
  spot.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2)
  ray.setFromCamera(spot, camera)
  return ray.ray.intersectsSphere(bulk)
}
canvas.addEventListener(
  'pointerdown',
  (e) => {
    canvas.focus({ preventScroll: true })
    if (overButton(e)) return drop()
    if (drag.on) return
    Object.assign(drag, { on: true, id: e.pointerId, sx: e.clientX, sy: e.clientY, x: 0, y: 0 })
    canvas.setPointerCapture(e.pointerId)
  },
  { signal },
)
canvas.addEventListener(
  'pointermove',
  (e) => {
    if (drag.on && e.pointerId === drag.id) {
      const dx = (e.clientX - drag.sx) / 46,
        dy = (e.clientY - drag.sy) / 46,
        l = Math.max(1, Math.hypot(dx, dy))
      drag.x = dx / l
      drag.y = dy / l
    }
    if (e.pointerType === 'mouse') {
      canvas.style.cursor = overButton(e) ? 'pointer' : drag.on ? 'grabbing' : 'grab'
      look.tx = spot.x
      look.ty = spot.y
    }
  },
  { signal },
)
const letGo = (e: PointerEvent) => {
  if (e.pointerId === drag.id) Object.assign(drag, { on: false, x: 0, y: 0 })
}
canvas.addEventListener('pointerup', letGo, { signal })
canvas.addEventListener('pointercancel', letGo, { signal })

// ---- Run ------------------------------------------------------------------------
const tilt = { x: 0, z: 0 },
  from = new THREE.Vector3(),
  to = new THREE.Vector3(),
  down = new THREE.Vector3(0, -1, 0),
  way = new THREE.Vector3()
function events() {
  for (const e of sim.events.splice(0)) {
    if (e.type === 'knock') sound.knock(e.force)
    else if (e.type === 'prize') sound.note(...form.add(e.toy))
    else if (e.type === 'lost') {
      form.lost(e.took, sim.claw.misses)
      if (!e.took) sound.miss()
    } else if (e.type === 'slip') sound.slip()
    else if (e.type === 'close') sound.snap()
    else if (['release', 'bump', 'carry'].includes(e.type)) sound.clunk()
  }
}
const rested: boolean[] = [],
  pose = new THREE.Matrix4(),
  one = new THREE.Vector3(1, 1, 1),
  at = new THREE.Vector3(),
  lie = new THREE.Quaternion()
// Pass `all` after running many steps at once: a letter may have moved and gone back to sleep unseen.
function place(all = false) {
  const c = sim.claw,
    h = sim.hub.translation(),
    q = sim.hub.rotation()
  parts.Beam.position.set(0, 7.96, c.z)
  parts.Trolley.position.set(c.x, 8.06, c.z)
  parts.Hub.position.copy(h)
  parts.Hub.quaternion.copy(q)
  sim.fingers.forEach((f, i) => {
    fingers[i].position.copy(f.body.translation())
    fingers[i].quaternion.copy(f.body.rotation())
  })
  from.set(c.x, 7.62, c.z)
  to.set(0, 0.62, 0).applyQuaternion(parts.Hub.quaternion).add(parts.Hub.position)
  way.subVectors(to, from)
  const l = way.length()
  cable.position.copy(from)
  cable.quaternion.setFromUnitVectors(down, way.divideScalar(l))
  cable.scale.y = l
  strandMap.repeat.set(1, l * 5)
  sim.toys.forEach((t, i) => {
    const out = t.state === 'out'
    letters.setVisibleAt(i, !out)
    // Letters out of play or fast asleep are where they were last put.
    const asleep = !out && t.body.isSleeping()
    if (!out && !(asleep && rested[i] && !all))
      letters.setMatrixAt(i, pose.compose(at.copy(t.body.translation()), lie.copy(t.body.rotation()), one))
    rested[i] = asleep
  })
}
let last = 0,
  debt = 0
function start() {
  cancelAnimationFrame(raf)
  if (lost) return
  raf = requestAnimationFrame((t) => {
    last = t
    tick(t)
  })
}
function tick(now: number) {
  const gap = now - last,
    dt = Math.min(gap / 1000, 1 / 20)
  const sharp = pace(gap)
  if (sharp !== null) {
    detail = sharp
    frame()
  }
  last = now
  let x = drag.x,
    z = drag.y
  for (const k of keys) {
    x += KEYS[k][0]
    z += KEYS[k][1]
  }
  const l = Math.max(1, Math.hypot(x, z))
  sim.input.x = x / l
  sim.input.z = z / l
  debt += dt
  while (debt >= STEP) {
    sim.step()
    debt -= STEP
  }
  show.step(dt)
  events()
  place()
  const c = sim.claw,
    moving = Math.min(1, Math.hypot(c.vx, c.vz) / 2.6),
    winch = ['drop', 'lift'].includes(c.phase) ? 1 : 0
  sound.motor(Math.max(moving * 0.8, winch), winch ? (c.phase === 'lift' ? 1.25 : 1.6) : 0.7 + moving * 0.5)
  const ease = 1 - Math.exp(-dt * 16)
  tilt.x += (sim.input.x * 0.3 - tilt.x) * ease
  tilt.z += (sim.input.z * 0.3 - tilt.z) * ease
  parts.Stick.rotation.set(tilt.z, 0, -tilt.x)
  press = Math.max(0, press - dt * 5)
  parts.Button.position.y = -0.5 - Math.min(1, press * 1.6) * 0.13
  const ready = c.phase === 'ready'
  if (buttonGlow)
    buttonGlow.emissiveIntensity +=
      ((ready ? 0.2 + 0.05 * Math.sin(now / 480) : 0.015) - buttonGlow.emissiveIntensity) * (1 - Math.exp(-dt * 9))
  if (!still) {
    const s = 1 - Math.exp(-dt * 3.2)
    look.x += (look.tx - look.x) * s
    look.y += (look.ty - look.y) * s
  }
  shoot(now)
  if (!query.has('shot')) raf = requestAnimationFrame(tick)
}
function shoot(now = 0) {
  eye.set(look.x * 2.1 + 0.4, aim.y + 5.1 + look.y * 1.0, distance)
  camera.position.copy(eye)
  camera.lookAt(aim)
  film.uniforms.uTime.value = now / 1000
  composer.render()
}
if (query.has('bare'))
  document.querySelectorAll<HTMLElement>('main, #how, #sound').forEach((e) => (e.style.display = 'none'))
place()
performance.mark('built')
{
  const quads: THREE.Material[] = [
    bloom.materialHighPassFilter,
    ...bloom.separableBlurMaterials,
    bloom.compositeMaterial,
    bloom.blendMaterial,
  ]
  // The occlusion pass keeps its full-screen quads to itself, so look for anything holding a shader.
  if (ao)
    for (const v of Object.values(ao) as unknown[])
      if (typeof v === 'object' && v && 'material' in v && v.material instanceof THREE.ShaderMaterial)
        quads.push(v.material)
  const warming = warm(renderer, { scene, camera, target: composer.renderTarget1, quads, last: [film.material] }, (p) =>
    progress(0.34 + p * 0.5),
  )
  // Meanwhile the claw opens and stops swinging, as it hangs in the still.
  for (let i = 0; i < 1.2 / STEP; i++) sim.step()
  sim.events.length = 0
  place()
  await warming
}
shoot()
performance.mark('first picture ' + renderer.info.programs?.length)
progress(1)
canvas.classList.add('on')
void Promise.allSettled(canvas.getAnimations().map((a) => a.finished)).then(() =>
  document.getElementById('wait')?.remove(),
)
if (query.has('shot')) canvas.style.transition = 'none'
form.help = small ? 'Drag anywhere to move. Tap the red button to drop.' : 'Use the claw machine to pick each one.'
// Runs the machine ahead without waiting for the screen. Handy for tests and recordings.
const advance = (seconds: number, until?: (s: Sim) => unknown) => {
  for (let i = 0; i < seconds / STEP; i++) {
    sim.step()
    show.step(STEP)
    events()
    if (until?.(sim)) break
  }
  place(true)
  return sim.claw.phase
}
// The bulbs in the head, in machine units (see scene/machine.js).
const bulbs = parts.Case ? [...Array(6)].map((_, i): [number, number, number] => [-3.25 + i * 1.3, 7.9, 2.78]) : []
const dim = (k: number) => shared.uGain.value.multiplyScalar(k)
// ---- Teardown -----------------------------------------------------------------
function dispose() {
  running = false
  cancelAnimationFrame(raf)
  life.abort()
  observer.disconnect()
  sound.close()
  const textures = [
    noise,
    wood,
    glassMap,
    edges,
    wear,
    fill,
    bounce,
    roomMap,
    strandMap,
    words,
    winner,
    ticket.map,
    plate.material.alphaMap,
    paint.coats,
  ]
  scene.traverse((o) => {
    if (!isMesh(o)) return
    o.geometry.dispose()
    o.material.dispose()
  })
  letters.dispose()
  for (const t of textures) t?.dispose()
  for (const p of panoramas) p.target.dispose()
  for (const pass of composer.passes) pass.dispose()
  composer.dispose()
  developed.dispose()
  key.dispose()
  renderer.dispose()
  sim.world.free()
}
import.meta.hot?.dispose(dispose)

const handles = {
  parts,
  sign,
  lettered,
  lamps,
  film,
  backdrop,
  buttonGlow,
  shared,
  sound,
  frame,
  layout,
  show,
  ticket,
  bulbs,
  dim,
  advance,
  sim,
  scene,
  camera,
  renderer,
  composer,
  shoot,
  place,
  form,
  key,
  bloom,
  THREE,
  look,
  get distance() {
    return distance
  },
  set distance(v: number) {
    distance = v
  },
  aim,
  dispose,
}
export type Handles = typeof handles
window.claw = handles
if (!query.has('shot')) {
  running = true
  start()
}
document.documentElement.dataset.ready = 'true'
