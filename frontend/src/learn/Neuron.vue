<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Lang } from '../types'
import { powers } from './brain'
import { copy } from './copy'
import Rich from './Rich'
import Portrait from '../shell/Portrait.vue'
import { inject } from 'vue'
import { wornLook } from './drawing'

const props = defineProps<{ lang: Lang }>()
const look = inject(wornLook)!
const t = computed(() => copy[props.lang].neuron)
const below = ref(-.3)
const above = ref(.4)
const percent = computed(() => new Intl.NumberFormat(props.lang, { style: 'percent' }))
const number = (value: number, digits: number) => value.toLocaleString(props.lang, { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace('-', '−')
// How close the rock is below and above, from 0 to 1, and the pushes that fit.
const scenes = [
  { rock: [.9, .1], fits: (push: number) => push >= .6, y: 60 },
  { rock: [.1, .9], fits: (push: number) => push <= .05, y: 31 },
  { rock: [.1, .1], fits: (push: number) => push <= .05, y: 46 },
] as const
const total = (i: number) => below.value * scenes[i]!.rock[0] + above.value * scenes[i]!.rock[1]
const results = computed(() => scenes.map(({ fits }, i) => {
  const out = 1 / (1 + Math.exp(-total(i)))
  const push = powers([out])[0]!
  return { out, push, right: fits(push) }
}))
const won = computed(() => results.value.every(result => result.right))
</script>

<template>
  <div class="two">
    <ul class="scenes">
      <li v-for="({ push, right }, i) in results" :key="i" :class="{ right }">
        <div class="scene" :style="{ '--y': scenes[i]!.y + '%', '--push': push }">
          <svg viewBox="0 0 100 114" aria-hidden="true">
            <path :d="i === 1 ? 'M0 0H100V16Q50 26 0 18Z' : 'M0 0H100V8Q50 14 0 8Z'" />
            <path :d="i === 0 ? 'M0 114H100V97Q50 88 0 96Z' : 'M0 114H100V106Q50 100 0 106Z'" />
          </svg>
          <Portrait :look class="pip" />
          <span class="gauge" aria-hidden="true"><i /></span>
        </div>
        <b>{{ t.scenes[i]![0] }}</b><span>{{ t.scenes[i]![1] }}</span>
        <strong><span class="visually-hidden">{{ t.pushes(percent.format(push)) }}{{ right ? ', ' + t.right : '' }}</span><span aria-hidden="true">{{ percent.format(push) }}{{ right ? ' ✓' : '' }}</span></strong>
      </li>
    </ul>
    <div class="box">
      <label><span>{{ t.below }}</span><b aria-hidden="true">{{ number(below, 1) }}</b><input :aria-valuetext="number(below, 1)" v-model.number="below" type="range" min="-3" max="3" step=".1" data-testid="knob-below"></label>
      <label><span>{{ t.above }}</span><b aria-hidden="true">{{ number(above, 1) }}</b><input :aria-valuetext="number(above, 1)" v-model.number="above" type="range" min="-3" max="3" step=".1" data-testid="knob-above"></label>
      <p class="soft"><Rich :text="t.sum(number(below, 1), number(above, 1), number(total(0), 2), percent.format(results[0]!.out), percent.format(results[0]!.push))" /></p>
    </div>
  </div>
  <div role="status" data-testid="neuron-status" :data-won="won"><p :class="won ? 'win' : 'soft'">{{ won ? t.win : t.hint }}</p></div>
</template>

<style scoped>
.scenes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .5rem; padding: 0; list-style: none; }
li { display: grid; gap: .25rem; align-content: start; text-align: center; font-size: .82rem; line-height: 1.25; }
li > b { font-size: .98rem; }
li > strong { color: var(--amber); font-weight: 800; }
.right > strong { color: var(--plus); }
.scene { --portrait: 46%; position: relative; aspect-ratio: 100 / 114; overflow: hidden; border: 2px solid #29406a; border-radius: .6rem; background: #060d20; }
.right .scene { border-color: var(--plus); }
svg { position: absolute; inset: 0; width: 100%; height: 100%; fill: #4a3d80; }
.pip { position: absolute; left: 14%; top: var(--y); height: auto; aspect-ratio: 1; translate: 0 -50%; }
.gauge { position: absolute; left: 74%; top: 30%; width: 12%; height: 42%; display: flex; align-items: end; overflow: hidden; border-radius: 1rem; background: #1c2f52; }
.gauge i { width: 100%; height: calc(var(--push) * 100%); background: var(--amber); }
.right .gauge i { background: var(--plus); }
label { display: grid; grid-template-columns: 1fr auto; gap: 0 .6rem; font-weight: 800; }
label input { grid-column: 1 / -1; width: 100%; margin: 0; height: 2.75rem; }
label b { color: var(--cyan); font-variant-numeric: tabular-nums; }
.box .soft { min-height: 6em; font-variant-numeric: tabular-nums; }
.win { padding: .75rem .95rem; border-radius: .7rem; background: #0d3b36; color: #d5fff0; font-weight: 700; }
@container learn (min-width: 46rem) { .scenes { gap: 1rem; } }
@media (forced-colors: active) { .scene { forced-color-adjust: none; } .win { border: 2px solid Highlight; } }
</style>
