// Worn enamel, steel, brass and timber for everything modelled in Baku.
import * as THREE from 'three'
import light from './light.json' with { type: 'json' }

const KIND: Record<string, [kind: number, colour: string]> = {
  Oxblood: [0, '#4d0d0a'],
  Cream: [0, '#a8905f'],
  Boards: [1, '#38524d'],
  Steel: [2, '#a8a298'],
  Dark: [3, '#35322e'],
  Brass: [2, '#b98a40'],
  Plate: [6, '#e0a94e'],
  Bakelite: [4, '#5c0503'],
  Rubber: [5, '#0b0b0b'],
  Floor: [1, '#4a3320'],
}

interface Maps {
  noise: THREE.Texture
  wood: THREE.Texture
  wear: THREE.Texture
  fill: THREE.Texture
  bounce: THREE.Texture
  inside: THREE.Texture
}
export function surfaces({ noise, wood, wear, fill, bounce, inside }: Maps) {
  const shared = {
    uNoise: { value: noise },
    uWood: { value: wood },
    uWear: { value: wear },
    uFill: { value: fill },
    uBounce: { value: bounce },
    uInside: { value: inside },
    uGain: { value: new THREE.Vector2(light.fill, light.bounce) },
  }
  const make = (name: string, still: boolean) => {
    if (name === 'Lamp')
      return new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.6, 0.26).multiplyScalar(9), vertexColors: true })
    if (name === 'Sign') return new THREE.MeshBasicMaterial({ color: new THREE.Color(0.8, 0.6, 0.35) })
    const [kind, colour] = KIND[name]
    const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1 })
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, shared, { uColour: { value: new THREE.Color(colour) } })
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vAt, vOn; varying vec2 vMap;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position; vOn = normal; vMap = uv;')
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
          varying vec3 vAt, vOn; varying vec2 vMap;
          uniform sampler2D uNoise, uWood, uWear, uFill, uBounce; uniform samplerCube uInside; uniform vec3 uColour; uniform vec2 uGain;
          struct Skin { vec3 colour; float rough, metal, height, open; };
          vec3 tri(sampler2D t, vec3 p, vec3 w){ return texture2D(t, p.xy).rgb * w.z + texture2D(t, p.zy + .37).rgb * w.x + texture2D(t, p.xz + .71).rgb * w.y; }
          Skin skin(vec3 p, vec3 n){
            vec3 w = pow(abs(n), vec3(6.)); w /= w.x + w.y + w.z;
            vec3 na = tri(uNoise, p * .16, w), nb = tri(uNoise, p * .9, w), nc = tri(uNoise, p * 3.1, w);
            // Tall streaks where years of cleaning water ran down.
            vec3 run = tri(uNoise, p * vec3(.75, .045, .75), w);
            vec3 sc = tri(uWood, p * .37 + .2, w);
            vec2 mask = texture2D(uWear, vMap).rg;
            float edge = 1. - mask.r, open = mask.g, shut = 1. - open;
            Skin k; k.open = open;
            ${
              [
                /* enamel on steel */ `
              float bite = nb.g * .62 + na.g * .24 + nc.g * .14;
              float rim = smoothstep(0., .03, edge * 1.05 + bite * .95 - 1.03);
              float chip = smoothstep(0., .025, nb.g * .72 + na.g * .20 + nc.g * .08 - .885);
              float gone = max(rim, chip);
              float halo = smoothstep(0., .03, max(edge * 1.05 + bite * .95 - .975, nb.g * .72 + na.g * .20 + nc.g * .08 - .868)) - gone;
              float dirt = clamp(smoothstep(.15, .85, shut) * (.4 + .8 * na.r) + smoothstep(.58, .95, run.g) * .38 + smoothstep(.6, 1., na.r) * .22, 0., 1.);
              vec3 paint = uColour * mix(.70, 1.32, na.r) * mix(.92, 1.08, nb.b);
              paint = mix(paint, paint * vec3(1.25, 1.12, 1.) + .012, smoothstep(.5, .95, run.r) * .5);
              paint = mix(paint, vec3(.018, .013, .010), dirt * .66);
              float scuff = smoothstep(.45, .9, sc.b) * smoothstep(.35, .7, na.g);
              paint = mix(paint, paint * 1.7 + .02, scuff * .6);
              vec3 rust = mix(vec3(.085, .028, .010), vec3(.24, .085, .025), nc.r);
              vec3 metal = mix(vec3(.30, .28, .26), rust, smoothstep(.35, .62, nb.r + shut * .4));
              k.colour = mix(mix(paint, rust * .8, clamp(halo, 0., 1.) * .8), metal, gone);
              k.metal = gone * (1. - smoothstep(.35, .62, nb.r + shut * .4)) * .9;
              k.rough = mix(.27 + .17 * na.r + .10 * nb.b + dirt * .34 + scuff * .14, mix(.42, .85, nb.r), gone);
              k.height = (1. - gone) * .012 + nc.r * .0018 + nb.r * .0035 - scuff * .002 + halo * .004;`,
                /* painted boards */ `
              vec3 wd = texture2D(uWood, (n.y * n.y > .5 ? p.xz : vec2(p.y, p.x + p.z)) * vec2(.11, .30)).rgb;
              vec3 wf = texture2D(uWood, (n.y * n.y > .5 ? p.xz : vec2(p.y, p.x + p.z)) * vec2(.34, .9) + .4).rgb;
              float bite = nb.g * .45 + wf.r * .35 + na.g * .20;
              float gone = smoothstep(0., .05, edge * .85 + bite - .86 + smoothstep(1.8, -.2, p.y) * .10);
              vec3 timber = mix(vec3(.12, .062, .028), vec3(.34, .20, .10), wd.r * .5 + wf.r * .5) * (1. - .6 * wf.g);
              vec3 paint = uColour * mix(.72, 1.25, na.r) * mix(.88, 1.1, wf.r) * (1. - .35 * wf.g);
              float dirt = clamp(smoothstep(.2, .9, shut) * .9 + smoothstep(.55, .95, run.g) * .35 + smoothstep(2.6, 0., p.y) * .28 * na.r * 2., 0., 1.);
              vec3 c = mix(paint, timber, gone);
              k.colour = mix(c, vec3(.020, .015, .010), dirt * .6);
              k.colour *= 1. - .5 * smoothstep(.55, .95, sc.b) * na.g;
              k.metal = 0.; k.rough = mix(.48 + .16 * na.r + dirt * .2, .86, gone);
              k.height = (1. - gone) * .009 + wf.r * .008 - wf.g * .010 + nc.r * .002;`,
                /* bare metal */ `
              float line = texture2D(uWood, (w.y > .5 ? p.xz : vec2(p.x + p.z, p.y)) * vec2(.35, 1.9)).r;
              float pit = smoothstep(.90, .985, nc.g * .6 + nb.g * .4);
              float tarnish = clamp(smoothstep(.35, .9, na.r * .65 + nb.r * .35) * .75 + shut * .65, 0., 1.);
              float rust = smoothstep(.74, 1.02, nb.g * .5 + na.g * .3 + shut * .5 + nc.r * .12);
              vec3 c = uColour * mix(.74, 1.12, nb.r) * mix(.9, 1.08, line);
              c = mix(c, uColour * vec3(.34, .29, .24), tarnish * .40);
              c += edge * uColour * .35;
              c = mix(c, mix(vec3(.075, .026, .010), vec3(.22, .085, .028), nc.r), rust * .85);
              c = mix(c, vec3(.02), pit * .7);
              k.colour = c; k.metal = 1. - rust * .9 - pit * .4;
              float scr = smoothstep(.3, .8, sc.b);
              k.rough = clamp(.24 + tarnish * .30 + line * .10 + nb.b * .08 + scr * .16 + rust * .45 - edge * .10, .12, .95);
              k.height = line * .0016 - pit * .005 + nb.r * .002 + rust * nc.r * .008 - scr * .002;`,
                /* blackened metal */ `
              float rub = smoothstep(.35, .7, edge * .9 + nb.g * .35);
              k.colour = mix(uColour * mix(.5, 1.2, na.r) * mix(.85, 1.1, nc.r), vec3(.32, .30, .27), rub * .7);
              float dust = smoothstep(.3, .9, na.g) * max(n.y, 0.) * .22;
              k.colour = mix(k.colour, vec3(.11, .09, .07), dust);
              k.metal = mix(.55, 1., rub) * (1. - dust * 2.); k.rough = mix(.56 + nb.r * .2, .38, rub) + smoothstep(.4, .9, sc.b) * .12;
              k.height = nc.r * .0012 + nb.r * .0012 - sc.b * .0012;`,
                /* bakelite, handled for decades */ `
              float swirl = smoothstep(.35, .8, nb.r * .6 + na.r * .4);
              k.colour = uColour * mix(.55, 1.35, swirl) * mix(1., .55, shut);
              float scr = smoothstep(.35, .9, sc.b);
              k.colour = mix(k.colour, vec3(.16, .09, .07), scr * .18);
              k.metal = 0.; k.rough = .13 + nb.r * .16 + scr * .26 + nc.g * .05; k.height = nb.r * .002 - scr * .0016;`,
                /* rubber */ `
              k.colour = uColour * mix(.8, 2.4, nb.r) + max(n.y, 0.) * nc.r * .018; k.metal = 0.; k.rough = .78 + nb.r * .15; k.height = nc.r * .004;`,
                /* engraved brass, polished by sleeves */ `
              float tar = smoothstep(.3, .95, na.r * .6 + nb.g * .4) * .55 + smoothstep(.1, .8, shut) * .4;
              k.colour = mix(uColour, uColour * vec3(.42, .36, .28), tar);
              k.metal = .72 - tar * .2; k.rough = .34 + tar * .28 + smoothstep(.35, .8, sc.b) * .16; k.height = nb.r * .001 - sc.b * .0012;`,
              ][kind]
            }
            return k;
          }`,
        )
        .replace('#include <color_fragment>', 'Skin k = skin(vAt, normalize(vOn)); diffuseColor.rgb = k.colour;')
        .replace(
          '#include <roughnessmap_fragment>',
          'float roughnessFactor = clamp(k.rough' + (still ? ', .06' : kind === 2 ? ' + .10, .34' : ', .06') + ', 1.);',
        )
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(k.metal, 0., 1.);')
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `
          { vec3 sx = dFdx(vViewPosition), sy = dFdy(vViewPosition);
            vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
            float det = dot(sx, r1);
            normal = normalize(abs(det) * normal + sign(det) * (dFdx(k.height) * r1 + dFdy(k.height) * r2)); }`,
        )
        .replace(
          '#include <lights_fragment_maps>',
          still
            ? /* glsl */ `#include <lights_fragment_maps>
          { vec3 f = texture2D(uFill, vMap).rgb, b = texture2D(uBounce, vMap).rgb;
            vec3 baked = f * f * uGain.x + b * b * uGain.y;
            irradiance = baked * PI;
            // Surfaces inside the case mirror the case, everything else mirrors the room.
            vec3 at = vAt;
            float in_ = step(abs(at.x), 4.12) * step(at.z, 3.5) * step(-3.5, at.z) * step(-.3, at.y) * step(at.y, 8.7);
            vec3 rv = normalize(mix(reflect(-geometryViewDir, normal), normal, pow4(material.roughness)));
            rv = transformDirectionByInverseViewMatrix(rv, viewMatrix);
            vec3 ins = textureLod(uInside, envMapRotation * rv, roughnessToMip(material.roughness)).rgb;
            radiance = mix(radiance * 1.7, ins, in_);
            float lum = dot(baked, vec3(.3, .6, .1));
            radiance *= smoothstep(-.05, .75, k.open) * mix(1., clamp(.25 + lum * 2.2, 0., 1.), .7); }`
            : `#include <lights_fragment_maps>
          { float o = smoothstep(-.05, .8, k.open); radiance *= o * 1.35; irradiance *= o; }`,
        )
    }
    m.customProgramCacheKey = () => 'skin' + kind + still
    return m
  }
  return { make, shared }
}
