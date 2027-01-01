<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useSession } from '../session'
import { cardsOf, placed } from '../cards/plan'
import { inLang } from '../cards/list'
import CardArt from '../cards/CardArt.vue'
import { words } from '../cards/words'
import { share } from '../activity/measurements'
import type { Comparison, Lang } from '../types'
import GuidePilots from './GuidePilots.vue'

const props = defineProps<{
  lang: Lang
  visible: boolean
  compared: boolean
  comparison?: Comparison
  generation: number
  changed: boolean
}>()
const emit = defineEmits<{ cards: []; test: []; close: [] }>()
const session = useSession()
const key = 'dd.first-training.v1'
function dismissed() {
  try { return window.localStorage.getItem(key) === 'done' } catch { return false }
}
const skipped = ref(dismissed())
const manual = ref(false)
const step = ref(1)
const seed = ref<number>()
const offered = ref(false)
const root = ref<HTMLElement>()
const percent = computed(() => share(props.lang, 0))
const fr = computed(() => props.lang === 'fr')
const first = computed(() => {
  const guest = session.guestSlot
  return guest?.status === 'empty' && !guest.before && !guest.archived && !guest.unverified &&
    !guest.tabOnly && !session.memory.selected && !session.memory.bots.length && session.phase === 'ready'
})
const running = computed(() => seed.value !== undefined && session.seed === seed.value && !session.origin)
const show = computed(() => !!session.guestSlot && !session.incompatibleSave &&
  !['choose', 'blocked'].includes(session.guestSlot.status) &&
  (manual.value || !skipped.value && (first.value || running.value)))
const goals = computed(() => placed(cardsOf(session.active && session.plan ? session.plan : session.config)))
const one = computed(() => !session.active && (session.memory.selected?.total === 1 || running.value && session.plan?.generations === 1))
const canTest = computed(() => props.compared && !session.checkpointMissed)
const lines = computed(() => fr.value ? [
  'Vous choisissez ce qui rapporte des points.', 'Vous entraînez. Les pilotes dirigent.',
  'Les meilleurs passent à la génération suivante.', 'Leurs copies peuvent piloter autrement.',
  one.value ? 'Il faut une autre génération.' : 'Une seule grotte ne suffit pas.',
] : [
  'You choose what earns points.', 'You coach. Pilots steer.',
  'Top scorers fly in the next generation.', 'Their copies can steer differently.',
  one.value ? 'Train another generation to compare.' : 'One cave isn’t enough.',
])

function finish() {
  skipped.value = true
  manual.value = false
  seed.value = undefined
  try { window.localStorage.setItem(key, 'done') } catch { /* The choice lasts for this tab. */ }
}
async function replay() {
  step.value = 1
  manual.value = !first.value
  offered.value = first.value
  skipped.value = false
  await nextTick()
  root.value?.focus()
}
defineExpose({ replay })

// Admission briefly changes an empty slot to “checking”. Keep the invitation
// through that check, then follow this level even after its first checkpoint.
watch(first, eligible => {
  if (eligible) offered.value = !skipped.value
  else if (!session.active && session.guestSlot?.status !== 'checking') offered.value = false
}, { immediate: true })
watch(() => session.active, active => {
  if (!active) return
  if (manual.value || seed.value !== undefined) return finish()
  if (!offered.value || skipped.value || session.origin) return
  seed.value = session.seed
  step.value = 2
})
watch([() => session.phase, () => props.changed, () => session.seed], ([phase, changed, current]) => {
  if (!manual.value && seed.value === undefined) return
  if (changed || phase === 'failed' || phase === 'cancelled' || !manual.value && current !== seed.value) finish()
})

// A fast worker can finish several generations during one hint. Let the player
// read each one, without ever delaying a save, playback or the next level.
const available = computed(() => {
  if (manual.value) return 5
  if (!running.value) return 1
  if (session.phase === 'done') return 5
  if (!session.snapshot?.generation) return 2
  return session.plan?.generations === 1 ? 2 : 4
})
watch([step, available, () => props.visible && show.value && !manual.value && session.phase !== 'paused'],
  ([current, last, visible], _, cleanup) => {
    if (!visible || current >= last) return
    const timer = setTimeout(() => {
      step.value = one.value && current === 2 ? 5 : current + 1
    }, 3200)
    cleanup(() => clearTimeout(timer))
  })
</script>

<template>
  <section v-if="show" ref="root" class="first-training" tabindex="-1" data-testid="first-training" :data-step="step"
    :aria-label="fr ? 'Premier entraînement' : 'First training'">
    <div class="inside">
      <div class="steps">
        <span>Guide</span>
        <button v-for="(line, i) of lines" :key="i" type="button" :aria-label="(i + 1) + '. ' + line"
          :aria-current="step === i + 1 ? 'step' : undefined" :disabled="i >= available || one && (i === 2 || i === 3)"
          @click="step = i + 1"><i :class="{ lit: i < step }" /></button>
      </div>
      <button class="skip-guide" type="button" @click="finish(); emit('close')">{{ fr ? 'Passer' : 'Skip guide' }}</button>
      <p role="status">{{ lines[step - 1] }}</p>
      <button v-if="step === 1" class="goal" :disabled="session.active || !goals.length" type="button" @click="emit('cards')">
        <span v-if="!goals.length">{{ fr ? 'Récompenses personnalisées' : 'Custom rewards' }}</span>
        <template v-for="goal in goals" :key="goal.ref">
          <CardArt :of="goal" :look="session.look" />
          <span>{{ goal.face.gate && session.config.style === 'starter' ? words[lang].gatesOnly : inLang(goal.face.short, lang) }}</span>
        </template>
        <b v-if="!session.active && goals.length">{{ fr ? 'Cartes' : 'Cards' }} →</b>
      </button>
      <GuidePilots v-else-if="step < 5" :step :lang :look="session.flightLook" />
      <div v-else class="test">
        <span v-if="comparison && generation > 1 && !session.origin">
          Distance ·
          <b>{{ fr ? 'Gén.' : 'Gen' }} 1 · {{ percent(comparison.early.progress) }}</b>
          <strong>{{ fr ? 'Gén.' : 'Gen' }} {{ generation }} · {{ percent(comparison.latest.progress) }}</strong>
        </span>
        <button v-if="canTest" type="button" @click="emit('test')">{{ fr ? 'Tester 16 nouvelles grottes' : 'Test 16 new caves' }} →</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.first-training { background: linear-gradient(110deg, #102848, #0b1933 65%); color: white; border-block: 1px solid #335478; container: guide / inline-size; }
.inside { max-width: 90rem; margin: auto; padding: .3rem 1rem .65rem; display: grid; grid-template-columns: 1fr minmax(0, 2fr) 1fr; align-items: center; }
button { border: none; background: none; font-weight: 800; min-height: 2.75rem; color: var(--cyan); }
button:enabled:hover { background: #254667; border-radius: .45rem; }
.steps { display: flex; align-items: center; color: var(--cyan); font-size: .83rem; font-weight: 800; }
.steps span { margin-right: .4rem; }
.steps button { padding: .1rem; width: 1.8rem; }
.steps i { display: block; height: .36rem; background: #45618a; border-radius: 1rem; }
.steps .lit { background: var(--cyan); }
.steps [aria-current] i { box-shadow: 0 0 .45rem #5ee4ff8c; }
.skip-guide { grid-column: 3; justify-self: end; padding-inline: .5rem; color: var(--muted); font-size: .86rem; }
p { grid-area: 1 / 2; text-align: center; margin: 0; font: italic 900 clamp(1.15rem, 2.1cqw, 1.9rem)/1.15 var(--display); text-wrap: balance; }
.goal, .test, .inside :deep(.pilots) { grid-column: 1 / -1; justify-self: center; }
.goal, .test { display: flex; align-items: center; justify-content: center; gap: .6rem; flex-wrap: wrap; font-size: .92rem; }
.goal { color: white; border: 1px solid #437098; border-radius: .55rem; background: #0a1831; padding: .25rem .7rem; }
.goal b, .test strong { color: var(--cyan); }
.goal .card-art { width: 3.5rem; height: 2.35rem; border-radius: .35rem; }
.test { text-align: center; }
.test b { color: var(--amber); }
.test strong { margin-left: .55rem; }
.test button { padding: .4rem .8rem; background: linear-gradient(#ffe49b,#ffbd48); color: #281900; border-radius: .6rem; }
.test button:hover { background: #ffe49b; }
@container guide (max-width: 52rem) {
  .inside { grid-template-columns: 1fr auto; padding: 0 .65rem .5rem; row-gap: .15rem; }
  .skip-guide { grid-column: 2; font-size: .8rem; }
  .steps button { width: 1.5rem; }
  p { grid-area: 2 / 1 / 3 / -1; font-size: 1.12rem; margin-bottom: .3rem; }
  .goal, .test { font-size: .82rem; gap: .35rem; }
  .goal .card-art { width: 2.7rem; height: 1.95rem; }
}
@container guide (max-width: 18rem) { .steps span, .goal .card-art { display: none; } }
</style>
