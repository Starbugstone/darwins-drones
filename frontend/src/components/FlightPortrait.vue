<script setup lang="ts">
import { computed, ref, watchPostEffect } from 'vue'
import { drawPortrait } from '../stage/pipPortrait'
import type { LeadFrame } from '../stage/flightTimeline'
import type { Look } from '../stage/replay'
import type { Lang } from '../types'

const props = withDefaults(defineProps<{ frame: LeadFrame; clock?: { gate: number | null; seconds: number }; pilot?: number; lang: Lang; look: Look; comparing: boolean; health?: boolean }>(), { health: true })
const canvas = ref<HTMLCanvasElement>()
watchPostEffect(() => {
  if (canvas.value) drawPortrait(canvas.value, props.look, props.frame)
})

const words = computed(() => props.lang === 'fr' ? {
  pilot: 'Premier pilote', champion: 'Champion en trait plein', test: 'Hors score',
  focus: 'En plein vol', surprised: 'Surprise', happy: 'Joie', proud: 'Fierté', tired: 'Fatigue', sad: 'Tristesse',
  progress: 'Progrès', checkpoint: 'Point franchi', finish: 'Arrivée', impact: 'Choc', loss: 'Zéro PV', timeout: 'Temps écoulé',
  reward: 'Récompense', penalty: 'Pénalité', hp: 'PV',
} : {
  pilot: 'First pilot', champion: 'Solid-line champion', test: 'Unscored',
  focus: 'Focused', surprised: 'Surprised', happy: 'Happy', proud: 'Proud', tired: 'Tired', sad: 'Sad',
  progress: 'Progress', checkpoint: 'Checkpoint', finish: 'Finish', impact: 'Impact', loss: 'Out of HP', timeout: 'Time up',
  reward: 'Reward', penalty: 'Penalty', hp: 'HP',
})
const event = computed(() => props.frame.event)
const sign = computed(() => event.value?.sign ?? 0)
const caption = computed(() => {
  const w = words.value
  return [props.look.name, props.comparing ? w.champion : props.pilot ? (props.lang === 'fr' ? 'Pilote ' : 'Pilot #') + props.pilot : w.pilot, w[props.frame.mood],
    event.value && w[event.value.kind], sign.value ? (sign.value > 0 ? w.reward : w.penalty) : '',
    props.health && props.frame.hp + ' ' + w.hp].filter(Boolean).join(' · ')
})
</script>

<template>
  <div class="flight-portrait" :data-mood="frame.mood" :data-event="event?.kind" :data-sign="sign">
    <div class="lens" aria-hidden="true">
      <canvas ref="canvas" width="192" height="192" />
    </div>
    <div class="readings">
      <div class="caption">
        <slot />
        <span v-if="comparing"> · {{ words.test }}</span>
      </div>
      <div role="group" :aria-label="caption" class="reaction">
        <span v-if="sign" class="sign" aria-hidden="true">{{ sign > 0 ? '+' : '−' }}</span>
        <span v-if="event">{{ words[event.kind] }}</span>
        <bdi v-else>{{ look.name }}</bdi>
        <span v-if="health" class="hp">
          <span v-if="comparing" class="solid" :title="words.champion" aria-hidden="true" />
          <svg aria-hidden="true" viewBox="0 0 20 18">
            <path d="M10 17C8 15 1 11 1 5.8 1 1 7-1 10 3c3-4 9-2 9 2.8C19 11 12 15 10 17Z" />
          </svg>
          {{ frame.hp }}
        </span>
      </div>
      <div v-if="clock" class="gate-clock" :class="{ urgent: clock.seconds <= 3 }">
        {{ clock.gate ? (lang === 'fr' ? 'Porte ' : 'Gate ') + clock.gate : lang === 'fr' ? 'Arrivée' : 'Finish' }}
        · {{ clock.seconds }} s
      </div>
      <div v-if="health" class="meter" aria-hidden="true"><div :style="{ width: frame.hp + '%' }" /></div>
    </div>
  </div>
</template>

<style scoped>
.flight-portrait {
  --accent: var(--cyan);
  --heart: #ff8ea8;
  display: flex;
  align-items: center;
  font: 800 .78rem/1.2 var(--body);
  max-width: 100%;
}
.flight-portrait[data-mood=surprised], .flight-portrait[data-mood=proud] { --accent: #ffda7c; }
.flight-portrait[data-mood=happy] { --accent: #74ffd4; }
.flight-portrait[data-mood=sad] { --accent: #ffadbd; }
.flight-portrait[data-mood=tired] { --accent: #c9b8ff; }
.lens {
  flex: none;
  position: relative;
  width: clamp(56px, 8.5cqi, 68px);
  aspect-ratio: 1;
  background: radial-gradient(circle at 54% 60%, #4179ab, #122d4e 64%, #091733);
  border: 2px solid var(--accent);
  border-radius: 50%;
  box-shadow: 0 0 0 2px #07122c, 0 3px 8px #03092166;
}
canvas {
  position: absolute;
  width: 116%;
  height: 116%;
  inset: -8%;
}
.readings {
  margin-left: -1.6em;
  padding: .38em .9em .45em 2.05em;
  border: 1px solid #86dfff80;
  background: linear-gradient(110deg, #102d51f7, #06132df2);
  border-radius: 0 1.1em 1.1em 0;
  box-shadow: 0 3px 8px #03092140;
  min-width: 0;
}
.gate-clock { font-variant-numeric: tabular-nums; color: var(--cyan); margin-bottom: .22em; }
.gate-clock.urgent { color: #ffba83; }
.caption { color: #e6f4ff; }
.solid { width: 1.4em; border-top: 3px solid var(--cyan); }
.reaction {
  display: flex;
  align-items: center;
  gap: .32em;
  font-size: 1.08em;
  color: var(--accent);
  margin: .14em 0 .22em;
}
bdi { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; max-width: 7em; }
.sign {
  font: 900 1.12em/1em var(--body);
  width: 1em;
  text-align: center;
  color: #071629;
  border-radius: .26em;
  background: #7affcf;
}
[data-sign="-1"] .sign { background: #ffadbd; }
.hp {
  color: white;
  display: inline-flex;
  gap: .25em;
  align-items: center;
  margin-left: auto;
  padding-left: .14em;
  font-size: .94em;
  font-variant-numeric: tabular-nums;
}
.hp svg { width: 1em; fill: var(--heart); }
.meter { height: 3px; border-radius: 1rem; overflow: hidden; background: #425071; }
.meter div { background: var(--heart); height: 100%; }
@container flight (max-width: 42rem) {
  .flight-portrait { font-size: .72rem; }
}
@media (forced-colors: active) {
  .lens, .readings, .sign { border: 1px solid CanvasText; }
  /* Forced colours drop the gradients, which would leave these see-through over the cave. */
  .lens, .readings { background: Canvas; }
  .hp svg { fill: CanvasText; }
  /* They also paint every other background alike, so the bar needs an outline and the text colour. */
  .meter { height: 8px; padding: 1px; border: 1px solid CanvasText; border-radius: 0; background: Canvas; forced-color-adjust: none; }
  .meter div { background: CanvasText; }
}
</style>
