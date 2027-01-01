<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { generationMix } from '../bot-ui/generation'
import type { Lang } from '../types'
import { copy } from './copy'
import CrowdFlight from './CrowdFlight.vue'
import { trainingCaves, type Crowd, type Lesson } from './lesson'
import FlightStrip from '../setup/FlightStrip.vue'
import Rich from './Rich'

const props = defineProps<{ lang: Lang, lesson: Lesson, own: boolean, sample: Lesson }>()
const t = computed(() => copy[props.lang].evolution)
const whole = (n: number) => n.toLocaleString(props.lang)
const population = computed(() => props.lesson.population)
// The engine keeps one pilot in twenty and adds as many new ones.
const keep = computed(() => generationMix(population.value, true).kept)
const flights = computed(() => population.value * trainingCaves)
const columns = computed(() => population.value > 256 ? 32 : 16)

const practice = ref(0)
const points = computed<number[][]>(() => [[9, 9, practice.value ? 0 : 9], [8, 8, 8]])
const step = ref(0)
const round = ref(0)
watch(() => props.lesson, () => { step.value = round.value = 0 })
const rounds = computed(() => props.lesson.rounds)
function next() {
  if (step.value < 4) return step.value++
  step.value = 0
  round.value = (round.value + 1) % rounds.value.length
}
const text = computed(() => [
  [t.value.fly[0], t.value.fly[1](whole(population.value))], t.value.score, [t.value.keep[0](whole(keep.value)), t.value.keep[1]],
  [t.value.copy[0](whole(population.value - 2 * keep.value)), t.value.copy[1]], [t.value.add[0](whole(keep.value)), t.value.add[1]],
][step.value]!)
function dot(i: number) {
  if (step.value < 2) return
  if (i < keep.value) return 'top'
  if (step.value === 2) return 'out'
  if (i < population.value - keep.value) return 'kid'
  return step.value === 3 ? 'out' : 'new'
}

// At most ten bars. A long level shows its first, its last and eight evenly between them.
const bars = computed(() => {
  const all = rounds.value.map((entry, index) => ({ ...entry, index }))
  return all.length <= 10 ? all : Array.from({ length: 10 }, (_, i) => all[Math.round(i * (all.length - 1) / 9)]!)
})
const highest = computed(() => Math.max(1, ...bars.value.map(bar => bar.finished)))

const examined = computed(() => {
  const { lesson: { exam, generation, generations }, own } = props, words = t.value.exam
  if (exam) return (own ? words.mine : words.theirs)(exam.finishes, exam.caves)
  return generation < generations ? words.ahead(generations) : words.none
})

// A later level no longer has the bot's first generation.
const pictures = computed(() => {
  const { lang, lesson, sample } = props
  const reached = (crowd: Crowd) => copy[lang].evolution.reached(crowd.tracks.filter(track => track.finished).length)
  const first = lesson.first ?? sample.first!
  const list = [{
    crowd: first, text: t.value.random(whole(lesson.first ? population.value : sample.population)) + ' ' + reached(first),
    note: lesson.first ? '' : t.value.borrowed,
  }]
  if (lesson.generation > 1 || !lesson.first) list.push({ crowd: lesson.current, text: t.value.ranked(lesson.generation) + ' ' + reached(lesson.current), note: '' })
  return list
})
</script>

<template>
  <div class="two">
    <div class="box">
      <ol class="steps" :aria-label="t.stepsName">
        <li v-for="(name, i) in t.steps" :key="name"><button type="button" :aria-current="step === i ? 'step' : undefined" @click="step = i">{{ name }}</button></li>
      </ol>
      <div class="crowd" role="img" :aria-label="t.dots(whole(population))" :style="{ '--columns': columns }">
        <i v-for="i in population" :key="i" :class="dot(i - 1)" :style="step === 1 ? { opacity: 1 - .8 * (i - 1) / population } : undefined" />
      </div>
    </div>
    <div>
      <p v-if="rounds[round]" class="soft" data-testid="learn-round">{{ t.state(rounds[round]!.generation, lesson.generations, whole(rounds[round]!.finished), whole(flights)) }}</p>
      <div class="text" aria-live="polite"><h3>{{ text[0] }}</h3><p>{{ text[1] }}</p></div>
      <button type="button" class="go" data-testid="learn-next" @click="next">{{ step < 4 ? t.next : round < rounds.length - 1 ? t.nextRound : t.again }}</button>
    </div>
  </div>
  <h3>{{ t.practice.title }}</h3>
  <p><Rich :text="t.practice.example" /></p>
  <div class="box example" data-testid="practice-demo">
    <strong>{{ t.practice.try }}</strong>
    <div class="seg" role="group" :aria-label="t.practice.try">
      <button v-for="([choice], i) in t.practice.choices" :key="i" type="button" :aria-pressed="practice === i" @click="practice = i">{{ choice }}</button>
    </div>
    <div class="two" aria-live="polite">
      <div>
        <FlightStrip :lang current="gentle" :memory="practice ? 'chamber' : undefined" />
        <p><Rich :text="t.practice.choices[practice][1]" /></p>
      </div>
      <div>
        <p class="soft">{{ t.practice.scores }}</p>
        <div v-for="(scores, i) in points" :key="i" class="score" :class="{ ahead: practice === i }">
          <b>Pip {{ i ? 'B' : 'A' }}</b>
          <span>{{ scores.join(' + ') }}</span>
          <strong>{{ scores.reduce((sum, score) => sum + score, 0) / 3 }}</strong>
        </div>
        <p>{{ t.practice.outcome[practice] }}</p>
      </div>
    </div>
  </div>
  <p>{{ t.practice.slots }}</p>
  <h3>{{ own ? t.mine : t.theirs }}</h3>
  <div class="two">
    <figure v-for="{ crowd, text: caption, note } in pictures" :key="crowd.generation + note">
      <CrowdFlight :crowd :label="t.paths(crowd.generation)" />
      <figcaption><Rich :text="caption" /> {{ note }}</figcaption>
    </figure>
  </div>
  <figure v-if="bars.length">
    <h3>{{ t.bars(whole(flights)) }}</h3>
    <ol class="bars" :style="{ '--bars': bars.length }">
      <li v-for="bar in bars" :key="bar.generation" :class="{ on: bar.index <= round }">
        <span class="visually-hidden">{{ t.bar(bar.generation, whole(bar.finished)) }}</span>
        <span class="column" aria-hidden="true"><b>{{ whole(bar.finished) }}</b><s :style="{ '--v': bar.finished / highest * 88 + '%' }" /></span><span aria-hidden="true">{{ bar.generation }}</span>
      </li>
    </ol>
    <figcaption>{{ t.barsNote }}</figcaption>
  </figure>
  <h3>{{ t.exam.title }}</h3>
  <p>{{ t.exam.text }}</p>
  <div data-testid="learn-exam">
    <div v-if="lesson.exam" class="exam" aria-hidden="true"><i v-for="i in lesson.exam.caves" :key="i" :class="{ done: i <= lesson.exam.finishes }">{{ i <= lesson.exam.finishes ? '✓' : '' }}</i></div>
    <p><Rich :text="examined" /></p>
  </div>
  <details>
    <summary>{{ copy[lang].numbers }}</summary>
    <ul><li v-for="line in t.details(whole(population), whole(flights), whole(keep), whole(population - 2 * keep))" :key="line">{{ line }}</li></ul>
  </details>
</template>

<style scoped>
.steps { display: grid; grid-template-columns: repeat(5, minmax(44px, auto)); gap: 4px; padding: 0; list-style: none; }
.steps button { width: 100%; min-height: 2.75rem; padding: .2rem 0; border: 0; border-bottom: 4px solid #29406a; background: none; color: var(--muted); font-weight: 800; font-size: min(.84rem, 3.6cqi); }
.steps [aria-current] { border-color: var(--cyan); color: white; }
.crowd { display: grid; grid-template-columns: repeat(var(--columns), minmax(0, 1fr)); gap: 3px; }
.crowd i { aspect-ratio: 1; border-radius: 50%; background: #4a78ad; transition: background .4s, opacity .4s, scale .4s; }
.crowd .top { background: var(--gold); }
.crowd .kid { background: var(--cyan); }
.crowd .new { background: none; box-shadow: inset 0 0 0 2.5px #c3a6ff; }
.crowd .out { background: #273b5e; scale: .6; }
.text { min-height: 9rem; margin-block: .6rem; }
.text h3 { margin-bottom: .2rem; }
.example .two > div { display: grid; align-content: start; gap: .6rem; }
.score { display: flex; justify-content: space-between; gap: .4rem; padding: .5rem .75rem; background: #112747; border-radius: .5rem; font-variant-numeric: tabular-nums; }
.ahead { box-shadow: inset 3px 0 var(--cyan); color: var(--cyan); }
.score strong { min-width: 1.6rem; text-align: center; }
.example .seg button { flex-basis: 50%; padding: .5rem; overflow-wrap: anywhere; }
.bars { display: grid; grid-template-columns: repeat(var(--bars), minmax(0, 5rem)); align-items: end; gap: 4px; height: 170px; padding: 0; list-style: none; }
.bars li { display: grid; grid-template-rows: 1fr auto; height: 100%; text-align: center; color: var(--muted); font-size: .76rem; font-variant-numeric: tabular-nums; }
.bars b { color: white; font-size: min(.8rem, 3.5cqi); }
.bars s { height: var(--v); min-height: 2px; border-radius: 4px 4px 0 0; background: #3f86b8; }
.bars .on s { background: var(--cyan); }
.exam { display: grid; grid-template-columns: repeat(auto-fit, minmax(1.75rem, 2rem)); gap: 4px; margin-block: .8rem .4rem; }
.exam i { display: grid; place-items: center; aspect-ratio: 1; border: 2px solid #48638f; border-radius: 6px; font-style: normal; font-weight: 800; }
.exam .done { border-color: var(--cyan); background: var(--cyan); color: #04101f; }
.column { display: flex; flex-direction: column; justify-content: flex-end; height: 100%; }
@container learn (min-width: 46rem) { .crowd { grid-template-columns: repeat(32, 1fr); } }
@media (forced-colors: active) {
  .crowd, .bars s { forced-color-adjust: none; }
  .steps [aria-current] { border-color: Highlight; text-decoration: underline; }
}
</style>
