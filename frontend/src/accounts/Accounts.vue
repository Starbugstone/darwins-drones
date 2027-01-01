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
const props = defineProps<{ lang: Lang }>()
const t = computed(() => words[props.lang])
const router = useRouter()
const game = useSession()
const account = useAccount()
const link = readLink()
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
const unsaved = computed(() => game.accountSlot && game.memory.unsaved?.length)
watch(previous, value => { nickname.value = value }, { immediate: true })

function show(mode?: Action) {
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
    const code = reason instanceof AccountError ? reason.message : reason instanceof DOMException && reason.name === 'DataError' ? 'invalid' : ''
    error.value = Object.hasOwn(t.value.errors, code) ? code as ErrorCode : 'unavailable'
  } finally {
    account.busy = game.switching = false
  }
}

function refresh() {
  return run(async () => {
    await account.refresh()
    if (!action.value && !user.value) show('signin')
  })
}
onMounted(() => { if (!account.session || user.value && !garage.value) void refresh() })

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
      return
    case 'confirm':
    case 'signin':
      account.setSession(await (action.value === 'confirm'
        ? request<Session>('account/confirmation', 'POST', { token: link?.token, password: secret })
        : request<Session>('session', 'POST', { email: email.value.trim(), password: secret })))
      email.value = ''
      show()
      await account.refresh()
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
  if (game.accountSlot && !game.canSwitch) return
  const result = deleting
    ? await account.request()<Session>('account/deletion', 'POST', { password: secret })
    : await account.request()<Session>('session', 'DELETE')
  account.setSession(result)
  show()
  if (deleting) notice.value = 'deleted'
  if (game.accountSlot) await game.switchLibrary()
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
    if (await account.train(slot, current)) await router.push({ name: 'training', query: { panel: 'bot' } })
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
  <section class="accounts" :aria-label="t.title">
    <p class="test">{{ t.privacy }}</p>
    <Privacy :lang />
    <p v-if="account.busy" role="status">{{ t.working }}</p>
    <p v-else-if="notice" role="status">{{ t[notice] }}</p>
    <div v-if="error" role="alert">
      {{ t.errors[error] }}
      <button v-if="error === 'invalid_csrf' || error === 'not_signed_in'" @click="reload">{{ t.reload }}</button>
      <button v-else-if="!account.session || user && !garage" @click="refresh">{{ t.retry }}</button>
    </div>
    <fieldset v-if="account.session" :disabled="account.busy">
      <div v-if="!auth && user" class="row">
        <h2>{{ t.garage }}</h2><bdi>{{ user.email }}</bdi>
        <button :disabled="!!game.accountSlot && !game.canSwitch" @click="run(() => leave())">{{ t.logout }}</button>
      </div>
      <p v-if="!game.canSwitch && user">{{ unsaved ? t.lost : t.wait }}</p>
      <button v-if="unsaved && !game.active && !game.memory.saving" class="danger" @click="discard">{{ t.discard }}</button>
      <div v-if="!auth && user && !action" class="columns">
        <article v-if="garage">
          <div class="row">
            <strong>{{ garage.bots.length }} / 5 {{ t.slots }}</strong>
            <span>{{ (used / 1e6).toFixed(1) }} / 100 {{ lang === 'fr' ? 'Mo' : 'MB' }}</span>
            <button :disabled="!!game.memory.saving" @click="refresh">{{ t.refresh }}</button>
          </div>
          <p v-if="lang === 'fr'">Les bots normaux utilisent uniquement les cartes. Les anciens bots et ceux réglés à la main restent en catégorie Avancé. Les réglages avancés sont désactivés. Le défi mensuel est fermé et aura un classement par catégorie.</p>
          <p v-else>Normal bots train with cards only. Older bots and bots trained with manual settings stay in Advanced. Advanced settings are disabled. The monthly challenge is closed and will have a separate leaderboard for each division.</p>
          <meter :value="used" max="100000000" :aria-label="t.garage" />
          <p v-if="!garage.bots.length">{{ t.empty }}</p>
          <ul>
            <li v-for="bot in garage.bots" :key="bot.revision" class="row">
              <strong>{{ bot.slot }} · <bdi>{{ label(bot.name) }}</bdi></strong>
              <small>{{ (size(bot) / 1e6).toFixed(1) }} {{ lang === 'fr' ? 'Mo' : 'MB' }}</small>
              <button :disabled="!game.canSwitch" @click="train(bot.slot, bot)">{{ t.train }}</button>
              <button class="danger" :disabled="!game.canSwitch" @click="release(bot)">{{ t.release }}…</button>
            </li>
          </ul>
          <div class="row">
            <button v-if="free" class="primary" :disabled="!game.canSwitch" @click="train(free)">+ {{ t.create }}</button>
            <button v-if="game.accountSlot" :disabled="!game.canSwitch" @click="run(() => game.switchLibrary())">{{ t.guest }}</button>
          </div>
          <p>{{ t.sync }}</p>
          <p>{{ t.local }}</p>
        </article>
        <article>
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
            <button v-for="mode in (['change', 'export', 'remove'] as const)" :key="mode" :disabled="!!game.accountSlot && !game.canSwitch"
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
          <template v-if="action === 'remove'">
            <p class="danger">{{ t.warning }}</p>
            <label class="row"><input v-model="agreed" type="checkbox" required>{{ t.agree }}</label>
          </template>
          <div class="row">
            <button type="submit" class="primary" data-testid="account-submit" :disabled="!!game.accountSlot && !game.canSwitch">{{ t[action] }}</button>
            <button v-if="action !== 'signin'" type="button" @click="show()">{{ t.cancel }}</button>
          </div>
        </form>
        <div v-if="action === 'signin'" class="row settings">
          <button @click="show('signup')">{{ t.signup }}</button>
          <button @click="show('ask')">{{ t.forgot }}</button>
        </div>
        <p v-if="auth">{{ t.local }}</p>
      </article>
    </fieldset>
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
</style>
