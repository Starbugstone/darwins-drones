<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { PopoverRoot, PopoverTrigger, PopoverContent, PopoverClose, PopoverPortal } from 'reka-ui'
import { defineAsyncComponent } from 'vue'
import SoundControls from './components/SoundControls.vue'
import Icon from './components/Icon.vue'
import SaveNotice from './components/SaveNotice.vue'
import Sheet from './components/Sheet.vue'
import SoundButton from './components/SoundButton.vue'
import SoundLevels from './components/SoundLevels.vue'
import SoundNote from './components/SoundNote.vue'
import DisplaySettings from './shell/DisplaySettings.vue'
import Portrait from './shell/Portrait.vue'
import ReleaseBot from './shell/ReleaseBot.vue'
import { useGuestView } from './shell/guestView'
import { creditsHash } from './shell/credits'
import { idleEscape } from './shell/escape'
import { naming } from './shell/freshStart'
import { lifetimeWords } from './shell/lifetime'
import { useCompact } from './shell/media'
import { trainingLink, usePanel } from './shell/panel'
import { saveLabel } from './shell/saveLabel'
import Notices from './notices/Notices.vue'
import { useDisplayPreferences } from './displayPreferences'
import { useSession } from './session'
import { useTabWarning } from './bot-ui/tabWarning'
import type { StageRenderer } from './stage/stage'
import { spareStages } from './workshop/stages'
import { places } from './setup/places'
import mark from '../../arcade/art/mark.svg'

const session = useSession()
const Accounts = import.meta.env.MODE === 'accounts' ? defineAsyncComponent(() => import('./accounts/Accounts.vue')) : undefined
const loading = ref(true)
const mixerOpen = ref(false)
const guest = useGuestView()
const route = useRoute()
const router = useRouter()
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const browserLang = /^fr(?:-|$)/i.test(navigator.language) ? 'fr' : 'en'
const { lang, large, reduced, use2d, health, autoSwitch, syncMotion } = useDisplayPreferences(browserLang, motion.matches)
const displayOpen = ref(false)
// Small screens get a short top bar. Its menu is a sheet, which every page can open.
const compact = useCompact()
// The other layout has no such popover, so it couldn't say that it closed. The flight would stay silent.
watch(compact, () => { displayOpen.value = false })
// A device that needs 2D gets the memory of the kept stage at once.
watch(use2d, on => spareStages(!on), { immediate: true })
const { menu, open: sheetOpen, show, hide, clear, toggleMenu } = usePanel(compact)
const saved = computed(() => saveLabel(session, guest.status, lang.value))
const main = ref<HTMLElement>()
const notices = ref<InstanceType<typeof Notices>>()
const destinations = ['training', 'bot', 'record', 'workshop', 'profile', 'learn'] as const
// The three bot pages share one kept-alive hub, so switching tabs keeps its state.
const pageKey = computed(() => ['bot', 'record', 'workshop'].includes(String(route.name)) ? 'hub' : String(route.name))
// Each page reports its own scene. A page that was put away can still report after the next one opens.
const scenes = ref<Record<string, StageRenderer | 'starting' | undefined>>({})
const showTraining = (mode?: StageRenderer) => { scenes.value.training = mode }
const showHub = (mode?: StageRenderer | 'starting') => { scenes.value.hub = mode }
const renderer = computed(() => scenes.value[pageKey.value])
// Every page needs the selection, including a reload that opens on the bot page.
if (Accounts) void session.chooseBot().finally(() => { loading.value = false })
else void session.chooseBot()
// Any page can hold unsaved progress, including one opened by its own address.
useTabWarning(session)
const t = computed(() => lang.value === 'fr' ? {
  skip: 'Aller au contenu', nav: 'Navigation principale', training: 'Entraînement', workshop: 'Atelier', bot: 'Cerveau du bot', record: 'Bilan du bot', credits: 'Crédits et licences',
  profile: 'Profil', learn: 'Comment Pip apprend', settings: 'Affichage', language: 'Langue',
  close: 'Fermer', pick: 'Choisir un bot', running: 'En cours', paused: 'En pause',
  menu: 'Menu', yours: 'Votre bot', fresh: 'Nouveau bot', levels: 'Volumes du son',
} : {
  skip: 'Skip to content', nav: 'Main navigation', training: 'Training', workshop: 'Workshop', bot: 'Bot brain', record: 'Bot record', credits: 'Credits and licenses',
  profile: 'Profile', learn: 'How Pip learns', settings: 'Display settings', language: 'Language',
  close: 'Close', pick: 'Choose a bot', running: 'In progress', paused: 'Paused',
  menu: 'Menu', yours: 'Your bot', fresh: 'New bot', levels: 'Sound levels',
})
// On the page that the logo leads to, it closes every sheet the way it was opened. A new step would let Back open them again.
function toCave(event: MouseEvent) {
  if (!sheetOpen.value || route.name !== 'training' || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  void clear()
}
const destinationsMenu = computed(() => [
  { name: 'workshop', icon: 'workshop', label: 'Garage' },
  { name: 'record', icon: 'brain', label: lang.value === 'fr' ? 'Inspecter' : 'Inspect' },
  { name: 'learn', icon: 'results', label: lang.value === 'fr' ? 'Apprendre' : 'Learn' },
] as const)
const generation = computed(() => Math.min((session.snapshot?.generation ?? 0) + 1, session.plan?.generations ?? 0))
const away = computed(() => session.active && pageKey.value !== 'training')

function motionChanged() { syncMotion(motion.matches) }
motion.addEventListener('change', motionChanged)
// Also runs when the link is pressed again on the page it leads to.
const stopCredits = router.afterEach(async to => {
  // Opening the menu over the credits keeps their address.
  if (to.hash !== creditsHash || to.query.panel) return
  await nextTick()
  notices.value?.show()
})
// Deep links can arrive before the welcome screen gives way to the game.
watch(() => session.welcome, welcome => {
  if (!welcome && route.hash === creditsHash && !route.query.panel) notices.value?.show()
}, { flush: 'post' })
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
  <div v-if="Accounts && session.welcome" class="welcome">
    <section class="intro" :style="{ '--welcome-art': 'url(' + places.chamber + ')' }">
      <div class="brand"><img :src="mark" alt=""><span>Darwin’s <strong>Drones</strong></span></div>
      <div class="pitch">
        <Portrait :look="session.look" />
        <h1>{{ lang === 'fr' ? 'Apprenez à voler à un petit robot.' : 'Teach a tiny AI brain to fly.' }}</h1>
        <p>{{ lang === 'fr' ? 'Choisissez ce qui rapporte des points et regardez vos pilotes progresser de grotte en grotte.' : 'Choose what earns points and watch your pilots learn, one cave at a time.' }}</p>
      </div>
      <p class="goal">{{ lang === 'fr' ? 'Défi mensuel · Fermé pour le moment' : 'Monthly challenge · Currently closed' }}</p>
    </section>
    <main class="entry">
      <div class="languages" role="group" :aria-label="t.language">
        <button v-for="locale in (['en', 'fr'] as const)" :key="locale" :lang="locale" :aria-label="locale === 'en' ? 'English' : 'Français'" :aria-pressed="lang === locale" @click="lang = locale">{{ locale.toUpperCase() }}</button>
      </div>
      <div v-if="loading" role="status">{{ lang === 'fr' ? 'Chargement…' : 'Loading…' }}</div>
      <Accounts v-else v-slot="{ busy, playGuest }" :lang welcome>
        <button class="guest-entry" data-testid="play-guest" :disabled="busy" @click="playGuest">
          <Portrait :look="session.look" />
          <span v-if="session.memory.selected">{{ lang === 'fr' ? 'Continuer en invité' : 'Continue as guest' }} · <bdi>{{ session.name }}</bdi>
            <small>{{ session.memory.selected.total }} {{ lifetimeWords(session.memory.selected.total, lang) }}</small></span>
          <span v-else>{{ lang === 'fr' ? 'Jouer en invité' : 'Play as guest' }}</span>
          <Icon name="next" />
        </button>
      </Accounts>
    </main>
  </div>
  <template v-else>
  <a class="skip" href="#content" @click.prevent="main?.focus()">{{ t.skip }}</a>
  <!-- The top bar stays above a sheet, so Escape has to work from here too. -->
  <header class="masthead" :class="{ compact, above: sheetOpen }" @keydown.esc="sheetOpen && idleEscape($event) && hide()">
    <!-- Small screens show only the mark, so the link carries the name itself. -->
    <RouterLink class="brand" :to="trainingLink" :replace="sheetOpen" @click.capture="toCave" :aria-label="compact ? 'Darwin’s Drones · ' + t.training : 'Darwin’s Drones'"
      :aria-describedby="compact && away ? 'brand-state' : undefined" :aria-current="compact && pageKey === 'training' ? 'page' : undefined">
      <img :src="mark" width="56" height="42" alt="">
      <span>Darwin’s <strong>Drones</strong></span>
      <small v-if="compact && away" id="brand-state" class="nav-state" :data-phase="session.phase"><span>{{ session.phase === 'paused' ? t.paused : t.running }}</span></small>
    </RouterLink>
    <nav :aria-label="t.nav">
      <RouterLink v-if="!compact" :to="trainingLink" :class="{ on: pageKey === 'training' }" :aria-current="pageKey === 'training' ? 'page' : undefined">
        <Icon name="training" /><span>{{ lang === 'fr' ? 'Entraîner' : 'Train' }}</span>
        <small v-if="away" class="nav-state" :data-phase="session.phase"><span>{{ session.phase === 'paused' ? t.paused : lang === 'fr' ? 'Gén.' : 'Gen' }} {{ generation }}/{{ session.plan?.generations }}</span></small>
      </RouterLink>
      <template v-if="!compact">
        <RouterLink v-for="item in destinationsMenu" :key="item.name" :to="item.name === 'learn' ? '/learn' : { name: item.name }"
          :class="{ on: route.name === item.name || item.name === 'record' && route.name === 'bot' }"
          :aria-current="route.name === item.name || item.name === 'record' && route.name === 'bot' ? 'page' : undefined">
          <Icon :name="item.icon" /><span>{{ item.label }}</span>
        </RouterLink>
      </template>
      <RouterLink :to="{ name: 'workshop' }" :replace="sheetOpen" class="bot-link" :aria-label="guest.status === 'choose' ? t.pick : session.name || 'Bot'" :class="{ on: compact && route.name === 'workshop' }">
        <span v-if="guest.status === 'choose'" class="pick">{{ t.pick }}</span>
        <template v-else><Portrait :look="session.look" /><bdi>{{ session.name || 'Bot' }}</bdi></template>
      </RouterLink>
      <RouterLink v-if="!compact" :to="{ name: 'profile' }" class="profile-link" :class="{ on: pageKey === 'profile' }" :aria-label="t.profile" :aria-current="pageKey === 'profile' ? 'page' : undefined">
        <Icon name="profile" /><span>{{ t.profile }}</span>
      </RouterLink>
    </nav>
    <div v-if="compact" class="tools">
      <SoundButton class="round" :lang />
      <!-- A press on it keeps the focus in the open menu, so closing can hand it back. -->
      <button id="open-menu" type="button" class="round" :aria-label="t.menu" :title="t.menu" :aria-expanded="menu" aria-haspopup="dialog"
        @mousedown="menu && $event.preventDefault()" @click="toggleMenu"><Icon name="menu" /></button>
    </div>
    <div v-else class="tools">
      <SoundControls :lang :chassis="session.flightLook.chassis" @open="mixerOpen = $event" />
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
            <DisplaySettings v-model:large="large" v-model:reduced="reduced" v-model:health="health" v-model:auto-switch="autoSwitch" v-model:use2d="use2d" :lang :renderer />
            <PopoverClose as-child><RouterLink :to="{ name: 'profile', hash: creditsHash }">{{ t.credits }}</RouterLink></PopoverClose>
          </PopoverContent>
        </PopoverPortal>
      </PopoverRoot>
    </div>
  </header>
  <!-- The flight says this under its own slider, and the Workshop beside its own button. -->
  <SoundNote v-if="!['training', 'workshop'].includes(String(route.name))" :lang />
  <main id="content" ref="main" :class="{ shell: !['training', 'learn'].includes(pageKey) }" tabindex="-1" :inert="menu">
    <RouterView v-slot="{ Component }">
      <KeepAlive :key="session.libraryKey">
        <component :is="Component" :key="pageKey" :lang :reduced :large
          v-bind="route.name === 'training' ? { use2d, health, autoSwitch, displayOpen: displayOpen || menu || mixerOpen, onRenderer: showTraining } : pageKey === 'hub' ? { use2d, onRenderer: showHub } : {}" />
      </KeepAlive>
    </RouterView>
  </main>
  <Sheet :open="menu" :title="t.menu" :lang opener="open-menu" @close="hide">
    <!-- The page under the menu can't tell anyone while it's covered. -->
    <SaveNotice :lang data-testid="menu-save-notice" class="edge" @open-bot="router.replace({ name: 'training', query: { panel: 'bot' } })" />
    <div class="menu">
      <RouterLink replace :to="{ name: 'training', query: { panel: 'bot' } }" class="door" data-testid="menu-bot">
        <Portrait :look="session.look" />
        <span><strong>{{ guest.status === 'choose' ? t.pick : t.yours }}</strong>
          <small v-if="guest.status !== 'choose'"><bdi>{{ session.name || 'Bot' }}</bdi> · {{ session.memory.selected ? session.memory.selected.total + ' ' + lifetimeWords(session.memory.selected.total, lang, true) : t.fresh }}</small>
          <small :class="{ warn: saved.alert }">{{ saved.text }}</small></span>
      </RouterLink>
      <RouterLink v-for="item in destinationsMenu" :key="item.name" replace :to="item.name === 'learn' ? '/learn' : { name: item.name }" class="door"><Icon :name="item.icon" /><strong>{{ item.label }}</strong></RouterLink>
      <RouterLink replace :to="{ name: 'profile' }" class="door"><Icon name="profile" /><span><strong>{{ t.profile }}</strong></span></RouterLink>
      <h3>{{ t.settings }}</h3>
      <div class="languages narrow" role="group" :aria-label="t.language">
        <button v-for="locale in (['en', 'fr'] as const)" :key="locale" :lang="locale" :aria-pressed="lang === locale"
          @click="lang = locale">{{ locale === 'en' ? 'English' : 'Français' }}</button>
      </div>
      <DisplaySettings v-model:large="large" v-model:reduced="reduced" v-model:health="health" v-model:auto-switch="autoSwitch" v-model:use2d="use2d" :lang :renderer />
      <h3>{{ t.levels }}</h3>
      <SoundLevels :lang :chassis="pageKey === 'training' && session.plan ? session.plan.chassis : session.look.chassis" />
      <RouterLink replace :to="{ name: 'profile', hash: creditsHash }" class="more">{{ t.credits }}</RouterLink>
    </div>
  </Sheet>
  <ReleaseBot :lang @released="nameNewBot" />
  <Notices v-if="pageKey !== 'training'" ref="notices" :lang :inert="menu" />
  </template>
</template>
