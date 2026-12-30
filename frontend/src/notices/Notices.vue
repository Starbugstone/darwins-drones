<script setup lang="ts">
import { computed, ref } from 'vue'
import notices from 'virtual:notices'
import type { Lang } from '../guest'

const props = defineProps<{ lang: Lang }>()
const t = computed(() => props.lang === 'fr' ? {
  title: 'Crédits et licences', intro: 'Le jeu contient ces bibliothèques et polices. Les licences sont en anglais.',
  interface: 'Interface et graphismes', engine: 'Moteur de vol', fonts: 'Polices',
} : {
  title: 'Credits and licenses', intro: 'The game includes these libraries and fonts.',
  interface: 'Interface and graphics', engine: 'Flight engine', fonts: 'Fonts',
})
const footer = ref<HTMLElement>()
const list = ref<HTMLDetailsElement>()
const title = ref<HTMLElement>()
defineExpose({
  show() {
    list.value!.open = true
    title.value!.focus({ preventScroll: true })
    footer.value!.scrollIntoView({ block: 'start', behavior: 'instant' })
  },
})
</script>

<template>
  <footer ref="footer" class="shell notices" data-testid="notices">
    <details ref="list">
      <summary ref="title">{{ t.title }}</summary>
      <p>{{ t.intro }}</p>
      <section v-for="(entries, part) in notices" :key="part">
        <h2>{{ t[part] }}</h2>
        <details v-for="{ names, texts } in entries" :key="names[0]">
          <summary>{{ names.join(', ') }}</summary>
          <pre v-for="(text, i) in texts" :key="i" lang="en">{{ text }}</pre>
        </details>
      </section>
    </details>
  </footer>
</template>

<style scoped>
.notices { padding-block: .75rem 1.25rem; border-top: 1px solid var(--line); color: var(--muted); font-size: .86rem; }
summary { padding-block: .75rem; font-weight: 800; overflow-wrap: anywhere; }
summary:hover { color: white; }
section summary { color: var(--cyan); }
h2 { margin: 1rem 0 .75rem; color: white; font: italic 900 1.05rem var(--display); }
p { margin: .75rem 0 0; }
pre { margin: .75rem 0 1rem; font-size: .8rem; white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
