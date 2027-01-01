// Chunky wooden letters: rounded blanks, a coat of enamel, and years of knocks.
import * as THREE from 'three'
import font, { type Point } from './font.ts'

const R = 0.055,
  FILLET = 0.035,
  H = font.depth / 2

function soften(c: Point[]) {
  // Replace sharp corners with a small arc, as a router bit would leave them.
  const out: Point[] = []
  c.forEach((p, i) => {
    const a = c[(i + c.length - 1) % c.length],
      b = c[(i + 1) % c.length]
    const u = [a[0] - p[0], a[1] - p[1]],
      v = [b[0] - p[0], b[1] - p[1]]
    const lu = Math.hypot(...u),
      lv = Math.hypot(...v)
    const cos = (u[0] * v[0] + u[1] * v[1]) / (lu * lv)
    if (cos < -0.86) {
      out.push(p)
      return
    }
    const t = Math.min(FILLET, lu * 0.45, lv * 0.45)
    const s = [p[0] + (u[0] / lu) * t, p[1] + (u[1] / lu) * t],
      e = [p[0] + (v[0] / lv) * t, p[1] + (v[1] / lv) * t]
    for (let k = 0; k <= 4; k++) {
      const q = k / 4
      out.push([0, 1].map((j) => (1 - q) ** 2 * s[j] + 2 * q * (1 - q) * p[j] + q * q * e[j]))
    }
  })
  return out.filter((p, i) => {
    const q = out[(i + 1) % out.length]
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4
  })
}

const store = new Map<string, THREE.BufferGeometry>()
const vec = (p: Point) => new THREE.Vector2(p[0], p[1])
export function letterGeometry(ch: string) {
  const made = store.get(ch)
  if (made) return made
  const g = font.glyphs[ch]
  const pos: number[] = [],
    nor: number[] = [],
    idx: number[] = []
  const area = (c: Point[]) => THREE.ShapeUtils.area(c.map(vec))
  const loops = g.fine.map((c, i) => {
    let p = soften(c)
    // Outside loops run anticlockwise, holes clockwise, so the normal is always to the right.
    if (area(p) > 0 !== g.solid[i]) p = p.reverse()
    const n = p.map((q, k) => {
      const a = p[(k + p.length - 1) % p.length],
        b = p[(k + 1) % p.length]
      const e1 = [q[0] - a[0], q[1] - a[1]],
        e2 = [b[0] - q[0], b[1] - q[1]]
      const l1 = Math.hypot(...e1),
        l2 = Math.hypot(...e2)
      const m = [e1[1] / l1 + e2[1] / l2, -e1[0] / l1 - e2[0] / l2]
      const l = Math.hypot(...m) || 1
      return [m[0] / l, m[1] / l, Math.min(1.5, 2 / l)]
    })
    return { p, n, solid: g.solid[i] }
  })
  const S = 5
  for (const { p, n } of loops) {
    const rows = []
    for (let k = 0; k <= S * 2 + 1; k++) {
      const front = k > S
      const f = front ? ((k - S - 1) / S) * (Math.PI / 2) : ((k - S) / S) * (Math.PI / 2)
      const inset = R * (1 - Math.cos(f)),
        z = (front ? H - R : R - H) + R * Math.sin(f)
      rows.push(pos.length / 3)
      p.forEach((q, i) => {
        pos.push(q[0] - n[i][0] * inset * n[i][2], q[1] - n[i][1] * inset * n[i][2], z)
        nor.push(n[i][0] * Math.cos(f), n[i][1] * Math.cos(f), Math.sin(f))
      })
    }
    for (let k = 0; k < rows.length - 1; k++)
      for (let i = 0; i < p.length; i++) {
        const j = (i + 1) % p.length,
          a = rows[k],
          b = rows[k + 1]
        idx.push(a + i, a + j, b + j, a + i, b + j, b + i)
      }
  }
  type Loop = (typeof loops)[number]
  const caps = loops.map(({ p, n }) =>
    p.map((q, i) => new THREE.Vector2(q[0] - n[i][0] * R * n[i][2], q[1] - n[i][1] * R * n[i][2])),
  )
  loops.forEach((l, i) => {
    if (!l.solid) return
    const single = g.solid.filter(Boolean).length === 1
    const holes = single ? caps.filter((_, j) => !loops[j].solid) : []
    const flat = [...caps[i], ...holes.flat()]
    // Cut the face from the clean outline. Pulled in by the rounding, sharp corners cross over themselves and confuse it.
    const clean = (l: Loop) => l.p.map(vec)
    const tri = THREE.ShapeUtils.triangulateShape(clean(l), single ? loops.filter((h) => !h.solid).map(clean) : [])
    for (const side of [1, -1]) {
      const base = pos.length / 3
      flat.forEach((q) => {
        pos.push(q.x, q.y, side * H)
        nor.push(0, 0, side)
      })
      for (const [a, b, c] of tri) {
        const ccw =
          (flat[b].x - flat[a].x) * (flat[c].y - flat[a].y) - (flat[b].y - flat[a].y) * (flat[c].x - flat[a].x) > 0
        if (ccw === side > 0) idx.push(base + a, base + b, base + c)
        else idx.push(base + a, base + c, base + b)
      }
    }
  })
  if (g.dowel) {
    const [x, y0, y1] = g.dowel,
      base = pos.length / 3,
      n = 20
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2
      for (const y of [y0, y1]) {
        pos.push(x + Math.cos(a) * 0.085, y, Math.sin(a) * 0.085)
        nor.push(Math.cos(a), 0, Math.sin(a))
      }
    }
    for (let i = 0; i < n; i++) {
      const a = base + i * 2
      idx.push(a, a + 1, a + 3, a, a + 3, a + 2)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  geo.setIndex(idx)
  store.set(ch, geo)
  return geo
}

export const PAINT = ['#6e0d06', '#a86203', '#0f3d58', '#b9a678', '#1a4427', '#8a2a03', '#1b1e22'].map(
  (c) => new THREE.Color(c),
)

interface Textures {
  edges: THREE.Texture
  noise: THREE.Texture
  wood: THREE.Texture
}
// One material for every letter, so they draw as one batch. What differs between them sits in a small
// texture, a row per instance: paint and atlas cell, then the four seeds.
export function letterMaterial(
  { edges, noise, wood }: Textures,
  letters: { ch: string; colour: THREE.Color }[],
  seed: () => number,
) {
  const own = new Float32Array(letters.length * 8)
  letters.forEach(({ ch, colour }, i) =>
    own.set([colour.r, colour.g, colour.b, font.glyphs[ch].cell, seed(), seed(), seed(), seed()], i * 8),
  )
  const coats = new THREE.DataTexture(own, 2, letters.length, THREE.RGBAFormat, THREE.FloatType)
  coats.needsUpdate = true
  const uniforms = {
    uEdges: { value: edges },
    uNoise: { value: noise },
    uWood: { value: wood },
    uGrid: { value: new THREE.Vector4(font.cols, font.rows, font.span, font.range) },
    uCoats: { value: coats },
  }
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform highp sampler2D uCoats; flat varying vec4 vPaint, vSeed;\nvarying vec3 vAt; varying vec3 vOn;',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vAt = position; vOn = normal;
int who = int(getIndirectIndex(gl_DrawID));
vPaint = texelFetch(uCoats, ivec2(0, who), 0); vSeed = texelFetch(uCoats, ivec2(1, who), 0);`,
      )
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
          varying vec3 vAt; varying vec3 vOn;
          uniform sampler2D uEdges, uNoise, uWood; uniform vec4 uGrid;
          flat varying vec4 vPaint, vSeed;
          #define uPaint vPaint.rgb
          #define uCell vPaint.a
          #define uSeed vSeed
          const float H = ${H.toFixed(3)};
          float sdf(vec2 p){
            vec2 q = p / uGrid.z + .5; q.y = 1. - q.y;
            q = clamp(q, .004, .996);
            vec2 c = vec2(mod(uCell, uGrid.x), floor(uCell / uGrid.x));
            vec2 uv = (c + q) / uGrid.xy;
            return texture2D(uEdges, vec2(uv.x, 1. - uv.y)).r * uGrid.w;
          }
          struct Coat { vec3 colour; float rough; float height; };
          Coat coat(vec3 p, vec3 n){
            vec3 w = pow(abs(n), vec3(6.)); w /= w.x + w.y + w.z;
            vec3 o = p + uSeed.xyz * 9.;
            // Three planar projections, all at true scale.
            vec3 na = texture2D(uNoise, o.xy * .33).rgb * w.z + texture2D(uNoise, o.zy * .33 + .37).rgb * w.x + texture2D(uNoise, o.xz * .33 + .71).rgb * w.y;
            vec3 nb = texture2D(uNoise, o.xy * 1.7).rgb * w.z + texture2D(uNoise, o.zy * 1.7).rgb * w.x + texture2D(uNoise, o.xz * 1.7).rgb * w.y;
            // The grain runs up each letter and shows as end grain on top.
            vec3 wd = texture2D(uWood, o.yx * vec2(.32, .55)).rgb * w.z + texture2D(uWood, o.yz * vec2(.32, .55)).rgb * w.x + texture2D(uWood, o.xz * 1.3).rgb * w.y;
            float d = sdf(p.xy), dz = H - abs(p.z);
            float edge = max(d, dz);
            float age = mix(.55, 1.25, uSeed.w);
            // Corners lose paint first, in bites; faces lose it in a few deeper chips.
            float bite = na.g * .80 + nb.g * .20;
            float worn = (bite - .66) * .34 * age + (na.r - .5) * .05;
            float rim = smoothstep(.0, .006, worn + .010 - edge * .55);
            float chip = smoothstep(.0, .012, na.g * .85 + nb.g * .15 + na.r * .10 - mix(1.06, 1.0, uSeed.w));
            float rub = smoothstep(.72, 1., na.r) * smoothstep(.45, .8, wd.r) * .75;
            float scuff = smoothstep(.35, .8, wd.b) * smoothstep(.4, .7, na.r);
            float bare = clamp(max(rim, chip) + scuff * .55 + rub * .35, 0., 1.);
            float primer = clamp(smoothstep(.0, .006, worn + .019 - edge * .55) - rim, 0., 1.);
            vec3 timber = mix(vec3(.30,.165,.075), vec3(.62,.40,.205), wd.r) * (1. - .55 * wd.g);
            timber *= mix(.62, 1.05, nb.r);
            // Old enamel: faded in patches, dirtier toward the edges, brush marks along the grain.
            vec3 paint = uPaint * mix(.72, 1.14, na.r) * mix(.93, 1.05, nb.b);
            paint = mix(paint, vec3(dot(paint, vec3(.3,.6,.1))) * vec3(1.06,1.,.9), .16 * na.r);
            paint *= 1. - .22 * wd.g;
            float grime = smoothstep(.45, .95, na.b * .3 + na.r * .7) * .38 + smoothstep(.14, .0, edge) * .16;
            paint = mix(paint, vec3(.045,.032,.02), grime * .62);
            vec3 c = mix(paint, vec3(.50,.45,.36), primer * .7);
            c = mix(c, timber, bare);
            Coat k;
            k.colour = c;
            k.rough = mix(mix(.30, .56, na.r) + nb.b * .10 + grime * .22, .86, bare);
            k.height = (1. - max(rim, chip)) * .0085 + (1. - bare) * (wd.r * .0022 + nb.r * .0016) + bare * (wd.r * .006 - wd.g * .005) - wd.b * .0035;
            return k;
          }`,
      )
      .replace('#include <color_fragment>', 'Coat k = coat(vAt, normalize(vOn)); diffuseColor.rgb = k.colour;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = k.rough;')
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
          { vec3 sx = dFdx(vViewPosition), sy = dFdy(vViewPosition);
            float hx = dFdx(k.height), hy = dFdy(k.height);
            vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
            float det = dot(sx, r1);
            vec3 g = sign(det) * (hx * r1 + hy * r2);
            normal = normalize(abs(det) * normal + g); }`,
      )
  }
  m.customProgramCacheKey = () => 'letter'
  return { material: m, coats }
}
