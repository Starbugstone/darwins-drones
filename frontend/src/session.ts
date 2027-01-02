import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import { startTraining, type TrainingMemory, type TrainingSession } from './runtime'
import { defaultConfig, defaultVisible, examAhead, type Config, type Pace, type Snapshot } from './types'
import * as storage from './bot-store'
import { botName, compact, createMemory, newBotId, nextPlan, plainConfig, screensFor, type MemoryView, type Storage } from './bot-ui/memory'
import { namedLook, sameAppearance, trainedLook } from './bot-ui/look'
import { bodyOf, robots, type Chassis } from './bot-ui/chassis'
import { newSeed, normalizePlan } from './setup/course'
import { earlierPlans, memoryPlans, remember, type MemorySlots } from './setup/memories'
import { playable } from './cards/plan'
import { createBrainSource } from './brain-data/source'
import type { Look } from './guest'

type Phase = 'ready' | 'running' | 'paused' | 'cancelled' | 'done' | 'failed'

export const useSession = defineStore('session', () => {
  const phase = ref<Phase>('ready')
  const active = computed(() => phase.value === 'running' || phase.value === 'paused')
  const error = ref('')
  const config = ref(defaultConfig())
  const draftKey = ref(0)
  const visible = ref(config.value.visible ?? defaultVisible)
  const pace = ref<Pace>('balanced')
  const plan = shallowRef<Config>()
  const levelName = ref('')
  const seed = ref<number>()
  const snapshot = shallowRef<Snapshot>()
  const history = shallowRef<Snapshot[]>([])
  const sample = shallowRef<Snapshot['sample']>()
  const replayGeneration = ref(0)
  const origin = ref(0)
  const checkpointMissed = ref(false)
  const draftName = ref('Pip')
  /** The bot this tab erased last. Its name can be used again. */
  const formerName = ref('')
  const draftLook = shallowRef<Look>()
  const memory = shallowRef<MemoryView>({ bots: [], id: '', status: 'local' })
  const memorySlots = ref<MemorySlots>([null, null])
  const earlier = computed(() => earlierPlans(memory.value.selected))
  const libraryKey = ref(0)
  // Profile remounts when changing bots. Keep the opt-in until this tab reloads.
  const accountsRequested = ref(false)
  const welcome = ref(import.meta.env.MODE === 'accounts')
  const accountSlot = ref<number>()
  const switching = ref(false)
  const canSwitch = computed(() => !active.value && !memory.value.saving && !memory.value.unsaved?.length &&
    memory.value.status !== 'loading' && memory.value.guest?.status !== 'checking')
  function show(view: MemoryView) {
    memory.value = view
    if (view.guest?.status === 'blocked' && active.value) cancel()
  }
  let library = createMemory(storage, show)

  // A private slot has its own memory. No selection, save or erase ever passes through the guest store.
  async function switchLibrary(target?: { slot: number; store: Storage }, discard = false) {
    if (!canSwitch.value && !(discard && accountSlot.value && !active.value && !memory.value.saving)) return false
    libraryKey.value++
    accountSlot.value = target?.slot
    config.value = defaultConfig()
    formerName.value = ''
    draftName.value = 'Pip'
    draftLook.value = undefined
    memory.value = { bots: [], id: '', status: 'local' }
    library = createMemory(target?.store ?? storage, show)
    return chooseBot()
  }

  const maxScreens = computed(() => screensFor(memory.value.selected?.total ?? 0))
  const name = computed(() => memory.value.selected?.name ?? botName(draftName.value))
  // The first checkpoint belongs to this body even while it is saving or only lives in this tab.
  const bodyLocked = computed(() => active.value || !!memory.value.selected)
  const look = computed<Look>(previous => {
    const bot = memory.value.selected
    const next = bot ? trainedLook(bot) : namedLook(name.value || 'Pip', draftLook.value)
    return previous?.name === next.name && sameAppearance(previous, next) ? previous : next
  })
  // A recording can outlive a missed first checkpoint. It belongs to the
  // bot that flew, even if the player has already named a different draft.
  const flightLook = computed<Look>(() => plan.value ? {
    ...look.value, chassis: plan.value.chassis, name: memory.value.selected ? look.value.name : levelName.value,
  } : look.value)
  // Only the engine can validate the rules in a save. Keep the bot selected
  // so its history stays readable, but don't offer to overwrite rejected data.
  const incompatibleSave = computed(() => !!memory.value.selected && (
    error.value.startsWith('incompatible Pip checkpoint ') || error.value.startsWith('unsupported Pip checkpoint version ')
  ))
  const guestSlot = computed(() => {
    const { guest, saving, unsaved } = memory.value
    if (!guest) return
    const incompatible = guest.incompatible ?? (incompatibleSave.value ? memory.value.selected : undefined)
    return {
      ...guest, incompatible, limit: 1 as const,
      // A generation without a checkpoint is lost once training stops, so it never holds this back.
      canReset: (guest.status === 'occupied' || (guest.status === 'blocked' && !!guest.incompatible)) &&
        !active.value && !saving && (guest.memoryOnly || !unsaved?.length),
    }
  })
  const available = computed(() => {
    const slot = guestSlot.value
    return !switching.value && (!slot || slot.status === 'empty' || slot.status === 'occupied') &&
      !!name.value && !incompatibleSave.value && !['loading', 'failed'].includes(memory.value.status)
  })
  // Don't let a new level replace the previous level's last waiting save.
  const canStart = computed(() => available.value && !memory.value.pending && !((guestSlot.value || accountSlot.value) && memory.value.saving))
  const brain = createBrainSource(() => {
    const view = memory.value
    if (!view.selected || view.selected.id !== view.id || incompatibleSave.value || view.issue === 'incompatible') return
    const bot = library.current()
    if (bot?.id === view.id) return bot
  })
  let worker: TrainingSession | undefined
  let legacyDraft: Config | undefined
  let revision = 0

  function clearLevel() {
    brain.clear()
    phase.value = 'ready'
    error.value = ''
    history.value = []
    snapshot.value = undefined
    sample.value = undefined
    replayGeneration.value = 0
    origin.value = 0
    checkpointMissed.value = false
    plan.value = undefined
    levelName.value = ''
    seed.value = undefined
  }

  function showSavedLevel(bot: storage.BotMeta) {
    history.value = bot.history
    snapshot.value = bot.history.at(-1)
    origin.value = bot.total - bot.generation
    seed.value = bot.seed
  }

  async function chooseBot(id?: string) {
    if (active.value || (accountSlot.value && memory.value.selected) || !library.canSelect(id)) return false
    const token = ++revision
    clearLevel()
    if (!await library.select(id) || token !== revision) return false
    draftLook.value = undefined
    prepareBot(id)
    return true
  }

  function prepareBot(id?: string) {
    const bot = memory.value.selected
    memorySlots.value = bot?.practice ? [...bot.practice.slots] : [null, null]
    // Opening an old save prepares a separate plan for the next level. Keep
    // the original rules and bytes intact for an exact resume.
    const before = memory.value.guest?.before
    const source = (bot ?? before)?.config ?? (id === '' || before ? defaultConfig() : config.value)
    config.value = normalizePlan(nextPlan(source), maxScreens.value)
    // Reset Setup's local custom choices on selection, never on a checkpoint.
    draftKey.value++
    legacyDraft = bot && !bot.config.route ? plainConfig(config.value) : undefined
    if (bot || before) {
      visible.value = pace.value === 'maximum' ? 0 : Math.min(config.value.visible ?? defaultVisible, config.value.population)
    }
    if (bot) showSavedLevel(bot)
    else {
      const draft = library.draft()
      draftName.value = draft?.name ?? before?.name ?? (memory.value.bots.length ? 'Pip ' + (memory.value.bots.length + 1) : 'Pip')
      draftLook.value = before?.look
      if (draft?.chassis && draft.chassis !== bodyOf(before?.look?.chassis)) {
        draftLook.value = { ...namedLook(draftName.value, before?.look), chassis: draft.chassis }
      }
    }
  }

  async function resetGuestBot(id: string, expectedRevision: number) {
    const slot = guestSlot.value
    // A save that was only set aside keeps its name.
    const freed = slot?.incompatible ? '' : name.value
    if (!slot?.canReset || !await library.release(id, expectedRevision, !!slot.incompatible)) return false
    formerName.value = freed
    revision++
    clearLevel()
    draftLook.value = undefined
    prepareBot('')
    return true
  }

  // Storage without room turns up at Start, once the player has set the new bot up. Keep its name, look and plan.
  async function retryList() {
    if (!guestSlot.value || memory.value.unsaved?.length) return library.retryList()
    if (!guestSlot.value.full) return chooseBot()
    const token = ++revision
    if (!await library.select() || token !== revision) return false
    // Another tab may have stored a bot in the meantime.
    if (memory.value.selected) {
      clearLevel()
      prepareBot()
    }
    return true
  }

  function playInTab() {
    const ready = guestSlot.value?.full
    return library.playInTab() && (ready || chooseBot())
  }

  function renameBot(input: string) {
    const next = botName(input)
    const bot = library.current()
    if (active.value || !available.value || !bot || !next || next === bot.name) return
    library.write({ ...bot, name: next, look: namedLook(next, look.value) })
  }

  const editingOutfit = ref(false)
  let outfitTimer: ReturnType<typeof setTimeout> | undefined
  function finishOutfit() {
    clearTimeout(outfitTimer)
    editingOutfit.value = false
  }

  function applyLook(accepted: Look) {
    const next = namedLook(name.value, { ...accepted, chassis: look.value.chassis })
    if (!available.value || sameAppearance(look.value, next)) return
    const bot = library.current()
    if (bot) {
      if (accountSlot.value && !active.value) {
        clearTimeout(outfitTimer)
        editingOutfit.value = true
        outfitTimer = setTimeout(finishOutfit, 650)
      }
      library.write({ ...bot, look: next })
    } else draftLook.value = next
  }

  function chooseChassis(id: Chassis) {
    if (bodyLocked.value || !available.value || bodyOf(id) !== id || bodyOf(look.value.chassis) === id) return
    // An early stop can leave an abandoned plan controlling the preview and voice.
    if (plan.value && !history.value.length) clearLevel()
    const previous = robots[bodyOf(look.value.chassis)]
    if (draftName.value === previous.name) draftName.value = robots[id].name
    draftLook.value = { ...look.value, chassis: id }
  }

  function finish(state: Phase, message = '') {
    revision++
    phase.value = state
    error.value = message
    worker?.stop()
    worker = undefined
    if (legacyDraft && !plan.value?.route) config.value = plainConfig(legacyDraft)
  }

  function rememberSummary(update: Snapshot) {
    if (update.summary && update.generation > (history.value.at(-1)?.generation ?? 0)) {
      history.value = [...history.value, compact(update)]
    }
    const last = history.value.at(-1)
    if (update.exam?.finishes !== undefined && last?.generation === update.generation) {
      const { exam, validation = last.validation } = update
      history.value = [...history.value.slice(0, -1), { ...last, exam, validation }]
    }
  }

  function receive(update: Snapshot) {
    // Progress events can omit the last completed summary and replay. Only a
    // fresh replay changes the generation printed next to the comparison.
    if (update.comparison) replayGeneration.value = update.generation
    if (update.sample?.tracks.length && plan.value?.visible) sample.value = update.sample
    rememberSummary(update)
    snapshot.value = {
      ...update,
      sample: undefined,
      summary: update.summary ?? snapshot.value?.summary,
      comparison: update.comparison ?? snapshot.value?.comparison,
    }
    if (update.done && !examAhead(update)) finish('done')
  }

  /** The level is complete, but its final exam isn't. Without the exam, the champion of the last generation stays. */
  const examining = computed(() => active.value && !!snapshot.value?.done)

  async function start(settings: Config, mode: 'continue' | 'resume' = 'continue') {
    if (active.value || !canStart.value) return
    const prior = library.current()
    if (memory.value.id && prior?.id !== memory.value.id) return
    const recovery = mode === 'resume' ? prior : undefined
    if (mode === 'resume' && (!recovery || recovery.done)) return

    if (!playable(recovery?.config ?? settings)) return
    const training = prior && (prior.training !== 'normal' || !playable(prior.config)) ? 'advanced' : 'normal'
    const token = ++revision
    try {
      const id = prior?.id ?? library.draft()?.id ?? newBotId()
      const label = name.value
      // Detach the plan before the slot check yields to another UI event.
      const level = recovery ? plainConfig(recovery.config) : normalizePlan(nextPlan(settings), maxScreens.value)
      if (!recovery) {
        const body = bodyOf(prior ? prior.config.chassis : look.value.chassis)
        if (body === 'pip') delete level.chassis
        else level.chassis = body
      }
      const practice = recovery ? recovery.practice : remember(prior, memorySlots.value)
      const count = settings.visible ?? defaultVisible
      if (guestSlot.value && !guestSlot.value.memoryOnly) {
        if (!await library.admit(id, label, bodyOf(level.chassis)) || token !== revision) return
      }
      clearLevel()
      phase.value = 'running'
      if (recovery) showSavedLevel(recovery)
      else origin.value = prior?.total ?? 0
      memorySlots.value = practice ? [...practice.slots] : [null, null]
      config.value = nextPlan(level)
      visible.value = pace.value === 'maximum' ? 0 : Math.min(count, level.population)
      levelName.value = label
      plan.value = { ...level, visible: visible.value }

      const levelSeed = recovery?.seed ?? newSeed(prior?.seed)
      seed.value = levelSeed
      let checkpoint = recovery?.generation ?? 0
      let examSaved = false
      const memoryOptions: TrainingMemory = {
        memories: memoryPlans(practice),
        from: prior && { mode, bytes: prior.bytes, generation: recovery?.generation ?? 0 },
        onCheckpoint(bytes, update) {
          const examined = update.exam?.finishes !== undefined
          if (token !== revision || !plan.value || !(examined || update.summary && update.generation > checkpoint)) return
          // Without a new champion the exam changes no pilot. Keep the same copy, so that no page takes it for a newer one.
          const same = examined && !update.comparison && update.generation === checkpoint ? library.current()?.bytes : undefined
          checkpoint = update.generation
          examSaved = examined
          rememberSummary(update)
          if (!same) brain.record(bytes, update.comparison ?? (examined ? snapshot.value?.comparison : undefined))
          library.write({
            id, training, ...(practice && { practice }), name: label, look: look.value, bytes: same ?? bytes, seed: levelSeed, config: plan.value,
            generation: update.generation, total: origin.value + update.generation,
            done: update.done, history: history.value, size: bytes.byteLength,
            revision: memory.value.selected?.revision ?? 0, updated: Date.now(),
          })
        },
      }
      const current = startTraining(plan.value, levelSeed,
        update => {
          if (token !== revision) return
          if (update.summary) checkpointMissed.value = checkpoint !== update.generation
          // The save from before the exam still has the right champion unless another pilot won.
          else if (update.exam?.finishes !== undefined) checkpointMissed.value = !examSaved && (checkpointMissed.value || !!update.comparison)
          receive(update)
        },
        message => {
          if (token !== revision) return
          if (examining.value) {
            console.warn('The final exam stopped. The champion of the last generation stays. ' + message)
            return finish('done')
          }
          finish('failed', message)
          if (prior && incompatibleSave.value) {
            plan.value = undefined
            showSavedLevel(prior)
          }
        },
        memoryOptions,
      )
      if (token === revision) {
        worker = current
        worker.setPace?.(pace.value)
      } else current.stop()
    } catch (reason) {
      finish('failed', String(reason))
    }
  }

  function setPace(next: Pace) {
    pace.value = next
    if (next === 'maximum') setVisible(0)
    worker?.setPace?.(next)
  }

  function setVisible(count: number) {
    if (count > 0 && pace.value === 'maximum') setPace('balanced')
    visible.value = count
    if (!active.value || !plan.value) return
    plan.value = { ...plan.value, visible: count }
    if (!count) sample.value = undefined
    worker?.setVisible(count)
  }

  function pause() {
    if (phase.value !== 'running') return
    phase.value = 'paused'
    worker?.pause()
  }

  function resume() {
    if (phase.value !== 'paused') return
    phase.value = 'running'
    worker?.resume()
  }

  function cancel() {
    if (active.value) finish(examining.value ? 'done' : 'cancelled')
  }

  return {
    libraryKey, welcome, accountsRequested, accountSlot, switching, canSwitch, switchLibrary,
    phase, active, snapshot, history, sample, replayGeneration, error, plan, seed,
    config, visible, memory, memorySlots, earlier, maxScreens, chooseBot, draftKey, draftName, formerName, renameBot, name,
    guestSlot, resetGuestBot, retryList, playInTab,
    retrySave: () => { if (!incompatibleSave.value) return library.retrySave() },
    available, canStart, incompatibleSave, origin, checkpointMissed,
    brainCheckpoint: brain.checkpoint, inspectChampion: brain.inspect, measureChanges: brain.measureChanges,
    start, pace, setPace, setVisible, pause, resume, cancel, look, flightLook, applyLook, editingOutfit, finishOutfit, bodyLocked, chooseChassis,
  }
})
