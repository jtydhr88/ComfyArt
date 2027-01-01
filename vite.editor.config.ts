import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  define: { 'process.env.NODE_ENV': '"production"' },
  publicDir: false,
  build: {
    outDir: 'web',
    emptyOutDir: false,
    lib: { entry: 'src/editor/main.tsx', formats: ['es'], fileName: () => 'comfyart.js' },
    rolldownOptions: {
      external: /^comfyui\//,
      output: {
        paths: { 'comfyui/app': '../../scripts/app.js', 'comfyui/api': '../../scripts/api.js' },
        codeSplitting: false,
        minify: true,
      },
    },
  },
})
