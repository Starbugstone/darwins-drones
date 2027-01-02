<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef, watch } from 'vue'
import type { ChangesResult } from '../brain-data/source'
import Icon from '../components/Icon.vue'
import type { Look } from '../guest'
import { useSession } from '../session'
import type { Lang } from '../types'
import type { ActName } from '../workshop/performance'
import { pose } from './art'
import GoalStatus from './GoalStatus.vue'
import CardArt from './CardArt.vue'
import { chosen } from '../setup/memories'
import { courseLabel } from './level'
import { distances, tell } from './changes'
import { groups, inLang } from './list'
import { cardName, cardsOf, ownRewards } from './plan'
import { line, missing, share, tone } from './told'
import { words } from './words'

/** What the last training changed, measured in 16 new caves. It says what changed and never why. */
const props = defineProps<{ lang: Lang; look: Look; pip: { say: (text: string) => void; react: (act: ActName) => void } }>()
const emit = defineEmits<{ ask: [card: string]; again: [] }>()
const session = useSession()
const t = computed(() => words[props.lang])
const bot = computed(() => session.memory.selected)
const result = shallowRef<ChangesResult>()
const changes = computed(() => result.value?.status === 'ready' ? result.value.changes : undefined)
/** One generation leaves one champion, so there is nothing to put beside her. */
const once = computed(() => !!bot.value && bot.value.total < 2 || changes.value?.from === 'none')

let asking: AbortController | undefined
function measure() {
  asking?.abort()
  result.value = undefined
  if (once.value || !bot.value) return
  const mine = asking = new AbortController()
  props.pip.say(t.value.flying)
  session.measureChanges(mine.signal, answer => {
    if (asking !== mine) return
    // A save that came in between is the one to measure. The watcher below asks again.
    if (answer.status !== 'changed') result.value = answer
  })
}
/** The button goes away with the message, so the focus moves to the heading. */
function retry() {
  emit('again')
  measure()
}
// The same bytes give the same answer, so only another save asks again.
watch(() => session.brainCheckpoint, measure)
onMounted(measure)
onBeforeUnmount(() => asking?.abort())

const slots = computed(() => bot.value ? cardsOf(bot.value.config) : [])
const own = computed(() => bot.value ? ownRewards(bot.value.config) : [])
const told = computed(() => changes.value && tell(changes.value, slots.value, bot.value?.config.style === 'starter'))
const remembered = computed(() => {
  const practice = bot.value?.practice
  const reports = result.value?.status === 'ready' && result.value.memories
  if (!practice || !reports) return []
  return chosen(practice).map(({ config, total }, i) => {
    const { cards, finished } = tell(reports[i], cardsOf(config), config.style === 'starter')
    return { total, course: courseLabel(config, props.lang), finished, cards: cards.map(one => ({
      goal: one, name: cardName(one, props.lang), line: one.change && line(one.change, props.lang),
      missing: missing(one.face, config.style, props.lang),
    })) }
  })
})
const far = computed(() => told.value?.far && line(told.value.far, props.lang))
const first = computed(() => changes.value?.from === 'first')
const before = computed(() => first.value ? (props.lang === 'fr' ? 'Gén. 1' : 'Gen 1') : t.value.before)
const after = computed(() => first.value ? (props.lang === 'fr' ? 'Gén. ' : 'Gen ') + bot.value!.generation : t.value.after)
const tiles = computed(() => changes.value && first.value && each.value.some(goal => goal.face.measure === 'far')
  ? distances(changes.value) : [])
const tricks = computed(() => told.value?.cards.filter(one => one.tricked) ?? [])
const each = computed(() => told.value?.cards.map(one => ({ ...one, line: one.change && line(one.change, props.lang) })) ?? [])

/** Pip never claims more than the numbers show. */
watch(result, () => {
  const { say, react } = props.pip
  if (result.value && result.value.status !== 'ready') return say(t.value.sorry)
  if (once.value) return say(t.value.same)
  if (!told.value) return
  const kept = told.value.cards.find(one => one.kept), better = told.value.far?.clear && told.value.far.way > 0
  say(tricks.value.length ? t.value.clever : kept ? inLang(kept.reversed ? kept.card.flippedAfter : kept.card.after, props.lang) : better ? t.value.better : t.value.same)
  react(tricks.value.length ? 'wiggle' : kept || better ? 'cheer' : 'wave')
})
watch(() => props.lang, () => { if (!told.value) props.pip.say(t.value.flying) })
</script>

<template>
  <div class="changed" data-testid="changed" :data-state="once ? 'once' : result?.status ?? 'measuring'">
    <!-- One line that stays, so a screen reader hears that the numbers are there. -->
    <p class="unseen" role="status" data-testid="changed-news">{{ once ? '' : !result ? t.measuring : told ? t.ready : '' }}</p>
    <p v-if="once" class="lead">{{ t.once }}</p>
    <div v-else-if="!result" class="lead"><p>{{ t.measuring }}</p><progress :aria-label="t.measuring" /></div>
    <div v-else-if="!told" class="lead" role="alert"><p>{{ t.failed }}</p><button type="button" class="again" @click="retry"><Icon name="restart" />{{ t.retry }}</button></div>
    <template v-else>
      <p class="lead">{{ changes!.from === 'first' ? t.firstOne : t.same16 }}</p>
      <div v-for="one in tricks" :key="one.ref" class="trick" data-testid="trick">
        <h3><img v-if="pose(look, 'focus', 'wink')" :src="pose(look, 'focus', 'wink')" alt="" width="96" height="96">{{ t.trick }}</h3>
        <p><b>{{ inLang(one.face.trick!.what, lang) }}</b></p>
        <p>{{ t.trickEnd }}</p>
      </div>
      <section class="main">
        <h3>{{ t.finished }}</h3>
        <div class="duo">
          <template v-for="(count, i) in told.finished" :key="i">
            <span :class="i ? 'after' : 'before'">{{ i ? t.after : t.before }}</span>
            <span class="dots" :class="i ? 'after' : 'before'" aria-hidden="true"><i v-for="n in 16" :key="n" :class="{ on: n <= count }" /></span>
            <b>{{ t.of16(count) }}</b>
          </template>
        </div>
        <template v-if="far && !tiles.length">
          <h3>{{ lang === 'fr' ? 'Distance moyenne' : 'Average distance' }}</h3>
          <div class="duo">
            <span class="before">{{ before }}</span><i class="bar before"><u :style="{ width: 100 * far.bars[0] + '%' }" /></i><b>{{ far.before }}</b>
            <span class="after">{{ after }}</span><i class="bar after"><u :style="{ width: 100 * far.bars[1] + '%' }" /></i><b>{{ far.after }}</b>
          </div>
          <p :class="tone(far.clear, told.far!.way > 0)" data-testid="far-said">{{ far.said }}</p>
        </template>
      </section>
      <article v-for="one in each" :key="one.ref" :data-told="one.ref" :data-clear="!!one.line?.clear" :style="{ '--tone': groups[one.card.group].color }">
        <header>
          <CardArt :of="one" :look />
          <div><h3>{{ cardName(one, lang) }}</h3><p>{{ inLang(one.face.learn, lang) }}</p></div>
          <button type="button" class="ask" :data-ask="one.card.id" :aria-label="t.ask(inLang(one.card.name, lang))" @click="emit('ask', one.card.id)">?</button>
        </header>
        <template v-if="one.line">
          <h4>{{ tiles.length && one.face.measure === 'far' ? (lang === 'fr' ? 'Distance moyenne' : 'Average distance') : one.line.name }} <GoalStatus :goal="one" :lang /></h4>
          <div class="duo" :class="{ dull: !one.line.clear }">
            <span class="before">{{ before }}</span><i class="bar before"><u :style="{ width: 100 * one.line.bars[0] + '%' }" /></i><b>{{ one.line.before }}</b>
            <span class="after">{{ after }}</span><i class="bar after"><u :style="{ width: 100 * one.line.bars[1] + '%' }" /></i><b>{{ one.line.after }}</b>
          </div>
          <template v-if="tiles.length && one.face.measure === 'far'">
            <div class="tiles" aria-hidden="true" data-testid="distance-pairs">
              <i v-for="(way, index) in tiles" :key="index" :data-way="way">{{ way > 0 ? '↑' : way < 0 ? '↓' : '=' }}</i>
            </div>
            <div class="key">
              <b v-for="(label, i) of lang === 'fr' ? ['plus loin', 'à égalité', 'moins loin'] : ['further', 'tied', 'shorter']" :key="i" :data-way="1 - i">
                {{ ['↑', '=', '↓'][i] }} {{ tiles.filter(way => way === 1 - i).length }} {{ label }}
              </b>
            </div>
          </template>
          <p :class="tone(one.line.clear, one.kept && !one.tricked)">{{ one.line.said }}</p>
        </template>
        <p v-else class="unsure"><GoalStatus :goal="one" :lang /> {{ missing(one.face, bot!.config.style, lang) }}</p>
      </article>
      <RouterLink v-if="first" class="learn" to="/learn#learn-5">{{ lang === 'fr' ? 'Comment Pip apprend' : 'How Pip learns' }} →</RouterLink>
      <section v-for="memory in remembered" :key="memory.total" class="main" data-testid="memory-result">
        <h3>{{ lang === 'fr' ? 'Souvenir' : 'Memory' }} · {{ memory.course }} · {{ lang === 'fr' ? 'Gén.' : 'Gen.' }} {{ memory.total }}</h3>
        <p>{{ t.finished }} · {{ t.before }} {{ t.of16(memory.finished[0]) }} · {{ t.after }} {{ t.of16(memory.finished[1]) }}</p>
        <div v-for="card in memory.cards" :key="card.name">
          <h4>{{ card.name }} <GoalStatus :goal="card.goal" :lang /></h4>
          <template v-if="card.line">
            <p v-if="card.goal.tricked && card.goal.face.trick" class="warning">{{ inLang(card.goal.face.trick.what, lang) }}</p>
            <p>{{ card.line.name }} · {{ t.before }} {{ card.line.before }} · {{ t.after }} {{ card.line.after }}</p>
            <p :class="tone(card.line.clear, card.goal.kept && !card.goal.tricked)">{{ card.line.said }}</p>
          </template>
          <p v-else class="lead">{{ card.missing }}</p>
        </div>
      </section>
      <p class="lead">{{ each.length ? t.alone : own.length ? t.hands(own.length) : t.normalRun }}</p>
      <details><summary>{{ t.rule }}</summary><p>{{ t.ruleText }}</p></details>
    </template>
  </div>
</template>

<style scoped>
.changed { position: relative; display: grid; align-content: start; gap: .8rem; min-height: 0; padding: .7rem .9rem 1rem; overflow: auto; overscroll-behavior: contain; background: var(--deck); scrollbar-color: #3a5480 transparent; }
p { margin: 0; line-height: 1.4; text-wrap: pretty; }
.unseen { position: absolute; top: 0; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.lead { color: var(--muted); font-size: .88rem; }
div.lead { display: grid; gap: .7rem; justify-items: start; }
progress { width: 100%; height: .5rem; accent-color: var(--cyan); }
.again { display: inline-flex; align-items: center; gap: .5rem; min-height: 2.75rem; padding: .3rem .9rem; border: 1px solid #58749a; border-radius: .6rem; background: #0d1d38; color: white; font-weight: 800; }
h3 { margin: 0; font: italic 900 1.05rem/1.2 var(--display); }
h4 { margin: 0; font: 800 .88rem/1.3 var(--body); display: flex; align-items: center; flex-wrap: wrap; gap: .3rem; justify-content: space-between; }
.main { display: grid; gap: .5rem; padding: .75rem .8rem; border: 1px solid var(--edge); border-radius: .8rem; background: #0a1730; }
.main .duo + h3 { margin-top: .3rem; }
.duo { display: grid; grid-template-columns: auto minmax(2.5rem, 1fr) auto; align-items: center; gap: .3rem .55rem; font-size: .86rem; font-weight: 800; font-variant-numeric: tabular-nums; }
.duo > b { text-align: right; }
.duo > .before:not(i, .dots) { color: var(--amber); }
.duo > .after:not(i, .dots) { color: var(--cyan); }
.bar { height: .62rem; overflow: hidden; border-radius: 1rem; background: #1d2f52; }
.bar u { display: block; height: 100%; border-radius: 1rem; }
.bar.before u { background: repeating-linear-gradient(90deg, var(--amber) 0 7px, #ffce7566 7px 11px); }
.bar.after u { background: var(--cyan); }
.dull u { opacity: .55; }
.tiles { display: grid; grid-template-columns: repeat(8, 1fr); gap: .25rem; }
.tiles i { text-align: center; padding: .25rem; border-radius: .3rem; background: #243552; font-style: normal; font-weight: 900; }
.key { display: flex; flex-wrap: wrap; gap: .3rem; justify-content: space-between; font-size: .8rem; }
[data-way="1"], .learn { color: var(--cyan); }
[data-way="-1"] { color: #ffb1b8; }
.tiles [data-way="1"] { background: #164457; }
.tiles [data-way="-1"] { background: #492c43; }
.learn { font-size: .9rem; font-weight: 800; padding-block: .4rem; }
.dots { display: grid; grid-template-columns: repeat(16, minmax(0, 1fr)); gap: 3px; }
.dots i { aspect-ratio: 1; max-height: .8rem; border: 1px solid #3a5480; border-radius: 50%; background: #1d2f52; }
.dots.before .on { border-color: var(--amber); background: var(--amber); }
.dots.after .on { border-color: var(--cyan); background: var(--cyan); }
.sure { font-size: .84rem; font-weight: 700; }
.warning { color: var(--amber); }
.good { color: #7affcf; }
.unsure { color: var(--muted); font-size: .84rem; }
article { display: grid; gap: .45rem; padding: .6rem .8rem .75rem; border: 1px solid color-mix(in srgb, var(--tone) 40%, #14264a); border-radius: .8rem; background: #0a1730; }
article header { display: flex; align-items: center; gap: .7rem; }
article .card-art { flex: none; width: 4.6rem; height: 3.3rem; border-radius: .5rem; }
article header div { flex: 1; min-width: 0; }
article header h3 { font: 800 1rem/1.25 var(--body); }
article header p { color: var(--muted); font-size: .86rem; line-height: 1.35; }
.ask { position: relative; display: grid; flex: none; place-items: center; width: 2.75rem; height: 2.75rem; margin-right: -.5rem; padding: 0; border: 0; background: none; color: white; font: 800 1rem/1 var(--body); isolation: isolate; }
.ask::before { content: ''; position: absolute; z-index: -1; inset: .45rem; border: 1.5px solid #bfe3ff; border-radius: 50%; background: #071532; }
.ask:hover::before { background: #1f5f8a; }
.trick { display: grid; gap: .5rem; padding: .75rem .85rem .85rem; border: 2px solid #ffa9f0; border-radius: .9rem; background: linear-gradient(140deg, #3a1c58, #14224a); font-size: .92rem; }
.trick h3 { display: flex; align-items: center; gap: .6rem; font-size: 1.25rem; }
.trick img { width: 3.1rem; height: 3.1rem; margin-block: -.3rem; }
details { padding-top: .2rem; border-top: 1px solid var(--edge); }
summary { min-height: 2.75rem; align-content: center; color: var(--cyan); font-weight: 800; font-size: .92rem; cursor: pointer; }
details p { color: var(--muted); font-size: .84rem; }
@media (forced-colors: active) { .bar u, .dots .on { forced-color-adjust: none; background: Highlight; } }
</style>
