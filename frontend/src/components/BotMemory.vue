<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useSession } from '../session'
import { botName, canRetrySave, screensFor } from '../bot-ui/memory'
import { useTabWarning } from '../bot-ui/tabWarning'
import type { Lang } from '../types'

const props = defineProps<{ lang: Lang }>()
const emit = defineEmits<{ resume: [] }>()
const session = useSession()
const bot = computed(() => session.memory.selected)
const editing = ref(false)
const draft = ref('')
const input = ref<HTMLInputElement>()
const rename = ref<HTMLButtonElement>()
const status = ref<HTMLElement>()
const unsaved = computed(() => session.memory.unsaved ?? [])
useTabWarning(session)
const value = computed({
  get: () => editing.value ? draft.value : session.draftName,
  set: (name: string) => {
    if (editing.value) draft.value = name
    else session.draftName = name
  },
})
const levelOrigin = computed(() => {
  if (session.active || !bot.value) return session.origin
  return bot.value.total - bot.value.generation
})
const unlocked = computed(() => session.plan && session.maxScreens > screensFor(session.origin))
const legacy = computed(() => session.active
  ? !session.plan?.route
  : bot.value && !bot.value.done && !bot.value.config.route)
const t = computed(() => props.lang === 'fr' ? {
  title: 'Mémoire du bot', choose: 'Bot enregistré', create: 'Nouveau bot', label: 'Nom du bot', edit: 'Renommer',
  apply: 'Valider', cancel: 'Annuler', invalid: 'Choisissez un nom de 1 à 24 caractères sans caractères de contrôle.',
  total: 'Générations au total', first: 'Premier niveau', prior: 'Acquis au départ', seed: 'Graine', training: 'entraînement',
  resume: 'Reprendre ce niveau', left: 'Générations restantes', plan: 'Reprend les réglages enregistrés et conserve le nombre de pilotes visibles.',
  legacy: 'La reprise conserve la grotte d’origine à un seul écran. Le nouveau parcours s’applique au niveau suivant.',
  unlocked: (count: number) => `Ce bot a débloqué des grottes de ${count} écrans. Vous pourrez choisir cette longueur au prochain niveau.`,
  local: 'Sauvegarde locale dès la première génération.', saving: 'Sauvegarde…', saved: 'Enregistré ici',
  loading: 'Lecture des sauvegardes…', tab: 'Cet onglet uniquement. Le navigateur n’a pas pu enregistrer la progression. Les sauvegardes précédentes restent intactes.',
  conflict: 'Un autre onglet a modifié ce bot. Cette progression reste dans cet onglet uniquement.',
  quota: 'Stockage saturé. Cette progression reste dans cet onglet uniquement.',
  list: 'Impossible de lire la liste des bots enregistrés. Vous pouvez continuer dans cet onglet.',
  retryList: 'Recharger la liste des bots', retrySave: 'Réessayer la sauvegarde', unsaved: 'Non enregistré',
  warning: 'Si vous fermez ou actualisez cet onglet, vous perdrez les modifications non enregistrées. Sur mobile, le navigateur peut fermer l’onglet sans prévenir.',
  missed: 'Dernière génération non sauvegardée. Toute sauvegarde précédente reste intacte.',
  failed: 'Impossible de charger ce bot. Réessayez ou choisissez un autre bot.', retry: 'Réessayer',
  incompatible: 'Cette sauvegarde est incompatible ou endommagée. Elle reste intacte. Choisissez un autre bot ou créez-en un.',
  help: 'Que garde mon bot ?',
  info: 'Chaque bot garde sa propre population, même les pilotes hors écran. Leurs acquis passent au niveau suivant. La mémoire à court terme (GRU) repart de zéro à chaque vol.',
  privacy: 'Les sauvegardes restent dans ce navigateur. Copier le style de l’atelier conserve le nom du bot et ne modifie pas le profil.',
} : {
  title: 'Bot memory', choose: 'Saved bot', create: 'New bot', label: 'Bot name', edit: 'Rename',
  apply: 'Apply', cancel: 'Cancel', invalid: 'Use 1–24 characters without control characters.',
  total: 'Lifetime generations', first: 'First level', prior: 'Generations inherited', seed: 'Seed', training: 'training',
  resume: 'Resume this level', left: 'Generations left', plan: 'Restores the saved settings and keeps your visible count.',
  legacy: 'Resuming keeps the original single-screen cave. The new route applies to the next level.',
  unlocked: (count: number) => `This bot unlocked ${count}-screen caves. You can choose that length for the next level.`,
  local: 'Saves here after the first generation.', saving: 'Saving…', saved: 'Saved here',
  loading: 'Reading local saves…', tab: 'This tab only. Browser saving failed. Earlier saves are unchanged.',
  conflict: 'Another tab changed this bot. Your progress stays in this tab only.',
  quota: 'Storage full. Your progress stays in this tab only.',
  list: 'Couldn’t read the saved bot list. You can keep training in this tab.',
  retryList: 'Retry loading bots', retrySave: 'Retry save', unsaved: 'Not saved',
  warning: 'If you close or reload this tab, you’ll lose unsaved changes. On mobile, the browser may close the tab without warning.',
  missed: 'Latest generation not saved. Any previous save is unchanged.',
  failed: 'Couldn’t load this bot. Try again or choose another bot.', retry: 'Retry',
  incompatible: 'This save is incompatible or damaged. It remains unchanged. Choose another bot or create a new one.',
  help: 'What does my bot keep?',
  info: 'Each bot keeps its own population, including pilots off screen. Their learning carries into the next level. Short-term memory (GRU) resets on every flight.',
  privacy: 'Saves stay in this browser. Copying a workshop look keeps this bot’s name and leaves your profile unchanged.',
})
const statusText = computed(() => {
  const { list, issue, status } = session.memory
  if (list) return list === 'retrying' ? t.value.loading : t.value.list
  return t.value[issue ?? status]
})

function select(event: Event) {
  editing.value = false
  void session.chooseBot((event.target as HTMLSelectElement).value)
}

function retry(kind: 'save' | 'list') {
  // The retry button can disappear as soon as the request starts.
  status.value?.focus()
  if (kind === 'save') void session.retrySave()
  else void session.retryList()
}

async function editName() {
  draft.value = bot.value?.name ?? ''
  editing.value = true
  await nextTick()
  input.value?.select()
}

async function closeEditor(apply: boolean) {
  if (apply && !botName(value.value)) return
  if (apply) session.renameBot(value.value)
  editing.value = false
  await nextTick()
  rename.value?.focus()
}

async function newBot() {
  editing.value = false
  await session.chooseBot('')
  await nextTick()
  input.value?.select()
}
watch(() => session.active, () => { editing.value = false })
</script>

<template>
  <section class="memory" data-testid="bot-memory" aria-labelledby="memory-title">
    <div class="row heading">
      <h3 id="memory-title">{{ t.title }}</h3>
      <button v-if="session.memory.id" data-testid="bot-new" :disabled="session.active" @click="newBot">+ {{ t.create }}</button>
    </div>
    <div v-if="session.memory.bots.length" class="row">
      <select :aria-label="t.choose" data-testid="bot-select" :disabled="session.active"
        :value="session.memory.id" @change="select">
        <option v-if="!session.memory.id" value="" disabled>{{ t.create }}</option>
        <option v-for="item in session.memory.bots" :key="item.id" :value="item.id">
          #{{ item.id.slice(-6) }} · {{ item.name }}{{ unsaved.includes(item.id) ? ' · ' + t.unsaved : '' }}
        </option>
      </select>
      <button v-if="bot && !editing" ref="rename" data-testid="bot-rename" :disabled="session.active || !session.available" @click="editName">{{ t.edit }}</button>
    </div>

    <template v-if="editing || (!session.memory.id && session.memory.status !== 'loading')">
      <label class="row">
        <span>{{ t.label }}</span>
        <input ref="input" v-model="value" type="text" dir="auto" data-testid="bot-name" autocomplete="off"
          :aria-invalid="!botName(value)" :disabled="session.active"
          @keydown.enter.prevent="editing && closeEditor(true)" @keydown.esc="editing && closeEditor(false)">
      </label>
      <p v-if="!botName(value)" role="alert">{{ t.invalid }}</p>
      <div v-if="editing" class="row">
        <button data-testid="bot-apply" :disabled="!botName(value)" @click="closeEditor(true)">{{ t.apply }}</button>
        <button @click="closeEditor(false)">{{ t.cancel }}</button>
      </div>
    </template>

    <div class="row counts">
      <span v-if="session.memory.status !== 'loading' && (bot || !session.memory.id)" data-testid="bot-total"
        :data-max-screens="session.maxScreens">{{ t.total }} · <b>{{ bot?.total ?? 0 }}</b></span>
      <span ref="status" class="status" tabindex="-1" data-testid="bot-status" :data-state="session.memory.status"
        :role="['failed', 'tab'].includes(session.memory.status) ? 'alert' : session.active ? undefined : 'status'">
        {{ statusText }}
      </span>
    </div>
    <p v-if="unsaved.length" role="alert" data-testid="bot-unsaved">{{ t.warning }}</p>
    <button v-if="session.memory.list" type="button" class="recover" data-testid="bot-retry-list"
      :disabled="session.memory.list === 'retrying'" @click="retry('list')">{{ t.retryList }}</button>
    <button v-if="bot && canRetrySave(session.memory) && !session.incompatibleSave" type="button"
      class="recover" data-testid="bot-retry-save" :disabled="session.memory.list === 'retrying'"
      @click="retry('save')">{{ t.retrySave }}</button>
    <p v-if="session.checkpointMissed" role="alert">{{ t.missed }}</p>
    <p v-if="unlocked" role="status" data-testid="bot-unlock">{{ t.unlocked(session.maxScreens) }}</p>
    <button v-if="session.memory.status === 'failed'" @click="session.chooseBot(session.memory.id)">{{ t.retry }}</button>
    <p v-if="bot || session.active" data-testid="bot-origin">
      {{ levelOrigin ? t.prior + ' · ' + levelOrigin : t.first }}
      · {{ t.seed }} {{ session.active ? session.seed : bot?.seed }} ({{ t.training }})
    </p>
    <template v-if="bot && !bot.done && !session.active && !editing && !session.incompatibleSave">
      <button class="recover" data-testid="bot-resume" :disabled="!session.canStart" @click="emit('resume')">{{ t.resume }}</button>
      <p>{{ t.left }} · {{ bot.config.generations - bot.generation }}<br>{{ t.plan }}</p>
    </template>
    <p v-if="legacy && !session.incompatibleSave" data-testid="bot-legacy">{{ t.legacy }}</p>
    <details>
      <summary>{{ t.help }}</summary>
      <p>{{ t.info }}</p><p>{{ t.privacy }}</p>
    </details>
  </section>
</template>

<style scoped>
.memory {
  display: grid;
  gap: .45rem;
  grid-template-columns: minmax(0, 1fr);
  margin-bottom: 1rem;
  padding-bottom: .85rem;
  border-bottom: 1px solid var(--line);
  overflow-wrap: anywhere;
  font-size: .82rem;
}
.row { display: flex; align-items: center; gap: .45rem; }
.heading, .counts { justify-content: space-between; flex-wrap: wrap; }
h3 { margin: 0; font: italic 900 1.05rem var(--display); }
input, select, button {
  min-height: 2.4rem;
  padding: .38rem .5rem;
  background: #0a162b;
  border: 1px solid #49637d;
  border-radius: .5rem;
  font-weight: 750;
}
input, select { flex: 1 1 5rem; min-width: 0; font-size: .93rem; }
input[aria-invalid=true] { border-color: var(--amber); }
button { color: var(--cyan); background: #152f48; }
button:enabled:hover { border-color: var(--cyan); }
:disabled { opacity: .7; }
.recover { border-color: var(--cyan); min-height: 2.75rem; }
p, .counts { color: var(--muted); margin: 0; }
b { color: white; font-variant-numeric: tabular-nums; }
.status, summary { color: var(--cyan); }
[role=alert] { color: var(--amber); }
summary { font-weight: 800; padding-block: .2rem; }
details p { margin-top: .5rem; }
</style>
