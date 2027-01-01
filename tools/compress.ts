// Pack the modelled machine for the web: node tools/compress.ts
// Lossless meshopt. No quantising: the shaders paint from the raw vertex positions.
import { NodeIO } from '@gltf-transform/core'
import { EXTMeshoptCompression } from '@gltf-transform/extensions'
import { reorder } from '@gltf-transform/functions'
import { statSync } from 'node:fs'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready])
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression])
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })
const doc = await io.read('.work/machine.glb')
await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }))
doc
  .createExtension(EXTMeshoptCompression)
  .setRequired(true)
  .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE })
await io.write('public/machine.glb', doc)
console.log('public/machine.glb', Math.round(statSync('public/machine.glb').size / 1024), 'kB')
