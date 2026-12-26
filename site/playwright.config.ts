import { resolve } from 'node:path'
import { defineConfig } from '@playwright/test'

// Checks the built site with its real response headers. Run `npm run build` first.
const port = process.env.SITE_PORT ?? '8787'
const executablePath = process.env.CHROMIUM
export default defineConfig({
  testMatch: '*.spec.ts',
  workers: 2,
  timeout: 90_000,
  webServer: {
    command: `npx wrangler dev --ip 127.0.0.1 --port ${port} --inspector-port 0`,
    cwd: resolve(import.meta.dirname, '..'),
    env: { WRANGLER_SEND_METRICS: 'false' },
    url: `http://127.0.0.1:${port}`,
  },
  use: { baseURL: `http://127.0.0.1:${port}`, launchOptions: executablePath ? { executablePath } : {} },
})
