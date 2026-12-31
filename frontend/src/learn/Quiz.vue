<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Lang } from '../types'
import { copy } from './copy'

/** Tests of Sample Pip's champions, by generation. One question tells about two of them. */
const props = defineProps<{ lang: Lang, tests: readonly number[] }>()
const t = computed(() => copy[props.lang].quiz)
/** The first champion that did worse than the one before it, by the widest gap. */
const drop = computed(() => {
  const gaps = props.tests.slice(1).map((later, i) => props.tests[i]! - later)
  const at = gaps.indexOf(Math.max(...gaps))
  return [at + 1, props.tests[at]!, props.tests[at + 1]!] as const
})
const questions = computed(() => t.value.questions(...drop.value))
const answers = ref<(boolean | undefined)[]>([])
</script>

<template>
  <ol>
    <li v-for="({ text, truth, why }, i) in questions" :key="i" class="box">
      <h3 :id="'learn-question-' + i">{{ text }}</h3>
      <div class="answers" role="group" :aria-label="t.answer" :aria-describedby="'learn-question-' + i">
        <button v-for="choice in [true, false]" :key="String(choice)" type="button" :aria-pressed="answers[i] === choice" @click="answers[i] = choice">{{ choice ? t.yes : t.no }}</button>
      </div>
      <p role="status"><template v-if="answers[i] !== undefined"><b>{{ answers[i] === truth ? t.right : t.wrong }} {{ truth ? t.isTrue : t.isFalse }}</b> {{ why }}</template></p>
    </li>
  </ol>
</template>

<style scoped>
ol { display: grid; gap: .8rem; padding: 0; list-style: none; }
.answers { display: flex; gap: .6rem; }
button { flex: 1; max-width: 9rem; min-height: 2.9rem; border: 1px solid #4d6a93; border-radius: .6rem; background: #0f2242; font-weight: 800; }
button:hover { background: #1a3764; }
[aria-pressed=true] { border-color: var(--cyan); background: #1c4a72; }
b { color: var(--gold); }
@container learn (min-width: 46rem) { ol { grid-template-columns: 1fr 1fr; } }
@media (forced-colors: active) { [aria-pressed=true] { outline: 2px solid Highlight; text-decoration: underline; } }
</style>
