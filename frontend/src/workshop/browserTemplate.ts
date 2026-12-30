import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc'

/** For tests only. Vitest compiles components for server rendering, which
 * leaves out their event handlers. This adds the render function that a
 * browser gets, from the same file. */
export function useBrowserTemplate(component: Vue.Component, file: URL) {
  const filename = file.pathname, id = 'test'
  const { descriptor } = parse(readFileSync(file, 'utf8'), { filename })
  const { code, errors } = compileTemplate({
    source: descriptor.template!.content, filename, id,
    compilerOptions: { mode: 'function', bindingMetadata: compileScript(descriptor, { id }).bindings, expressionPlugins: ['typescript'] },
  })
  if (errors.length) throw errors[0]
  // TypeScript in the template is still there.
  const script = ts.transpile(code, { target: ts.ScriptTarget.ESNext })
  Object.assign(component, { render: new Function('Vue', script)(Vue) })
}
