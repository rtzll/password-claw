// Bakes two things into one shared unwrap: where paint wears off, and how light bounces inside the case.
import bpy from 'bpy'
import { Vector } from 'mathutils'
const D = bpy.data, C = bpy.context, S = C.scene
S.render.engine = 'CYCLES'
S.cycles.device = 'GPU'
S.render.bake.margin = 6
S.render.bake.use_clear = true
const stamp = Date.now()
const objs = ['Case', 'Beam', 'Trolley', 'Hub', 'Finger', 'Stick', 'Button'].map((n) => D.objects.get(n))
const used = Array.from(D.materials).filter((m) => m.use_nodes && m.node_tree.nodes.get('Principled BSDF'))
const names = used.map((m) => m.name)
function target(name, size) {
  const im = D.images.new(name, size, size, { float_buffer: true, alpha: false })
  im.colorspace_settings.name = 'Linear Rec.709'
  for (const name of names) {
    const m = D.materials.get(name)
    let n = m.node_tree.nodes.get('Bake')
    if (!n) { n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.name = 'Bake' }
    n.image = im
    m.node_tree.nodes.active = n
  }
  return im
}
function pick(list) {
  bpy.ops.object.select_all({ action: 'DESELECT' })
  for (const o of list) o.select_set(true)
  C.view_layer.objects.active = list[0]
}
const saves = [], q = params.quick ? 16 : 1
const save = (im, file) => {
  saves.push(ba.image.save({ image: im.name, path: params.dir + '/' + file }))
}
const t = [Date.now()]

// 1. Wear: red finds outside edges, green finds sheltered corners where dirt collects.
const undo = []
for (const m of used) {
  const nt = m.node_tree, out = nt.nodes.get('Material Output'), name = m.name
  const ao = (inside, dist) => {
    const n = nt.nodes.new('ShaderNodeAmbientOcclusion')
    n.inside = inside
    n.samples = 16
    n.only_local = false
    n.inputs['Distance'].default_value = dist
    return n
  }
  const a = ao(true, 0.14), b = ao(false, 0.9), c = nt.nodes.new('ShaderNodeCombineColor'), e = nt.nodes.new('ShaderNodeEmission')
  nt.links.new(a.outputs['AO'], c.inputs[0])
  nt.links.new(b.outputs['AO'], c.inputs[1])
  nt.links.new(c.outputs[0], e.inputs['Color'])
  nt.links.new(e.outputs[0], out.inputs['Surface'])
  undo.push(() => {
    const t = D.materials.get(name).node_tree
    t.links.new(t.nodes.get('Principled BSDF').outputs[0], t.nodes.get('Material Output').inputs['Surface'])
  })
}
S.cycles.samples = 20
const wear = target('wear', 2048 / q)
pick(objs)
bpy.ops.object.bake({ type: 'EMIT', margin: 6 })
save(wear, 'wear-' + stamp + '.exr')
undo.forEach((f) => f())
t.push(Date.now())

// 2. Light. The key lamp stays live in the browser, so only its bounce is baked.
for (const o of objs.slice(1)) o.hide_render = true
const glow = (n, c, s) => {
  const b = D.materials.get(n).node_tree.nodes.get('Principled BSDF')
  b.inputs['Emission Color'].default_value = [...c, 1]
  b.inputs['Emission Strength'].default_value = s
}
glow('Lamp', [1, 0.56, 0.22], 26)
glow('Sign', [1, 0.66, 0.32], 2.2)
function area(name, p, to, size, c, w) {
  const l = D.lights.new(name, 'AREA')
  l.shape = 'DISK'
  l.size = size
  l.color = c
  l.energy = w
  const o = D.objects.new(name, l)
  S.collection.objects.link(o)
  o.location = p
  o.rotation_euler = Vector(to).sub(Vector(p)).to_track_quat('-Z', 'Y').to_euler()
  o.visible_camera = false
  return o
}
const key = area('Key', [0.5, -2.2, 7.9], [-0.1, 0.5, 0], 0.7, [1, 0.72, 0.42], 1500)
const room = [
  area('Window', [-24, -20, 13], [0, 0, 3], 11, [0.28, 0.5, 1], 4300),
  area('Lamp behind', [19, 12, 12], [0, 0, 5], 5, [1, 0.5, 0.2], 2600),
  area('Fill', [9, -26, 17], [0, -6, -3], 9, [1, 0.66, 0.38], 3600),
]
// A plain room around the case, so metal and glass have something to mirror.
const plaster = D.materials.new('Plaster'), planks = D.materials.new('Planks')
for (const [m, c, r] of [[plaster, [0.24, 0.2, 0.16], 0.8], [planks, [0.23, 0.13, 0.07], 0.4]]) {
  m.use_nodes = true
  const b = m.node_tree.nodes.get('Principled BSDF')
  b.inputs['Base Color'].default_value = [...c, 1]
  b.inputs['Roughness'].default_value = r
}
const shell = [[[0, 0, -9.1], [70, 80, 0.2], planks], [[0, 0, 26], [70, 80, 0.2], plaster], [[0, 36, 8], [70, 0.2, 36], plaster], [[0, -40, 8], [70, 0.2, 36], plaster], [[-34, 0, 8], [0.2, 80, 36], plaster], [[34, 0, 8], [0.2, 80, 36], plaster]].map(([p, d, m]) => {
  bpy.ops.mesh.primitive_cube_add({ size: 1, location: p })
  const o = C.object
  o.scale = d
  o.data.materials.append(m)
  return o
})
S.world = S.world || D.worlds.new('World')
S.world.use_nodes = true
const bg = S.world.node_tree.nodes.get('Background')
bg.inputs[0].default_value = [0.02, 0.035, 0.07, 1]
bg.inputs[1].default_value = 0.4
S.cycles.max_bounces = 7
pick([objs[0]])
function light(file, n, passes) {
  S.cycles.samples = n
  const im = target(file, 2048 / q)
  bpy.ops.object.bake({ type: 'DIFFUSE', pass_filter: passes, margin: 6 })
  save(im, file + '-' + stamp + '.exr')
  t.push(Date.now())
}
key.hide_render = true
light('fill', 96, ['DIRECT', 'INDIRECT'])
key.hide_render = false
for (const o of room) o.hide_render = true
glow('Lamp', [1, 0.56, 0.22], 0)
glow('Sign', [1, 0.66, 0.32], 0)
bg.inputs[1].default_value = 0
light('bounce', 96, ['INDIRECT'])

// 3. Reflections: a panorama from inside the case and one from in front of it.
for (const o of room) o.hide_render = false
glow('Lamp', [1, 0.56, 0.22], 26)
glow('Sign', [1, 0.66, 0.32], 2.2)
bg.inputs[1].default_value = 0.4
for (const o of room) o.visible_camera = true
const cam = D.cameras.new('Pano')
cam.type = 'PANO'
cam.panorama_type = 'EQUIRECTANGULAR'
const co = D.objects.new('Pano', cam)
S.collection.objects.link(co)
S.camera = co
co.rotation_euler = [Math.PI / 2, 0, 0]
const shots = []
for (const [n, p] of [['inside', [0, -0.3, 4.4]], ['outside', [0, -8.5, 2.5]]]) {
  co.location = p
  shots.push(await ba.render.frame({ path: params.dir + '/' + n + '-' + stamp + '.exr', file_format: 'OPEN_EXR', width: 1024 / q, height: 512 / q, samples: 96, device: 'GPU', attach: 'none' }))
}
await Promise.all(saves)
t.push(Date.now())
return { stamp, seconds: t.slice(1).map((x, i) => (x - t[i]) / 1000) }
