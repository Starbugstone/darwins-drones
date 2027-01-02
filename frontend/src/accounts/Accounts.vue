<script setup lang="ts">
import { computed, onDeactivated, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { botName } from '../bot-ui/memory'
import type { Lang } from '../types'
import { useSession } from '../session'
import { useAccount } from './account'
import { AccountError, type Session } from './api'
import { exportData, label, size, type Garage, type Slot } from './garage'
import { readLink } from './mail'
import Privacy from './Privacy.vue'
import { words } from './words'

type Action = 'signin' | 'signup' | 'ask' | 'confirm' | 'new-password' | 'change' | 'export' | 'remove'
type ErrorCode = keyof typeof words.en.errors
const props = defineProps<{ lang: Lang; welcome?: boolean; slotsOnly?: boolean }>()
const remember = ref(true)
const restoring = ref(false)
let cancelled = false
const t = computed(() => words[props.lang])
const router = useRouter()
const game = useSession()
const account = useAccount()
let link = props.slotsOnly ? undefined : readLink()
const action = ref<Action | undefined>(link?.action ?? (account.session && !account.session.user ? 'signin' : undefined))
const email = ref('')
const password = ref('')
const next = ref('')
const nickname = ref('')
const agreed = ref(false)
const error = ref<ErrorCode>()
const notice = ref<'sent' | 'changed' | 'saved' | 'deleted'>()
const user = computed(() => account.session?.user)
const garage = computed(() => account.garage)
const previous = computed(() => garage.value?.nickname ? label(garage.value.nickname) : '')
const free = computed(() => [1, 2, 3, 4, 5].find(n => !garage.value?.bots.some(bot => bot.slot === n)))
const used = computed(() => garage.value?.bots.reduce((bytes, bot) => bytes + size(bot), 0) ?? 0)
const auth = computed(() => !user.value || action.value === 'confirm' || action.value === 'new-password')
// Guest saves never belong to the account. Even a tab-only guest can sign out.
const canManage = computed(() => game.accountSlot ? game.canSwitch : !game.active && !game.memory.saving)
const unsaved = computed(() => game.accountSlot && game.memory.unsaved?.length)
watch(previous, value => { nickname.value = value }, { immediate: true })

function show(mode?: Action) {
  link = undefined
  password.value = next.value = ''
  agreed.value = false
  error.value = notice.value = undefined
  action.value = mode ?? (user.value ? undefined : 'signin')
}
onDeactivated(() => { password.value = next.value = ''; agreed.value = false })

async function run(work: () => Promise<unknown>) {
  if (account.busy) return
  account.busy = true
  game.switching = true
  error.value = notice.value = undefined
  try {
    await work()
  } catch (reason) {
    if (cancelled) return
    const code = reason instanceof AccountError ? reason.message : reason instanceof DOMException && reason.name === 'DataError' ? 'invalid' : ''
    if (props.welcome && !link && code === 'accounts_disabled') game.welcome = false
    error.value = Object.hasOwn(t.value.errors, code) ? code as ErrorCode : 'unavailable'
  } finally {
    if (!cancelled) account.busy = game.switching = false
  }
}

async function enter(automatic = false) {
  if (await account.resume(() => cancelled)) {
    game.accountsRequested = true
    if (!automatic) await router.replace({ name: 'training' })
    game.welcome = false
  }
}

function cancelForm() {
  show()
  if (props.welcome && user.value) void run(() => enter())
}

function refresh() {
  return run(async () => {
    if (props.welcome && !link) {
      restoring.value = true
      try { await enter(true) } finally { restoring.value = false }
    } else await account.refresh()
    if (!action.value && !user.value) show('signin')
  })
}
onMounted(() => {
  if (props.welcome && account.deleted) {
    notice.value = 'deleted'
    account.deleted = false
  }
  if ((!props.slotsOnly && !account.session) || (user.value && !garage.value)) void refresh()
})

async function openGarage() {
  game.accountsRequested = true
  await router.replace({ name: 'workshop' })
  game.welcome = false
}

function playGuest() {
  if (restoring.value) {
    cancelled = true
    account.busy = game.switching = false
  }
  game.welcome = false
  if (link) void router.replace({ name: 'training' })
}

async function submit() {
  const request = account.request()
  const lang = props.lang
  const secret = password.value
  const newPassword = next.value
  password.value = next.value = ''
  switch (action.value) {
    case 'signup':
    case 'ask':
      await request(action.value === 'signup' ? 'account' : 'password-reset', 'POST',
        { email: email.value.trim(), lang, password: action.value === 'signup' ? secret : undefined })
      show('signin')
      notice.value = 'sent'
      return
    case 'new-password':
      await request('password-reset', 'PUT', { token: link?.token, password: secret, lang })
      account.setSession(await account.request()<Session>('session'))
      show()
      notice.value = 'changed'
      if (props.welcome && user.value) await enter()
      return
    case 'confirm':
    case 'signin':
      account.setSession(await (action.value === 'confirm'
        ? request<Session>('account/confirmation', 'POST', { token: link?.token, password: secret, remember: remember.value })
        : request<Session>('session', 'POST', { email: email.value.trim(), password: secret, remember: remember.value })))
      email.value = ''
      show()
      await enter()
      return
    case 'change':
      account.setSession(await request<Session>('account/password', 'PUT', { currentPassword: secret, newPassword, lang }))
      show()
      notice.value = 'changed'
      return
    case 'export': {
      const file = await exportData(request, secret)
      const download = document.createElement('a')
      download.download = 'darwins-drones.json'
      download.href = URL.createObjectURL(file)
      download.click()
      setTimeout(() => URL.revokeObjectURL(download.href), 60000)
      show()
      return
    }
    case 'remove':
      if (agreed.value) await leave(true, secret)
  }
}

async function leave(deleting = false, secret = '') {
  if (!canManage.value) return
  const result = deleting
    ? await account.request()<Session>('account/deletion', 'POST', { password: secret })
    : await account.request()<Session>('session', 'DELETE')
  account.setSession(result)
  show()
  account.deleted = deleting
  if (game.accountSlot) await game.switchLibrary()
  await router.replace({ name: 'training' })
  game.welcome = true
}

function profile(clear = false) {
  if (clear && !window.confirm(t.value.clearAsk)) return
  void run(async () => {
    account.garage = await account.request()<Garage>('profile', clear ? 'DELETE' : 'PUT',
      { previous: previous.value, nickname: clear ? undefined : botName(nickname.value) })
    notice.value = 'saved'
  })
}

function train(slot: number, current?: Slot) {
  void run(async () => {
    if (game.accountSlot === slot && !props.welcome) {
      await router.push({ name: 'training', query: { panel: 'bot' } })
    } else if (await account.train(slot, current)) {
      game.welcome = false
      await router.push({ name: 'training', query: { panel: 'bot' } })
    }
  })
}

function release(bot: Slot) {
  if (!window.confirm(label(bot.name) + '\n' + t.value.releaseAsk)) return
  void run(async () => {
    account.garage = await account.request()<Garage>('garage', 'DELETE', { slot: bot.slot, revision: bot.revision })
    if (game.accountSlot === bot.slot) await game.switchLibrary()
  })
}

function discard() {
  if (window.confirm(t.value.lost)) void run(() => game.switchLibrary(undefined, true))
}
function reload() { location.reload() }
</script>

<template>
  <section v-if="!slotsOnly || user" class="accounts" :class="{ 'slots-only': slotsOnly }" :aria-label="t.title">
    <p v-if="account.busy" role="status">{{ t.working }}</p>
    <p v-else-if="notice" role="status">{{ t[notice] }}</p>
    <div v-if="error" role="alert">
      {{ t.errors[error] }}
      <button v-if="error === 'invalid_csrf' || error === 'not_signed_in'" @click="reload">{{ t.reload }}</button>
      <button v-else-if="welcome && user && garage && error === 'older_brain'" @click="openGarage">{{ t.garage }}</button>
      <button v-else-if="!account.session || user && (!garage || welcome)" @click="refresh">{{ t.retry }}</button>
    </div>
    <fieldset v-if="account.session" :disabled="account.busy">
      <div v-if="!auth && user && !welcome" class="row">
        <h2>{{ t.garage }}</h2><bdi>{{ user.email }}</bdi>
        <button :disabled="!canManage" @click="run(() => leave())">{{ t.logout }}</button>
      </div>
      <p v-if="!game.canSwitch && !account.busy">{{ unsaved ? t.lost : t.wait }}</p>
      <button v-if="unsaved && !game.active && !game.memory.saving" class="danger" @click="discard">{{ t.discard }}</button>
      <div v-if="!auth && user && !action && !welcome" class="columns">
        <article v-if="garage">
          <div class="row">
            <strong>{{ garage.bots.length }} / 5 {{ t.slots }}</strong>
            <span>{{ (used / 1e6).toFixed(1) }} / 100 {{ lang === 'fr' ? 'Mo' : 'MB' }}</span>
            <button :disabled="!!game.memory.saving" @click="refresh">{{ t.refresh }}</button>
          </div>
          <p v-if="slotsOnly" class="slot-help">{{ t.sync }}</p>
          <p v-else-if="lang === 'fr'">Les bots normaux utilisent uniquement les cartes. Les anciens bots et ceux réglés à la main restent en catégorie Avancé. Les réglages avancés sont désactivés. Le défi mensuel est fermé et aura un classement par catégorie.</p>
          <p v-else>Normal bots train with cards only. Older bots and bots trained with manual settings stay in Advanced. Advanced settings are disabled. The monthly challenge is closed and will have a separate leaderboard for each division.</p>
          <meter :value="used" max="100000000" :aria-label="t.garage" />
          <p v-if="!garage.bots.length">{{ t.empty }}</p>
          <ul v-if="slotsOnly" class="bay-list">
            <li v-for="n in 5" :key="n" :class="{ current: game.accountSlot === n }">
              <small>{{ lang === 'fr' ? 'Place' : 'Slot' }} {{ n }} {{ game.accountSlot === n ? ' · ' + t.active : '' }}</small>
              <template v-for="bot in garage.bots.filter(b => b.slot === n)" :key="bot.revision">
                <strong><bdi>{{ label(bot.name) }}</bdi></strong>
                <button :disabled="!game.canSwitch" @click="train(n, bot)">{{ t.train }} →</button>
                <button class="danger" :disabled="!game.canSwitch" @click="release(bot)">{{ t.release }}…</button>
              </template>
              <button v-if="!garage.bots.some(b => b.slot === n)" :disabled="!game.canSwitch" @click="train(n)">{{ game.accountSlot === n ? t.train + ' →' : '+ ' + t.create }}</button>
            </li>
          </ul>
          <ul v-else>
            <li v-for="bot in garage.bots" :key="bot.revision" class="row">
              <strong>{{ bot.slot }} · <bdi>{{ label(bot.name) }}</bdi></strong>
              <small>{{ (size(bot) / 1e6).toFixed(1) }} {{ lang === 'fr' ? 'Mo' : 'MB' }}</small>
              <button :disabled="!game.canSwitch" @click="train(bot.slot, bot)">{{ t.train }}</button>
              <button class="danger" :disabled="!game.canSwitch" @click="release(bot)">{{ t.release }}…</button>
            </li>
          </ul>
          <div class="row">
            <button v-if="free && !slotsOnly" class="primary" :disabled="!game.canSwitch" @click="train(free)">+ {{ t.create }}</button>
            <button v-if="game.accountSlot" :disabled="!game.canSwitch" @click="run(() => game.switchLibrary())">{{ t.guest }}</button>
          </div>
          <p v-if="!slotsOnly">{{ t.sync }}</p>
          <p>{{ t.local }}</p>
        </article>
        <article v-if="!slotsOnly">
          <form v-if="garage" @submit.prevent="profile()">
            <label>{{ t.nickname }}<input v-model="nickname" dir="auto" autocomplete="nickname" required></label>
            <small v-if="nickname && !botName(nickname)" role="alert">
              {{ lang === 'fr' ? 'Utilisez de 1 à 24 caractères visibles.' : 'Use 1 to 24 visible characters.' }}
            </small>
            <div class="row">
              <button :disabled="!botName(nickname) || botName(nickname) === previous || !!game.memory.saving">{{ t.save }}</button>
              <button v-if="previous" type="button" class="danger" :disabled="!!game.memory.saving" @click="profile(true)">{{ t.clear }}…</button>
            </div>
          </form>
          <div class="row settings">
            <button v-for="mode in (['change', 'export', 'remove'] as const)" :key="mode" :disabled="!canManage"
              :class="{ danger: mode === 'remove' }" @click="show(mode)">{{ t[mode] }}…</button>
          </div>
        </article>
      </div>
      <article v-if="action" class="credentials">
        <h2>{{ t[action] }}</h2>
        <p v-if="action === 'confirm'">{{ t.confirmHelp }}</p>
        <form :key="action" @submit.prevent="run(submit)">
          <label v-if="['signin', 'signup', 'ask'].includes(action)">{{ t.email }}
            <input v-model="email" type="email" autocomplete="username" required maxlength="180">
          </label>
          <label v-if="action !== 'ask'">{{ action === 'new-password' ? t.next : t.password }}
            <input v-model="password" type="password" required :autocomplete="['signup', 'new-password'].includes(action) ? 'new-password' : 'current-password'"
              :minlength="['signup', 'new-password'].includes(action) ? 12 : 1">
          </label>
          <label v-if="action === 'change'">{{ t.next }}<input v-model="next" type="password" autocomplete="new-password" minlength="12" required></label>
          <small v-if="['signup', 'new-password', 'change'].includes(action)">{{ t.length }}</small>
          <label v-if="action === 'signin' || action === 'confirm'" class="remember">
            <input v-model="remember" type="checkbox" name="remember">
            <span>{{ lang === 'fr' ? 'Rester connecté pendant 30 jours' : 'Remember me for 30 days' }}
              <small>{{ lang === 'fr' ? 'Décochez sur un appareil partagé.' : 'Uncheck on a shared device.' }}</small>
            </span>
          </label>
          <template v-if="action === 'remove'">
            <p class="danger">{{ t.warning }}</p>
            <label class="row"><input v-model="agreed" type="checkbox" required>{{ t.agree }}</label>
          </template>
          <div class="row">
            <button type="submit" class="primary" data-testid="account-submit" :disabled="auth ? !game.canSwitch : !canManage">{{ t[action] }}</button>
            <button v-if="action !== 'signin'" type="button" @click="cancelForm">{{ t.cancel }}</button>
          </div>
        </form>
        <div v-if="action === 'signin'" class="row settings">
          <button @click="show('signup')">{{ t.signup }}</button>
          <button @click="show('ask')">{{ t.forgot }}</button>
        </div>
        <p v-if="auth">{{ t.local }}</p>
      </article>
    </fieldset>
    <slot v-if="!game.accountSlot && (!user || !action || error || restoring || !game.canSwitch)" :busy="account.busy && !restoring" :playGuest="playGuest" />
    <template v-if="!slotsOnly">
      <p class="test">{{ t.privacy }}</p>
      <Privacy :lang />
    </template>
  </section>
</template>

<style scoped>
.accounts { color: white; margin-block: 1rem 2rem; overflow-wrap: anywhere; }
fieldset { padding: 0; min-width: 0; margin: 0; border: 0; }
h2 { font: italic 900 1.65rem/1.1 var(--display); margin: 0; }
p, small { color: var(--muted); line-height: 1.55; }
.test, [role=alert] { color: var(--amber); }
[role=status] { color: var(--plus); }
.columns { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 1rem; margin-top: 1rem; }
article { background: var(--panel); border: 1px solid var(--edge); border-radius: 1rem; padding: clamp(.85rem, 3vw, 1.6rem); }
.credentials { max-width: 34rem; background: linear-gradient(125deg, #162e54, var(--panel)); }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: .65rem; }
.settings { border-top: 1px solid var(--line); padding-top: 1rem; margin-top: 1.25rem; }
form { display: grid; gap: 1rem; margin-top: 1rem; }
label { display: grid; gap: .3rem; min-width: 0; }
input:not([type=checkbox]) { min-width: 0; width: 100%; padding: .6rem; color: white; background: var(--void); border: 1px solid #6784aa; border-radius: .5rem; }
button { min-height: 2.75rem; background: var(--deck); color: var(--cyan); border: 1px solid #496686; border-radius: .6rem; font-weight: 800; padding: .5rem .85rem; }
button.primary { color: var(--void); background: var(--cyan); }
button:hover:enabled { border-color: white; }
button:disabled { opacity: .58; }
.danger { color: var(--rose); }
meter { width: 100%; margin-top: .6rem; }
ul { padding: 0; }
li { padding: .65rem 0; border-top: 1px solid var(--line); }
li strong { flex: 1; min-width: min(8rem, 100%); }
@media (max-width: 56rem) { .columns { grid-template-columns: 1fr; } }
.remember { display: flex; align-items: center; gap: .65rem; cursor: pointer; }
.remember input { width: 1.15rem; height: 1.15rem; accent-color: var(--cyan); }
.remember small { display: block; }
.slots-only .columns { grid-template-columns: 1fr; }
.bay-list { display: grid; gap: .65rem; grid-template-columns: repeat(auto-fit,minmax(min(100%, 12rem),1fr)); }
.bay-list li { display: grid; gap: .4rem; align-content: center; text-align: center; padding: .8rem; border: 1px solid var(--edge); border-radius: .75rem; background: var(--void); }
.bay-list li.current { border-color: var(--cyan); background: #102c48; }
.bay-list .danger { font-size: .8rem; background: none; border: 0; min-height: 2rem; }
</style>
