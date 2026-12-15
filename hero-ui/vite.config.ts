import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig(({ command }) => ({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build:
    command === 'build'
      ? {
          outDir: '../viewer/ui',
          emptyOutDir: true,
          rollupOptions: {
            input: fileURLToPath(new URL('./src/mount.tsx', import.meta.url)),
            output: {
              entryFileNames: 'portfolio.js',
              assetFileNames: 'portfolio.[ext]',
            },
          },
        }
      : undefined,
}))
