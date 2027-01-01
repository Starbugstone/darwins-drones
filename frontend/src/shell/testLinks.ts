import { createSSRApp, defineComponent, h, type Component } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createMemoryHistory, createRouter, routerKey } from 'vue-router'

const RouterLink = defineComponent({
  props: ['to'],
  render() {
    const target = typeof this.to === 'string' ? this.to : this.to.name
    return h('a', { href: '#' + target }, this.$slots.default?.())
  },
})

export function renderWithLinks(page: Component, props: Record<string, unknown>) {
  const app = createSSRApp(page, props)
  app.provide(routerKey, createRouter({ history: createMemoryHistory(), routes: [] }))
  return renderToString(app.component('RouterLink', RouterLink))
}
