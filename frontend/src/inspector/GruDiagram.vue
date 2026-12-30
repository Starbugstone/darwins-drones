<script setup lang="ts">
import { computed } from 'vue'
import type { Lang } from '../types'
import { copy } from './copy'
import type { Gate } from './layout'

const props = defineProps<{ gate: Gate, lang: Lang }>()
const text = computed(() => copy[props.lang])
</script>

<template>
  <!-- One memory update: h′ = z ⊙ h + (1 − z) ⊙ c, with c reading r ⊙ h. -->
  <svg viewBox="0 0 336 178" role="img" :aria-label="text.gateMap" :data-gate="gate">
    <g class="wires">
      <path d="M66 40H228M250 40H274V78M36 54V84M285 89H296M135 162V152" />
      <path class="reset" d="M36 106V138H92" />
      <path class="candidate" d="M178 138H228M250 138H274V100" />
      <path class="update" d="M212 89H239M239 51V127" />
      <path class="reset" d="M60 95H47" />
    </g>
    <g class="nodes">
      <circle cx="36" cy="95" r="11" /><circle cx="239" cy="40" r="11" /><circle cx="239" cy="138" r="11" /><circle cx="274" cy="89" r="11" />
    </g>
    <g class="signs" aria-hidden="true">
      <text x="36" y="100">×</text><text x="239" y="45">×</text><text x="239" y="143">×</text><text x="274" y="94">+</text>
      <text class="term" x="250" y="66">z</text><text class="term" x="215" y="119">1 − z</text><text x="135" y="175">e</text>
    </g>
    <g class="boxes" aria-hidden="true">
      <g><rect x="6" y="26" width="60" height="28" rx="6" /><text x="36" y="45">h</text></g>
      <g class="reset"><rect x="60" y="81" width="40" height="28" rx="6" /><text x="80" y="100">r</text></g>
      <g class="candidate"><rect x="92" y="124" width="86" height="28" rx="6" /><text x="135" y="143">c</text></g>
      <g class="update"><rect x="172" y="75" width="40" height="28" rx="6" /><text x="192" y="94">z</text></g>
      <g><rect x="296" y="75" width="36" height="28" rx="6" /><text x="314" y="94">h′</text></g>
    </g>
  </svg>
  <p class="names" aria-hidden="true">
    <span><b>h</b> {{ text.gateNames.old }}</span><span><b>e</b> {{ text.gateNames.encoder }}</span><span><b>h′</b> {{ text.gateNames.next }}</span>
    <span><b>z</b> {{ text.gates.update }}</span><span><b>r</b> {{ text.gates.reset }}</span><span><b>c</b> {{ text.gates.candidate }}</span>
  </p>
</template>

<style scoped>
svg { display: block; width: 100%; max-width: 24rem; margin-top: .8rem; }
.wires path { fill: none; }
circle, rect { fill: var(--deep); }
.wires path, circle, rect { stroke: var(--edge); stroke-width: var(--thick, 1.6); }
text { fill: var(--ink); font: 700 14px/1 var(--body); text-anchor: middle; }
.term { fill: var(--muted); }
[data-gate=update] .update, [data-gate=reset] .reset, [data-gate=candidate] .candidate { --edge: var(--cyan); --thick: 2.8; }
.names { display: flex; flex-wrap: wrap; gap: .1rem 1rem; font-size: .8rem; }
.names b { color: var(--ink); }
@media (forced-colors: active) {
  .wires path, circle, rect { stroke: CanvasText; }
  circle, rect { fill: Canvas; }
  text { fill: CanvasText; }
}
</style>
