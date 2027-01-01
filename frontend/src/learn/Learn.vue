<script setup lang="ts">
import { computed, provide, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { namedLook } from '../bot-ui/look'
import { useSession } from '../session'
import { trainingLink } from '../shell/panel'
import type { Lang } from '../types'
import { noAccounts, shownLook, useAccess } from '../workshop/entitlements'
import pip from '../../../arcade/art/pip.webp'
import grotto from '../../../arcade/art/grotto.svg'
import Brains from './Brains.vue'
import { flightOfThought } from './brain'
import { copy } from './copy'
import { wornLook } from './drawing'
import Evolution from './Evolution.vue'
import Neuron from './Neuron.vue'
import Notes from './Notes.vue'
import Quiz from './Quiz.vue'
import Rich from './Rich'
import { sample, sampleTests } from './sample'
import Say from './Say.vue'
import Thought from './Thought.vue'
import { useLesson } from './useLesson'
import Ways from './Ways.vue'

const props = defineProps<{ lang: Lang, reduced: boolean }>()
const session = useSession()
const state = useLesson()
const t = computed(() => copy[props.lang])
const lesson = computed(() => state.value.status === 'loading' ? undefined : state.value.lesson)
const own = computed(() => state.value.status === 'own')
const thoughts = computed(() => lesson.value ? flightOfThought(lesson.value.weights, lesson.value.inputs) : [])
const access = useAccess()
provide(wornLook, computed(() => {
  if (!own.value) return namedLook('Pip')
  const recorded = { ...session.look, chassis: session.memory.selected?.config.chassis }
  return shownLook(recorded, session.guestSlot ? noAccounts : access.value)
}))

/** Which brains chapter 6 can compare. */
const pair = computed(() => !own.value ? 'none' : lesson.value!.earlier?.kind ?? 'only')
const titles = computed(() => t.value.names.map((name, i) => i === 5 && pair.value !== 'none' ? t.value.brains.titles[pair.value] : name))
const whole = computed(() => (lesson.value?.population ?? 256).toLocaleString(props.lang))

const page = ref<HTMLElement>()
// Wait for the earlier chapters to finish laying out before jumping from What changed.
const route = useRoute()
watch(() => route?.name === 'learn' && route.hash === '#learn-5' && page.value && lesson.value, (ready, _, cleanup) => {
  if (!ready) return
  const frame = requestAnimationFrame(() => jump(5))
  cleanup(() => cancelAnimationFrame(frame))
}, { flush: 'post' })
// A link would replace the page's address, so these buttons move the view and the focus.
function jump(chapter: number) {
  const heading = page.value?.querySelector<HTMLElement>(`#learn-${chapter} h2`)
  heading?.scrollIntoView({ behavior: props.reduced ? 'auto' : 'smooth' })
  heading?.focus({ preventScroll: true })
}
</script>

<template>
  <article ref="page" class="learn" :lang :data-status="state.status" data-testid="learn">
    <header :style="{ '--grotto': `url(${JSON.stringify(grotto)})` }">
      <img :src="pip" width="240" height="240" :alt="t.hero">
      <h1>{{ t.title }}</h1>
      <p class="lead">{{ t.lead }}</p>
      <p class="who" role="status" data-testid="learn-who">
        <template v-if="state.status === 'loading'">{{ t.loading }}</template>
        <template v-else-if="state.status === 'own'"><span>{{ t.own }} <b><bdi>{{ session.name || 'Pip' }}</bdi></b>.</span> <span>{{ t.round(state.lesson.generation, state.lesson.generations) }}</span></template>
        <template v-else>{{ t.sample[state.reason] }}</template>
      </p>
      <div class="end"><button type="button" class="go" @click="jump(1)">{{ t.start }}</button><RouterLink to="/bot" class="ghost">{{ own ? t.back : t.full }}</RouterLink></div>
    </header>
    <nav :aria-label="t.contents">
      <ol><li v-for="(name, i) in titles" :key="i"><button type="button" @click="jump(i + 1)"><b aria-hidden="true">{{ i + 1 }}</b>{{ name }}</button></li></ol>
    </nav>

    <section id="learn-1" aria-labelledby="learn-title-1">
      <h2 id="learn-title-1" tabindex="-1"><i>1</i>{{ titles[0] }}</h2>
      <Say mood="happy" :text="t.real.say" />
      <div class="two">
        <div class="text"><p v-for="text in t.real.text" :key="text"><Rich :text /></p><p class="soft"><Rich :text="t.real.soft" /></p></div>
        <figure class="box">
          <svg class="paper" viewBox="0 0 330 212" role="img" :aria-label="t.real.picture">
            <path v-for="i in 8" :key="i" :transform="`translate(${214 + (i - 1) % 2 * 46} ${190 - Math.floor((i - 1) / 2) * 44})`" d="M0 0Q9 -14 11 -40Q13 -14 22 0H16Q11 -9 6 0Z" fill="#7f97bd" />
            <path d="M40 190h22" stroke="#ffc95c" stroke-width="3" stroke-linecap="round" />
            <rect x="126" y="14" width="30" height="176" rx="2" fill="#6de8ff" />
            <path d="M126 36h30M126 58h30M126 80h30M126 102h30M126 124h30M126 146h30M126 168h30" stroke="#0a1730" opacity=".35" />
            <g fill="#b6c8e5" font-size="13" text-anchor="middle"><text x="51" y="174" fill="white" font-size="14" font-weight="800">Pip</text><text x="51" y="207">{{ t.real.sheet }}</text><text x="141" y="207">{{ t.real.stack }}</text><text x="250" y="207">{{ t.real.towers }}</text></g>
          </svg>
          <figcaption>{{ t.real.caption }}</figcaption>
        </figure>
      </div>
    </section>

    <section id="learn-2" aria-labelledby="learn-title-2">
      <h2 id="learn-title-2" tabindex="-1"><i>2</i>{{ titles[1] }}</h2>
      <Say mood="focus" :text="t.thought.say" />
      <Thought v-if="lesson" :lang :lesson :thoughts :own />
      <p v-else class="soft">{{ t.loading }}</p>
      <details><summary>{{ t.numbers }}</summary><ul><li v-for="text in t.thought.details" :key="text">{{ text }}</li></ul></details>
    </section>

    <section id="learn-3" aria-labelledby="learn-title-3">
      <h2 id="learn-title-3" tabindex="-1"><i>3</i>{{ titles[2] }}</h2>
      <Say mood="surprised" :text="t.neuron.say" />
      <p><Rich :text="t.neuron.text" /></p>
      <Neuron :lang />
      <details><summary>{{ t.numbers }}</summary><ul><li v-for="text in t.neuron.details" :key="text"><Rich :text /></li></ul></details>
    </section>

    <section id="learn-4" aria-labelledby="learn-title-4">
      <h2 id="learn-title-4" tabindex="-1"><i>4</i>{{ titles[3] }}</h2>
      <Say mood="happy" :text="t.notes.say" />
      <Notes v-if="lesson" :lang :lesson :thoughts />
      <p v-else class="soft">{{ t.loading }}</p>
      <details><summary>{{ t.numbers }}</summary><ul><li v-for="text in t.notes.details" :key="text"><Rich :text /></li></ul></details>
    </section>

    <section id="learn-5" aria-labelledby="learn-title-5">
      <h2 id="learn-title-5" tabindex="-1"><i>5</i>{{ titles[4] }}</h2>
      <Say mood="proud" :text="t.evolution.say(whole)" />
      <p><Rich :text="t.evolution.text" /></p>
      <Evolution v-if="lesson" :lang :lesson :own :sample />
      <p v-else class="soft">{{ t.loading }}</p>
    </section>

    <section id="learn-6" aria-labelledby="learn-title-6">
      <h2 id="learn-title-6" tabindex="-1"><i>6</i>{{ titles[5] }}</h2>
      <Say mood="happy" :text="t.brains.say[pair]" />
      <Brains v-if="lesson && own" :lang :lesson :reduced />
      <p v-else-if="!lesson" class="soft">{{ t.loading }}</p>
      <div v-else class="box"><h3>{{ t.brains.none }}</h3><p>{{ t.brains.noneNote }}</p><p><RouterLink :to="trainingLink" class="go">{{ t.end.teach }}</RouterLink></p></div>
    </section>

    <section id="learn-7" aria-labelledby="learn-title-7">
      <h2 id="learn-title-7" tabindex="-1"><i>7</i>{{ titles[6] }}</h2>
      <Say mood="focus" :text="t.ways.say" />
      <Ways :lang />
    </section>

    <section id="learn-8" aria-labelledby="learn-title-8">
      <h2 id="learn-title-8" tabindex="-1"><i>8</i>{{ titles[7] }}</h2>
      <Quiz :lang :tests="sampleTests" />
    </section>

    <section aria-labelledby="learn-title-9">
      <h2 id="learn-title-9">{{ t.end.title }}</h2>
      <Say mood="proud" :text="t.end.say" />
      <div class="end"><RouterLink :to="trainingLink" class="go">{{ own ? t.end.train : t.end.teach }}</RouterLink><RouterLink to="/bot" class="ghost">{{ t.full }}</RouterLink></div>
      <details><summary>{{ t.end.words }}</summary><dl class="words"><div v-for="[word, meaning] in t.words" :key="word"><dt>{{ word }}</dt><dd>{{ meaning }}</dd></div></dl></details>
    </section>
  </article>
</template>

<style scoped>
/* The chapters are components of their own, so the shared parts reach into them. Low weight lets each one adjust. */
.learn { container: learn / inline-size; }
:where(.learn) :deep(:where(h1, h2, h3, p, ul, ol, figure, dl, dd)) { margin: 0; padding: 0; }
:where(.learn) :deep(:where(p, li, figcaption, dd)) { text-wrap: pretty; }
h1 { font: italic 900 2.35rem/1.05 var(--display); letter-spacing: -.02em; text-wrap: balance; }
h2 { scroll-margin-top: 1.5rem; font: italic 900 1.75rem/1.1 var(--display); letter-spacing: -.015em; text-wrap: balance; }
h2 i { margin-right: .35em; color: var(--cyan); }
:where(.learn) :deep(:where(h3)) { font-size: 1.08rem; font-weight: 800; line-height: 1.3; }
:where(.learn) :deep(:where(canvas)) { display: block; width: 100%; }
header { position: relative; isolation: isolate; overflow: hidden; display: grid; justify-items: center; gap: .7rem; padding: 1.1rem 1rem 1.6rem; text-align: center; }
header::before { content: ''; position: absolute; inset: 0; z-index: -1; background: linear-gradient(#07102266, #07102280 40%, #071022 96%), var(--grotto) 70% 30% / cover; }
header > img { width: min(56%, 15rem); height: auto; }
.lead { max-width: 34rem; font-size: 1.08rem; }
.who { max-width: 34rem; padding: .45rem .9rem; border-radius: .7rem; background: #061330d9; color: var(--muted); font-size: .92rem; }
.who b { color: white; }
.end { display: flex; flex-wrap: wrap; justify-content: center; gap: .8rem; }
section .end { justify-content: flex-start; }
:where(.learn) :deep(:where(.go, .ghost)) { display: inline-flex; align-items: center; justify-content: center; min-height: 3.1rem; padding: .5em 1.2em; border-radius: .6rem; font-weight: 800; line-height: 1.2; text-decoration: none; }
:where(.learn) :deep(:where(.go)) { border: 0 solid transparent; background: linear-gradient(#ffdf8d, #ffbd4a); box-shadow: 0 4px #b06a1c, inset 0 1px #fff3cf; }
:where(.learn) :deep(:where(.ghost)) { border: 1px solid #4d6a93; background: #0f2242; color: white; }
:where(.learn) :deep(:where(.ghost:hover)) { background: #1a3764; }
nav { max-width: 72rem; margin: auto; padding: 0 1rem 1rem; }
nav ol { display: grid; list-style: none; }
nav button { display: flex; align-items: center; gap: .7rem; width: 100%; min-height: 2.75rem; padding: .3rem 0; border: 0; border-bottom: 1px solid #1c2e50; background: none; text-align: left; font-weight: 700; line-height: 1.25; }
nav button:hover { color: var(--cyan); }
nav b { flex: none; width: 1.2rem; color: var(--cyan); font: italic 900 1.15rem/1 var(--display); text-align: center; }
section { display: grid; grid-template-columns: minmax(0, 70rem); justify-content: center; gap: 1.1rem; padding: 2.2rem 1rem 2.4rem; }
section:nth-of-type(even) { background: var(--deck); }
:where(.learn) :deep(:where(p, figcaption)) { max-width: 62ch; }
/* The site gives every button and link its parent's colour. Gold needs dark text. */
.learn :deep(.go) { color: #2a1703; }
.learn :deep(.two) { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.1rem; }
.text { display: grid; align-content: start; gap: .8rem; }
:where(.learn) :deep(:where(.soft)) { color: var(--muted); font-size: .94rem; }
:where(.learn) :deep(:where(figure)) { display: grid; align-content: start; gap: .5rem; min-width: 0; }
:where(.learn) :deep(:where(figcaption)) { color: var(--muted); font-size: .94rem; }
:where(.learn) :deep(:where(.box)) { display: grid; align-content: start; gap: .75rem; min-width: 0; padding: .9rem; border-radius: .9rem; background: #0a1730; }
.paper { width: 100%; max-width: 30rem; margin: auto; }
:where(.learn) :deep(:where(details)) { border-block: 1px solid #29406a; }
:where(.learn) :deep(:where(summary)) { display: flex; align-items: center; gap: .5rem; min-height: 2.9rem; color: var(--cyan); font-weight: 800; list-style: none; }
.learn :deep(summary::-webkit-details-marker) { display: none; }
.learn :deep(summary::before) { content: '+'; width: 1rem; font-size: 1.3rem; }
.learn :deep(details[open] > summary::before) { content: '−'; }
.learn :deep(details ul) { display: grid; gap: .4rem; padding: 0 0 .9rem 1.5rem; color: #dce8fb; font-size: .96rem; }
.learn :deep(details li) { max-width: 62ch; }
.words { display: grid; gap: .7rem; padding: 0 0 1rem 1.5rem; }
.words dt { font-weight: 800; }
.words dd { max-width: 62ch; color: #dce8fb; font-size: .96rem; }
.learn :deep(.keys) { display: flex; flex-wrap: wrap; gap: .3rem 1.1rem; margin-top: .4rem; list-style: none; color: var(--muted); font-size: .88rem; }
.learn :deep(.keys li) { display: flex; align-items: center; gap: .4rem; }
.learn :deep(.keys i) { flex: none; width: .8rem; height: .8rem; border-radius: 50%; background: var(--c); }
.learn :deep(.keys .ring) { border: 2px solid var(--c); background: none; }
.learn :deep(.kind) { justify-self: start; padding: .1rem .55rem; border: 1px dashed #6f8bb4; border-radius: .4rem; color: var(--muted); font-size: .82rem; }
.learn :deep(.seg) { display: flex; overflow: hidden; border: 1px solid #405578; border-radius: .65rem; }
.learn :deep(.seg button) { flex: 1 1 auto; min-height: 2.9rem; padding: .2rem; border: 0; background: #0f2242; font-weight: 800; font-size: min(.9rem, 4.2cqi); line-height: 1.2; }
.learn :deep(.seg button + button) { border-left: 1px solid #405578; }
.learn :deep(.seg button:focus-visible) { outline-offset: -4px; }
.learn :deep(.seg [aria-pressed=true]) { background: #1c4a72; box-shadow: inset 0 -3px var(--cyan); }
.learn :deep(.visually-hidden) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@container learn (min-width: 46rem) {
  h1 { font-size: 3.6rem; }
  h2 { font-size: 2.3rem; }
  header { grid-template-columns: 1fr 1.15fr; justify-items: start; align-items: center; column-gap: 2rem; padding: 2.5rem max(1.5rem, calc(50% - 35rem)) 2.8rem; text-align: left; }
  header > img { grid-row: 1 / 5; justify-self: center; width: min(100%, 25rem); }
  .end { justify-content: flex-start; }
  nav { padding: 1rem 1.5rem 2rem; }
  nav ol { grid-template-columns: repeat(4, 1fr); gap: 0 1.5rem; }
  nav li { display: grid; }
  section { gap: 1.4rem; padding: 3.4rem 1.5rem 3.6rem; }
  .learn :deep(.two) { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1.6rem; }
  .words { grid-template-columns: 1fr 1fr; column-gap: 2rem; }
  /* Without a neighbour, the last word takes the whole row. */
  .words > :last-child:nth-child(odd) { grid-column: 1 / -1; }
}
@media (forced-colors: active) {
  .learn :deep(.go) { border-width: 1px; }
  .paper, .learn :deep(.keys i) { forced-color-adjust: none; }
  .learn :deep(.seg [aria-pressed=true]) { text-decoration: underline; }
}
:root[data-reduced] .learn :deep(*) { transition: none; }
</style>
