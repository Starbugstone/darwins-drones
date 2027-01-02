<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowReactive, shallowRef } from 'vue'
import { roomKinds, turnCheckpoints } from '../rooms'
import type { Lang, RoomCard } from '../types'
import { labels } from './labels'
import { hasCavern, maxScreens, minScreens, nextUnlock } from './course'
import type { EarlierPlan } from './memories'
import { blueprint, describeRoom, editRooms, names, roomSummary, savedRooms, saveRooms, type Blueprint, type Draft, type Edit } from './roomBuilder'
import { useRoomPreview } from './roomPreview'
import RoomArt from './RoomArt.vue'
import RoomMap from './RoomMap.vue'
import HazardIcon from './HazardIcon.vue'
import Icon from '../components/Icon.vue'

const props = defineProps<{ initial: Blueprint; waypoints?: boolean; limit: number; lang: Lang; earlier: EarlierPlan[] }>()
const emit = defineEmits<{ close: []; apply: [route: Blueprint, waypoints: boolean] }>()
const dialog = ref<HTMLDialogElement>()
const library = ref<HTMLElement>()
const history = shallowReactive<Draft[]>([])
const draft = shallowRef<Draft>({ route: props.initial, index: 0 })
const route = computed(() => draft.value.route)
const index = computed(() => draft.value.index)
const active = computed(() => route.value.plan[index.value])
const { level, failed, redraw, example } = useRoomPreview(route)
const waypoints = ref(props.waypoints ?? true)
const zoom = ref(false)
const inserting = ref(false)
const canAdd = computed(() => route.value.rooms < props.limit)
const saved = shallowRef(savedRooms())
const status = ref<'saved' | 'error' | 'confirm'>()
const courses = computed(() => props.earlier.flatMap(({ config, total }) =>
  blueprint(config.route) ? [{ route: config.route, total }] : []))
const kinds = [...roomKinds, 'random'] as const
const levels = ['easy', 'medium', 'hard'] as const
const obstacles = ['none', 'ice', 'magma', 'thorns'] as const
const words = computed(() => labels[props.lang].plan)
const t = computed(() => props.lang === 'fr' ? {
  waypoints: 'Repères en grande caverne',
  guidance: 'Avec la carte Exploration, se rapprocher des passages entre les rochers rapporte des points. Cette aide disparaît à mi-entraînement.',
  title: 'Construire une grotte', cancel: 'Fermer sans appliquer', apply: 'Utiliser ce parcours', finish: 'Arrivée',
  fresh: 'Les cartes fixent le parcours. Les parois et les salles mystères varient à chaque vol.',
  example: 'Autre exemple', zoom: 'Voir la salle', whole: 'Toute la grotte',
  failed: 'Aperçu indisponible. Essayez un autre exemple.', wait: 'Dessin de la grotte…',
  room: 'Salle', duplicate: 'Dupliquer', remove: 'Retirer', earlier: 'Avancer', later: 'Reculer',
  shuffle: 'Mélanger', insert: 'Insérer après', replace: 'Remplacer la salle', add: 'Ajouter après la salle',
  rule: 'Un point entre les salles. Les lacets et le zigzag en ajoutent deux chacun.',
  unlock: 'salles débloquées', tight: 'Le mode difficile réduit la marge. Essayez le passage pour un long couloir étroit.',
  save: 'Enregistrer ici', load: 'Reprendre', confirm: 'Remplacer la copie ?', saved: 'Parcours enregistré dans ce navigateur.',
  error: 'Enregistrement indisponible. Vous pouvez encore utiliser le parcours.',
  reuse: 'Reprendre un niveau', gen: 'Gén.', choose: 'Choisissez une salle', locked: 'salles requises', stop: 'Annuler l’insertion',
} : {
  waypoints: 'Great cavern waypoints',
  guidance: 'Explorer gives credit for approaching gaps around the rocks. This help fades out halfway through training.',
  title: 'Build a cave', cancel: 'Close without applying', apply: 'Use this course', finish: 'Finish',
  fresh: 'The cards set the route. Walls and mystery rooms vary each flight.',
  example: 'Another example', zoom: 'Zoom to room', whole: 'Whole cave',
  failed: 'Preview unavailable. Try another example.', wait: 'Drawing the cave…',
  room: 'Room', duplicate: 'Duplicate', remove: 'Remove', earlier: 'Move earlier', later: 'Move later',
  shuffle: 'Shuffle', insert: 'Insert after', replace: 'Replace room', add: 'Add after room',
  rule: 'One checkpoint between rooms. Each hairpin or zigzag adds two more.',
  unlock: 'rooms unlocked', tight: 'Hard leaves less clearance. Try a hard passage for a long, tight squeeze.',
  save: 'Save here', load: 'Load saved', confirm: 'Replace saved copy?', saved: 'Course saved in this browser.',
  error: 'Couldn’t save here. You can still use this course.',
  reuse: 'Reuse a level', gen: 'Gen.', choose: 'Choose a room', locked: 'rooms needed', stop: 'Cancel insert',
})

onMounted(() => dialog.value?.showModal())
function apply() {
  dialog.value?.close()
  emit('apply', route.value, waypoints.value)
}
function select(i: number) {
  inserting.value = false
  draft.value = { route: route.value, index: i }
}
function change(next?: Draft) {
  if (!next) return
  history.push(draft.value)
  if (history.length > 50) history.shift()
  draft.value = next
  status.value = undefined
  inserting.value = false
}
function edit(action: Edit) {
  change(editRooms(draft.value, action, props.limit))
  keepFocus()
}
async function keepFocus() {
  const button = document.activeElement
  await nextTick()
  if (button instanceof HTMLButtonElement && button.disabled) {
    dialog.value?.querySelector<HTMLButtonElement>('.placed [aria-pressed=true]')?.focus()
  }
}
function undo() {
  const prior = history.pop()
  if (prior) draft.value = prior
  keepFocus()
  status.value = undefined
  inserting.value = false
}
function save() {
  if (saved.value && status.value !== 'confirm') {
    status.value = 'confirm'
    return
  }
  if (!saveRooms(route.value)) {
    status.value = 'error'
    return
  }
  saved.value = route.value
  status.value = 'saved'
}
function load(course?: Blueprint) {
  if (!course || course.rooms > props.limit) return
  const current = route.value
  if (course.seed === current.seed && course.rooms === current.rooms && course.plan.every((card, i) => {
    const other = current.plan[i]
    return card.stamp === other.stamp && card.kind === other.kind &&
      card.difficulty === other.difficulty && card.hazard === other.hazard
  })) return
  change({ route: course, index: 0 })
}
function reuse(event: Event) {
  const select = event.target as HTMLSelectElement
  load(courses.value.find(c => c.total === Number(select.value))?.route)
  select.value = ''
}
async function insert() {
  inserting.value = !inserting.value
  if (!inserting.value) return
  await nextTick()
  library.value?.querySelector('button')?.focus()
}
function place(kind: RoomCard['kind']) {
  edit(inserting.value ? { insert: kind } : { kind })
}
let drag: number | RoomCard['kind'] | undefined
function drop(i: number) {
  if (typeof drag === 'number' && drag !== i && route.value.plan[drag]) {
    const plan = route.value.plan.slice()
    plan.splice(i, 0, ...plan.splice(drag, 1))
    change({ route: { ...route.value, plan }, index: i })
  } else if (typeof drag === 'string') {
    change(editRooms({ route: route.value, index: i }, { kind: drag }, props.limit))
  }
  drag = undefined
}
</script>

<template>
  <dialog ref="dialog" :aria-label="t.title" data-testid="room-builder" :lang @close="emit('close')" @dragend="drag = undefined">
    <header>
      <h2>{{ t.title }}</h2>
      <button type="button" class="exit" :aria-label="t.cancel" @click="dialog?.close()"><Icon name="close" /></button>
    </header>
    <div class="scroll">
      <div class="summary">
        <div class="row counts" data-testid="room-counts" aria-live="polite">
          <strong>{{ roomSummary(route.plan, lang) }}</strong>
          <b><Icon name="results" />{{ t.finish }}</b>
          <span v-if="level">{{ level.timeLimitMs / 1000 }} s max</span>
        </div>
        <div class="map">
          <RoomMap v-if="level" :level :index :zoom :lang :example />
          <span v-else role="status">{{ failed ? t.failed : t.wait }}</span>
        </div>
      </div>
      <div class="arrange">
        <div class="row map-tools">
          <button type="button" data-testid="room-example" @click="redraw"><HazardIcon kind="random" />{{ t.example }}</button>
          <button type="button" :aria-pressed="zoom" @click="zoom = !zoom">{{ zoom ? t.whole : t.zoom }}</button>
        </div>
        <p>{{ t.fresh }}</p>
        <p v-if="level?.gateLimitsMs">{{ lang === 'fr' ? 'Temps par porte, arrivée comprise' : 'Time per gate, including the finish' }}
          · {{ level.gateLimitsMs.map(ms => ms / 1000 + ' s').join(' → ') }}</p>
        <label v-if="hasCavern(route.plan)" class="waypoints">
          <input v-model="waypoints" type="checkbox" data-testid="room-waypoints" />
          <span><strong>{{ t.waypoints }}</strong>{{ t.guidance }}</span>
        </label>
        <div class="placed">
          <button v-for="(card, i) of route.plan" :key="i" type="button" :data-room-index="i" :aria-pressed="index === i"
            :aria-label="(i+1) + '. ' + describeRoom(card, lang)" :title="describeRoom(card, lang)" draggable="true"
            @dragstart="drag = i" @dragover.prevent @drop.prevent="drop(i)" @click="select(i)">
            <RoomArt :kind="card.kind" />
            <span>{{ i + 1 }}<HazardIcon v-if="card.hazard !== 'none'" :kind="card.hazard" /></span>
          </button>
        </div>
        <h3 aria-live="polite">{{ t.room }} {{ index + 1 }} · {{ describeRoom(active, lang) }}</h3>
        <div class="row actions">
          <button type="button" data-testid="room-earlier" :disabled="!index" @click="edit('earlier')">← {{ t.earlier }}</button>
          <button type="button" data-testid="room-later" :disabled="index === route.rooms - 1" @click="edit('later')">{{ t.later }} →</button>
          <button type="button" data-testid="room-insert" :disabled="!canAdd" :aria-pressed="inserting" @click="insert">{{ inserting ? t.stop : '+ ' + t.insert }}</button>
          <button type="button" data-testid="room-duplicate" :disabled="!canAdd" @click="edit('duplicate')">{{ t.duplicate }}</button>
          <button type="button" data-testid="room-remove" :disabled="route.rooms <= minScreens" @click="edit('remove')">{{ t.remove }}</button>
        </div>
        <p>{{ limit }}/{{ maxScreens }} {{ t.unlock }}. <template v-if="limit < maxScreens">{{ words.nextUnlock }} {{ nextUnlock(limit) }} {{ words.total }}.</template></p>
      </div>
      <div class="palette">
        <h3>{{ inserting ? t.add : t.replace }} {{ index + 1 }}</h3>
        <p>{{ t.rule }}</p>
        <div ref="library" class="library" role="group" :aria-label="t.choose">
          <button v-for="kind in kinds" :key="kind" type="button" :data-kind="kind" draggable="true" @dragstart="drag = kind"
            :aria-pressed="!inserting && active.kind === kind" @click="place(kind)">
            <RoomArt :kind />
            <span>{{ names[lang][kind] }}</span>
            <b v-if="kind !== 'random' && turnCheckpoints(kind)">+2</b>
          </button>
        </div>
        <fieldset :disabled="inserting">
          <legend>{{ words.difficulty }}</legend>
          <div class="row">
            <button v-for="difficulty in levels" :key="difficulty" type="button" :data-difficulty="difficulty"
              :aria-pressed="active.difficulty === difficulty" @click="edit({ difficulty })">{{ words.levels[difficulty] }}</button>
          </div>
          <p>{{ t.tight }}</p>
        </fieldset>
        <fieldset :disabled="inserting">
          <legend>{{ words.hazard }}</legend>
          <div class="row">
            <button v-for="hazard in obstacles" :key="hazard" type="button" :data-hazard="hazard" :aria-pressed="active.hazard === hazard"
              @click="edit({ hazard })"><HazardIcon :kind="hazard" />{{ words.hazards[hazard] }}</button>
          </div>
        </fieldset>
      </div>
      <div class="row manage">
        <button type="button" data-testid="room-save" @click="save">{{ status === 'confirm' ? t.confirm : t.save }}</button>
        <button type="button" data-testid="room-load" :disabled="!saved || saved.rooms > limit" @click="load(saved)">
          {{ t.load }}<template v-if="saved && saved.rooms > limit"> · {{ saved.rooms }} {{ t.locked }}</template>
        </button>
        <select v-if="courses.length" :aria-label="t.reuse" @change="reuse">
          <option value="">{{ t.reuse }}</option>
          <option v-for="item in courses" :key="item.total" :value="item.total" :disabled="item.route.rooms > limit">
            {{ t.gen }} {{ item.total }} · {{ item.route.plan.map(r => names[lang][r.kind]).join(' → ') }}
          </option>
        </select>
        <span role="status">{{ status && status !== 'confirm' ? t[status] : '' }}</span>
      </div>
    </div>
    <footer class="row">
      <button type="button" data-testid="room-undo" :disabled="!history.length" @click="undo">↶ {{ words.undo }}</button>
      <button type="button" data-testid="room-shuffle" @click="edit('shuffle')">{{ t.shuffle }}</button>
      <button type="button" data-testid="room-apply" :disabled="!level || inserting" @click="apply">{{ t.apply }} <Icon name="check" /></button>
    </footer>
  </dialog>
</template>

<style scoped>
dialog {
  position: fixed; inset: 0; margin: auto; width: min(96vw, 66rem); max-width: none; max-height: 95dvh; padding: 0;
  color: #f2f7ff; background: var(--deck); border: 1px solid #40668a; border-radius: 1.15rem; overflow: hidden;
  font: 650 .85rem/1.35 var(--body); box-shadow: 0 1rem 5rem #0009; overflow-wrap: anywhere;
}
dialog[open] { display: flex; flex-direction: column; }
dialog::backdrop { background: #020811da; }
header, footer { padding: .65rem 1.1rem; background: #132646; }
header { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
h2, h3, p, fieldset { margin: 0; }
h2 { font: italic 900 1.45rem/1.1 var(--display); }
h3, legend { padding: 0; font: italic 900 1.02rem/1.25 var(--display); }
p { color: var(--muted); font-size: .79rem; }
.scroll {
  overflow: auto; overscroll-behavior: contain; display: grid; gap: .65rem 1.5rem;
  grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr); padding: 1rem 1.15rem;
}
.waypoints {
  display: flex; align-items: flex-start; gap: .6rem; color: var(--muted);
  cursor: pointer; font-size: .79rem; line-height: 1.4; padding-block: .35rem;
}
.waypoints input { flex: none; width: 1.1rem; height: 1.1rem; margin: .06rem 0 0; accent-color: var(--cyan); }
.waypoints strong { display: block; color: var(--ink); font-size: .86rem; }
.summary, .arrange, .palette { display: flex; flex-direction: column; gap: .55rem; min-width: 0; }
.palette { grid-column: 2; grid-row: 1 / 3; }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem; }
button, select {
  display: flex; align-items: center; justify-content: center; gap: .28rem; padding: .42rem .55rem; min-height: 2.75rem;
  max-width: 100%; color: #e6f4ff; border: 1px solid #3b5477; background: #172d4d; border-radius: .55rem; font-weight: 800;
}
button:disabled { opacity: .48; }
button:enabled:hover { border-color: var(--cyan); }
button[aria-pressed=true] { border-color: var(--cyan); box-shadow: inset 0 0 0 1px var(--cyan); color: var(--cyan); background: #164762; }
button:focus-visible { outline-offset: 1px; }
@media (forced-colors: active) {
  button[aria-pressed=true] { border: 3px solid Highlight; }
  button:disabled { opacity: 1; color: GrayText; }
}
button.exit { border: none; width: 2.75rem; background: #0c1931; }
.counts strong { color: var(--cyan); }
.counts b { display: flex; gap: .15rem; color: var(--amber); }
.counts span { margin-left: auto; }
.map {
  display: grid; place-items: center; height: clamp(11rem, 27vh, 18rem); padding: .4rem;
  border: 1px solid #385379; border-radius: .8rem; overflow: hidden;
  background: radial-gradient(circle, #284064 1px, transparent 1.2px) 0 0/18px 18px, linear-gradient(#071226, #101e39);
}
.map-tools button, .actions button { flex: auto; }
.map-tools svg, .placed span svg { width: 1.5rem; }
.placed { display: flex; gap: .25rem; }
.placed button, .library button { display: grid; padding: .15rem; flex: 1; position: relative; min-width: 0; grid-template-columns: 100%; }
.placed button { max-width: 7.5rem; }
.placed svg, .library svg { width: 100%; height: 2.8rem; border-radius: .4rem; background: #0c1a32; }
.placed span { display: flex; align-items: center; justify-content: center; min-height: 1.35rem; gap: .1rem; }
.placed span svg { height: 1rem; background: none; }
.library { display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: .4rem; }
.library button { grid-template-rows: auto 1fr; }
.library span { padding: .2rem .1rem; font-size: .78rem; }
.library b { position: absolute; top: .1rem; right: .1rem; font-size: .66rem; color: var(--amber); background: #0c1931; border-radius: .3rem; padding-inline: .2rem; }
fieldset { min-width: 0; padding: .35rem 0 0; border: 0; margin-top: .2rem; }
fieldset button { flex: 1; padding-inline: .2rem; }
fieldset p { margin-top: .25rem; }
fieldset:last-child button { flex-direction: column; font-size: .78rem; }
fieldset svg { width: 2rem; height: 1.4rem; }
.manage { grid-column: 1 / -1; }
.manage span { color: var(--plus); }
.manage select { min-width: 0; max-width: min(100%, 16rem); }
footer { border-top: 1px solid #344d70; }
footer button:last-child { background: var(--cyan); color: var(--void); margin-left: auto; }
@media (max-width: 890px) {
  dialog { width: min(100%, 36rem); max-height: 100dvh; border-radius: .6rem; }
  .scroll { grid-template-columns: minmax(0, 1fr); padding: .65rem; }
  .palette { grid-column: auto; grid-row: auto; }
  .map { height: 9.5rem; }
  @media (min-height: 700px) {
    .summary { position: sticky; z-index: 1; top: -.65rem; background: var(--deck); padding-block: .4rem; }
    .scroll { scroll-padding-block-start: 14rem; }
  }
  header, footer { padding: .45rem .65rem; }
  footer button { padding-inline: .32rem; font-size: .78rem; }
  .actions { display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); }
  .actions button { padding: .25rem; height: 100%; font-size: .78rem; }
  .actions button:nth-child(4) { grid-column: span 2; }
}
@media (max-width: 440px) {
  dialog { height: 100dvh; border: 0; border-radius: 0; }
  .placed svg { height: 2rem; }
  footer button:last-child svg { display: none; }
  footer button { flex: 1 1 0; min-width: 0; padding: .2rem; }
  footer button:last-child { flex-grow: 1.8; }
}
@media (max-height: 440px) {
  dialog[open] { display: block; overflow: auto; }
  .scroll { overflow: visible; }
}
</style>
