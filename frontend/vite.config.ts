/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { privacy } from './src/accounts/privacy.ts'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import UnoCSS from '@unocss/vite'
import presetWind3 from '@unocss/preset-wind3'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { embeddedEngine } from './src/embedded-engine.ts'
import notices from './src/notices/plugin.ts'
import { webBuild } from './src/web-build.ts'

const local = (path: string) => fileURLToPath(new URL(path, import.meta.url))

const engine = embeddedEngine()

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

export default defineConfig(({ mode }) => ({
  base: './',
  define: {
    __PRIVACY__: mode === 'accounts'
      ? JSON.stringify(privacy(readFileSync(local('../docs/privacy-draft.md'), 'utf8'), loadEnv(mode, local('.'), 'PRIVACY_')))
      : 'null',
  },
  plugins: [
    profileArt,
    engine.client,
    notices(),
    vue(),
    UnoCSS({ presets: [presetWind3({ prefix: 'u-', preflight: false })], inspector: false }),
    mode === 'offline' && viteSingleFile(),
    webBuild(),
  ],
  // Vite bundles the training worker separately, so check its packages too.
  worker: { plugins: () => [engine.worker, notices()] },
  server: {
    fs: {
      allow: ['.', '../arcade/art', '../arcade/fonts', '../workshop-preview', '../profile-preview'].map(local),
    },
  },
  build: {
    target: 'es2022',
    outDir: mode === 'offline' ? 'dist-offline' : mode === 'accounts' ? 'dist-accounts' : 'dist',
    modulePreload: false,
  },
  test: { maxWorkers: 3, setupFiles: './src/testFrames.ts' },
}))
