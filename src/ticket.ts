// The golden ticket: stamped foil, printed on the spot with how many tries it took.
import * as THREE from 'three'
const W = 2048,
  H = 960
export interface Facts {
  tries: number
  number: string
}
export type Spaced = (g: CanvasRenderingContext2D, s: string, x: number, y: number, gap: number) => void

export function createTicket({
  noise,
  camera,
  spaced,
}: {
  noise: THREE.Texture
  camera: THREE.Camera
  spaced: Spaced
}) {
  const c = document.createElement('canvas'),
    g = c.getContext('2d', { willReadFrequently: false })!
  c.width = W
  c.height = H
  // Red: how high the foil stands. Green: ink. Blue: the paper's outline.
  const map = new THREE.CanvasTexture(c)
  map.anisotropy = 8
  function draw({ tries, number }: Facts) {
    g.globalCompositeOperation = 'source-over'
    g.fillStyle = '#000'
    g.fillRect(0, 0, W, H)
    const add = (colour: string, fn: () => void) => {
      g.globalCompositeOperation = 'lighter'
      g.fillStyle = g.strokeStyle = colour
      fn()
    }
    // Outline with a bite out of each corner and a row of perforations at the torn ends.
    add('#00f', () => {
      g.beginPath()
      const m = 26,
        r = 74
      g.moveTo(m + r, m)
      g.lineTo(W - m - r, m)
      g.arc(W - m, m, r, Math.PI, Math.PI / 2, true)
      g.lineTo(W - m, H - m - r)
      g.arc(W - m, H - m, r, -Math.PI / 2, Math.PI, true)
      g.lineTo(m + r, H - m)
      g.arc(m, H - m, r, 0, -Math.PI / 2, true)
      g.lineTo(m, m + r)
      g.arc(m, m, r, Math.PI / 2, 0, true)
      g.fill()
    })
    const frame = (d: number, w: number) => {
      g.lineWidth = w
      const r = 74 + d - 26
      g.beginPath()
      g.moveTo(d + r, d)
      g.lineTo(W - d - r, d)
      g.arc(W - d, d, r, Math.PI, Math.PI / 2, true)
      g.lineTo(W - d, H - d - r)
      g.arc(W - d, H - d, r, -Math.PI / 2, Math.PI, true)
      g.lineTo(d + r, H - d)
      g.arc(d, H - d, r, 0, -Math.PI / 2, true)
      g.lineTo(d, d + r)
      g.arc(d, d, r, Math.PI / 2, 0, true)
      g.stroke()
    }
    add('#900', () => frame(68, 12))
    add('#0f0', () => frame(92, 5))
    g.textBaseline = 'alphabetic'
    const line = (s: string, y: number, size: number, gap: number) => {
      g.font = `${size}px "Archivo Black"`
      spaced(g, s, W / 2, y, gap)
    }
    add('#0f0', () => {
      line('ADMIT ONE ACCOUNT', 236, 74, 20)
      line(tries < 2 ? 'WON IN ONE TRY' : `WON IN ${tries} TRIES`, 712, 78, 14)
      line(`EXPIRES IN 30 DAYS  ·  NO. ${number}`, 812, 58, 8)
      g.fillRect(300, 284, W - 600, 5)
      g.fillRect(300, 610, W - 600, 5)
    })
    // The name is both raised and printed.
    let size = 250
    do {
      g.font = `${(size -= 4)}px "Archivo Black"`
    } while (g.measureText('GOLDEN TICKET').width + 12 * 6 > W - 400)
    add('#c00', () => spaced(g, 'GOLDEN TICKET', W / 2, 446 + size * 0.36, 6))
    add('#0f0', () => spaced(g, 'GOLDEN TICKET', W / 2, 446 + size * 0.36, 6))
    map.needsUpdate = true
  }
  const wide = 5.3,
    high = (wide * H) / W
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: map },
      uNoise: { value: noise },
      uBend: { value: 0 },
      uPixel: { value: new THREE.Vector2(1 / W, 1 / H) },
    },
    vertexShader: /* glsl */ `varying vec2 v; varying vec3 vN, vT, vB, vP; uniform float uBend;
      void main(){
        v = uv;
        vec3 p = position;
        // A gentle roll, as if it had just come off a reel.
        float a = p.y * uBend;
        float s = abs(uBend) < .001 ? p.y : sin(a) / uBend, d = abs(uBend) < .001 ? 0. : (1. - cos(a)) / uBend;
        p.y = s; p.z += d;
        vN = normalize(mat3(modelMatrix) * vec3(0., -sin(a), cos(a)));
        vT = normalize(mat3(modelMatrix) * vec3(1., 0., 0.));
        vB = cross(vN, vT);
        vec4 w = modelMatrix * vec4(p, 1.);
        vP = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `varying vec2 v; varying vec3 vN, vT, vB, vP; uniform sampler2D uMap, uNoise; uniform vec2 uPixel;
      float box(vec2 p, vec2 c, vec2 s, float soft){ vec2 q = smoothstep(s + soft, s - soft, abs(p - c)); return q.x * q.y; }
      // What gold has to look at here: a row of bulbs overhead, a warm shelf, a cold window.
      vec3 room(vec3 r, float rough){
        vec2 p = r.xy / (abs(r.z) + .35);
        vec3 c = mix(vec3(.030, .013, .005), vec3(.16, .085, .035), smoothstep(-.8, .8, p.y));
        // Separate bulbs melt into a bar as the foil gets duller.
        float row = .55 + .45 * cos(p.x * 12.);
        c += vec3(2.7, 2.0, 1.25) * box(p, vec2(.05, .40), vec2(1.3, .07), .13 + rough) * mix(row, .6, smoothstep(.05, .25, rough));
        c += vec3(1.5, .85, .38) * box(p, vec2(.62, -.02), vec2(.05, .8), .10 + rough);
        c += vec3(.20, .42, .95) * box(p, vec2(-.72, .05), vec2(.10, .5), .06 + rough);
        c += vec3(.85, .50, .22) * box(p, vec2(-.1, -.26), vec2(.8, .035), .09 + rough);
        return c;
      }
      void main(){
        vec4 m = texture2D(uMap, v);
        if (m.b < .5) discard;
        vec2 e = uPixel * 2.2;
        float hx = texture2D(uMap, v + vec2(e.x, 0.)).r - texture2D(uMap, v - vec2(e.x, 0.)).r;
        float hy = texture2D(uMap, v + vec2(0., e.y)).r - texture2D(uMap, v - vec2(0., e.y)).r;
        vec2 p = v * vec2(2.13, 1.);
        vec3 n1 = texture2D(uNoise, p * .33).rgb, n2 = texture2D(uNoise, p * 1.3 + .2).rgb, n3 = texture2D(uNoise, p * 5.).rgb;
        // Foil is never flat: broad waves, then handling, then grain.
        // Foil bows across its whole width, with slow dents in it, so highlights slide instead of speckle.
        vec2 q = v - .5;
        vec2 wave = vec2(q.x * .50 + q.y * .22, q.y * .42 - q.x * .16) + vec2(sin(p.x * 2.6 + p.y * 1.7), cos(p.y * 3.4 - p.x * 1.4)) * .055 + (n1.rg - .5) * .05 + (n2.rb - .5) * .022 + (n3.rg - .5) * .022;
        vec3 n = normalize(vN * (gl_FrontFacing ? 1. : -1.) + vT * (wave.x - hx * 1.1) + vB * (wave.y - hy * 1.1));
        vec3 r = reflect(normalize(vP - cameraPosition), n);
        float worn = smoothstep(.55, .95, n2.g * .7 + n3.r * .3) * .7;
        vec3 gold = mix(vec3(1., .52, .065), vec3(.70, .31, .04), worn);
        vec3 c = room(r, .03 + .16 * worn) * gold * 1.15 + gold * .10;
        // Sparks where a grain happens to face the bulbs.
        c += vec3(1., .8, .45) * smoothstep(.80, .93, n3.b) * smoothstep(.5, 1.3, dot(room(normalize(r + (n3 - .5) * .5), .1), vec3(.33))) * .55;
        // Bright, but not so bright that its glow fogs the print.
        c *= 1.15 / (1.15 + max(c.r, c.g) * .8);
        float ink = smoothstep(.35, .65, m.g) * (1. - .7 * smoothstep(.88, .95, n2.g * .7 + n3.r * .3));
        c = mix(c, vec3(.030, .003, .002) + c * .012, ink);
        gl_FragColor = vec4(c, 1.);
      }`,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, high, 1, 24), mat)
  mesh.visible = false
  const slot = new THREE.Vector3(),
    near = new THREE.Vector3(),
    q0 = new THREE.Quaternion(),
    q1 = new THREE.Quaternion(),
    e = new THREE.Euler()
  // out: how much has been fed. free: how far it has come towards the player. t: time since it settled.
  function place(out: number, free: number, t: number) {
    // Whatever part of the curl is at the slot stays at the slot, so the paper never cuts through the window's rail.
    const at = high / 2 - out * high,
      bend = mix(0.1, 0.28, out)
    slot.set(0, -0.72 - at, 4 + at * 0.05 - (at * at * bend) / 2)
    near.set(0, 5.9, 13)
    const k = 1 - Math.pow(1 - free, 3),
      over = Math.sin(free * Math.PI) * (1 - free)
    mesh.position.lerpVectors(slot, near, k)
    mesh.position.y += Math.sin(k * Math.PI) * 0.5 + 0.05 * Math.sin(t * 1.1) * Math.min(1, t)
    q0.setFromEuler(e.set(-0.05, 0, 0))
    // Faces the player, then drifts a little so the light keeps moving over it.
    const sway = Math.min(1, t * 0.6)
    q1.copy(camera.quaternion).multiply(
      q0.setFromEuler(
        e.set(
          -0.03 + 0.09 * Math.sin(t * 0.8) * sway,
          0.2 * Math.sin(t * 0.55) * sway - over * 0.9,
          -0.035 + over * 0.35,
        ),
      ),
    )
    q0.setFromEuler(e.set(-0.05, 0, 0))
    mesh.quaternion.slerpQuaternions(q0, q1, k)
    mat.uniforms.uBend.value = mix(bend, 0.07, k)
  }
  const mix = (a: number, b: number, t: number) => a + (b - a) * t
  draw({ tries: 1, number: '000000' })
  return { mesh, place, map, print: draw, mat }
}
