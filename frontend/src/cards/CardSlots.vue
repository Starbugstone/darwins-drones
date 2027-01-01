<script setup lang="ts">
import { computed } from 'vue'
import Icon from '../components/Icon.vue'
import type { Look } from '../guest'
import type { Config, Lang } from '../types'
import CardArt from './CardArt.vue'
import { groups } from './list'
import { cardName, cardsOf, manual, ownRewards, place, placed } from './plan'
import { words } from './words'

/** The five slots in small, as the way to the cards. */
defineOptions({ inheritAttrs: false })
const props = defineProps<{ config: Config; lang: Lang; look?: Look }>()
const emit = defineEmits<{ open: [] }>()
const t = computed(() => words[props.lang])
const slots = computed(() => cardsOf(props.config).map(place))
const names = computed(() => placed(cardsOf(props.config)).map(one => cardName(one, props.lang)))
const tuning = computed(() => manual(props.config))
const own = computed(() => ownRewards(props.config).length)
</script>

<template>
  <div class="card-slots">
    <button v-bind="$attrs" type="button" aria-haspopup="dialog" :aria-label="t.choose + '. ' + (tuning ? t.switchHint : names.join(', ') || t.normal)" @click="emit('open')">
      <span v-if="tuning" class="switch">{{ t.choose }} · {{ t.switchHint }}</span>
      <template v-for="(one, i) in slots" v-else :key="i">
        <span v-if="one" class="mini" :style="{ '--tone': groups[one.card.group].color }"><CardArt :of="one" :look /></span>
        <span v-else class="mini none"><svg aria-hidden="true"><use href="#card-paw" /></svg></span>
      </template>
      <Icon name="next" />
    </button>
    <p data-testid="card-count">{{ tuning ? t.manual : names.length ? names.join(' · ') : t.none }}{{ own ? ' ' : '' }}<span v-if="own" class="own"><Icon name="pencil" />{{ t.byHand(own) }}</span></p>
  </div>
</template>

<style scoped>
button {
  display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)) auto; align-items: stretch; gap: .25rem; width: 100%; padding: .5rem .3rem .5rem .5rem;
  border: 1px solid var(--edge); border-radius: .8rem; background: #0a1730; color: var(--cyan);
}
button:enabled:hover { background: #142a4e; }
button > svg { align-self: center; }
.mini {
  display: grid; align-items: center; overflow: hidden; min-height: 3rem; border: 2px solid color-mix(in srgb, var(--tone) 55%, #14264a); border-radius: .6rem;
  background: #0f2042; color: white;
}
.mini .card-art { height: 2.9rem; }
.switch { grid-column: 1 / -2; align-self: center; font-size: .84rem; }
.none { grid-template-rows: 1fr; place-items: center; border: 1px solid #7fb9e84d; background: radial-gradient(circle at 50% 42%, #2f6da85c, #0b1c3bb8 68%); }
.none svg { width: 2rem; height: 2rem; fill: #8fd3ff; opacity: .3; }
p { margin: .4rem 0 0; color: var(--muted); font-size: .84rem; line-height: 1.4; }
.own { color: var(--amber); white-space: nowrap; }
.own svg { width: 1em; height: 1em; margin-right: .3em; vertical-align: -.12em; }
@media (forced-colors: active) { .none svg { fill: CanvasText; opacity: 1; } }
</style>
