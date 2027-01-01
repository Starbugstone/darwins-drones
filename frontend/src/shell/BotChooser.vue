<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, useId, watch } from 'vue'
import type { Lang } from '../guest'
import { guestLook, trainedLook } from '../bot-ui/look'
import { screensFor } from '../bot-ui/memory'
import { useSession } from '../session'
import { lifetimeWords } from './lifetime'
import Portrait from './Portrait.vue'

// `optional` offers the older saves beside a fresh bot once the place is free.
const props = defineProps<{ lang: Lang; optional?: boolean }>()
const session = useSession()
const group = useId()
const picked = ref('')
const busy = ref(false)
const failed = ref(false)
// The slot lists nothing while it checks a choice. Keep the list on screen.
const bots = shallowRef(session.guestSlot?.choices ?? [])
watch(() => session.guestSlot, slot => { if (slot && slot.status !== 'checking') bots.value = slot.choices })
const choice = computed(() => bots.value.find(bot => bot.id === picked.value))
const alert = ref<HTMLElement>()
async function confirm() {
  const bot = choice.value
  if (!bot || busy.value) return
  failed.value = false
  busy.value = true
  await session.chooseBot(bot.id)
  busy.value = false
  if (session.guestSlot?.status === 'occupied' && session.memory.selected?.id === bot.id) return
  failed.value = true
  await nextTick()
  alert.value?.focus()
}
const t = computed(() => props.lang === 'fr' ? {
  title: 'Quel bot voulez-vous entraîner ?', older: 'Ou reprenez un ancien bot', screens: 'écrans',
  why: 'Sans compte, vous entraînez un seul bot. Les autres restent enregistrés sur cet appareil, inchangés.',
  final: 'Ce choix ne se fait qu’une fois. Sans compte, vous ne pourrez pas passer d’un bot à l’autre.',
  cost: 'Pour en changer plus tard, il faudra effacer le bot choisi et perdre sa progression.',
  pick: 'Choisissez un bot', go: 'Entraîner', failed: 'Impossible d’ouvrir ce bot. Rien n’a changé. Réessayez ou choisissez-en un autre.',
} : {
  title: 'Which bot will you train?', older: 'Or bring back an older bot', screens: 'screens',
  why: 'Without an account you train one bot. The others stay saved on this device, unchanged.',
  final: 'You choose once. Without an account you can’t switch between bots.',
  cost: 'To change later, you’d have to erase the bot you chose and lose its progress.',
  pick: 'Choose a bot', go: 'Train', failed: 'Couldn’t open this bot. Nothing changed. Try again or choose another.',
})
</script>

<template>
  <form class="chooser" data-testid="bot-chooser" @submit.prevent="confirm">
    <fieldset :disabled="busy">
      <legend :class="{ optional }">{{ optional ? t.older : t.title }}</legend>
      <p v-if="!optional">{{ t.why }}</p>
      <p :id="group + '-final'">{{ t.final }} <b>{{ t.cost }}</b></p>
      <label v-for="bot in bots" :key="bot.id">
        <input v-model="picked" type="radio" :name="group" :value="bot.id" :aria-describedby="group + '-final'">
        <Portrait :look="guestLook(bot.name, trainedLook(bot))" />
        <span><strong><bdi>{{ bot.name }}</bdi></strong> <code>#{{ bot.id.slice(-6) }}</code>
          <small>{{ bot.total }} {{ lifetimeWords(bot.total, lang, true) }} · {{ screensFor(bot.total) }} {{ t.screens }}</small></span>
      </label>
    </fieldset>
    <p v-if="failed" ref="alert" role="alert" tabindex="-1">{{ t.failed }}</p>
    <button type="submit" :disabled="!choice || busy" data-testid="bot-choose">
      <template v-if="choice">{{ t.go }} <bdi>{{ choice.name }}</bdi> #{{ choice.id.slice(-6) }}</template><template v-else>{{ t.pick }}</template>
    </button>
  </form>
</template>

<style scoped>
.chooser { max-width: 34rem; font-size: .88rem; }
fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
legend { margin-bottom: .6rem; padding: 0; font: italic 900 1.35rem/1.15 var(--display); }
.optional { font-size: 1.15rem; }
p { margin: 0 0 .9rem; color: var(--muted); line-height: 1.5; text-wrap: pretty; }
p b { color: var(--amber); }
fieldset + * { margin-top: .9rem; }
[role=alert] { color: var(--amber); }
label {
  --portrait: 3.4rem; display: flex; align-items: center; gap: .8rem; padding: .5rem .85rem;
  border: 1px solid var(--edge); border-radius: .55rem; cursor: pointer;
}
label + label { margin-top: .5rem; }
label:hover { background: #12264a; }
label:has(:checked) { background: #163257; border-color: var(--cyan); }
label > span { min-width: 0; overflow-wrap: anywhere; }
input { flex: none; width: 1.2rem; height: 1.2rem; margin: 0; accent-color: var(--cyan); }
strong { font: italic 900 1.15rem/1.2 var(--display); }
code { color: var(--muted); font: 600 .78rem var(--body); }
small { display: block; color: var(--muted); font-size: .82rem; }
button {
  width: 100%; min-height: 3.25rem; border: 0; border-radius: .6rem; color: #2a1703; font-weight: 800; font-size: 1.05rem;
  background: linear-gradient(#ffdf8d, #ffbd4a); box-shadow: 0 4px #b06a1c; overflow-wrap: anywhere;
}
button:disabled { color: var(--muted); background: #1a2c4c; box-shadow: none; }
@media (forced-colors: active) { button { border: 1px solid ButtonText; } }
</style>
