import path from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueInspector from 'vite-plugin-vue-inspector'
import { holdOptionInspector, vueInspectorOptions } from '../packages/console-ui/dev/vue-inspector'
import { chartChunks } from '../packages/console-ui/dev/chart-chunks'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

function bundleSizeBudget(): Plugin {
  return {
    name: 'merchant-bundle-size-budget',
    generateBundle(_options, bundle) {
      for (const [fileName, output] of Object.entries(bundle)) {
        const size = output.type === 'chunk'
          ? Buffer.byteLength(output.code)
          : typeof output.source === 'string'
            ? Buffer.byteLength(output.source)
            : output.source.byteLength
        const limit = fileName.endsWith('.js')
          ? 330 * 1024
          : fileName.endsWith('.css')
            ? 180 * 1024
            : undefined
        if (limit && size > limit) {
          this.error(`${fileName} is ${size} bytes and exceeds the ${limit}-byte merchant budget`)
        }
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  build: { rolldownOptions: { output: { codeSplitting: chartChunks } } },
  publicDir: path.resolve(__dirname, "../packages/icons/public"),
  plugins: [
    vue(),
    vueInspector(vueInspectorOptions),
    holdOptionInspector(),
    tailwindcss(),
    bundleSizeBudget(),
  ],
  server: {
    proxy: {
      '/uploads/products': { target: 'http://localhost:9000', changeOrigin: true },
      '/api': {
        target: 'http://localhost:9000',
        changeOrigin: true,
      },
    },
  },
  resolve: {
    dedupe: ['vue'],
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@theme': path.resolve(__dirname, '../theme'),
    },
  },
})
