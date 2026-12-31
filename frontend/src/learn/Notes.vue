<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Lang } from '../types'
import { blank, powers, think, type Thought } from './brain'
import { copy, jetNames, jets } from './copy'
import type { Lesson } from './lesson'
import Rich from './Rich'

const props = defineProps<{ lang: Lang, lesson: Lesson, thoughts: Thought[] }>()
const t = computed(() => copy[props.lang].notes)
const percent = computed(() => new Intl.NumberFormat(props.lang, { style: 'percent' }))
const wiped = ref(false)
const moment = ref(0)
watch(() => props.lesson, () => { moment.value = 0; wiped.value = false })
// Evenly spread over the flight, whatever the notes do there.
const shares = [.6, .2, .4, .8]
const at = computed(() => Math.floor(shares[moment.value]! * (props.thoughts.length - 1)))
const result = computed(() => {
  const thought = props.thoughts[at.value]!
  const kept = powers(thought.answers)
  const without = powers(think(props.lesson.weights, thought.inputs, blank()).answers)
  const gaps = kept.map((value, i) => Math.abs(value - without[i]!))
  return { kept, without, jet: gaps.indexOf(Math.max(...gaps)), gap: Math.max(...gaps) }
})
const shown = computed(() => wiped.value ? result.value.without : result.value.kept)
const said = computed(() => {
  const { kept, without, jet } = result.value
  const seconds = (at.value / 30).toLocaleString(props.lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  return t.value.result(seconds, jets[props.lang][jet]!, percent.value.format(kept[jet]!), percent.value.format(without[jet]!))
})
</script>

<template>
  <div class="two">
    <div class="box keep">
      <h3>{{ t.skills }}</h3><p class="soft">{{ t.skillsNote }}</p>
      <dl><div v-for="[when, what] in t.skillsList" :key="when"><dt>{{ when }}</dt><dd class="yes">{{ what }}</dd></div></dl>
    </div>
    <div class="box forget">
      <h3>{{ t.memory }}</h3><p class="soft">{{ t.memoryNote }}</p>
      <dl><div v-for="[when, what, kept] in t.memoryList" :key="when"><dt>{{ when }}</dt><dd :class="kept ? 'yes' : 'no'">{{ what }}</dd></div></dl>
    </div>
  </div>
  <h3>{{ t.test }}</h3>
  <div class="two">
    <div class="box">
      <div class="seg" role="group" :aria-label="t.choice">
        <button type="button" :aria-pressed="!wiped" @click="wiped = false">{{ t.kept }}</button>
        <button type="button" :aria-pressed="wiped" data-testid="notes-wiped" @click="wiped = true">{{ t.wiped }}</button>
      </div>
      <ul class="jets" data-testid="notes-jets">
        <li v-for="(value, i) in shown" :key="i"><span>{{ jetNames[lang][i] }}</span><s aria-hidden="true" :style="{ '--v': value * 100 + '%' }" /><b>{{ percent.format(value) }}</b></li>
      </ul>
      <button type="button" class="ghost" @click="moment = (moment + 1) % shares.length">{{ t.other }}</button>
    </div>
    <div>
      <p aria-live="polite" data-testid="notes-said"><Rich :text="said" /> <template v-if="result.gap < .05">{{ t.small }}</template></p>
      <p class="soft">{{ t.soft }}</p>
    </div>
  </div>
</template>

<style scoped>
.keep { border-top: 4px solid var(--gold); } .forget { border-top: 4px solid var(--cyan); }
dl { display: grid; gap: .35rem; margin: 0; }
dl div { display: flex; justify-content: space-between; gap: 1rem; padding-top: .35rem; border-top: 1px solid #20345a; font-size: .95rem; }
dd { margin: 0; font-weight: 800; text-align: right; }
.yes { color: var(--plus); } .no { color: var(--rose); }
.jets { display: grid; gap: .45rem; padding: 0; list-style: none; }
.jets li { display: grid; grid-template-columns: 4rem 1fr 3.2rem; gap: .6rem; align-items: center; font-size: .94rem; font-variant-numeric: tabular-nums; }
.jets s { height: .75rem; overflow: hidden; border-radius: .4rem; background: #1c2f52; }
.jets s::before { content: ''; display: block; width: var(--v); height: 100%; border-radius: .4rem; background: var(--cyan); transition: width .3s; }
.jets b { text-align: right; }
.two p + p { margin-top: .8rem; }
.two > div > p[aria-live] { min-height: 4.5em; }
@media (forced-colors: active) { .jets s { forced-color-adjust: none; } }
</style>
