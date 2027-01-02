<script setup lang="ts">
import { computed, onActivated, onDeactivated, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { defineAsyncComponent } from 'vue'
import { botName, screensFor } from '../bot-ui/memory'
import { sameAppearance } from '../bot-ui/look'
import { bodyOf } from '../bot-ui/chassis'
import ChassisPicker from '../workshop/ChassisPicker.vue'
import { profile, type Preferences } from '../guest'
import Icon from '../components/Icon.vue'
import { useSession } from '../session'
import Activity from '../components/Activity.vue'
import Workshop from '../workshop/Workshop.vue'
import { noAccounts, putOn, shownLook, useAccess } from '../workshop/entitlements'
import Portrait from '../shell/Portrait.vue'
import { useReplay } from '../shell/replay'
import type { StageRenderer } from '../stage/stage'
import { useGuestView } from '../shell/guestView'
import NetworkInspector from '../inspector/NetworkInspector.vue'
import AccountInvite from '../shell/AccountInvite.vue'
import BotChooser from '../shell/BotChooser.vue'
import JumpBar from '../shell/JumpBar.vue'
import StartOver from '../shell/StartOver.vue'
import { naming } from '../shell/freshStart'
import { lifetimeWords } from '../shell/lifetime'
import { saveLabel } from '../shell/saveLabel'
import TrainingBar from '../shell/TrainingBar.vue'

const props = defineProps<Preferences & { use2d?: boolean }>()
const emit = defineEmits<{ renderer: [mode?: StageRenderer | 'starting'] }>()
const Accounts = import.meta.env.MODE === 'accounts' ? defineAsyncComponent(() => import('../accounts/Accounts.vue')) : undefined
const session = useSession()
const rename = ref('')
watch(() => session.name, name => { rename.value = name }, { immediate: true })
const renameLocked = computed(() => session.active || session.switching || ['loading', 'failed'].includes(session.memory.status))
function saveName() {
  const name = botName(rename.value)
  if (!name || renameLocked.value) return
  if (session.memory.selected) session.renameBot(name)
  else session.draftName = name
  rename.value = session.name
}
const guest = useGuestView()
const route = useRoute()
const router = useRouter()
const tabs = ['bot', 'record', 'workshop'] as const
const tab = computed(() => tabs.find(name => name === route.name) ?? last.value)
const last = ref<typeof tabs[number]>('bot')
watch(() => route.name, name => { last.value = tabs.find(item => item === name) ?? last.value }, { immediate: true })

const t = computed(() => props.lang === 'fr' ? {
  tabs: { bot: 'Cerveau', record: 'Bilan', workshop: 'Atelier' }, pages: 'Pages du bot', learn: 'Comment Pip apprend', unread: 'Bot non ouvert', wear: 'Mettre ce style sur', worn: 'Style porté par', wearing: 'le porte.', waiting: 'ne le porte pas encore.', draft: 'Style du profil sur cet appareil', screens: 'écrans débloqués',
  yours: 'votre bot', unnamed: 'Votre bot doit d’abord avoir un nom valide.', fixName: 'Corriger le nom du bot',
} : {
  tabs: { bot: 'Brain', record: 'Record', workshop: 'Workshop' }, pages: 'Bot pages', learn: 'How Pip learns', unread: 'Bot not opened', wear: 'Put this look on', worn: 'Look worn by', wearing: 'is wearing it.', waiting: 'isn’t wearing it yet.', draft: 'Profile look on this device', screens: 'screens unlocked',
  yours: 'your bot', unnamed: 'Your bot needs a valid name first.', fixName: 'Fix the bot’s name',
})
const replay = useReplay()
const meta = computed(() => session.memory.selected)
const bodyHint = computed(() => {
  if (session.active) return 'training'
  if (guest.status === 'checking' || session.memory.status === 'loading') return 'loading'
  if (guest.status === 'blocked' || session.incompatibleSave || session.memory.status === 'failed' || session.memory.issue) return 'blocked'
  if (!session.name) return 'nameless'
  if (!meta.value) return 'choose'
  return session.accountSlot ? 'garage' : 'guest'
})
const saved = computed(() => saveLabel(session, guest.status, props.lang))
// A save that did not open has no name to show, unless the store could read it.
const title = computed(() => meta.value?.name ?? session.guestSlot?.incompatible?.name
  ?? (guest.status === 'blocked' ? t.value.unread : session.name || 'Bot'))
// KeepAlive keeps this page mounted. Close the inspection whenever it is off screen.
const active = ref(true)
const content = ref<HTMLElement>()
// Guests can also keep a reusable copy of the outfit in the browser profile.
const signedIn = useAccess()
// The guest's own bot wears starters, even while someone is signed in.
const access = computed(() => session.guestSlot ? noAccounts : signedIn.value)
const wearing = computed(() => shownLook(session.look, access.value))
const savedLook = ref(session.accountSlot ? undefined : profile.read().look)
// A first profile copy already matches the bot. Inserting a new row above
// the editor on that click would move the controls under the pointer.
const hadProfileLook = ref(!!savedLook.value)
const next = computed(() => savedLook.value && putOn(savedLook.value, session.look, access.value))
const worn = computed(() => !!next.value && sameAppearance(shownLook(next.value, access.value), wearing.value))
// A save that didn't open can't change its look. The header says so.
const dressable = computed(() => guest.status !== 'blocked' && !session.incompatibleSave)
// A new bot can't take a look until its name is valid. The way to fix that replaces the button.
const nameless = computed(() => !session.name && !worn.value)
function fixName() {
  naming.value = true
  void router.push({ name: 'training', query: { panel: 'bot' } })
}
// The editor repeats the button below its save, where the player is. It appears
// when it's needed, then stays to say that the bot wears the look.
const offered = ref(false)
// Nobody knows what the bot wears until its save has been read. An empty name can still be fixed.
const needed = computed(() => !!next.value && !worn.value && (session.available || nameless.value))
// Another bot starts over. A new bot gets its ID from its first save in the middle of a level, and stays the same bot.
watch([() => meta.value?.id, needed] as const, ([id, now], [before]) => {
  offered.value = now || (offered.value && (id === before || session.active))
}, { immediate: true })
const workshop = ref<InstanceType<typeof Workshop>>()
function wear() {
  if (worn.value || !next.value) return
  session.applyLook(next.value)
  // A bot that couldn't take the look gets no cheer.
  if (worn.value) workshop.value?.celebrate()
}
// Only the workshop draws a scene here. Her flat portrait shows until 3D Pip is ready, and that is no failure.
const live = ref<boolean>()
watch((): StageRenderer | 'starting' | undefined => {
  if (tab.value !== 'workshop' || guest.status === 'choose') return
  if (live.value) return 'webgl2'
  return live.value === undefined && !props.use2d ? 'starting' : '2d'
}, mode => emit('renderer', mode), { immediate: true })
onActivated(() => {
  active.value = true
  savedLook.value = session.accountSlot ? undefined : profile.read().look
  hadProfileLook.value = !!savedLook.value
})
watch(tab, value => { if (value !== 'workshop') session.finishOutfit() })
onDeactivated(() => { active.value = false; session.finishOutfit() })
</script>

<template>
  <BotChooser v-if="guest.status === 'choose'" :lang class="u-mt-6" />
  <div v-else class="hub" :data-tab="tab">
    <Accounts v-if="Accounts && tab === 'workshop'" :lang slots-only />
    <header>
      <Portrait :look="wearing" />
      <div class="who">
        <h1><bdi>{{ title }}</bdi></h1>
        <p v-if="meta" :class="{ alarm: saved.alert }"><b>{{ meta.total }}</b> {{ lifetimeWords(meta.total, lang) }} <span>·</span> <b>{{ screensFor(meta.total) }}</b> {{ t.screens }} <span>·</span> #{{ meta.id.slice(-6) }} <span>·</span> {{ saved.text }}</p>
        <p v-else :class="{ alarm: saved.alert }">{{ saved.text }}</p>
      </div>
      <nav v-if="tab !== 'workshop'" :aria-label="t.pages">
        <RouterLink v-for="name in (['record', 'bot'] as const)" :key="name" :to="{ name }" :aria-current="tab === name ? 'page' : undefined">{{ t.tabs[name] }}</RouterLink>
      </nav>
    </header>
    <NetworkInspector class="page" :lang :reduced :open="active && tab === 'bot'">
      <RouterLink to="/learn" class="learn" data-testid="open-learn">{{ t.learn }}</RouterLink>
      <StartOver v-if="session.guestSlot" place="brain" :lang />
    </NetworkInspector>
    <!-- The network page brings its own section list. -->
    <JumpBar v-if="active && tab === 'record'" :content :lang :reduced />
    <div v-if="tab === 'record'" ref="content" class="record">
      <Activity :snapshot="replay.source ? replay.source.snapshot.value : session.snapshot" :history="session.history"
        :time-ms="replay.source?.timeMs.value ?? 0" :earlier-replay="replay.source?.earlierReplay.value"
        :inherited="meta || session.active ? session.origin > 0 : undefined" :replay-generation="replay.source?.generation.value ?? session.replayGeneration" :lang :reduced />
      <AccountInvite place="results" :lang class="next" />
    </div>
    <div v-if="tab === 'workshop' && dressable" class="identity">
      <form @submit.prevent="saveName">
        <label>{{ lang === 'fr' ? 'Nom du bot' : 'Bot name' }}
          <input :value="rename" @input="rename = ($event.target as HTMLInputElement).value" dir="auto" :disabled="renameLocked" :aria-invalid="!botName(rename)" @keydown.esc="rename = session.name">
        </label>
        <small v-if="!renameLocked && !botName(rename)" role="alert">{{ lang === 'fr' ? 'Utilisez de 1 à 24 caractères visibles.' : 'Use 1 to 24 visible characters.' }}</small>
        <button :disabled="!botName(rename) || renameLocked || botName(rename) === session.name">{{ lang === 'fr' ? 'Renommer' : 'Rename' }}</button>
      </form>
      <StartOver v-if="session.guestSlot" place="garage" :lang />
    </div>
    <div v-if="tab === 'workshop' && next && (hadProfileLook || offered) && !session.accountSlot" class="wear">
      <p>{{ t.draft }} <strong v-if="dressable && nameless">{{ t.unnamed }}</strong></p>
      <button v-if="dressable && nameless" type="button" class="fix" data-testid="hub-name" @click="fixName">{{ t.fixName }}</button>
      <button v-else-if="dressable" type="button" data-testid="hub-look" :disabled="!session.available" :aria-disabled="worn" @click="wear">
        <Icon v-if="worn" name="check" /><span>{{ worn ? t.worn : t.wear }} <bdi>{{ session.name || t.yours }}</bdi></span>
      </button>
    </div>
    <KeepAlive>
      <Workshop v-if="tab === 'workshop'" ref="workshop" :current="session.look" :private-slot="!!session.accountSlot" :editable="session.available"
        @dress="session.applyLook(putOn($event, session.look, access))" :lang :large :reduced :use2d :bot="meta?.id" :chassis="wearing.chassis" @live="live = $event" @saved="savedLook = profile.read().look">
        <TrainingBar :lang class="corner" />
        <template #roster>
          <p v-if="session.available" class="outfit-help">{{ lang === 'fr' ? 'Vos choix de tenue s’appliquent directement à ce bot.' : 'Outfit changes apply to this bot immediately.' }}</p>
          <ChassisPicker :lang :selected="bodyOf(wearing.chassis)" :disabled="!session.available"
            :locked="session.bodyLocked" :guidance="bodyHint" @choose="session.chooseChassis" />
        </template>
        <template #wearing>
          <template v-if="!session.accountSlot && next && dressable && nameless">{{ t.unnamed }}</template>
          <template v-else-if="!session.accountSlot && next && dressable && session.available"><bdi>{{ session.name }}</bdi> {{ worn ? t.wearing : t.waiting }}</template>
        </template>
        <template #wear>
          <button v-if="!session.accountSlot && next && dressable && offered && nameless" type="button" class="fix" data-testid="wear-name" @click="fixName">{{ t.fixName }}</button>
          <button v-else-if="!session.accountSlot && next && dressable && offered" type="button" data-testid="wear-look" :disabled="!session.available" :aria-disabled="worn" @click="wear">
            <Icon v-if="worn" name="check" /><span>{{ worn ? t.worn : t.wear }} <bdi>{{ session.name || t.yours }}</bdi></span>
          </button>
        </template>
      </Workshop>
    </KeepAlive>
    <TrainingBar v-if="tab !== 'workshop'" :lang />
  </div>
</template>

<style scoped>
.hub { --jump-bar: 3rem; }
.page { margin-top: 1.25rem; }
.learn { display: inline-flex; align-items: center; min-height: 2.75rem; padding: .4rem 1.1rem; border: 1px solid #3d7a99; border-radius: .5rem; background: #15304f; color: var(--cyan); font-weight: 800; text-decoration: none; }
.learn:hover { background: #1f4468; color: white; }
.record :deep(h2) { scroll-margin-top: calc(var(--jump-bar) + 1rem); }
header { --portrait: 5.5rem; display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 0 1.1rem; margin-bottom: 0; border-bottom: 1px solid var(--edge); }
.who { min-width: 0; }
h1 { margin: 0; font: italic 900 clamp(1.8rem, 4vw, 2.6rem)/1.05 var(--display); overflow-wrap: anywhere; }
header p { margin: .3rem 0 0; color: var(--muted); font-size: .9rem; } header p b { color: white; } header p span { color: #5c759f; }
header .alarm { color: var(--amber); }
header nav { grid-column: 1 / -1; display: flex; gap: .3rem; margin-top: .9rem; }
header nav a { position: relative; isolation: isolate; padding: .7rem 1.3rem .8rem; color: var(--muted); font: italic 900 1.12rem/1 var(--display); text-decoration: none; }
header nav a::before { content: ''; position: absolute; z-index: -1; inset: 0 .1rem -1px; transform: skewX(-12deg); border-radius: .35rem .35rem 0 0; }
header nav a:hover { color: white; }
header nav [aria-current] { color: white; } header nav [aria-current]::before { background: #1a3259; border-bottom: 3px solid var(--cyan); }
.next { margin-top: 1.5rem; }
.wear { display: flex; align-items: center; justify-content: space-between; gap: .75rem 1.5rem; margin-bottom: 1rem; }
.wear p { margin: 0; color: var(--muted); font-size: .9rem; }
.wear strong { color: var(--amber); }
.wear button { display: inline-flex; align-items: center; justify-content: center; gap: .4rem; min-height: 2.75rem; padding: .4rem 1.1rem; border: 1px solid #3d7a99; border-radius: .5rem; background: #15304f; color: var(--cyan); font-weight: 800; }
.wear button:enabled:hover:not([aria-disabled=true]) { background: #1f4468; color: white; } .wear [aria-disabled=true] { border-color: transparent; background: none; }
/* The editor shows the same buttons under its own save. */
.hub :is(.wear, .dw-wear) button:disabled { opacity: .55; pointer-events: none; }
.hub :is(.wear, .dw-wear) .fix { border-color: currentColor; background: #0d1d38; color: var(--amber); }
[data-tab=workshop] header { margin-bottom: 1.5rem; }
@media (min-width: 60rem) {
  header { --portrait: 5rem; }
  header nav { grid-column: 3; align-self: end; margin: 0; }
}
@media (max-width: 47rem) {
  .wear { flex-direction: column; align-items: stretch; }
  header { --portrait: 2.9rem; gap: 0 .75rem; margin-bottom: 0; }
  h1 { font-size: 1.6rem; }
  header nav { margin-top: .5rem; }
  [data-tab=workshop] header { margin-bottom: 1.1rem; }
  /* The Bot panel has these figures. Without them the tabs stay put between pages. */
  header p:not(.alarm) { display: none; }
  header nav a { flex: 1; text-align: center; padding-inline: .4rem; }
}
@media (forced-colors: active) {
  .hub :is(.wear, .dw-wear) button:is(:disabled, [aria-disabled=true]) { color: GrayText; opacity: 1; filter: none; }
}
.identity, .identity form { display: flex; flex-wrap: wrap; align-items: center; gap: .6rem; }
.identity { justify-content: space-between; margin-bottom: 1rem; }
.outfit-help { margin: 0 0 .8rem; color: var(--muted); font-size: .9rem; }
.identity label { font-weight: 800; }
.identity input, .identity button { max-width: 100%; padding: .6rem; border: 1px solid #426388; border-radius: .55rem; background: var(--deck); color: white; }
.identity button { color: var(--cyan); }
.identity input { width: 14rem; }
.identity button:disabled { opacity: .6; }
</style>
