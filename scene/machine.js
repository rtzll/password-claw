// The claw machine. One unit is 10 cm, Z is up and the player stands at -Y.
// The browser rig reads the names of moving parts: Beam, Trolley, Hub, Finger, Stick, Button.
import bpy from 'bpy'
const D = bpy.data, C = bpy.context
const pi = Math.PI
const ob = { still: [], move: [] }

const tone = {
  Oxblood: [[0.16, 0.018, 0.014], 0, 0.42], Cream: [[0.55, 0.46, 0.31], 0, 0.45], Boards: [[0.13, 0.22, 0.21], 0, 0.6],
  Steel: [[0.5, 0.48, 0.45], 1, 0.33], Dark: [[0.09, 0.085, 0.08], 1, 0.5], Brass: [[0.55, 0.36, 0.13], 1, 0.34],
  Bakelite: [[0.2, 0.012, 0.01], 0, 0.22], Rubber: [[0.012, 0.012, 0.012], 0, 0.8], Floor: [[0.12, 0.07, 0.035], 0, 0.7],
  Lamp: [[1, 0.62, 0.28], 0, 0.5], Sign: [[1, 0.8, 0.5], 0, 0.5], Plate: [[0.5, 0.34, 0.13], 1, 0.4],
}
const mats = {}
for (const [n, [c, metal, rough]] of Object.entries(tone)) {
  const m = D.materials.new(n)
  m.use_nodes = true
  const b = m.node_tree.nodes.get('Principled BSDF')
  b.inputs['Base Color'].default_value = [...c, 1]
  b.inputs['Metallic'].default_value = metal
  b.inputs['Roughness'].default_value = rough
  m.diffuse_color = [...c, 1]
  mats[n] = m
}
function done(name, m, bevel, parent) {
  const o = C.object
  o.name = name
  o.data.materials.append(mats[m])
  if (bevel) {
    const b = o.modifiers.new('Edge', 'BEVEL')
    b.width = bevel
    b.segments = 3
    b.limit_method = 'ANGLE'
    b.angle_limit = 0.7
    o.data.shade_smooth()
    o.modifiers.new('Shade', 'WEIGHTED_NORMAL')
  }
  if (parent) o.parent = parent
  ;(parent ? ob.move : ob.still).push(o)
  return o
}
function box(name, x, y, z, m, bevel = 0.04, parent = null) {
  bpy.ops.mesh.primitive_cube_add({ size: 1, location: [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2] })
  C.object.dimensions = [x[1] - x[0], y[1] - y[0], z[1] - z[0]]
  bpy.ops.object.transform_apply({ location: false, rotation: false, scale: true })
  return done(name, m, bevel, parent)
}
function rod(name, p, r, h, m, axis = 'z', bevel = 0.02, parent = null, n = 32) {
  const rot = axis === 'x' ? [0, pi / 2, 0] : axis === 'y' ? [pi / 2, 0, 0] : [0, 0, 0]
  bpy.ops.mesh.primitive_cylinder_add({ vertices: n, radius: r, depth: h, location: p, rotation: rot })
  const o = done(name, m, bevel, parent)
  if (!bevel) o.data.shade_smooth()
  return o
}
function lathe(name, p, prof, m, parent = null, n = 48, rot = [0, 0, 0]) {
  // Turned part: a profile of [radius, height] spun around Z.
  const v = [], f = []
  prof.forEach(([r, h]) => { for (let i = 0; i < n; i++) v.push([r * Math.cos((i / n) * 2 * pi), r * Math.sin((i / n) * 2 * pi), h]) })
  for (let k = 0; k < prof.length - 1; k++) for (let i = 0; i < n; i++) f.push([k * n + i, k * n + ((i + 1) % n), (k + 1) * n + ((i + 1) % n), (k + 1) * n + i])
  if (prof[0][0] > 0.001) f.push([...Array(n).keys()].reverse())
  if (prof.at(-1)[0] > 0.001) f.push([...Array(n).keys()].map((i) => (prof.length - 1) * n + i))
  const me = D.meshes.new(name)
  me.from_pydata(v, [], f)
  me.update()
  const o = D.objects.new(name, me)
  C.scene.collection.objects.link(o)
  o.location = p
  o.rotation_euler = rot
  C.view_layer.objects.active = o
  me.shade_smooth()
  const e = o.modifiers.new('Split', 'EDGE_SPLIT')
  e.split_angle = 0.9
  o.data.materials.append(mats[m])
  if (parent) o.parent = parent
  ;(parent ? ob.move : ob.still).push(o)
  return o
}
function screw(p, axis = 'y', r = 0.085, m = 'Steel', parent = null) {
  const rot = { y: [pi / 2, 0, 0], x: [0, pi / 2, 0], '-x': [0, -pi / 2, 0], z: [0, 0, 0] }[axis]
  return lathe('Screw', p, [[r, -0.02], [r, 0.012], [r * 0.86, 0.035], [r * 0.45, 0.052], [0.0005, 0.056]], m, parent, 16, rot)
}
function sweep(name, path, m, parent) {
  // Forged bar: [x, z, width, thickness] stations, smoothed with Catmull-Rom.
  const P = path, pts = []
  const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t)
  for (let i = 0; i < P.length - 1; i++) for (let k = 0; k < 7; k++) {
    const q = [P[Math.max(0, i - 1)], P[i], P[i + 1], P[Math.min(P.length - 1, i + 2)]]
    pts.push([0, 1, 2, 3].map((j) => cr(q[0][j], q[1][j], q[2][j], q[3][j], k / 7)))
  }
  pts.push(P.at(-1))
  const v = [], f = [], N = 16
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n = [-t[1], t[0]]
    for (let k = 0; k < N; k++) {
      // Superellipse cross-section: flat faces, soft edges.
      const g = ((k + 0.5) / N) * 2 * pi, s = (u) => Math.sign(u) * Math.abs(u) ** 0.42
      const w = s(Math.cos(g)) * p[2] / 2, h = s(Math.sin(g)) * p[3] / 2
      v.push([p[0] + n[0] * h, w, p[1] + n[1] * h])
    }
  })
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < N; k++) f.push([i * N + k, i * N + ((k + 1) % N), (i + 1) * N + ((k + 1) % N), (i + 1) * N + k])
  f.push([...Array(N).keys()].reverse(), [...Array(N).keys()].map((k) => (pts.length - 1) * N + k))
  const me = D.meshes.new(name)
  me.from_pydata(v, [], f)
  me.update()
  const o = D.objects.new(name, me)
  C.scene.collection.objects.link(o)
  C.view_layer.objects.active = o
  me.shade_smooth()
  o.data.materials.append(mats[m])
  o.parent = parent
  ob.move.push(o)
  return o
}
function empty(name, p, parent = null) {
  const o = D.objects.new(name, null)
  C.scene.collection.objects.link(o)
  o.location = p
  if (parent) o.parent = parent
  return o
}

// ---- The case -------------------------------------------------------------
const X = 4, Y = 3.2, T = 8.35
for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
  const cx = sx * (X + 0.33), cy = sy * (Y + 0.33)
  box('Post', [cx - 0.3, cx + 0.3], [cy - 0.3, cy + 0.3], [-0.6, T + 0.3], 'Oxblood', 0.09)
}
// Glass retainers: thin steel angles with screws, all around the front and sides.
const fy = -Y - 0.34
for (const sx of [-1, 1]) {
  const a = sx * (X + 0.02), b = sx * (X - 0.2)
  box('Retainer', [Math.min(a, b), Math.max(a, b)], [fy - 0.07, fy + 0.02], [0.02, T], 'Steel', 0.018)
  for (let z = 0.55; z < T; z += 1.45) screw([sx * (X - 0.09), fy - 0.07, z])
  for (const sy of [-1, 1]) {
    const c = sy * (Y + 0.02), d = sy * (Y - 0.18), x0 = sx * (X + 0.34)
    box('Side retainer', [x0 - 0.05, x0 + 0.05], [Math.min(c, d), Math.max(c, d)], [0.02, T], 'Steel', 0.018)
  }
}
box('Sill', [-X, X], [fy - 0.08, fy + 0.26], [-0.32, 0.1], 'Steel', 0.035)
for (let i = -3; i <= 3; i++) screw([i * 1.18, fy - 0.08, -0.1])
box('Head rail', [-X, X], [fy - 0.07, fy + 0.02], [T - 0.24, T], 'Steel', 0.018)
for (let i = -3; i <= 3; i++) screw([i * 1.18, fy - 0.07, T - 0.12])
for (const s of [-1, 1]) box('Side sill', [s * (X + 0.33) - 0.18, s * (X + 0.33) + 0.18], [-Y, Y], [-0.4, 0.06], 'Oxblood', 0.05)
for (const s of [-1, 1]) box('Side head', [s * (X + 0.33) - 0.22, s * (X + 0.33) + 0.22], [-Y, Y], [T - 0.1, T + 0.3], 'Oxblood', 0.05)

// Back wall: painted tongue-and-groove boards, each a slightly different depth.
const boards = 13, bw = (2 * X + 0.5) / boards
for (let i = 0; i < boards; i++) {
  const x0 = -X - 0.25 + i * bw, off = ((i * 7919) % 13) / 13 * 0.035
  const o = box('Board', [x0 + 0.012, x0 + bw - 0.012], [Y + 0.03 + off, Y + 0.2], [-0.3, T + 0.2], 'Boards', 0.035)
  o.rotation_euler = [0, 0, (((i * 31) % 7) - 3) * 0.002]
}
box('Back', [-X - 0.4, X + 0.4], [Y + 0.21, Y + 0.3], [-1, T + 0.3], 'Dark', 0)
for (const z of [0.9, 7.4]) box('Batten', [-X, X], [Y - 0.06, Y + 0.06], [z - 0.16, z + 0.16], 'Boards', 0.03)
for (let i = 0; i < boards; i++) for (const z of [0.9, 7.4]) screw([-X - 0.25 + (i + 0.5) * bw, Y - 0.06, z], 'y', 0.05, 'Dark')

// Floor with the chute in the front left corner.
const cx = -1.62, cy = -0.82
box('Floor', [cx, X], [-Y, Y], [-0.25, 0], 'Floor', 0.01)
box('Floor behind chute', [-X, cx], [cy, Y], [-0.25, 0], 'Floor', 0.01)
for (const [n, x, y] of [['a', [-X, cx + 0.12], [cy, cy + 0.1]], ['b', [cx, cx + 0.1], [-Y, cy + 0.1]]]) {
  box('Chute cap ' + n, x, y, [2.18, 2.3], 'Steel', 0.025)
  box('Chute foot ' + n, x, y, [-0.02, 0.14], 'Steel', 0.02)
}
box('Chute post', [cx - 0.03, cx + 0.13], [cy - 0.03, cy + 0.13], [0, 2.36], 'Steel', 0.03)
box('Chute liner back', [-X, cx], [cy, cy + 0.04], [-4, -0.02], 'Dark', 0)
box('Chute liner side', [cx, cx + 0.04], [-Y, cy], [-4, -0.02], 'Dark', 0)
box('Chute ramp', [-X, cx], [-Y, cy], [-4.1, -4], 'Dark', 0)

// Header: a tin box with the lit sign in a steel frame.
box('Header', [-X - 0.66, X + 0.66], [-Y - 0.45, Y + 0.66], [T + 0.28, T + 2.75], 'Oxblood', 0.12)
box('Cornice', [-X - 0.82, X + 0.82], [-Y - 1.02, Y + 0.7], [T + 2.7, T + 2.98], 'Oxblood', 0.11)
box('Skirt', [-X - 0.76, X + 0.76], [-Y - 0.92, -Y + 0.1], [T + 0.02, T + 0.36], 'Oxblood', 0.09)
const sy = -Y - 0.62
box('Sign', [-X + 0.05, X - 0.05], [sy, sy + 0.12], [T + 0.55, T + 2.5], 'Sign', 0.02)
for (const [x, z] of [[[-X - 0.2, X + 0.2], [T + 0.36, T + 0.58]], [[-X - 0.2, X + 0.2], [T + 2.48, T + 2.7]], [[-X - 0.2, -X + 0.08], [T + 0.4, T + 2.66]], [[X - 0.08, X + 0.2], [T + 0.4, T + 2.66]]])
  box('Sign frame', x, [sy - 0.14, sy + 0.2], z, 'Steel', 0.05)
for (const sx of [-1, 1]) for (const z of [0.47, 1.52, 2.59]) screw([sx * (X + 0.06), sy - 0.14, T + z], 'y', 0.07)
for (const x of [-2.7, -1.35, 0, 1.35, 2.7]) for (const z of [0.47, 2.59]) screw([x, sy - 0.14, T + z], 'y', 0.06)

// Bulbs along the inside of the head, in brass cups.
for (let i = 0; i < 6; i++) {
  const x = -3.25 + i * 1.3, y = -Y + 0.42
  lathe('Cup', [x, y, T - 0.36], [[0.12, 0.45], [0.2, 0.36], [0.23, 0.1], [0.26, 0], [0.24, 0.0], [0.2, 0.12]], 'Brass')
  lathe('Lamp', [x, y, T - 0.62], [[0.0005, 0], [0.09, 0.015], [0.165, 0.07], [0.2, 0.16], [0.19, 0.25], [0.14, 0.33], [0.1, 0.38]], 'Lamp', null, 24)
}
box('Lamp rail', [-X, X], [-Y + 0.2, -Y + 0.64], [T + 0.02, T + 0.2], 'Dark', 0.03)
box('Ceiling', [-X - 0.2, X + 0.2], [-Y, Y], [T + 0.24, T + 0.3], 'Dark', 0)

// Lower case and the control shelf.
box('Body front', [-X - 0.66, X + 0.66], [-Y - 0.62, -Y - 0.1], [-9, -0.3], 'Oxblood', 0.12)
box('Body back', [-X - 0.66, X + 0.66], [Y + 0.1, Y + 0.66], [-9, -0.3], 'Oxblood', 0.12)
for (const s of [-1, 1]) box('Body side', [s * (X + 0.38) - 0.28, s * (X + 0.38) + 0.28], [-Y - 0.5, Y + 0.5], [-9, -0.3], 'Oxblood', 0.12)
const shelf = box('Shelf', [-X - 0.7, X + 0.7], [-Y - 2.75, -Y - 0.45], [-1.55, -0.62], 'Oxblood', 0.13)
box('Shelf trim', [-X - 0.74, X + 0.74], [-Y - 2.83, -Y - 2.68], [-1.3, -0.86], 'Steel', 0.05)
for (let i = -3; i <= 3; i++) screw([i * 1.35, -Y - 2.83, -1.08], 'y', 0.075)
const py = [-Y - 2.5, -Y - 0.72], pz = -0.62
box('Panel', [-X + 0.1, X - 0.1], py, [pz - 0.02, pz + 0.05], 'Dark', 0.02)
for (const x of [-X + 0.28, X - 0.28]) for (const y of [py[0] + 0.17, py[1] - 0.17]) screw([x, y, pz + 0.05], 'z', 0.075)
box('Plate', [-1.4, 1.4], [-Y - 2.32, -Y - 0.9], [pz + 0.04, pz + 0.085], 'Plate', 0.015)
for (const x of [-1.29, 1.29]) for (const y of [-Y - 2.21, -Y - 1.01]) screw([x, y, pz + 0.085], 'z', 0.04, 'Brass')
// Joystick collar and button bezel.
const jx = -2.35, bx = 2.35, sm = -Y - 1.6
lathe('Collar', [jx, sm, pz + 0.05], [[0.62, 0], [0.62, 0.05], [0.56, 0.1], [0.42, 0.11], [0.4, 0.06]], 'Steel')
for (let i = 0; i < 4; i++) screw([jx + 0.5 * Math.cos(pi / 4 + i * pi / 2), sm + 0.5 * Math.sin(pi / 4 + i * pi / 2), pz + 0.14], 'z', 0.05, 'Dark')
lathe('Bezel', [bx, sm, pz + 0.05], [[0.66, 0], [0.66, 0.09], [0.6, 0.17], [0.52, 0.19], [0.5, 0.1], [0.5, 0.02]], 'Steel')
// Prize door, for tall screens.
box('Door frame', [-3.95, -1.35], [-Y - 0.74, -Y - 0.55], [-5.4, -2.7], 'Steel', 0.05)
box('Door', [-3.7, -1.6], [-Y - 0.8, -Y - 0.6], [-5.15, -2.95], 'Dark', 0.05)
box('Vent', [1.1, 3.8], [-Y - 0.7, -Y - 0.55], [-5.0, -3.0], 'Steel', 0.04)
for (let i = 0; i < 7; i++) box('Louvre', [1.35, 3.55], [-Y - 0.78, -Y - 0.64], [-4.78 + i * 0.26, -4.66 + i * 0.26], 'Dark', 0.03)

// Fixed rails for the gantry.
for (const s of [-1, 1]) {
  box('Rail web', [s * (X - 0.16) - 0.05, s * (X - 0.16) + 0.05], [-Y + 0.1, Y - 0.05], [T - 0.62, T - 0.12], 'Dark', 0.015)
  box('Rail', [s * (X - 0.22) - 0.12, s * (X - 0.22) + 0.12], [-Y + 0.1, Y - 0.05], [T - 0.66, T - 0.58], 'Steel', 0.015)
}

// ---- Moving parts: modelled around their own origin ------------------------
const at = (n, x) => empty(n, [x, 40, 0])
const beam = at('Beam', 0)
box('Beam bar', [-X + 0.3, X - 0.3], [-0.13, 0.13], [-0.11, 0.11], 'Steel', 0.03, beam)
box('Beam rack', [-X + 0.4, X - 0.4], [-0.2, -0.12], [-0.05, 0.05], 'Dark', 0.01, beam)
for (const s of [-1, 1]) {
  box('Truck', [s * (X - 0.42) - 0.16, s * (X - 0.42) + 0.16], [-0.42, 0.42], [-0.2, 0.2], 'Dark', 0.04, beam)
  for (const y of [-0.28, 0.28]) rod('Wheel', [s * (X - 0.24), y, 0.05], 0.15, 0.09, 'Steel', 'x', 0.02, beam)
}
const trolley = at('Trolley', 14)
box('Trolley body', [-0.52, 0.52], [-0.36, 0.36], [-0.34, -0.14], 'Oxblood', 0.05, trolley)
box('Trolley cheek', [-0.5, 0.5], [-0.4, -0.3], [-0.3, 0.26], 'Oxblood', 0.05, trolley)
rod('Motor', [0.2, -0.52, 0.02], 0.17, 0.28, 'Steel', 'y', 0.03, trolley)
lathe('Drum', [0, 0, -0.36], [[0.2, 0.05], [0.2, 0], [0.12, -0.08], [0.07, -0.16], [0.05, -0.16]], 'Brass', trolley)
for (const x of [-0.4, 0.4]) screw([x, -0.4, -0.05], 'y', 0.06, 'Steel', trolley)
const hub = at('Hub', 20)
// Origin is the centre of the physics hub.
lathe('Hub bell', [0, 0, 0], [[0.05, 0.5], [0.09, 0.47], [0.1, 0.34], [0.2, 0.31], [0.29, 0.25], [0.33, 0.14], [0.335, 0.0], [0.36, -0.03], [0.36, -0.12], [0.33, -0.15], [0.33, -0.3], [0.27, -0.36], [0.12, -0.4], [0.1, -0.52], [0.05, -0.56], [0.0005, -0.57]], 'Steel', hub, 64)
lathe('Hub band', [0, 0, 0.02], [[0.34, 0], [0.352, 0.01], [0.352, 0.09], [0.34, 0.1]], 'Brass', hub, 64)
lathe('Eye', [0, 0, 0.5], [[0.06, -0.03], [0.075, 0.02], [0.06, 0.09], [0.03, 0.12], [0.02, 0.16]], 'Dark', hub, 24)
for (let i = 0; i < 3; i++) {
  // Knuckles sit in the direction of each finger: 90, 210 and 330 degrees in the browser frame.
  const a = -(pi / 2 + (i * 2 * pi) / 3)
  for (const s of [-1, 1]) {
    const k = box('Knuckle', [0.26, 0.54], [s * 0.125 - 0.03, s * 0.125 + 0.03], [-0.34, -0.14], 'Steel', 0.025, hub)
    const [px, pyy] = [k.location[0], k.location[1]]
    k.location = [px * Math.cos(a) - pyy * Math.sin(a), px * Math.sin(a) + pyy * Math.cos(a), k.location[2]]
    k.rotation_euler = [0, 0, a]
  }
}
const finger = at('Finger', 24)
sweep('Finger bar', [[-0.06, 0.05, 0.17, 0.13], [0.12, -0.05, 0.17, 0.13], [0.6, -0.5, 0.16, 0.12], [0.73, -0.9, 0.17, 0.11], [0.66, -1.26, 0.2, 0.1], [0.3, -1.6, 0.27, 0.085], [-0.05, -1.86, 0.33, 0.065], [-0.24, -1.99, 0.3, 0.035]], 'Steel', finger)
rod('Pin', [0, 0, 0], 0.06, 0.36, 'Brass', 'y', 0.015, finger, 24)
for (const s of [-1, 1]) lathe('Pin head', [0, s * 0.17, 0], [[0.085, 0], [0.085, 0.03], [0.05, 0.055], [0.0005, 0.06]], 'Brass', finger, 24, [s * -pi / 2, 0, 0])
sweep('Rib', [[0.18, -0.2, 0.05, 0.12], [0.5, -0.5, 0.05, 0.2], [0.66, -0.88, 0.05, 0.2], [0.62, -1.18, 0.05, 0.12]], 'Steel', finger)
const stick = at('Stick', 28)
rod('Shaft', [0, 0, 0.62], 0.085, 1.24, 'Steel', 'z', 0.01, stick, 24)
lathe('Boot', [0, 0, 0], [[0.4, 0.0], [0.41, 0.05], [0.33, 0.09], [0.35, 0.13], [0.26, 0.18], [0.28, 0.22], [0.19, 0.27], [0.2, 0.31], [0.12, 0.37], [0.09, 0.42]], 'Rubber', stick)
const ball = []
for (let i = 0; i <= 20; i++) { const a = -pi / 2 + (i / 20) * pi; ball.push([Math.max(0.0005, 0.36 * Math.cos(a)), 1.42 + 0.36 * Math.sin(a)]) }
lathe('Knob', [0, 0, 0], ball, 'Bakelite', stick, 48)
const button = at('Button', 32)
lathe('Cap', [0, 0, 0], [[0.48, -0.1], [0.48, 0.14], [0.465, 0.2], [0.42, 0.245], [0.34, 0.265], [0.2, 0.25], [0.0005, 0.24]], 'Bakelite', button, 64)

// Freeze modifiers and transforms, then join by moving part.
C.view_layer.update()
function join(list, name, parent) {
  bpy.ops.object.select_all({ action: 'DESELECT' })
  for (const o of list) o.select_set(true)
  C.view_layer.objects.active = list[0]
  bpy.ops.object.convert({ target: 'MESH' })
  bpy.ops.object.join()
  const o = C.object
  o.name = name
  bpy.ops.object.transform_apply({ location: !parent, rotation: true, scale: true })
  return o
}
const moving = {}
const kits = Object.fromEntries([beam, trolley, hub, finger, stick, button].map((g) => [g.name, ob.move.filter((o) => o.parent?.name === g.name)]))
for (const g of [beam, trolley, hub, finger, stick, button]) {
  const list = kits[g.name]
  for (const o of list) {
    const m = o.matrix_world.copy()
    o.parent = null
    o.matrix_world = m
  }
  const spot = Array.from(g.location)
  const name = g.name
  g.name = name + ' pivot'
  const o = join(list, name, null)
  // Return the pivot to the origin of the mesh.
  C.scene.cursor.location = spot
  bpy.ops.object.origin_set({ type: 'ORIGIN_CURSOR' })
  moving[name] = o
}
for (const e of Array.from(D.objects).filter((o) => o.name.endsWith(' pivot'))) D.objects.remove(e)
const still = join(ob.still, 'Case', null)
C.view_layer.update()

// One shared unwrap for the wear map and the light map.
bpy.ops.object.select_all({ action: 'DESELECT' })
const all = [still, ...Object.values(moving)]
for (const o of all) o.select_set(true)
C.view_layer.objects.active = still
bpy.ops.object.mode_set({ mode: 'EDIT' })
bpy.ops.mesh.select_all({ action: 'SELECT' })
bpy.ops.uv.smart_project({ angle_limit: 1.15, island_margin: 0.0012, area_weight: 0, correct_aspect: true, scale_to_bounds: false })
bpy.ops.object.mode_set({ mode: 'OBJECT' })
return all.map((o) => [o.name, o.data.vertices.length, o.data.polygons.length, Array.from(o.location), Array.from(o.dimensions).map((n) => +n.toFixed(2)), o.data.uv_layers.length])
