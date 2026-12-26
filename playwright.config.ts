import { defineConfig } from '@playwright/test'

const port = process.env.LAB_PORT ?? '4317'
const baseURL = `http://127.0.0.1:${port}`
const executablePath = process.env.CHROMIUM
export default defineConfig({
  // The rhythm game measures audio timing and long tasks, so nothing else may run beside it.
  workers: 1,
  // Two slow cores with software rendering need more than the default 30 s.
  timeout: 120_000,
  testMatch: 'games/**/e2e/*.spec.ts',
  webServer: { command: `./node_modules/.bin/vite preview --host 127.0.0.1 --port ${port} --strictPort --outDir artifacts/test`, url: baseURL },
  use: {
    baseURL,
    viewport: { width: 1280, height: 800 },
    launchOptions: {
      ...(executablePath ? { executablePath } : {}),
      // Headless Chromium on a Mac renders in software without these, and the live tests time out.
      args: process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : [],
    },
  },
})
