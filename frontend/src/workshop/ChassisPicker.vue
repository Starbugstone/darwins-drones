<script setup lang="ts">
import { computed } from 'vue'
import { chassis, modelLabel, robots, type Chassis } from '../bot-ui/chassis'
import { namedLook } from '../bot-ui/look'
import type { Lang } from '../types'
import Portrait from '../shell/Portrait.vue'

const props = defineProps<{
  lang: Lang
  selected: Chassis
  saved?: Chassis
  resumable: boolean
  disabled: boolean
  active: boolean
}>()
defineEmits<{ choose: [id: Chassis] }>()
const robot = computed(() => robots[props.selected])
const t = computed(() => props.lang === 'fr' ? {
  title: 'Châssis', hp: '100 PV', push: 'Poussée', response: 'Réactivité', harm: 'Dégâts reçus',
  scale: 'Par rapport à Pip. Moins de dégâts, c’est mieux.',
  active: 'Le châssis reste fixe pendant l’entraînement.',
  next: 'Le prochain niveau garde votre cerveau et utilise ce châssis.',
  resume: 'Reprendre ce niveau conserve le châssis de',
} : {
  title: 'Flight body', hp: '100 HP', push: 'Thrust', response: 'Response', harm: 'Hit damage',
  scale: 'Compared with Pip. Lower damage is better.',
  active: 'Finish or stop training to change bodies.',
  next: 'Your next level keeps your brain and uses this body.',
  resume: 'Resuming this level keeps the body of',
})
const stats = computed(() => (['push', 'response', 'harm'] as const).map(key => ({
  key, label: t.value[key], value: Math.round(100 * robot.value[key] / robots.pip[key]),
})))
const portraits = chassis.map(id => ({ ...namedLook(robots[id].name), chassis: id }))
</script>

<template>
  <fieldset class="roster" data-testid="body-picker" :disabled>
    <legend class="dw-label">
      <svg class="dw-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="14" rx="6" /><path d="M12 3v3M8 11v2m8-2v2m-6 3h4" /></svg>
      {{ t.title }}
    </legend>
    <div class="bodies">
      <button v-for="look in portraits" :key="look.chassis" type="button" class="body" :data-testid="'body-' + look.chassis"
        :aria-label="modelLabel(look.chassis, lang)" :aria-pressed="selected === look.chassis" @click="$emit('choose', look.chassis)">
        <Portrait :look />
        <span>{{ look.name }}</span>
        <svg v-if="selected === look.chassis" class="dw-icon check" aria-hidden="true" viewBox="0 0 24 24"><path d="m5 12 4 4 10-10" /></svg>
      </button>
    </div>
    <div class="spec" aria-live="polite" aria-atomic="true" data-testid="body-stats">
      <div class="role"><strong>{{ modelLabel(selected, lang) }}</strong><span>♥ {{ t.hp }}</span></div>
      <p>{{ robot[lang][1] }}</p>
      <dl>
        <div v-for="stat in stats" :key="stat.key">
          <dt>{{ stat.label }}</dt>
          <dd>{{ stat.value }}%<i aria-hidden="true" :style="{ '--score': stat.value / 2 + '%' }" /></dd>
        </div>
      </dl>
      <p class="note">{{ t.scale }}</p>
      <p v-if="active" class="note">{{ t.active }}</p>
      <p v-else-if="saved && saved !== selected" class="note">
        {{ t.next }} <template v-if="resumable">{{ t.resume }} {{ robots[saved].name }}.</template>
      </p>
    </div>
  </fieldset>
</template>

<style scoped>
.roster { padding-bottom: 1.15em; border-bottom: 1px solid #6079ad80; }
.bodies { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .55em; }
.bodies .body {
  --portrait: min(4.5em, 100%);
  position: relative; flex-direction: column; gap: .1em; padding: .5em .2em;
  font-size: .94em; background: radial-gradient(ellipse at 50% 25%, #465590, #1a2a57 78%);
}
.body[aria-pressed="true"] { border-color: var(--dw-cyan); background: linear-gradient(#1b6173, #113654); box-shadow: inset 0 0 0 1px var(--dw-cyan); }
.body:enabled:hover { border-color: white; }
.body:disabled { cursor: default; }
.body .check { position: absolute; top: -.25em; right: -.25em; background: var(--dw-cyan); color: #05293f; stroke-width: 3; border-radius: 50%; }
.spec { display: grid; gap: .42em; padding: .85em 1em; margin-top: .8em; background: #0a1837c9; border-radius: 1em; font-size: .9em; }
.role { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .3em; }
.role strong { font: italic 900 1.35em/1.1 var(--dw-display); color: var(--dw-cyan); }
.role span { font-weight: 800; color: #ffadb0; }
dl { margin: .25em 0; display: grid; gap: .3em; }
dl div { display: grid; align-items: center; grid-template-columns: 39% auto; }
dd { display: flex; align-items: center; justify-content: flex-end; gap: .85em; margin: 0; font-variant-numeric: tabular-nums; }
i { width: calc(100% - 4em); height: .54em; position: relative; border-radius: 1em; background: linear-gradient(90deg, var(--dw-cyan) var(--score), #354772 var(--score)); }
dl div:last-child i { --dw-cyan: var(--dw-amber); }
i::after { content: ''; position: absolute; left: 50%; top: -25%; height: 150%; width: 2px; background: white; }
.note { color: var(--dw-muted); font-size: .94em; }
@container dw-form (max-width: 18em) {
  .bodies { gap: .42em; }
  .bodies .body { font-size: .8em; }
  dl div { grid-template-columns: 1fr auto; }
  i { display: none; }
}
@media (forced-colors: active) {
  .body[aria-pressed="true"] { border: 2px solid Highlight; }
  .body .check { background: Highlight; color: HighlightText; forced-color-adjust: none; }
  i { display: none; }
}
</style>
