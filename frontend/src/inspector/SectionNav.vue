<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Lang } from '../types'
import { copy } from './copy'

// Buttons, because the shell owns the address bar. Each one moves focus to its section's heading.
const props = defineProps<{ root?: HTMLElement, lang: Lang, reduced: boolean }>()
const groups = [
  { key: 'network', names: ['map', 'matrix', 'spread'] },
  { key: 'champion', names: ['results', 'source', 'glossary'] },
] as const
type Name = typeof groups[number]['names'][number]
const names: readonly Name[] = groups.flatMap(group => group.names)
const text = computed(() => copy[props.lang])

const nav = ref<HTMLElement>()
const current = ref<Name>('map')
const open = ref(false)
const section = (name: Name) => props.root?.querySelector<HTMLElement>(`[data-section=${name}]`)

/** The last section to start in the upper third of the screen. A chosen section stays current while its heading is on screen. */
let chosen: Name | undefined
let frame = 0
function track() {
  frame = 0
  if (!nav.value?.offsetParent) return
  const line = innerHeight * 0.35
  const top = (name: Name) => section(name)?.getBoundingClientRect().top ?? Infinity
  if (chosen && top(chosen) >= 0 && top(chosen) < innerHeight) return
  chosen = undefined
  let found: Name = 'map'
  for (const name of names) if (top(name) <= line && top(name) > top(found)) found = name
  current.value = found
}
function outside(event: PointerEvent) {
  if (!nav.value?.contains(event.target as Node)) open.value = false
}
function request() { frame ||= requestAnimationFrame(track) }
onMounted(() => {
  addEventListener('scroll', request, { passive: true })
  addEventListener('resize', request)
  addEventListener('pointerdown', outside)
  track()
})
onBeforeUnmount(() => {
  removeEventListener('scroll', request)
  removeEventListener('resize', request)
  removeEventListener('pointerdown', outside)
  cancelAnimationFrame(frame)
})

function go(name: Name) {
  const target = section(name)
  open.value = false
  if (!target) return
  chosen = current.value = name
  target.querySelector<HTMLElement>('[data-heading]')?.focus({ preventScroll: true })
  target.scrollIntoView({ behavior: props.reduced ? 'auto' : 'smooth' })
}
const toggle = ref<HTMLElement>()
function close() {
  if (!open.value) return
  open.value = false
  toggle.value?.focus()
}
function left(event: FocusEvent) {
  if (!nav.value?.contains(event.relatedTarget as Node | null)) open.value = false
}
</script>

<template>
  <nav ref="nav" :class="{ open }" :aria-label="text.sections" data-testid="network-sections" @keydown.esc="close" @focusout="left">
    <button ref="toggle" type="button" class="toggle" :aria-expanded="open" @click="open = !open">
      {{ text.section(text.sectionNames[current]) }}<span aria-hidden="true" />
    </button>
    <ul class="groups">
      <li v-for="group in groups" :key="group.key">
        <span class="group">{{ text.groups[group.key] }}</span>
        <ul>
          <li v-for="name in group.names" :key="name">
            <button type="button" :data-to="name" :aria-current="current === name ? 'true' : undefined" @click="go(name)">{{ text.sectionNames[name] }}</button>
          </li>
        </ul>
      </li>
    </ul>
  </nav>
</template>

<style scoped>
nav { position: sticky; top: 0; z-index: 3; margin-top: 1rem; border-block: 1px solid var(--line); background: var(--deep); }
ul { margin: 0; padding: 0; list-style: none; }
.groups > li { display: grid; grid-template-columns: 6.5rem minmax(0, 1fr); align-items: start; padding: .35rem .5rem; }
.groups > li + li { border-top: 1px solid var(--line); }
.group { padding: .8rem .4rem; font-size: .8rem; line-height: 1.2; }
.groups ul { display: flex; flex-wrap: wrap; }
.groups button { border-color: transparent; background: none; color: var(--ink); }
.groups [aria-current] { color: var(--cyan); text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: .35em; }
.toggle { display: flex; align-items: center; justify-content: space-between; width: 100%; border: 0; border-radius: 0; background: none; }
.toggle span { width: .5rem; height: .5rem; margin-right: .3rem; border: solid var(--cyan); border-width: 0 2px 2px 0; transform: translateY(-.15rem) rotate(45deg); }
.open .toggle span { transform: translateY(.1rem) rotate(225deg); }
nav:not(.open) .groups { display: none; }
.open .groups { position: absolute; inset: 100% 0 auto; border-block: 1px solid var(--line); background: var(--deep); box-shadow: 0 14px 24px #04091acc; }
@container inspector (min-width: 44rem) {
  .toggle { display: none; }
  nav:not(.open) .groups, .open .groups { position: static; display: flex; flex-wrap: wrap; gap: 0 1.6rem; border: 0; box-shadow: none; }
  .groups > li { display: flex; align-items: center; padding: .2rem 0; }
  .groups > li + li { border: 0; }
  .group { padding: 0 .4rem 0 .7rem; }
}
</style>
