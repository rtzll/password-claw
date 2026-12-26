// The form board: one enamel panel in a steel frame, with recessed fields, three lamps and a lit button.
// Rendered twice from the front, everything off and everything on. The page shows pieces of the second over the first.
import bpy from 'bpy'
const { plans, dir, samples } = params
const D = bpy.data, C = bpy.context, S = C.scene, pi = Math.PI, made = []
S.render.engine = 'CYCLES'
S.render.film_transparent = true
S.view_settings.view_transform = 'AgX'
S.view_settings.look = 'AgX - Medium High Contrast'
for (const [name, p] of Object.entries(plans)) {
  for (const o of [...D.objects].map((o) => o.name)) D.objects.remove(D.objects.get(o))
  const [W, H] = p.size, X = (x) => (x - W / 2) / 100, Z = (y) => (H / 2 - y) / 100
  // Every surface is painted by projecting the page-sized maps straight on.
  function mapped(kind, { surf = true, metal = 0, rough = 0.8, bump = 0.02 } = {}) {
    const m = D.materials.new(name + kind)
    m.use_nodes = true
    const nt = m.node_tree, N = (t) => nt.nodes.new(t), L = (a, b) => nt.links.new(a, b), b = nt.nodes.get('Principled BSDF')
    const g = N('ShaderNodeNewGeometry'), s = N('ShaderNodeSeparateXYZ'), c = N('ShaderNodeCombineXYZ')
    L(g.outputs['Position'], s.inputs[0])
    ;[['X', W, 0], ['Z', H, 1]].forEach(([axis, size, to]) => {
      const a = N('ShaderNodeMath')
      a.operation = 'MULTIPLY_ADD'
      a.inputs[1].default_value = 100 / size
      a.inputs[2].default_value = 0.5
      L(s.outputs[axis], a.inputs[0])
      L(a.outputs[0], c.inputs[to])
    })
    const image = (suffix, data) => {
      const t = N('ShaderNodeTexImage')
      t.image = D.images.load(dir + '/' + name + '-' + kind + suffix + '.png')
      if (data) t.image.colorspace_settings.name = 'Non-Color'
      L(c.outputs[0], t.inputs[0])
      return t
    }
    L(image('').outputs[0], b.inputs['Base Color'])
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if (surf) {
      const q = N('ShaderNodeSeparateColor')
      L(image('-surf', true).outputs[0], q.inputs[0])
      L(q.outputs[0], b.inputs['Roughness'])
      L(q.outputs[1], b.inputs['Metallic'])
      const h = N('ShaderNodeBump')
      h.inputs['Strength'].default_value = 0.8
      h.inputs['Distance'].default_value = bump
      L(image('-high', true).outputs[0], h.inputs['Height'])
      L(h.outputs[0], b.inputs['Normal'])
    }
    return m
  }
  function plain(n, c, metal, rough, glow = 0) {
    const m = D.materials.new(name + n)
    m.use_nodes = true
    const b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = [...c, 1]
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    b.inputs['Coat Weight'].default_value = metal ? 0 : 0.5
    b.inputs['Coat Roughness'].default_value = 0.16
    b.inputs['Emission Color'].default_value = [...c, 1]
    b.inputs['Emission Strength'].default_value = glow
    return m
  }
  const paint = mapped('paint'), steel = mapped('steel'), well = mapped('well', { surf: false, rough: 0.55 }), glass = mapped('glow', { surf: false, rough: 0.3 })
  const dark = plain('dark', [0.012, 0.010, 0.009], 0, 0.6), brass = plain('brass', [0.36, 0.21, 0.07], 1, 0.36), jewel = plain('jewel', [0.10, 0.030, 0.008], 0, 0.14)
  const finish = (o, m, bevel, seg = 4) => {
    o.data.materials.append(m)
    if (!bevel) return o
    const b = o.modifiers.new('Edge', 'BEVEL')
    b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = 0.7
    o.data.shade_smooth()
    o.modifiers.new('Shade', 'WEIGHTED_NORMAL')
    return o
  }
  // x, y, w, h in page pixels, then back and front depth.
  function box([x, y, w, h], back, front, m, bevel = 0, seg) {
    bpy.ops.mesh.primitive_cube_add({ size: 1, location: [X(x + w / 2), -(back + front) / 2, Z(y + h / 2)] })
    C.object.dimensions = [w / 100, front - back, h / 100]
    bpy.ops.object.transform_apply({ location: false, rotation: false, scale: true })
    return finish(C.object, m, bevel, seg)
  }
  function lathe([x, y], prof, m, n = 40) {
    const v = [], f = [], cx = X(x), cz = Z(y)
    prof.forEach(([r, d]) => { for (let i = 0; i < n; i++) v.push([cx + r * Math.cos((i / n) * 2 * pi), -d, cz + r * Math.sin((i / n) * 2 * pi)]) })
    for (let k = 0; k < prof.length - 1; k++) for (let i = 0; i < n; i++) f.push([k * n + i, k * n + ((i + 1) % n), (k + 1) * n + ((i + 1) % n), (k + 1) * n + i])
    const me = D.meshes.new('Lathe')
    me.from_pydata(v, [], f)
    me.update()
    const o = D.objects.new('Lathe', me)
    S.collection.objects.link(o)
    me.shade_smooth()
    me.materials.append(m)
    return o
  }
  const dome = (r, base, high) => [...Array(9)].map((_, i) => { const a = (i / 8) * pi / 2; return [Math.max(0.0004, r * Math.cos(a)), base + high * Math.sin(a)] })
  const screw = (x, y, r = 0.052, d = 0.1, m = steel) => lathe([x, y], [[r, d - 0.01], [r, d + 0.008], ...dome(r * 0.94, d + 0.012, r * 0.55)], m, 24)
  // A block with rounded corners seen from the front.
  function pill(r, radius, back, front, m, bevel = 0) {
    const o = box(r, back, front, m)
    const w = o.modifiers.new('Corners', 'BEVEL'), v = o.data.vertices, g = o.data.edges
    const weight = o.data.attributes.new('bevel_weight_edge', 'FLOAT', 'EDGE')
    for (let i = 0; i < g.length; i++) { const [p, q] = [...g[i].vertices]; if (Math.abs(v[p].co.y - v[q].co.y) > 0.001) weight.data[i].value = 1 }
    w.limit_method = 'WEIGHT'; w.width = radius; w.segments = 10
    if (bevel) { const e = o.modifiers.new('Edge', 'BEVEL'); e.width = bevel; e.segments = 5; e.limit_method = 'ANGLE'; e.angle_limit = 0.9; o.data.shade_smooth(); o.modifiers.new('Shade', 'WEIGHTED_NORMAL') }
    return o
  }
  // One panel. Fields and button sit in the same kind of recess, cut with the same corners.
  const panel = box([2, 2, W - 4, H - 4], -0.12, 0, paint), cutters = []
  const [bx, by, bw, bh] = p.button
  for (const r of [...p.wells, p.button]) {
    const c = pill(r, 0.05, -0.3, 0.3, dark), k = panel.modifiers.new('Cut', 'BOOLEAN')
    k.object = c; k.solver = 'EXACT'
    c.hide_render = true
    cutters.push(c)
  }
  const lip = panel.modifiers.new('Lip', 'BEVEL')
  lip.width = 0.014; lip.segments = 3; lip.limit_method = 'ANGLE'; lip.angle_limit = 0.9
  for (const [x, y, w, h] of p.wells) box([x - 4, y - 4, w + 8, h + 8], -0.11, -0.085, well)
  box([bx - 4, by - 4, bw + 8, bh + 8], -0.11, -0.085, dark)
  // Frame.
  const f = p.frame
  box([0, 0, W, f], -0.12, 0.11, steel, 0.028); box([0, H - f, W, f], -0.12, 0.11, steel, 0.028)
  box([0, f, f, H - 2 * f], -0.12, 0.10, steel, 0.028); box([W - f, f, f, H - 2 * f], -0.12, 0.10, steel, 0.028)
  const [nx, ny] = p.bolts, r = f > 10 ? 0.042 : 0.030
  for (let i = 0; i < nx; i++) for (const y of [f / 2, H - f / 2]) screw(f / 2 + (i * (W - f)) / (nx - 1), y, r, 0.11)
  for (let i = 1; i < ny - 1; i++) for (const x of [f / 2, W - f / 2]) screw(x, f / 2 + (i * (H - f)) / (ny - 1), r, 0.10)
  // Rule lamps.
  for (const at of p.lamps) {
    lathe(at, [[0.070, 0], [0.070, 0.022], [0.062, 0.032], [0.054, 0.032], [0.052, 0.01]], brass)
    lathe(at, [[0.052, 0.0], ...dome(0.051, 0.012, 0.03)], jewel)
  }
  // The button is a pane of the same glass as the sign on the machine.
  const button = pill([bx + 3, by + 3, bw - 6, bh - 6], 0.03, -0.09, 0.03, glass, 0.02)
  for (const x of p.hooks || []) {
    bpy.ops.mesh.primitive_torus_add({ major_radius: 0.085, minor_radius: 0.022, location: [X(x), -0.02, Z(-6)], rotation: [pi / 2, 0, 0] })
    finish(C.object, steel, 0)
    C.object.data.shade_smooth()
  }
  // Light: the machine glows from the right, the window is a cold breath from the left.
  function area(n, at, rot, size, energy, colour) {
    const l = D.lights.new(n, 'AREA'), o = D.objects.new(n, l)
    l.size = size; l.energy = energy; l.color = colour
    o.location = at; o.rotation_euler = rot
    S.collection.objects.link(o)
  }
  area('Machine', [6.5, -3.6, 3.4], [pi / 2 - 0.35, 0, pi / 3], 1.5, 520, [1, 0.62, 0.32])
  area('Front', [1.5, -9, 3], [pi / 2 - 0.3, 0, 0.16], 4, 170, [1, 0.74, 0.5])
  area('Window', [-7, -4, 2], [pi / 2 - 0.2, 0, -pi / 3], 3, 130, [0.32, 0.52, 1])
  S.world = S.world || D.worlds.new('World')
  S.world.use_nodes = true
  S.world.node_tree.nodes.get('Background').inputs[0].default_value = [0.010, 0.009, 0.010, 1]
  // The camera leaves a margin for hooks and rivet shadows. The board's front face maps to page pixels exactly.
  const M = params.margin, big = Math.max(W, H) + 2 * M, cam = D.cameras.new('View'), co = D.objects.new('View', cam)
  S.collection.objects.link(co)
  S.camera = co
  co.location = [0, -16, 0]
  co.rotation_euler = [pi / 2, 0, 0]
  cam.type = 'ORTHO'
  cam.ortho_scale = big / 100
  const shot = (tag) => ba.render.frame({ path: dir + '/' + name + '-' + tag + '.png', width: (W + 2 * M) * 2, height: (H + 2 * M) * 2, samples, device: 'GPU', attach: 'none' })
  await shot('off')
  const glow = (m, c, e) => { const b = m.node_tree.nodes.get('Principled BSDF'); b.inputs['Emission Color'].default_value = [...c, 1]; b.inputs['Emission Strength'].default_value = e }
  glow(jewel, [1, 0.22, 0.02], 0.62)
  {
    // The lit face is a picture of the bulbs behind it.
    const lit = mapped('lit', { surf: false }), b = lit.node_tree.nodes.get('Principled BSDF')
    const from = [...lit.node_tree.nodes].find((n) => n.bl_idname === 'ShaderNodeTexImage')
    lit.node_tree.links.new(from.outputs[0], b.inputs['Emission Color'])
    b.inputs['Emission Strength'].default_value = 1
    b.inputs['Roughness'].default_value = 0.3
    button.data.materials.clear()
    button.data.materials.append(lit)
  }
  await shot('on')
  made.push(name)
}
// One repeat of the chain: a link seen from the front and a link seen edge-on.
for (const o of [...D.objects].map((o) => o.name)) if (!['Machine', 'Front', 'Window', 'View'].some((n) => o.startsWith(n))) D.objects.remove(D.objects.get(o))
const iron = D.materials.new('Iron')
iron.use_nodes = true
{
  const nt = iron.node_tree, b = nt.nodes.get('Principled BSDF'), t = nt.nodes.new('ShaderNodeTexNoise')
  t.inputs['Scale'].default_value = 9
  const r = nt.nodes.new('ShaderNodeValToRGB')
  r.color_ramp.elements[0].color = [0.05, 0.03, 0.018, 1]
  r.color_ramp.elements[1].color = [0.22, 0.19, 0.16, 1]
  r.color_ramp.elements[0].position = 0.4
  r.color_ramp.elements[1].position = 0.6
  nt.links.new(t.outputs[0], r.inputs[0])
  nt.links.new(r.outputs[0], b.inputs['Base Color'])
  b.inputs['Metallic'].default_value = 0.9
  b.inputs['Roughness'].default_value = 0.42
}
for (let i = -3; i <= 3; i++) {
  bpy.ops.mesh.primitive_torus_add({ major_radius: 0.066, minor_radius: 0.019, major_segments: 40, minor_segments: 14, location: [0, 0, i * 0.17], rotation: [pi / 2, 0, i % 2 ? pi / 2 - 0.25 : 0.12] })
  C.object.scale = [1, 1, 1]
  C.object.scale = i % 2 ? [1, 1.62, 1] : [1, 1.62, 1]
  C.object.data.materials.append(iron)
  C.object.data.shade_smooth()
}
const cam = S.camera.data
cam.type = 'ORTHO'
cam.ortho_scale = 0.34
await ba.render.frame({ path: dir + '/chain.png', width: 44, height: 68, samples, device: 'GPU', attach: 'none' })
return made
