<script setup lang="ts">
import { computed } from 'vue'
import type { BotMeta } from '../bot-store'
import type { Champion } from '../brain-data'
import type { Lang } from '../types'
import { copy, formats, type Copy } from './copy'
import { courseLabel } from '../cards/level'
import Fold from './Fold.vue'
import type { Test } from './results'

const props = defineProps<{
  bot: Readonly<BotMeta>
  storage: keyof Copy['storage']
  champion: Champion
  tests: Test[]
  lang: Lang
  /** Keep the reference parts closed until the player opens them. */
  compact: boolean
}>()
const text = computed(() => copy[props.lang])
const fmt = computed(() => formats(props.lang))

const result = computed(() => props.bot.history.find(entry => entry.generation === props.champion.generation))
const summary = computed(() => result.value?.summary)

const facts = computed(() => {
  const { bot, champion } = props
  const t = text.value
  const f = fmt.value
  const exam = result.value?.exam
  const rank = exam?.finishes === undefined ? { value: t.rankFact(champion.population), note: t.rankNote }
    : { value: t.examFact(champion.population), note: t.examNote(exam.pilots, exam.caves) }
  return [
    { label: t.facts.bot, value: bot.name, note: bot.id, code: true },
    { label: t.facts.save, value: t.saveFact(bot.revision, f.date(bot.updated)), note: t.storage[props.storage] },
    { label: t.facts.level, value: t.generation(champion.generation, champion.generations) },
    { label: t.facts.total, value: f.whole(bot.total) },
    { label: t.facts.rank, ...rank },
    { label: t.facts.course, value: champion.generator === 5 ? (bot.config.style === 'custom' ? courseLabel(bot.config, props.lang) : t.rooms(champion.screens)) : champion.generator === 4 ? t.scrolling(champion.screens) : t.room },
    { label: t.facts.seed, value: String(champion.seed) },
    { label: t.facts.network, value: t.networkFact },
    { label: t.facts.sigma, value: f.plain(champion.sigma), note: t.sigmaNote },
  ]
})
</script>

<template>
  <div class="facts">
    <section data-section="results">
      <h3 data-heading tabindex="-1">{{ text.results }}</h3>
      <p>{{ text.resultsNote }}</p>
      <dl v-if="summary || tests.length" class="results">
        <div v-for="test in tests" :key="test.key" class="test" :data-testid="'network-' + test.key">
          <dt>{{ text[test.key](test.trials) }}</dt>
          <dd v-for="count in test.counts" :key="count.who" :class="{ here: count.who === 'here' }">
            <span>{{ text.pilots[count.who] }}</span><strong>{{ fmt.whole(count.finished) }} / {{ fmt.whole(count.trials) }}</strong>
          </dd>
        </div>
        <template v-if="summary">
          <div><dt>{{ text.best }}<small>{{ text.scoreNote(fmt.whole(champion.population)) }}</small></dt><dd><data data-testid="network-best" :value="summary.best">{{ fmt.points(summary.best) }}</data></dd></div>
          <div><dt>{{ text.median }}</dt><dd><data data-testid="network-median" :value="summary.median">{{ fmt.points(summary.median) }}</data></dd></div>
        </template>
      </dl>
      <p v-if="summary" class="aside">{{ text.scoreCaveat }}</p>
      <p v-if="!tests.length" class="aside">{{ text.noResults }}</p>
      <p v-else-if="tests[0]!.key === 'tests' && tests[0]!.counts.length > 1" class="aside">{{ text.testCaveat(fmt.whole(tests[0]!.trials)) }}</p>
    </section>
    <section data-section="source">
      <h3 data-heading tabindex="-1">{{ text.provenance }}</h3>
      <p>{{ text.provenanceNote }}</p>
      <Fold :fold="compact" :label="text.showFacts">
        <dl>
          <div v-for="fact in facts" :key="fact.label">
            <dt>{{ fact.label }}</dt>
            <dd><bdi>{{ fact.value }}</bdi><small v-if="fact.note" :class="{ code: fact.code }">{{ fact.note }}</small></dd>
          </div>
        </dl>
      </Fold>
    </section>
    <section data-section="glossary">
      <h3 data-heading tabindex="-1">{{ text.glossary }}</h3>
      <Fold :fold="compact" :label="text.showTerms">
        <dl class="glossary">
          <div v-for="[term, meaning] in text.terms" :key="term"><dt>{{ term }}</dt><dd>{{ meaning }}</dd></div>
        </dl>
      </Fold>
    </section>
  </div>
</template>

<style scoped>
.facts { display: grid; gap: 2.2rem; }
section { min-width: 0; }
h3 { margin: 0; font: italic 900 1.3rem/1.2 var(--display); color: var(--ink); }
dl { margin: .9rem 0 0; font-size: .86rem; }
dl > div { display: grid; grid-template-columns: minmax(7rem, 38%) minmax(0, 1fr); gap: .1rem 1rem; padding-block: .5rem; border-top: 1px solid var(--line); }
dt { color: var(--muted); }
dd { margin: 0; color: var(--ink); font-weight: 700; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
small { display: block; color: var(--muted); font-size: .92em; font-weight: 600; }
.code { font-family: ui-monospace, Menlo, Consolas, monospace; font-weight: 500; }
.results > div { grid-template-columns: minmax(0, 1fr) auto; }
.results dd { font-weight: 800; }
.results .test { grid-template-columns: 1fr; }
.test dd { display: flex; justify-content: space-between; gap: 1rem; color: var(--muted); font-weight: 600; }
.test .here { color: var(--ink); font-weight: 800; }
.aside { font-size: .82rem; }
.glossary > div { grid-template-columns: 1fr; }
.glossary dt { color: var(--ink); font-weight: 800; }
.glossary dd { color: var(--muted); font-weight: 600; }
@container inspector (min-width: 60rem) {
  .facts { grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr) minmax(0, 1.25fr); gap: 2.5rem; }
}
</style>
