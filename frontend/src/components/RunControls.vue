<script setup lang="ts">
import { computed, nextTick, ref, useId } from 'vue'
import type { Config } from '../types'
import type { Lang } from '../guest'
import { useSession } from '../session'
import { canRetrySave } from '../bot-ui/memory'
import { inProgress } from '../performance/throughput'
import Icon from './Icon.vue'
import PerformanceReadout from './PerformanceReadout.vue'

const props = defineProps<{
  config: Config
  lang: Lang
  comparing: boolean
  fps?: number
  invalidRewards?: boolean
  pendingSetup?: 'seed' | 'budget'
}>()
const emit = defineEmits<{ compare: []; fixRewards: []; fixSetup: [] }>()
const session = useSession()
const primary = ref<HTMLButtonElement>()
const noticeId = useId()
defineExpose({ focus: () => primary.value?.focus() })
const t = computed(() => props.lang === 'fr' ? {
  ready: 'Entraînez', suffix: '', returning: 'Continuer avec', running: 'Entraînement', paused: 'En pause',
  fixSetup: { seed: 'Vérifier la graine du plan', budget: 'Vérifier le budget d’entraînement' },
  fixRewards: 'Corriger les récompenses avant de démarrer',
  done: 'Entraînement terminé', cancelled: 'Entraînement arrêté', failed: 'Entraînement interrompu',
  compare: 'Comparer les vols', start: 'Démarrer', pause: 'Pause', resume: 'Reprendre', cancel: 'Arrêter', again: 'Nouvel essai', next: 'Niveau suivant', retry: 'Réessayer',
  inherit: 'Le niveau suivant utilise la population entraînée de ce bot avec vos réglages actuels.',
  overwrite: 'La première génération sauvegardée remplace la population précédente. L’historique ne garde que les résultats.',
  history: 'L’historique ne garde que les résultats. Dès la première sauvegarde, la population précédente est perdue.',
  retrySave: 'La première génération remplace la population de cet onglet. Le jeu peut réessayer la sauvegarde automatiquement. La première sauvegarde du nouveau niveau remplace la population enregistrée de ce bot, s’il en a une. L’historique ne garde que les résultats enregistrés.',
  tab: 'La première génération remplace la population dans cet onglet uniquement. La sauvegarde reste intacte. L’historique ne permet pas de retrouver la progression non enregistrée.',
  recover: 'Pour continuer ce niveau, choisissez « Reprendre ce niveau » dans Mémoire du bot.',
  interrupted: 'Un nouveau niveau remplacera la sauvegarde après une génération. Vous pouvez aussi reprendre ce niveau dans Mémoire du bot.',
  local: 'Les pilotes s’entraînent sur cet appareil.',
  intro: 'Comparez ensuite les champions dans une grotte inédite.',
  chamber: 'Ils visent chaque point de contrôle lumineux dans l’ordre, puis l’arrivée. La hauteur des portes varie selon la salle.',
  starter: 'Pour cet échauffement, les portes occupent toute la hauteur de la grotte. Même les débutants peuvent finir.',
  loading: 'Préparation de la première grotte…', pilots: 'pilotes évalués', generation: 'Génération',
  complete: 'générations terminées', replace: 'Un nouvel essai remplacera ces résultats.', seed: 'Graine', training: 'entraînement',
  incompatible: 'Cette sauvegarde est incompatible avec les règles de cette version du jeu. Elle reste intacte. Choisissez un autre bot ou créez-en un dans Mémoire du bot.',
  failure: 'Vérifiez que votre navigateur accepte WebAssembly et les workers, puis réessayez.',
} : {
  ready: 'Teach', suffix: 'to fly', returning: 'Continue with', running: 'Training', paused: 'Training paused',
  fixSetup: { seed: 'Review plan seed', budget: 'Review training budget' },
  fixRewards: 'Fix reward values before starting',
  done: 'Training complete', cancelled: 'Training stopped', failed: 'Training interrupted',
  compare: 'Compare flights', start: 'Start training', pause: 'Pause training', resume: 'Resume', cancel: 'Stop', again: 'New run', next: 'Next level', retry: 'Try again',
  inherit: 'Next level uses this bot’s learned population and your current settings.',
  overwrite: 'The first saved generation replaces the previous population. History keeps results only.',
  history: 'History keeps results only. After the first save you can’t restore the previous population.',
  retrySave: 'The first generation replaces this tab’s population. The game may retry saving automatically. The first successful save of the new level replaces this bot’s stored population, if any. History keeps saved results only.',
  tab: 'The first generation replaces the population in this tab only. Any existing save stays unchanged. History can’t restore unsaved progress.',
  recover: 'To continue this level, choose Resume this level in Bot memory.',
  interrupted: 'A new level replaces this save after one generation. You can also resume it in Bot memory.',
  local: 'Pilots practise on this device.',
  intro: 'Then compare the champions in an unseen cave.',
  chamber: 'They aim for each glowing checkpoint in order, then the finish. Gate heights vary by chamber.',
  starter: 'This warm-up has full-height gates. Even untrained pilots can finish.',
  loading: 'Preparing the first cave…', pilots: 'pilots evaluated', generation: 'Generation',
  complete: 'generations complete', replace: 'A new run replaces these results.', seed: 'Seed', training: 'training',
  incompatible: 'This save is incompatible with this version’s game rules. Your save is unchanged. Choose or create another bot in Bot memory.',
  failure: 'Check that your browser allows WebAssembly and workers, then try again.',
})
const offerComparison = computed(() => !props.comparing && !session.active && !!session.snapshot?.comparison)
const blocked = computed(() => !session.canStart || !!props.pendingSetup || !!props.invalidRewards)
const introduction = computed(() => {
  const style = props.config.style
  const hint = style === 'chamber' || style === 'starter' ? t.value[style] : t.value.intro
  return t.value.local + ' ' + hint
})
const action = computed(() => !session.active && session.memory.selected ? 'next' : ({
  ready: 'start', running: 'pause', paused: 'resume', cancelled: 'again', done: 'again', failed: 'retry',
} as const)[session.phase])
const nextLevel = computed(() => {
  const memory = session.memory
  const saved = memory.selected
  if (!saved || session.active || session.incompatibleSave) return
  const recovery = saved.done ? '' : t.value.recover
  // An outstanding retry still has the unsaved copy until the write commits.
  if (canRetrySave(memory) || (memory.status === 'saving' && memory.unsaved?.includes(saved.id))) {
    return { warning: t.value.retrySave, recovery }
  }
  if (memory.status === 'tab') return { warning: t.value.tab, recovery }
  if (!saved.done && session.phase !== 'failed') {
    return { warning: t.value.history, recovery: t.value.interrupted }
  }
  return { warning: t.value.overwrite, recovery }
})
const completed = computed(() => session.snapshot?.generation ?? 0)
const total = computed(() => session.plan?.generations ?? props.config.generations)
const population = computed(() => session.plan?.population ?? props.config.population)
const measured = computed(() => inProgress(session.snapshot))
const progress = computed(() => Math.min(total.value, completed.value + measured.value / population.value))

function run() {
  if (session.phase === 'running') session.pause()
  else if (session.phase === 'paused') session.resume()
  else if (!blocked.value) session.start(props.config)
}
async function cancel() {
  session.cancel()
  await nextTick()
  primary.value?.focus()
}
</script>

<template>
  <div class="run-controls">
    <div class="report">
      <h1 :aria-live="session.phase === 'ready' ? 'off' : 'polite'" aria-atomic="true">
        <template v-if="session.phase === 'ready'">
          {{ session.memory.selected ? t.returning : t.ready }} <bdi>{{ session.name || 'Pip' }}</bdi>
          {{ session.memory.selected ? '' : t.suffix }}
        </template>
        <template v-else-if="session.active">{{ t[session.phase] }} · <bdi>{{ session.name }}</bdi></template>
        <template v-else>{{ t[session.phase] }}</template>
      </h1>
      <template v-if="session.active">
        <p v-if="!session.snapshot">{{ t.loading }}</p>
        <p v-else>
          {{ t.generation }} {{ Math.min(completed + 1, total) }}/{{ total }}
          · {{ measured }}/{{ population }} {{ t.pilots }}
        </p>
        <progress :value="progress" :max="total" :aria-label="t.complete" />
      </template>
      <p v-else-if="session.incompatibleSave" role="alert">{{ t.incompatible }}</p>
      <p v-else>
        <span v-if="session.phase === 'failed'" role="alert">{{ t.failure }} {{ session.error }}</span>
        <template v-else-if="session.phase !== 'ready'">
          {{ completed }}/{{ total }} {{ t.complete }} · {{ t.seed }} {{ session.seed }} ({{ t.training }})<br>
        </template>
        <span v-if="nextLevel" :id="noticeId" data-testid="next-level-notice" aria-live="polite" aria-atomic="true">
          {{ t.inherit }}
          <strong>{{ nextLevel.warning }}</strong>
          {{ nextLevel.recovery }}
        </span>
        <template v-else-if="session.phase !== 'failed'">{{ session.phase === 'ready' ? introduction : t.replace }}</template>
      </p>
    </div>
    <div class="actions u-flex u-items-center u-flex-wrap u-gap-2">
      <button v-if="offerComparison" type="button" class="launch" @click="emit('compare')">
        <Icon name="play" />{{ t.compare }}
      </button>
      <button v-if="pendingSetup && !session.active" type="button" class="cancel"
        data-testid="fix-setup" :data-pending="pendingSetup" @click="emit('fixSetup')">
        {{ t.fixSetup[pendingSetup] }}
      </button>
      <button v-else-if="invalidRewards && !session.active" type="button" class="cancel" @click="emit('fixRewards')">
        {{ t.fixRewards }}
      </button>
      <button ref="primary" type="button" :class="offerComparison ? 'cancel' : 'launch'" data-testid="training-action"
        :data-state="session.memory.status" :aria-describedby="nextLevel ? noticeId : undefined"
        :disabled="!session.active && blocked" @click="run">
        <Icon :name="action === 'pause' ? 'pause' : action === 'again' || action === 'retry' ? 'restart' : 'play'" />
        {{ t[action] }}
      </button>
      <button v-if="session.active" class="cancel" type="button" @click="cancel">{{ t.cancel }}</button>
    </div>
    <PerformanceReadout :fps :lang />
  </div>
</template>

<style scoped>
.run-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1rem 1.5rem;
  padding: clamp(1rem, 2.4cqi, 1.5rem);
  background: linear-gradient(110deg, #162e4f, #12223e 70%);
  border-top: 1px solid #416084;
}
.report { flex: 1 1 19rem; min-width: 0; overflow-wrap: anywhere; }
h1 { margin: 0; font: italic 900 clamp(1.5rem, 3.3cqi, 2.15rem)/1.1 var(--display); }
bdi { color: var(--amber); }
p { margin: .4rem 0 0; color: var(--muted); font-size: .92rem; max-width: 65ch; }
[role=alert] { display: block; color: #ffcbaf; }
.report strong { display: block; color: var(--amber); margin-block: .25rem; }
progress { display: block; width: 100%; height: .6rem; margin-top: .6rem; color: var(--cyan); }
.actions { min-width: 0; max-width: 100%; }
button {
  max-width: 100%;
  overflow-wrap: anywhere;
  min-height: 3.25rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: .55em;
  font-weight: 800;
  border-radius: .82rem;
  padding: .65em 1.3em;
}
.launch {
  color: #061c36;
  background: linear-gradient(#85f7ff, #4bdded);
  border: 1px solid #adfaff;
  box-shadow: 0 4px #1982a0, 0 9px 24px #35d7fb26;
  font-size: 1.03rem;
}
button:disabled { opacity: .6; }
.launch:enabled:hover { background: #a4fffa; }
.launch:active { transform: translateY(2px); }
.cancel { color: #e2edff; border: 1px solid #627d9e; background: #0e1e37; font-size: .94rem; }
.cancel:hover { background: #263b5c; }
@container flight (max-width: 42rem) {
  .actions { width: 100%; }
  .launch { flex: 1 1 auto; }
  button { padding-inline: .85em; }
}
@container flight (max-width: 22rem) {
  .cancel { flex: 1 1 auto; }
}
</style>
