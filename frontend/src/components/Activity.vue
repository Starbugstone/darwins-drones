<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Snapshot } from '../types'
import { copy, planOrigin } from '../activity/copy'
import {
  completedScores, formats, frameAt, latestValidation, replayInfo, replayReadings, results, scoreChart, startingFlights,
} from '../activity/measurements'

const props = withDefaults(defineProps<{
  snapshot?: Snapshot
  history: Snapshot[]
  timeMs: number
  lang: 'en' | 'fr'
  reduced: boolean
  inherited?: boolean
  earlierReplay?: boolean
  replayGeneration?: number
}>(), { inherited: undefined })
const text = computed(() => copy[props.lang])
const fmt = computed(() => formats(props.lang))
const pilots = ['early', 'latest'] as const
const lines = ['best', 'median'] as const
const start = computed(() => startingFlights(props.history, props.snapshot))
const origin = computed(() => planOrigin(props.lang, props.inherited))
const validation = computed(() => latestValidation(props.history, props.snapshot))
const groups = computed(() => {
  const batch = validation.value
  if (!batch) return []
  const t = text.value
  return [
    { key: 'initial', label: t.initial, stats: batch.initial },
    { key: 'early', label: t.firstChampion + ' · ' + t.gen + ' 1', stats: batch.early },
    { key: 'latest', label: t.champion + ' · ' + t.gen + ' ' + batch.generation, stats: batch.latest },
  ]
})
const scores = computed(() => completedScores(props.history, props.snapshot))
const latest = computed(() => scores.value.at(-1))
const chart = computed(() => scoreChart(scores.value))
const comparison = computed(() => props.snapshot?.comparison)
const recording = computed(() => replayInfo(props.snapshot?.generation, props.replayGeneration, props.earlierReplay))
const labels = computed(() => ({
  early: props.inherited ? text.value.previous : text.value.early,
  latest: recording.value.current ? text.value.latest : text.value.recorded,
}))
const stats = computed(() => {
  const pair = comparison.value
  if (!pair) return
  const early = results(pair.earlyStats)
  const recent = results(pair.latestStats)
  if (early && recent) return { early, latest: recent }
})

const breakdown = computed(() => {
  const terms = latest.value?.summary.terms
  if (!terms) return []
  const scale = Math.max(...Object.values(terms).map(Math.abs)) || 1
  return Object.entries(text.value.terms).map(([key, label]) => {
    const value = terms[key]
    return { key, label, value, ratio: value === undefined ? 0 : value / scale }
  })
})

const memoryOpen = ref(false)
function toggleMemory(event: Event) {
  memoryOpen.value = (event.currentTarget as HTMLDetailsElement).open
}
const samples = computed(() => {
  const pair = comparison.value
  if (!pair || !memoryOpen.value) return []
  return pilots.map(pilot => {
    const frame = frameAt(pair[pilot].tape.frames, props.timeMs)
    return { pilot, frame, readings: replayReadings(frame, fmt.value) }
  })
})
</script>

<template>
  <div class="activity" :lang="lang" :class="{ reduced }">
    <section v-if="start" class="start">
      <div>
        <h2>{{ text.start }}</h2>
        <p>
          {{ text.finishes }}
          <strong>{{ start.finished }} / {{ start.trials }}</strong>
          <span>{{ fmt.share(start.finished / start.trials) }}</span>
        </p>
      </div>
      <div class="start-info">
        <p>{{ text.starting(start.population) }} {{ snapshot?.generation === 1 && snapshot.exam?.finishes !== undefined ? text.examined : text.selection }}</p>
        <details v-if="origin" class="origin">
          <summary>{{ origin.title }}</summary>
          <p>{{ origin.detail }}</p>
          <p>{{ text.attempts }}</p>
          <p>{{ text.resume }}</p>
        </details>
      </div>
    </section>
    <div v-memo="[stats, chart, lang, labels, recording]" class="overview" :class="{ single: !stats }">
      <section>
        <h2>{{ text.comparison }}</h2>
        <template v-if="stats">
          <p v-if="recording.earlier || recording.generation" class="stamp">
            <span v-if="recording.earlier">{{ text.earlier }}</span>
            <span v-if="recording.generation">{{ text.generation }} {{ recording.generation }}</span>
          </p>
          <p>
            {{ text.heldOut(stats.early.trials) }}
            <template v-if="inherited">{{ text.inherited }}</template>
            <template v-else-if="recording.generation === 1">{{ text.same }}</template>
          </p>
          <table class="comparison" :aria-label="text.comparison">
            <thead>
              <tr>
                <th scope="col">{{ text.pilot }}</th>
                <th v-for="pilot in pilots" :key="pilot" scope="col" :class="pilot">
                  <span class="key">{{ labels[pilot] }}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr class="rate">
                <th scope="row">{{ text.completion }}</th>
                <td v-for="pilot in pilots" :key="pilot" :class="pilot">
                  {{ fmt.share(stats[pilot].completion) }}
                </td>
              </tr>
              <tr>
                <th scope="row">{{ text.failed }}</th>
                <td v-for="pilot in pilots" :key="pilot">{{ stats[pilot].failed }} / {{ stats[pilot].trials }}</td>
              </tr>
              <tr>
                <th scope="row">{{ text.progress }}</th>
                <td v-for="pilot in pilots" :key="pilot" :class="pilot">
                  {{ fmt.share(stats[pilot].progress) }}
                  <span class="track" aria-hidden="true"><i :style="{ width: stats[pilot].progress * 100 + '%' }" /></span>
                </td>
              </tr>
              <tr>
                <th scope="row">{{ text.medianTime }}</th>
                <td v-for="pilot in pilots" :key="pilot">{{ fmt.time(stats[pilot].medianMs) }}</td>
              </tr>
              <tr>
                <th scope="row">{{ text.hp }}</th>
                <td v-for="pilot in pilots" :key="pilot">{{ fmt.points(stats[pilot].meanHp) }}</td>
              </tr>
            </tbody>
          </table>
          <p class="note">{{ text.timeNote }}</p>
        </template>
        <p v-else class="empty">{{ text.noTests }}</p>
      </section>

      <section>
        <h2>{{ text.training }}</h2>
        <p>{{ text.trainingNote }}</p>
        <template v-if="latest && chart">
          <div class="legend">
            <span class="visually-hidden">{{ text.generation }} {{ latest.generation }}</span>
            <span v-for="line in lines" :key="line" :class="line">
              <span class="key">{{ text[line] }}</span>
              <strong>{{ fmt.points(latest.summary[line]) }}</strong>
            </span>
          </div>
          <div class="graph" aria-hidden="true">
            <div class="ticks">
              <span v-for="tick in chart.ticks" :key="tick">{{ fmt.points(tick) }}</span>
            </div>
            <div class="plot">
              <svg viewBox="0 0 100 100" preserveAspectRatio="none">
                <path d="M0 0H100 M0 50H100 M0 100H100" />
                <polyline v-for="line in lines" :key="line" :class="line"
                  :points="chart[line].map(point => point.x + ',' + point.y).join(' ')" />
              </svg>
              <i v-for="line in lines" :key="line" :class="line"
                :style="{ left: chart[line].at(-1)?.x + '%', top: chart[line].at(-1)?.y + '%' }" />
            </div>
            <div class="axis">
              <span v-if="chart.first !== chart.last">{{ chart.first }}</span>
              <span>{{ text.generation }}<template v-if="chart.first === chart.last"> {{ chart.last }}</template></span>
              <span v-if="chart.first !== chart.last">{{ chart.last }}</span>
            </div>
          </div>
          <details class="history">
            <summary>{{ text.scores }}</summary>
            <div class="scroll" tabindex="0" role="region" :aria-label="text.scores">
              <table>
                <thead>
                  <tr>
                    <th scope="col">{{ text.generation }}</th>
                    <th scope="col">{{ text.best }}</th>
                    <th scope="col">{{ text.median }}</th>
                    <th scope="col">{{ text.completion }}</th>
                    <th scope="col">{{ text.progress }}</th>
                    <th scope="col">{{ text.hp }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="{ generation, summary } in scores" :key="generation">
                    <th scope="row">{{ generation }}</th>
                    <td>{{ fmt.points(summary.best) }}</td>
                    <td>{{ fmt.points(summary.median) }}</td>
                    <td>{{ fmt.share(summary.completion) }}</td>
                    <td>{{ fmt.share(summary.progress) }}</td>
                    <td>{{ fmt.points(summary.meanHp) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </details>
        </template>
        <p v-else class="empty">{{ text.noScores }}</p>
      </section>
    </div>

    <section v-if="validation" class="validation">
      <h2>{{ text.validation }} · {{ text.generation }} {{ validation.generation }}</h2>
      <p>{{ text.shared }}</p>
      <div class="groups">
        <div v-for="group in groups" :key="group.key" :class="group.key">
          <h3><span :class="{ key: group.key !== 'initial' }">{{ group.label }}</span></h3>
          <dl>
            <div class="rate">
              <dt>{{ text.finishes }}</dt>
              <dd>{{ group.stats.finished }} / {{ group.stats.trials }}</dd>
            </div>
            <div><dt>{{ text.failures }}</dt><dd>{{ group.stats.failed }}</dd></div>
            <div><dt>{{ text.progress }}</dt><dd>{{ fmt.share(group.stats.progress) }}</dd></div>
            <div><dt>{{ text.medianTime }}</dt><dd>{{ fmt.time(group.stats.medianMs) }}</dd></div>
          </dl>
        </div>
      </div>
      <p v-if="!stats" class="note">{{ text.timeNote }}</p>
    </section>

    <details v-if="latest">
      <summary>{{ text.rewards }}</summary>
      <p>{{ text.rewardNote }} · {{ text.generation }} {{ latest.generation }}</p>
      <dl class="terms">
        <div v-for="term in breakdown" :key="term.key">
          <dt>{{ term.label }}</dt>
          <dd>
            <span class="balance" aria-hidden="true"><i :style="{ '--ratio': term.ratio }" /></span>
            {{ term.value === undefined ? '—' : fmt.signed(term.value) }}
          </dd>
        </div>
      </dl>
      <p class="total">{{ text.total }} <strong>{{ fmt.signed(latest.summary.best) }}</strong></p>
    </details>

    <details v-if="comparison" @toggle="toggleMemory">
      <summary>
        <span>{{ text.memory }}<template v-if="recording.generation"> · {{ text.gen }} {{ recording.generation }}</template></span>
      </summary>
      <p>{{ text.jetNote }} {{ text.memoryNote }}</p>
      <div v-for="{ pilot, frame, readings } in samples" :key="pilot" class="sample" :class="pilot">
        <h3><span class="key">{{ labels[pilot] }}</span> {{ frame ? fmt.time(frame.t) : text.noSample }}</h3>
        <dl class="readings" :aria-label="text.readings">
          <div v-for="(reading, key) in readings" :key="key" :class="key">
            <dt>{{ text[key] }}</dt>
            <dd>
              <span v-if="reading">{{ reading.display }}</span>
              <span v-else>
                <span aria-hidden="true">—</span><span class="visually-hidden">{{ text.missing }}</span>
              </span>
              <span v-if="reading" class="track" aria-hidden="true"><i :style="{ width: reading.ratio * 100 + '%' }" /></span>
            </dd>
          </div>
        </dl>
        <dl v-if="frame" class="units">
          <div v-for="(value, index) in frame.memory" :key="index">
            <dt><span class="visually-hidden">{{ text.unit }} </span>{{ index + 1 }}</dt>
            <dd>
              {{ fmt.signed(value) }}
              <span class="balance" aria-hidden="true"><i :style="{ '--ratio': value }" /></span>
            </dd>
          </div>
        </dl>
      </div>
    </details>
  </div>
</template>

<style scoped>
.activity {
  --cyan: #6de8ff;
  --amber: #ffce75;
  --text: #f1f7ff;
  --muted: #b4c6da;
  --line: #2a4057;
  --pad: clamp(.85rem, 2.2vw, 1.65rem);
  container-type: inline-size;
  color: var(--text);
  background: linear-gradient(115deg, #132235, #0d1828 70%);
  border: 1px solid var(--line);
  border-radius: 1rem;
  font: 600 .875rem/1.5 Manrope, system-ui, sans-serif;
  font-variant-numeric: tabular-nums;
}
.activity *, .activity *::before, .activity *::after { box-sizing: border-box; }
.overview { display: grid; }
section, details { min-width: 0; padding-inline: var(--pad); }
section { padding-block: var(--pad); }
.overview section + section, .validation, details, .total { border-top: 1px solid var(--line); }
h2, h3, p, dl, dd { margin: 0; }
h2 { font: italic 900 1.35rem/1.2 "Exo 2", system-ui, sans-serif; }
p { color: var(--muted); margin-top: .42rem; text-wrap: pretty; }
.start, .groups { display: grid; gap: .6rem; }
.start {
  border-bottom: 1px solid var(--line);
  background: linear-gradient(90deg, #6de8ff0d, transparent);
  border-radius: inherit;
}
.start-info { min-width: 0; max-width: 70ch; }
.start-info > p, .origin p:first-of-type { margin: 0; }
.origin { padding: 0; border-top: 0; }
.origin summary { justify-content: flex-start; color: var(--cyan); min-height: 2.75rem; }
.origin summary::after { flex-shrink: 0; }
.start > div:first-child p, .groups dl div, .stamp { display: flex; flex-wrap: wrap; align-items: baseline; gap: .15rem .65rem; }
.start strong { color: var(--text); font-size: 1.15rem; }
.stamp { color: var(--cyan); font-weight: 800; }
.stamp span + span::before { content: "·"; margin-right: .65rem; }
.groups { margin-top: 1rem; gap: .85rem; }
.groups > div + div { border-top: 1px solid var(--line); padding-top: .85rem; }
.groups h3, .groups dd { font-weight: 800; }
.groups dl div { justify-content: space-between; padding-top: .24rem; }
.groups dt { color: var(--muted); }
.groups .rate dd { color: var(--accent, var(--text)); font-size: 1.08rem; }
.note, .axis, .ticks, .scroll { font-size: .79rem; }
.empty { padding-block: 1rem; color: var(--text); }
.early { --accent: var(--amber); --stroke: dashed; }
.latest, .best { --accent: var(--cyan); }
.median { --accent: #c1ccdf; --stroke: dashed; }
.key, .rate td, .legend strong { color: var(--accent); }
.key { display: inline-flex; gap: .45rem; align-items: center; font-weight: 800; }
.key::before, .track i { content: ""; display: block; border-top: 3px var(--stroke, solid) var(--accent); }
.key::before { width: 1.5rem; flex-shrink: 0; }
.comparison .key { max-width: 100%; overflow-wrap: anywhere; }
table { width: 100%; border-collapse: collapse; font-size: inherit; }
th, td { padding: .42rem .25rem; text-align: right; }
th:first-child { text-align: left; padding-left: 0; }
tr > :last-child { padding-right: 0; }
th { color: var(--muted); font-weight: 600; }
td { font-weight: 800; }
tbody tr { border-top: 1px solid var(--line); }
.comparison { margin-top: .65rem; table-layout: fixed; }
.comparison th:first-child { width: 40%; }
.rate td, .legend strong { font-size: 1.14rem; }
.track { display: block; margin-top: .2rem; background: var(--line); }
.legend, .legend > span, .axis, .ticks, h3, .total { display: flex; align-items: center; }
.legend, .axis, .ticks, h3, .total { justify-content: space-between; }
.legend { margin: 1rem 0 1.2rem; flex-wrap: wrap; gap: .5rem; }
.legend > span { flex-wrap: wrap; gap: .5rem; }
.graph { display: grid; grid-template-columns: auto 1fr; gap: .55rem .85rem; color: var(--muted); margin-right: .4rem; }
.ticks { flex-direction: column; align-items: end; line-height: 1rem; margin-block: -.5rem; }
.plot { height: 7rem; position: relative; }
.plot svg { width: 100%; height: 100%; display: block; overflow: visible; }
.plot path, .plot polyline { fill: none; stroke: var(--accent, var(--line)); vector-effect: non-scaling-stroke; }
.plot polyline { stroke-width: 2; stroke-linejoin: round; }
.plot .median { stroke-dasharray: 5 4; }
.plot i { position: absolute; width: .5rem; height: .5rem; background: var(--accent); transform: translate(-50%, -50%); }
.plot i.best { border-radius: 50%; width: .75rem; height: .75rem; }
.axis { grid-column: 2; }
.axis span:only-child { margin-inline: auto; }
.history { padding: 0; margin-top: .85rem; }
.scroll { overflow: auto; max-height: 15rem; }
.scroll thead { position: sticky; top: 0; background: #15263a; }
summary {
  display: flex;
  justify-content: space-between;
  align-items: center;
  min-height: 3rem;
  font-weight: 800;
  list-style: none;
  cursor: pointer;
}
summary::-webkit-details-marker { display: none; }
summary::after {
  content: "";
  margin: 0 .35rem .25rem 1rem;
  width: .58rem;
  height: .58rem;
  border: solid var(--cyan);
  border-width: 0 2px 2px 0;
  transform: rotate(45deg);
}
details[open] > summary::after { transform: rotate(225deg); margin-block: .25rem 0; }
summary:hover { color: var(--cyan); }
:is(summary, .scroll):focus-visible { outline: 3px solid var(--cyan); outline-offset: 2px; }
.activity > details[open] { padding-bottom: var(--pad); }
.terms, .units { display: grid; gap: .65rem 2rem; margin-block: 1rem; }
.terms > div, .terms dd { display: grid; align-items: center; gap: .5rem; }
.terms > div { grid-template-columns: 42% 1fr; }
.terms dd { grid-template-columns: 1fr minmax(4.5rem, auto); text-align: right; }
.total { padding-top: .75rem; }
.total strong { color: var(--text); font-size: 1rem; }
.balance { position: relative; display: block; background: var(--line); height: .32rem; }
.balance::after { content: ""; position: absolute; left: 50%; top: -50%; height: 200%; border-left: 1px solid var(--text); }
.balance i {
  display: block;
  width: 50%;
  margin-left: 50%;
  background: var(--accent, var(--cyan));
  height: 100%;
  transform-origin: left center;
  transform: scaleX(var(--ratio));
}
.sample { display: grid; align-items: center; gap: .65rem 1.5rem; margin-top: 1rem; }
.sample + .sample { padding-top: 1rem; border-top: 1px solid var(--line); }
.sample h3 { gap: .35rem; flex-wrap: wrap; }
/* The jets sit where they push: a small cross, with HP under it or beside it. */
.readings {
  display: grid; gap: .5rem .85rem;
  grid-template-areas: ". up ." "left . right" ". down ." "health health health";
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.readings > .up { grid-area: up; }
.readings > .down { grid-area: down; }
.readings > .left { grid-area: left; }
.readings > .right { grid-area: right; }
.readings > .health { grid-area: health; }
.readings dt { color: var(--muted); }
.readings dd { font-weight: 800; }
.readings .track { margin-top: .35rem; }
h3 { font: inherit; }
.units { grid-column: 1 / -1; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .75rem; margin: 0; }
.units dt { font-size: .75rem; color: var(--muted); }
.units dd { font-weight: 800; }
.units .balance { margin-top: .32rem; }
.visually-hidden { position: absolute; width: 1px; height: 1px; clip-path: inset(50%); overflow: hidden; }
@media (prefers-reduced-motion: no-preference) {
  .activity:not(.reduced) summary::after { transition: transform .15s ease; }
}
@media (forced-colors: active) {
  .balance i { border-top: .32rem solid CanvasText; }
  .sample .track, .balance { outline: 1px solid GrayText; }
}
@container (min-width: 36rem) {
  .terms { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .units { grid-template-columns: repeat(8, minmax(0, 1fr)); }
  .readings {
    align-items: center;
    grid-template-areas: ". up . ." "left . right health" ". down . .";
    grid-template-columns: repeat(3, minmax(0, 7rem)) minmax(0, 1fr);
  }
}
@container (min-width: 48rem) {
  .start { grid-template-columns: minmax(17rem, 1fr) 2fr; align-items: start; gap: var(--pad); }
  .sample { grid-template-columns: minmax(11rem, 1fr) 3fr; }
}
@container (min-width: 56rem) {
  .overview { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .overview.single { grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); }
  .overview section + section { border-top: 0; border-left: 1px solid var(--line); }
  .groups { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--pad); }
  .groups > div + div { border-top: 0; padding-top: 0; border-left: 1px solid var(--line); padding-left: var(--pad); }
}
@container (min-width: 68rem) {
  .units { grid-template-columns: repeat(16, minmax(0, 1fr)); }
}
@container (max-width: 26rem) {
  .comparison { font-size: .8rem; }
  .comparison .key { flex-direction: column-reverse; gap: .3rem; align-items: end; }
  .comparison th:first-child { width: 37%; overflow-wrap: anywhere; }
  .rate td, .legend strong { font-size: 1rem; }
  .terms > div { grid-template-columns: 1fr; gap: .1rem; }
  .units { gap: .65rem .45rem; font-size: .8rem; }
}
@container (max-width: 17rem) {
  .comparison { table-layout: auto; overflow-wrap: anywhere; }
}
</style>
