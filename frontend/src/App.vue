<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import { PopoverRoot, PopoverTrigger, PopoverContent, PopoverClose, PopoverPortal } from 'reka-ui'
import Icon from './components/Icon.vue'
import { useSession } from './session'
import type { Lang } from './guest'
import mark from '../../arcade/art/mark.svg'
import exoLicense from '../../arcade/fonts/exo-2-LICENSE.txt?raw'
import manropeLicense from '../../arcade/fonts/manrope-LICENSE.txt?raw'

const session = useSession()
const route = useRoute()
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const reduced = ref(motion.matches)
const large = ref(false)
const lang = ref<Lang>(/^fr(?:-|$)/i.test(navigator.language) ? 'fr' : 'en')
const main = ref<HTMLElement>()
const destinations = ['training', 'workshop', 'profile'] as const
const t = computed(() => lang.value === 'fr' ? {
  skip: 'Aller au contenu', nav: 'Navigation principale', training: 'Entraînement', workshop: 'Atelier',
  profile: 'Profil', settings: 'Affichage', language: 'Langue', large: 'Agrandir le texte', reduced: 'Réduire les animations',
  close: 'Fermer', licenses: 'Licences des polices', running: 'En cours', paused: 'En pause',
} : {
  skip: 'Skip to content', nav: 'Main navigation', training: 'Training', workshop: 'Workshop',
  profile: 'Profile', settings: 'Display settings', language: 'Language', large: 'Larger text', reduced: 'Reduced motion',
  close: 'Close', licenses: 'Font licenses', running: 'In progress', paused: 'Paused',
})

function syncMotion() { reduced.value = motion.matches }
motion.addEventListener('change', syncMotion)
onBeforeUnmount(() => {
  motion.removeEventListener('change', syncMotion)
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
        <PopoverRoot>
          <PopoverTrigger class="display-button" :aria-label="t.settings" :title="t.settings"><Icon name="settings" /></PopoverTrigger>
          <PopoverPortal>
            <PopoverContent class="preferences" align="end" :side-offset="10" :collision-padding="12" :aria-label="t.settings">
              <div class="u-flex u-items-center u-justify-between">
                <strong>{{ t.settings }}</strong>
                <PopoverClose :aria-label="t.close" class="display-button"><Icon name="close" /></PopoverClose>
              </div>
              <label><input v-model="large" type="checkbox">{{ t.large }}</label>
              <label><input v-model="reduced" type="checkbox">{{ t.reduced }}</label>
              <details>
                <summary>{{ t.licenses }}</summary>
                <pre tabindex="0" lang="en">{{ exoLicense }}{{ manropeLicense }}</pre>
              </details>
            </PopoverContent>
          </PopoverPortal>
        </PopoverRoot>
      </div>
    </div>
  </header>
  <main id="content" ref="main" class="shell" tabindex="-1">
    <RouterView v-slot="{ Component }">
      <KeepAlive>
        <component :is="Component" :key="route.name" :lang :reduced :large />
      </KeepAlive>
    </RouterView>
  </main>
</template>
