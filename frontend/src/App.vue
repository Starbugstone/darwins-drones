<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import { PopoverRoot, PopoverTrigger, PopoverContent, PopoverClose, PopoverPortal } from 'reka-ui'
import Icon from './components/Icon.vue'
import Notices from './notices/Notices.vue'
import { useDisplayPreferences } from './displayPreferences'
import { useSession } from './session'
import type { StageRenderer } from './stage/stage'
import mark from '../../arcade/art/mark.svg'

const session = useSession()
const route = useRoute()
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const browserLang = /^fr(?:-|$)/i.test(navigator.language) ? 'fr' : 'en'
const { lang, large, reduced, use2d, syncMotion } = useDisplayPreferences(browserLang, motion.matches)
const renderer = ref<StageRenderer>()
const displayOpen = ref(false)
const main = ref<HTMLElement>()
const destinations = ['training', 'workshop', 'profile'] as const
const t = computed(() => lang.value === 'fr' ? {
  skip: 'Aller au contenu', nav: 'Navigation principale', training: 'Entraînement', workshop: 'Atelier',
  profile: 'Profil', settings: 'Affichage', language: 'Langue', large: 'Agrandir le texte', reduced: 'Réduire les animations',
  use2d: 'Utiliser le rendu 2D', graphicsHint: 'À essayer si la lecture est saccadée.',
  webgl: 'WebGL 2 actif.', canvas: 'Rendu 2D actif.', fallback: 'WebGL indisponible. Rendu 2D actif.', off: 'Aucune scène active.',
  close: 'Fermer', running: 'En cours', paused: 'En pause',
} : {
  skip: 'Skip to content', nav: 'Main navigation', training: 'Training', workshop: 'Workshop',
  profile: 'Profile', settings: 'Display settings', language: 'Language', large: 'Larger text', reduced: 'Reduced motion',
  use2d: 'Use 2D graphics', graphicsHint: 'Try this if playback stutters.',
  webgl: 'WebGL 2 active.', canvas: '2D graphics active.', fallback: 'WebGL unavailable. Using 2D graphics.', off: 'No active scene.',
  close: 'Close', running: 'In progress', paused: 'Paused',
})

function reportRenderer(mode?: StageRenderer) { renderer.value = mode }
const graphicsStatus = computed(() => {
  if (!renderer.value) return t.value.off
  if (renderer.value === 'webgl2') return t.value.webgl
  return use2d.value ? t.value.canvas : t.value.fallback
})

function motionChanged() { syncMotion(motion.matches) }
motion.addEventListener('change', motionChanged)
onBeforeUnmount(() => {
  motion.removeEventListener('change', motionChanged)
  session.cancel()
})
watchEffect(() => {
  document.documentElement.lang = lang.value
  document.documentElement.toggleAttribute('data-large', large.value)
  document.documentElement.toggleAttribute('data-reduced', reduced.value)
  const page = destinations.find(name => name === route.name) ?? 'training'
  document.title = t.value[page] + ' · Darwin’s Drones'
})
watch(() => route.name, async (_, previous) => {
  if (!previous) return
  await nextTick()
  main.value?.focus({ preventScroll: true })
})
</script>

<template>
  <a class="skip" href="#content" @click.prevent="main?.focus()">{{ t.skip }}</a>
  <header class="masthead">
    <div class="shell mast-inner">
      <RouterLink class="brand u-inline-flex u-items-center" to="/">
        <img :src="mark" width="56" height="42" alt="">
        <span>Darwin’s <strong>Drones</strong></span>
      </RouterLink>
      <nav :aria-label="t.nav" class="u-flex">
        <RouterLink v-for="name in destinations" :key="name" :to="{ name }">
          <Icon :name />{{ t[name] }}
          <span v-if="name === 'training' && session.active && route.name !== name" class="nav-state">
            {{ session.phase === 'paused' ? t.paused : t.running }}
          </span>
        </RouterLink>
      </nav>
      <div class="tools u-flex u-items-center">
        <div class="languages u-flex" role="group" :aria-label="t.language">
          <button v-for="locale in (['en', 'fr'] as const)" :key="locale" :lang="locale"
            :aria-label="locale === 'en' ? 'English' : 'Français'" :aria-pressed="lang === locale"
            @click="lang = locale">{{ locale.toUpperCase() }}</button>
        </div>
        <PopoverRoot v-model:open="displayOpen">
          <PopoverTrigger class="display-button" :aria-label="t.settings" :title="t.settings"><Icon name="settings" /></PopoverTrigger>
          <PopoverPortal>
            <PopoverContent class="preferences" align="end" :side-offset="10" :collision-padding="12" :aria-label="t.settings">
              <div class="u-flex u-items-center u-justify-between">
                <strong>{{ t.settings }}</strong>
                <PopoverClose :aria-label="t.close" class="display-button"><Icon name="close" /></PopoverClose>
              </div>
              <label><input v-model="large" type="checkbox">{{ t.large }}</label>
              <label><input v-model="reduced" type="checkbox">{{ t.reduced }}</label>
              <label>
                <input v-model="use2d" type="checkbox" data-testid="use-2d" aria-describedby="graphics-hint graphics-status">
                {{ t.use2d }}
              </label>
              <div class="graphics-info">
                <p id="graphics-hint">{{ t.graphicsHint }}</p>
                <p id="graphics-status" role="status" data-testid="graphics-status" :data-renderer="renderer ?? 'off'">{{ graphicsStatus }}</p>
              </div>
            </PopoverContent>
          </PopoverPortal>
        </PopoverRoot>
      </div>
    </div>
  </header>
  <main id="content" ref="main" class="shell" tabindex="-1">
    <RouterView v-slot="{ Component }">
      <KeepAlive>
        <component :is="Component" :key="route.name" :lang :reduced :large
          v-bind="route.name === 'training' ? { use2d, displayOpen, onRenderer: reportRenderer } : {}" />
      </KeepAlive>
    </RouterView>
  </main>
  <Notices :lang />
</template>
