import { readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ConfigEnv, Plugin, UserConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { wasm } from './notices/plugin.ts'

const local = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const apply = (_: UserConfig, { command, mode }: ConfigEnv) => command === 'build' && (mode === 'production' || mode === 'accounts')

// Each font a stylesheet loads: its rule, name as written, file, and everything else that affects the text.
const fonts = (css: string, file: string) => [...css.matchAll(/@font-face\s*\{([^}]*)\}\s*/g)].map(([rule, body]) => {
  const [, name] = body!.match(/font-family:\s*([^;]+?)\s*;/) ?? [], [, url] = body!.match(/url\(["']?([^"')]+)/) ?? []
  const rest = body!.split(';').map(line => line.trim().replace(/\s+/g, ' ')).filter(line => line && !/^(?:font-family|src):/.test(line))
  return { rule, name: name ?? '', file: resolve(dirname(file), url ?? ''), rest: rest.sort().join() }
})

const places = local('./setup/places')
/** Everything that the page and the script carry. The build stops if one is missing or there twice. */
export const webFiles = {
  style: local('./style.css'),
  page: [local('../../arcade/fonts/exo-2-latin-900-italic.woff2'), local('../../arcade/fonts/manrope-latin-wght-normal.woff2')],
  script: [local('../../arcade/art/pip.webp'), ...readdirSync(places).filter(name => name.endsWith('.webp')).map(name => join(places, name)), wasm],
}

/**
 * Keeps the web game to two files: a page with its styles and fonts, and one
 * script with the artwork, the training worker and its engine. The host can
 * refuse a visitor's later requests. Once the game is open, it needs none.
 */
export function webBuild(files = webFiles): Plugin[] {
  return [
    // Only the styles go into the page. An external script suits a strict content policy.
    { ...viteSingleFile({ useRecommendedBuildConfig: false, inlinePattern: ['**/*.css'] }) as Plugin, apply },
    // The editors also run alone, so they load the game's fonts under names of their own.
    // Here the game has already loaded them. Use its names, and embed each font once.
    {
      name: 'web-build-fonts',
      enforce: 'pre',
      apply,
      transform(code, id) {
        if (!id.endsWith('.css') || resolve(id) === resolve(files.style)) return
        const loaded = fonts(readFileSync(files.style, 'utf8'), files.style)
        for (const font of fonts(code, id)) {
          const same = loaded.find(({ file, rest }) => file === font.file && rest === font.rest)
          if (same && (font.name === same.name || /^(["']).+\1$/.test(font.name))) code = code.replace(font.rule, '').replaceAll(font.name, same.name)
        }
        return code
      },
    },
    {
      name: 'web-build',
      apply,
      config: () => ({
        build: { assetsInlineLimit: () => true, rolldownOptions: { output: { codeSplitting: false } } },
      }),
      // Check the files on disk, after every other plugin has finished.
      writeBundle({ dir }) {
        const at = (path: string) => join(dir!, path)
        const built = readdirSync(dir!, { recursive: true, encoding: 'utf8' })
          .filter(path => statSync(at(path)).isFile()).map(path => path.replaceAll('\\', '/')).sort()
        const [script, html] = built
        if (built.length !== 2 || html !== 'index.html' || !/^assets\/index-[\w-]+\.js$/.test(script!)) {
          this.error('The web build must be a page and one script. Found ' + built.join(', '))
        }
        const page = readFileSync(at(html), 'utf8'), code = readFileSync(at(script!), 'utf8')
        const loaded = [...page.matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)="(?!data:)([^"]*)"/g)].map(match => match[1])
        if (loaded.join() !== './' + script) this.error('The page must load only its script. Found ' + loaded.join(', '))
        for (const [place, text, assets] of [['page', page, files.page], ['script', code, files.script]] as const) {
          for (const asset of assets) {
            const data = ';base64,' + readFileSync(asset, 'base64')
            const count = (text: string) => text.split(data).length - 1
            const copies = count(page) + count(code)
            if (copies !== 1) this.error(`The web build must embed ${basename(asset)} once. Found ${copies} copies`)
            if (!count(text)) this.error(`The web build must embed ${basename(asset)} in its ${place}`)
          }
        }
      },
    },
  ]
}
