import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Serve the sandbox without shipping the desktop shell, project files or reference material.
export default defineConfig({
  root: 'src/renderer',
  resolve: { alias: { '@renderer': resolve('src/renderer/src') } },
  plugins: [react()],
  build: {
    outDir: resolve('dist/web'),
    emptyOutDir: true
  }
})
