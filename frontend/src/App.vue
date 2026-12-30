<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { PopoverRoot, PopoverTrigger, PopoverContent, PopoverClose, PopoverPortal } from 'reka-ui'
import Icon from './components/Icon.vue'
import Portrait from './shell/Portrait.vue'
import ReleaseBot from './shell/ReleaseBot.vue'
import { useGuestView } from './shell/guestView'
import { creditsHash } from './shell/credits'
import { naming } from './shell/freshStart'
import { trainingLink } from './shell/panel'
import Notices from './notices/Notices.vue'
import { useDisplayPreferences } from './displayPreferences'
import { useSession } from './session'
import { useTabWarning } from './bot-ui/tabWarning'
import type { StageRenderer } from './stage/stage'
import mark from '../../arcade/art/mark.svg'

const session = useSession()
const guest = useGuestView()
const route = useRoute()
const router = useRouter()
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const browserLang = /^fr(?:-|$)/i.test(navigator.language) ? 'fr' : 'en'
const { lang, large, reduced, use2d, health, syncMotion } = useDisplayPreferences(browserLang, motion.matches)
const displayOpen = ref(false)
const main = ref<HTMLElement>()
const notices = ref<InstanceType<typeof Notices>>()
const destinations = ['training', 'bot', 'record', 'workshop', 'profile'] as const
// The three bot pages share one kept-alive hub, so switching tabs keeps its state.
const pageKey = computed(() => ['bot', 'record', 'workshop'].includes(String(route.name)) ? 'hub' : String(route.name))
// Each page reports its own scene. A page that was put away can still report after the next one opens.
const scenes = ref<Record<string, StageRenderer | 'starting' | undefined>>({})
const showTraining = (mode?: StageRenderer) => { scenes.value.training = mode }
const showHub = (mode?: StageRenderer | 'starting') => { scenes.value.hub = mode }
const renderer = computed(() => scenes.value[pageKey.value])
// Every page needs the selection, including a reload that opens on the bot page.
void session.chooseBot()
// Any page can hold unsaved progress, including one opened by its own address.
useTabWarning(session)
const t = computed(() => lang.value === 'fr' ? {
  skip: 'Aller au contenu', nav: 'Navigation principale', training: 'Entraînement', workshop: 'Atelier', bot: 'Cerveau du bot', record: 'Bilan du bot', credits: 'Crédits et licences',
  profile: 'Profil', settings: 'Affichage', language: 'Langue', large: 'Agrandir le texte', reduced: 'Réduire les animations', health: 'Afficher la barre de vie',
  use2d: 'Utiliser le rendu 2D', graphicsHint: 'À essayer si la lecture est saccadée.',
  webgl: 'WebGL 2 actif.', canvas: 'Rendu 2D actif.', fallback: 'WebGL indisponible. Rendu 2D actif.', off: 'Aucune scène active.',
  close: 'Fermer', pick: 'Choisir un bot', running: 'En cours', paused: 'En pause',
} : {
  skip: 'Skip to content', nav: 'Main navigation', training: 'Training', workshop: 'Workshop', bot: 'Bot brain', record: 'Bot record', credits: 'Credits and licenses',
  profile: 'Profile', settings: 'Display settings', language: 'Language', large: 'Larger text', reduced: 'Reduced motion', health: 'Show health bar',
  use2d: 'Use 2D graphics', graphicsHint: 'Try this if playback stutters.',
  webgl: 'WebGL 2 active.', canvas: '2D graphics active.', fallback: 'WebGL unavailable. Using 2D graphics.', off: 'No active scene.',
  close: 'Close', pick: 'Choose a bot', running: 'In progress', paused: 'Paused',
})

const graphicsStatus = computed(() => {
  if (!renderer.value) return t.value.off
  if (renderer.value === 'webgl2') return t.value.webgl
  // While 3D starts, a flat picture is on show and nothing has failed.
  return use2d.value || renderer.value === 'starting' ? t.value.canvas : t.value.fallback
})

function motionChanged() { syncMotion(motion.matches) }
motion.addEventListener('change', motionChanged)
// Also runs when the link is pressed again on the page it leads to.
const stopCredits = router.afterEach(async to => {
  if (to.hash !== creditsHash) return
  await nextTick()
  notices.value?.show()
})
// Any page can erase the bot. Training then opens its Bot panel on the new one's name.
function nameNewBot() {
  naming.value = true
  if (route.name !== 'training') void router.push({ name: 'training', query: { panel: 'bot' } })
}
onBeforeUnmount(() => {
  stopCredits()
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
watch(pageKey, async (_, previous) => {
  if (!previous || previous === 'undefined' || route.hash === creditsHash || naming.value) return
  await nextTick()
  main.value?.focus({ preventScroll: true })
})
</script>

<template>
  <a class="skip" href="#content" @click.prevent="main?.focus()">{{ t.skip }}</a>
  <header class="masthead">
    <!-- Small screens show only the mark, so the link carries the name itself. -->
    <RouterLink class="brand" :to="trainingLink" aria-label="Darwin’s Drones">
      <img :src="mark" width="56" height="42" alt="">
      <span>Darwin’s <strong>Drones</strong></span>
    </RouterLink>
    <nav :aria-label="t.nav">
      <RouterLink :to="trainingLink" :class="{ on: pageKey === 'training' }" :aria-current="pageKey === 'training' ? 'page' : undefined">
        <Icon name="training" /><span>{{ t.training }}</span>
        <small v-if="session.active && pageKey !== 'training'" class="nav-state" :data-phase="session.phase"><span>{{ session.phase === 'paused' ? t.paused : t.running }}</span></small>
      </RouterLink>
      <RouterLink :to="{ name: 'bot' }" class="bot-link" :class="{ on: pageKey === 'hub' }" :aria-current="pageKey === 'hub' ? 'page' : undefined">
        <span v-if="guest.status === 'choose'" class="pick">{{ t.pick }}</span>
        <template v-else><Portrait :look="session.look" /><bdi>{{ session.name || 'Bot' }}</bdi></template>
      </RouterLink>
      <RouterLink :to="{ name: 'profile' }" class="profile-link" :class="{ on: pageKey === 'profile' }" :aria-label="t.profile" :aria-current="pageKey === 'profile' ? 'page' : undefined">
        <Icon name="profile" /><span>{{ t.profile }}</span>
      </RouterLink>
    </nav>
    <div class="tools">
      <div class="languages wide" role="group" :aria-label="t.language">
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
              <div class="languages narrow" role="group" :aria-label="t.language">
                <button v-for="locale in (['en', 'fr'] as const)" :key="locale" :lang="locale" :aria-pressed="lang === locale"
                  @click="lang = locale">{{ locale === 'en' ? 'English' : 'Français' }}</button>
              </div>
              <label><input v-model="large" type="checkbox">{{ t.large }}</label>
              <label><input v-model="reduced" type="checkbox">{{ t.reduced }}</label>
              <label><input v-model="health" type="checkbox" data-testid="show-health">{{ t.health }}</label>
              <label>
                <input v-model="use2d" type="checkbox" data-testid="use-2d" aria-describedby="graphics-hint graphics-status">
                {{ t.use2d }}
              </label>
              <div class="graphics-info">
                <p id="graphics-hint">{{ t.graphicsHint }}</p>
                <p id="graphics-status" role="status" data-testid="graphics-status" :data-renderer="renderer ?? 'off'">{{ graphicsStatus }}</p>
              </div>
              <PopoverClose as-child><RouterLink :to="{ name: 'profile', hash: creditsHash }">{{ t.credits }}</RouterLink></PopoverClose>
            </PopoverContent>
          </PopoverPortal>
        </PopoverRoot>
    </div>
  </header>
  <main id="content" ref="main" :class="{ shell: pageKey !== 'training' }" tabindex="-1">
    <RouterView v-slot="{ Component }">
      <KeepAlive>
        <component :is="Component" :key="pageKey" :lang :reduced :large
          v-bind="route.name === 'training' ? { use2d, health, displayOpen, onRenderer: showTraining } : pageKey === 'hub' ? { use2d, onRenderer: showHub } : {}" />
      </KeepAlive>
    </RouterView>
  </main>
  <ReleaseBot :lang @released="nameNewBot" />
  <Notices v-if="pageKey !== 'training'" ref="notices" :lang />
</template>
