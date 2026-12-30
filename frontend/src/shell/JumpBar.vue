<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue'
import type { Lang } from '../types'

// Follows a long page with a list built from the headings on screen.
const props = defineProps<{ lang: Lang, reduced: boolean, content?: HTMLElement }>()
const t = computed(() => props.lang === 'fr'
  ? { jump: 'Aller à', nav: 'Sur cette page' } : { jump: 'Jump to', nav: 'On this page' })

const root = ref<HTMLElement>()
const toggle = ref<HTMLButtonElement>()
const listId = useId()
const open = ref(false)
const headings = shallowRef<{ element: HTMLElement, label: string }[]>([])
const here = ref(0)

function read() {
  const found = [...props.content?.querySelectorAll<HTMLElement>('h2') ?? []]
    .filter(element => element.offsetParent)
    .map(element => ({ element, label: element.textContent!.trim() }))
  const same = found.length === headings.value.length
    && found.every(({ element, label }, i) => element === headings.value[i]!.element && label === headings.value[i]!.label)
  if (!same) headings.value = found
  locate()
}
let chosen: HTMLElement | undefined
function locate() {
  // A short last section can't reach the top, so the chosen one stays current while its heading shows.
  const top = chosen?.isConnected ? chosen.getBoundingClientRect().top : -1
  if (top >= 0 && top < innerHeight) { here.value = headings.value.findIndex(({ element }) => element === chosen); return }
  chosen = undefined
  const line = (root.value?.getBoundingClientRect().bottom ?? 0) + 96
  const tops = headings.value.map(({ element }) => Math.round(element.getBoundingClientRect().top))
  // Two sections side by side start together. The first one leads.
  const index = tops.indexOf(tops.filter(at => at <= line).at(-1) ?? tops[0]!)
  const end = scrollY > 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 2
  here.value = end ? headings.value.length - 1 : Math.max(0, index)
}
let queued = 0
function scrolled() {
  if (!queued) queued = requestAnimationFrame(() => { queued = 0; read() })
}

async function jump(index: number) {
  open.value = false
  const { element } = headings.value[index]!
  chosen = element
  here.value = index
  // Headings take focus only when a jump sends it there.
  element.tabIndex = -1
  await nextTick()
  element.focus({ preventScroll: true })
  element.scrollIntoView({ behavior: props.reduced ? 'auto' : 'smooth', block: 'start' })
}
function escape() {
  if (!open.value) return
  open.value = false
  toggle.value?.focus()
}
function left(event: FocusEvent) {
  if (!root.value?.contains(event.relatedTarget as Node | null)) open.value = false
}
function outside(event: Event) {
  if (!root.value?.contains(event.target as Node)) open.value = false
}

watch(() => props.lang, () => nextTick(read))
let resized: ResizeObserver | undefined
onMounted(() => {
  // Sections appear as results arrive. A change in height is the sign to read the headings again.
  resized = new ResizeObserver(scrolled)
  watch(() => props.content, (content, before) => {
    if (before) resized!.unobserve(before)
    if (content) resized!.observe(content)
  }, { immediate: true })
  addEventListener('scroll', scrolled, { passive: true })
  document.addEventListener('pointerdown', outside)
})
onBeforeUnmount(() => {
  resized?.disconnect()
  cancelAnimationFrame(queued)
  removeEventListener('scroll', scrolled)
  document.removeEventListener('pointerdown', outside)
})
</script>

<template>
  <nav v-show="headings.length > 1" ref="root" :aria-label="t.nav" @keydown.esc="escape" @focusout="left">
    <button ref="toggle" type="button" data-testid="page-jump" :aria-expanded="open" :aria-controls="listId" @click="open = !open">
      <span class="to">{{ t.jump }}</span><b>{{ headings[here]?.label }}</b><small>{{ here + 1 }}/{{ headings.length }}</small>
      <svg viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1.5l5 5 5-5" /></svg>
    </button>
    <ul :id="listId" :class="{ open }">
      <li v-for="(heading, index) in headings" :key="index">
        <button type="button" :aria-current="here === index ? 'location' : undefined" @click="jump(index)">{{ heading.label }}</button>
      </li>
    </ul>
  </nav>
</template>

<style scoped>
nav {
  position: sticky; z-index: 6; top: 0; display: flex; min-height: var(--jump-bar); margin-bottom: 1.25rem;
  background: var(--void); border-bottom: 1px solid var(--edge); font-size: .88rem;
}
nav > button { display: none; }
ul { display: flex; flex: 1; min-width: 0; margin: 0; padding: 0; list-style: none; }
li { min-width: 0; }
li button { position: relative; height: 100%; padding: .3rem .75rem; border: 0; background: none; color: var(--muted); font-weight: 700; }
li button:hover { color: white; }
[aria-current] { color: white; } [aria-current]::after { content: ''; position: absolute; inset: auto .75rem -1px; height: 3px; background: var(--cyan); }
@media (max-width: 47rem) {
  nav > button { display: flex; flex: 1; align-items: center; gap: .5rem; min-width: 0; padding: 0 .3rem; border: 0; background: none; color: white; text-align: left; font-weight: 800; }
  nav > button b { flex: 1; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  nav > button small, .to { color: var(--muted); font-size: .8rem; font-weight: 700; }
  nav svg { width: .8rem; flex: none; fill: none; stroke: var(--cyan); stroke-width: 2; }
  [aria-expanded=true] svg { transform: rotate(180deg); }
  ul:not(.open) { display: none; }
  ul { position: absolute; top: 100%; right: 0; left: 0; display: block; max-height: calc(100dvh - var(--jump-bar) - 1rem); overflow: auto; border: 1px solid var(--edge); border-top: 0; border-radius: 0 0 .6rem .6rem; background: var(--deck); box-shadow: 0 16px 34px #04091ae6; }
  li + li { border-top: 1px solid #1c2f50; }
  li button { width: 100%; min-height: 3rem; padding: .5rem 1rem; text-align: left; }
  [aria-current]::after { inset: .4rem auto .4rem 0; width: 3px; height: auto; }
}
@media (forced-colors: active) { li [aria-current] { text-decoration: underline; } }
</style>
