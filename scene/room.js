// The dark room behind the machine, thrown far out of focus.
import bpy from 'bpy'
import { Vector } from 'mathutils'
const D = bpy.data, C = bpy.context, S = C.scene
S.render.engine = 'CYCLES'
let z = 11
const rnd = () => (z = (z * 16807) % 2147483647) / 2147483647
function mat(n, c, rough = 0.6, glow = 0, noise = 0) {
  const m = D.materials.new(n)
  m.use_nodes = true
  const nt = m.node_tree, b = nt.nodes.get('Principled BSDF')
  b.inputs['Base Color'].default_value = [...c, 1]
  b.inputs['Roughness'].default_value = rough
  if (glow) { b.inputs['Emission Color'].default_value = [...c, 1]; b.inputs['Emission Strength'].default_value = glow }
  if (noise) {
    const t = nt.nodes.new('ShaderNodeTexNoise'), r = nt.nodes.new('ShaderNodeValToRGB')
    t.inputs['Scale'].default_value = noise
    t.inputs['Detail'].default_value = 8
    r.color_ramp.elements[0].color = [...c.map((v) => v * 0.35), 1]
    r.color_ramp.elements[1].color = [...c.map((v) => v * 1.7), 1]
    r.color_ramp.elements[0].position = 0.35
    r.color_ramp.elements[1].position = 0.68
    nt.links.new(t.outputs[0], r.inputs[0])
    nt.links.new(r.outputs[0], b.inputs['Base Color'])
  }
  return m
}
function box(x, y, h, m) {
  bpy.ops.mesh.primitive_cube_add({ size: 1, location: [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (h[0] + h[1]) / 2] })
  C.object.scale = [x[1] - x[0], y[1] - y[0], h[1] - h[0]]
  C.object.data.materials.append(m)
}
function ball(p, r, m) {
  bpy.ops.mesh.primitive_uv_sphere_add({ radius: r, location: p, segments: 16, ring_count: 8 })
  C.object.data.materials.append(m)
}
const wall = mat('Wall', [0.045, 0.05, 0.05], 0.8, 0, 0.35), wood = mat('Wood', [0.06, 0.033, 0.018], 0.45, 0, 0.7), dark = mat('Frame', [0.02, 0.017, 0.015], 0.5)
box([-60, 60], [30, 31], [-9, 40], wall)
box([-60, 60], [-20, 31], [-9.2, -9], wood)
box([-60, 60], [29.7, 30], [-9, 1], wood)
for (let i = -14; i < 15; i++) box([i * 4 - 0.1, i * 4 + 0.1], [29.5, 29.8], [-9, 1], dark)
// Tall window with a wet street behind it.
const dusk = mat('Dusk', [0.022, 0.055, 0.13], 1, 0.85), glass = [-31, -13]
box(glass, [29.55, 29.6], [3, 22], dusk)
for (const x of [-31, -25, -19, -13]) box([x - 0.35, x + 0.35], [29, 29.5], [3, 22], dark)
for (const h of [3, 9.3, 15.6, 22]) box([-31, -13], [29, 29.5], [h - 0.3, h + 0.3], dark)
const amber = mat('Amber', [1, 0.36, 0.08], 1, 5), pale = mat('Pale', [1, 0.55, 0.22], 1, 7)
// Bare trees break up the last light, so the window never reads as a flat panel.
const bark = mat('Bark', [0.004, 0.006, 0.01], 1)
for (let i = 0; i < 34; i++) {
  const x = -30 + rnd() * 16, h = 2 + rnd() * 12, lean = (rnd() - 0.5) * 1.5
  bpy.ops.mesh.primitive_cylinder_add({ radius: 0.06 + rnd() * (i < 5 ? 0.7 : 0.16), depth: 5 + rnd() * 9, location: [x, 29.3, h], rotation: [0, lean * (i < 5 ? 0.15 : 1), 0] })
  C.object.data.materials.append(bark)
}
box([-31, -13], [29.2, 29.4], [2, 6.2], bark)
;[[-27.6, 9.4, 0.3], [-22.3, 7.6, 0.24], [-17.2, 11.3, 0.27], [-16.1, 7.2, 0.2], [-24.1, 7.1, 0.17]].forEach(([x, h, r], i) => ball([x, 28.8, h], r, i % 2 ? amber : pale))
// Shelves, stools and an old jukebox glow on the right.
for (let s = 0; s < 4; s++) {
  box([15, 34], [26, 29.5], [3 + s * 4.2, 3.3 + s * 4.2], wood)
  for (let i = 0; i < 16; i++) { const h = 1.2 + rnd() * 2, x = 15.6 + i * 1.12; box([x, x + 0.5 + rnd() * 0.5], [27, 28.6], [3.3 + s * 4.2, 3.3 + s * 4.2 + h], mat('b' + s + i, [0.05 + rnd() * 0.16, 0.04 + rnd() * 0.06, 0.03 + rnd() * 0.05], 0.3)) }
}
box([17, 25], [20, 25], [-9, 1.6], mat('Juke', [0.09, 0.03, 0.02], 0.3))
box([18, 24], [19.8, 20], [-3, -2.8], mat('Strip', [1, 0.32, 0.07], 1, 0.9))
box([18.4, 23.6], [19.8, 20], [-0.6, 0.6], mat('Dial', [1, 0.36, 0.1], 1, 0.5))
ball([28, 22, 14.5], 0.9, mat('Shade', [1, 0.45, 0.15], 1, 3.2))
box([27.9, 28.1], [21.9, 22.1], [15, 40], dark)
const wash = D.lights.new('Wash', 'AREA'), wo = D.objects.new('Wash', wash)
wash.size = 14
wash.energy = 2600
wash.color = [1, 0.5, 0.2]
wo.location = [24, 12, 24]
wo.rotation_euler = [0.9, 0, 0]
S.collection.objects.link(wo)
const cool = D.lights.new('Cool', 'AREA'), wc = D.objects.new('Cool', cool)
cool.size = 12
cool.energy = 1500
cool.color = [0.25, 0.45, 1]
wc.location = [-12, 10, 22]
wc.rotation_euler = [0.9, 0, 0.3]
S.collection.objects.link(wc)
const cam = D.cameras.new('View'), co = D.objects.new('View', cam)
S.collection.objects.link(co)
S.camera = co
co.location = [0, -26, 5.4]
co.rotation_euler = Vector([0, 30, 5.4]).sub(Vector([0, -26, 5.4])).to_track_quat('-Z', 'Y').to_euler()
cam.sensor_width = 36
cam.lens = 26
cam.dof.use_dof = true
cam.dof.focus_distance = 26
cam.dof.aperture_fstop = 0.028
cam.dof.aperture_blades = 9
S.world = S.world || D.worlds.new('World')
S.world.use_nodes = true
S.world.node_tree.nodes.get('Background').inputs[0].default_value = [0.004, 0.007, 0.014, 1]
S.view_settings.view_transform = 'Standard'
await ba.render.frame({ path: params.out, width: 1920, height: 1200, samples: 96, device: 'GPU', attach: 'none' })
return 'room'
