// Take the still that shows while the machine loads.
// 1. node tools/still-server.ts   2. open /?bare&shot&seed=4 on the dev server at 900 x 1000   3. await import('/tools/still.ts') in its console
import { createServer } from 'node:http'
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const base = dirname(dirname(fileURLToPath(import.meta.url)))
const server = createServer((q, r) => {
  r.setHeader('Access-Control-Allow-Origin', 'http://localhost:5197')
  if (q.method !== 'POST' || q.headers.origin !== 'http://localhost:5197') return r.end()
  const b: Buffer[] = []
  q.on('data', (d: Buffer) => b.push(d)).on('end', () => {
    const { image, plan } = JSON.parse(Buffer.concat(b).toString()) as { image: string; plan: unknown }
    writeFileSync(join(base, 'public/still.webp'), Buffer.from(image.split(',')[1], 'base64'))
    writeFileSync(join(base, 'src/still.json'), JSON.stringify(plan))
    console.log('saved', JSON.stringify(plan))
    r.end('ok')
    server.close()
  })
}).listen(5198, '127.0.0.1')
setTimeout(() => process.exit(), 240000).unref()
