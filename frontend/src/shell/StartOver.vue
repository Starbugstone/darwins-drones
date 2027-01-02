<script setup lang="ts">
import { computed } from 'vue'
import type { Lang } from '../guest'
import { useSession } from '../session'
import { asking, useFreshStart } from './freshStart'

const props = defineProps<{ lang: Lang; place: 'panel' | 'brain' | 'dock' | 'garage' }>()
const session = useSession()
const { broken, current, why } = useFreshStart(() => props.lang)
// Beside Next level there is no room for a reason, so the dialog gives it there.
const off = computed(() => props.place === 'dock' ? !!session.memory.saving : !!why.value)
function ask(event: Event) { asking.value = event.currentTarget as HTMLElement }
const t = computed(() => props.lang === 'fr' ? {
  intro: 'Envie de repartir de zéro ? Sans compte, vous avez un seul bot. Il faut donc d’abord effacer', open: 'Repartir avec un cerveau vierge…',
  keepWhy: 'Cette version du jeu ne peut pas utiliser cette sauvegarde. Vous pouvez la laisser de côté et créer un nouveau bot.', keepOpen: 'Garder inactive et recommencer…',
} : {
  intro: 'Want to start fresh? Without an account you have one bot, so you first have to erase', open: 'Start with a blank brain…',
  keepWhy: 'This version of the game can’t use this save. You can set it aside and start a new bot.', keepOpen: 'Keep inactive and start over…',
})
</script>

<template>
  <span v-if="current" class="over" data-testid="start-over" :data-place="place" :data-kind="broken ? 'keep' : 'erase'">
    <template v-if="place === 'panel'">
      <span v-if="broken" class="line"><b><bdi>{{ broken.name }}</bdi> #{{ broken.id.slice(-6) }}</b> · {{ t.keepWhy }}</span>
      <span v-else class="line">{{ t.intro }} <bdi>{{ current.name }}</bdi>.</span>
    </template>
    <button :id="'start-over-' + place" type="button" :disabled="off" :data-testid="'start-over-' + place" aria-haspopup="dialog" @click="ask">
      {{ broken ? t.keepOpen : t.open }}</button>
    <span v-if="why && place !== 'dock'" class="line">{{ why }}</span>
  </span>
</template>

<style scoped>
.over { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem .9rem; color: var(--muted); }
.line { flex: 1 1 14rem; min-width: 0; }
b { color: white; }
.over button { min-height: 2.75rem; padding: .4rem 1rem; border: 1px solid #49637d; border-radius: .5rem; background: none; color: var(--muted); font-size: .86rem; font-weight: 750; }
.over button:enabled:hover { background: #22395e; color: white; }
.over button:disabled { opacity: .6; }
[data-place=panel] { margin-top: .4rem; padding-top: .9rem; border-top: 1px solid var(--edge); }
[data-place=panel] .line { flex-basis: 100%; }
[data-place=panel] button { border-color: var(--rose); color: var(--rose); }
[data-place=panel] button:enabled:hover { background: #3a1f33; }
[data-place=panel][data-kind=keep] button { border-color: var(--cyan); color: var(--cyan); }
[data-place=panel][data-kind=keep] button:enabled:hover { background: #1f4468; }
/* Text in the notice, so it never looks like the next step. It's no taller than its line, because the cave gives up the height. */
[data-place=dock] { display: inline; }
[data-place=dock] button { min-height: 0; padding: 0 .15rem; border: 0; font-size: inherit; text-decoration: underline; text-underline-offset: .2em; }
@media (pointer: coarse) { [data-place=dock] button { min-height: 2.75rem; } }
</style>
