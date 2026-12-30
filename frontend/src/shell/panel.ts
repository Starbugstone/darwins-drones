import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

export const panels = ['plan', 'results', 'bot'] as const
export type Panel = typeof panels[number]

// Leaving Training keeps the page alive but drops its query. Remember the
// panel so the navigation link and Back restore the same view.
const remembered = ref<Panel>()
export const trainingLink = computed(() => ({
  name: 'training', query: remembered.value ? { panel: remembered.value } : {},
}))

export function usePanel() {
  const route = useRoute()
  const router = useRouter()
  watch(() => [route.name, route.query.panel] as const, ([name, query]) => {
    if (name === 'training') remembered.value = panels.find(panel => panel === query)
  }, { immediate: true })
  return {
    panel: computed(() => remembered.value),
    show: (panel?: Panel) => router.replace({ name: 'training', query: panel ? { panel } : {} }),
  }
}
