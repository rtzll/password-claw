import { defineConfig } from 'cf/config'

export default defineConfig({
  worker: {
    name: 'password-claw',
    compatibilityDate: '2026-12-25',
    domains: ['password-claw.christianrotzoll.com'],
    workersDev: false,
    previewUrls: false,
  },
})
