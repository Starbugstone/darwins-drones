<script setup lang="ts">
import { computed } from 'vue'
import type { Lang } from '../guest'
import { namedLook } from '../bot-ui/look'
import { screensFor } from '../bot-ui/memory'
import { useSession } from '../session'
import { lifetimeWords } from './lifetime'
import Portrait from './Portrait.vue'

// A library without a guest slot holds several bots. Guests never see this list.
const props = defineProps<{ lang: Lang }>()
const emit = defineEmits<{ select: [id: string]; create: [] }>()
const session = useSession()
const t = computed(() => props.lang === 'fr'
  ? { title: 'Vos bots', create: 'Nouveau bot', screens: 'écrans', unsaved: 'Non enregistré' }
  : { title: 'Your bots', create: 'New bot', screens: 'screens', unsaved: 'Not saved' })
</script>

<template>
  <div class="heading">
    <h3 id="memory-title">{{ t.title }}</h3>
    <button v-if="session.memory.id" type="button" data-testid="bot-new" :disabled="session.active" @click="emit('create')">+ {{ t.create }}</button>
  </div>
  <ul v-if="session.memory.bots.length" :aria-label="t.title" data-testid="bot-list">
    <li v-for="bot in session.memory.bots" :key="bot.id">
      <button type="button" data-testid="bot-option" :data-id="bot.id" :aria-pressed="bot.id === session.memory.id"
        :disabled="session.active" @click="emit('select', bot.id)">
        <Portrait :look="namedLook(bot.name, bot.look)" />
        <span><strong><bdi>{{ bot.name }}</bdi></strong> <code>#{{ bot.id.slice(-6) }}</code>
          <small>{{ bot.total }} {{ lifetimeWords(bot.total, lang, true) }} · {{ screensFor(bot.total) }} {{ t.screens }}<em v-if="session.memory.unsaved?.includes(bot.id)"> · {{ t.unsaved }}</em></small></span>
      </button>
    </li>
  </ul>
</template>

<style scoped>
.heading { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
h3 { margin: 0; font: italic 900 1.15rem var(--display); }
button { border: 1px solid #49637d; border-radius: .5rem; background: #152f48; color: var(--cyan); font-weight: 750; }
.heading button { min-height: 2.4rem; padding: .3rem .8rem; }
ul { margin: 0; padding: 0; list-style: none; }
li button { --portrait: 3.1rem; display: flex; align-items: center; gap: .75rem; width: 100%; padding: .45rem .75rem; border-color: transparent; background: none; color: white; text-align: left; }
li button:enabled:hover { background: #12264a; }
li [aria-pressed=true] { border-color: #3d7a99; background: #163257; opacity: 1; }
span { min-width: 0; overflow-wrap: anywhere; }
strong { font: italic 900 1.1rem/1.2 var(--display); }
code { color: var(--muted); font: 600 .78rem var(--body); }
small { display: block; color: var(--muted); font-size: .8rem; }
em { color: var(--amber); font-style: normal; }
</style>
