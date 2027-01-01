import { defineConfig, type Plugin } from 'vite'

// Rapier's compat build carries its WebAssembly as 4 MB of base64 inside the script. The same file ships next
// to it, so point at that instead: a smaller script, and the browser can compile the module as it arrives.
// Node (tests and tools/odds.ts) keeps using the package as published.
const rapierWasm = (): Plugin => ({
  name: 'rapier-wasm',
  enforce: 'pre',
  apply: 'build', // the dev server keeps the inlined copy
  transform(code, id) {
    if (!id.endsWith('/rapier3d-compat/dist/rapier.mjs')) return
    const out = code.replace(
      /[\w$]+\.toByteArray\(["'][A-Za-z0-9+/=]{100000,}["']\)\.buffer/,
      'new URL("./rapier_wasm3d_bg.wasm",import.meta.url)',
    )
    if (out === code) this.error('Rapier changed how it inlines its WebAssembly. Update vite.config.ts.')
    return { code: out, map: null }
  },
})

export default defineConfig({
  base: './',
  plugins: [rapierWasm()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1600 },
})
