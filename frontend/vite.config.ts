import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import UnoCSS from '@unocss/vite'
import presetWind3 from '@unocss/preset-wind3'
import { viteSingleFile } from 'vite-plugin-singlefile'
import notices from './src/notices/plugin.ts'

const local = (path: string) => fileURLToPath(new URL(path, import.meta.url))

// The standalone editor builds its markup in JS. Let Vite resolve those two
// image URLs, just as it does for the editors' styles and Vue templates.
const profileArt: Plugin = {
  name: 'profile-art',
  enforce: 'pre',
  transform(code, id) {
    if (id !== local('../profile-preview/profile.js')) return
    const markup = code
      .replace('../arcade/art/mark.svg', '${mark}')
      .replace('../arcade/art/pip.webp', "' + pip + '")
    return `import mark from '../arcade/art/mark.svg'
            import pip from '../arcade/art/pip.webp'
            ${markup}`
  },
}

export default defineConfig(({ command, mode }) => ({
  base: './',
  // Only the web build fetches the worker and its embedded Wasm on Start.
  resolve: command === 'build' && mode === 'production' ? {
    alias: { './training.worker.ts?worker&inline': local('./src/training.worker.ts') + '?worker' },
  } : undefined,
  plugins: [
    profileArt,
    notices(),
    vue(),
    UnoCSS({ presets: [presetWind3({ prefix: 'u-', preflight: false })], inspector: false }),
    mode === 'offline' && viteSingleFile(),
  ],
  // Vite bundles the training worker separately, so check its packages too.
  worker: { plugins: () => [notices()] },
  server: {
    fs: {
      allow: ['.', '../arcade/art', '../arcade/fonts', '../workshop-preview', '../profile-preview'].map(local),
    },
  },
  build: {
    target: 'es2022',
    outDir: mode === 'offline' ? 'dist-offline' : 'dist',
    modulePreload: false,
  },
}))
