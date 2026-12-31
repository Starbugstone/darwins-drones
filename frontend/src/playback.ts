import { computed, ref, shallowRef, watch, type Ref } from 'vue'
import type { Comparison, Sample } from './types'
import type { useSession } from './session'
import { puffMs } from './stage/damage'
import { flightTimeline } from './stage/flightTimeline'
import { sameRecording } from './stage/replay'

// A recording keeps the visibility chosen at the start of its generation.
// Spread smaller groups over those same tracks, keeping the lead and last pilot.
export function visibleSample(recording: Sample | undefined, visible: number): Sample | undefined {
  if (!recording) return
  const count = Math.min(Math.floor(visible), recording.tracks.length)
  if (!(count > 0)) return
  if (count === recording.tracks.length) return recording
  const { tracks, pilots, ...course } = recording
  if (pilots?.length !== tracks.length) return { ...course, tracks: tracks.slice(0, count) }

  const indices = Array.from({ length: count }, (_, i) =>
    count === 1 ? 0 : Math.floor(i * (tracks.length - 1) / (count - 1)))
  return { ...course, tracks: indices.map(i => tracks[i]), pilots: indices.map(i => pilots[i]) }
}

/** `close` starts beside Pip, where a small screen shows her best. */
export function defaultCamera(close = false) {
  return { follow: close, full: false, effects: true }
}

/** Whether anyone flies beside the lead. One flight in both roles is drawn once. */
function accompanied(sample?: Sample, pair?: Comparison) {
  return pair ? !sameRecording(pair) : !!sample && sample.tracks.length > 1
}

export function usePlayback(session: ReturnType<typeof useSession>, visible: Ref<number>, reduced: Ref<boolean>, onScreen: Ref<boolean>,
  close = false) {
  // Only these preferences outlive the stage when its canvases are unmounted.
  const camera = ref(defaultCamera(close && !reduced.value))
  const recording = shallowRef<Sample>()
  const sample = computed(() => visibleSample(recording.value, visible.value))
  const timeMs = ref(0)
  const speed = ref(1)
  const fps = ref<number>()
  const paused = ref(reduced.value)

  // The session keeps the newest pair. Hold just the pair under inspection,
  // together with its own generation, even at the end of playback.
  const pinned = shallowRef<{ pair: Comparison, generation: number }>()
  const comparison = computed(() => pinned.value?.pair)
  const comparing = computed({
    get: () => !!pinned.value,
    set(enabled: boolean) {
      if (enabled === !!pinned.value) return
      if (enabled) loadLatestComparison()
      else {
        pinned.value = undefined
        timeMs.value = 0
      }
    },
  })
  const replayGeneration = computed(() => pinned.value?.generation ?? session.replayGeneration)
  // The final exam can record a newer pair of the same generation, so compare the pairs themselves.
  const pendingReplayGeneration = computed(() => {
    const newest = session.snapshot?.comparison
    return pinned.value && newest && newest !== pinned.value.pair ? session.replayGeneration : undefined
  })
  const earlierReplay = computed(() => replayGeneration.value < (session.snapshot?.generation ?? 0) || !!pendingReplayGeneration.value)
  // Activity reads commands and memory from the displayed pair, while its
  // progress, training scores and validation continue to follow the worker.
  const activitySnapshot = computed(() => {
    const current = session.snapshot
    const pair = comparison.value
    return current && pair && pair !== current.comparison ? { ...current, comparison: pair } : current
  })

  function loadLatestComparison() {
    const pair = session.snapshot?.comparison
    if (!pair || pair === pinned.value?.pair) return
    pinned.value = { pair, generation: session.replayGeneration }
    timeMs.value = 0
  }

  // The replay ends with the lead: the first pilot of the group, or the champion
  // with the solid line. Anyone still flying then holds that pose.
  const timeline = computed(() => flightTimeline(comparison.value ? undefined : sample.value,
    comparison.value?.latest, session.plan?.weights))
  const duration = computed(() => comparison.value?.latest.ms ?? timeline.value?.end ?? 0)
  const atEnd = computed(() => timeMs.value >= duration.value)
  const frozen = computed(() => !comparing.value && session.phase === 'paused')
  const held = computed(() => paused.value || frozen.value)
  const playing = computed(() => onScreen.value && !held.value && !atEnd.value)
  const pending = computed(() => !!recording.value && session.sample !== recording.value)

  function latest() {
    recording.value = session.sample
    timeMs.value = 0
  }

  // Only natural playback can start the last expression. The playhead never
  // advances beyond the lead's last pose.
  const endingAge = ref<number>()
  // The other pilots' smoke, sparks and crashes clear during that expression,
  // while their poses stand still. A seek or cancelled ending shows the settled
  // picture immediately.
  const othersClock = ref<number>()
  const secondaryTimeMs = computed(() => atEnd.value ? othersClock.value ?? Infinity : timeMs.value)
  const showingEnding = computed(() => endingAge.value !== undefined || othersClock.value !== undefined)
  const ticking = computed(() => playing.value || showingEnding.value)
  watch([() => timeline.value?.track, held, onScreen], () => {
    endingAge.value = undefined
  }, { flush: 'sync' })
  watch([sample, comparison, held, onScreen, reduced, () => camera.value.effects], () => {
    othersClock.value = undefined
  }, { flush: 'sync' })

  // At most the displayed tracks and the worker's newest batch stay alive.
  // A natural finish can advance to a newer group. A seek to the end holds
  // that frame, and a training pause defers the switch until training resumes.
  watch([() => session.sample, visible, comparing, held, atEnd, showingEnding], () => {
    if (!visible.value || comparing.value || !session.sample) recording.value = undefined
    else if (!recording.value || (pending.value && atEnd.value && !held.value && !showingEnding.value)) latest()
  }, { immediate: true })
  watch(duration, end => { timeMs.value = Math.min(timeMs.value, end) })
  watch(comparing, () => { paused.value = reduced.value }, { flush: 'sync' })
  watch(reduced, enabled => {
    // Apply the default while waiting for a flight. Once loaded, releasing
    // reduced motion must leave the player's Play or Pause choice intact.
    if (!enabled && duration.value > 0) return
    if (enabled && !held.value && !atEnd.value) camera.value.follow = false
    paused.value = enabled
  }, { flush: 'sync' })
  // clearLevel resets this counter even when a new plan immediately reuses
  // the same seed or bot. Visibility edits and checkpoint writes never do.
  watch(() => session.replayGeneration, generation => {
    if (!generation) comparing.value = false
  }, { flush: 'sync' })
  watch(() => session.phase, (phase, previous) => {
    if (phase === 'running' && previous !== 'paused') {
      comparing.value = false
      paused.value = reduced.value
    }
    if (phase === 'cancelled' || phase === 'failed') paused.value = true
  }, { flush: 'sync' })

  function toggle() {
    if (atEnd.value) {
      endingAge.value = undefined
      othersClock.value = undefined
      timeMs.value = 0
      paused.value = false
    } else paused.value = !paused.value
  }

  function seek(ms: number) {
    endingAge.value = undefined
    othersClock.value = undefined
    paused.value = true
    timeMs.value = Math.max(0, Math.min(ms, duration.value))
  }

  watch([ticking, pinned, recording], ([enabled], _, cleanup) => {
    if (!enabled) return
    let previous: number | undefined
    let intervals = 0
    let measuredMs = 0
    let frame = requestAnimationFrame(advance)
    function advance(now: number) {
      if (!ticking.value) return
      if (previous !== undefined) {
        const lead = timeline.value
        const elapsed = now - previous
        if (lead && endingAge.value !== undefined) {
          // Keep the gasp and outcome distinct even across a long stall.
          const age = endingAge.value + Math.min(elapsed, 250)
          endingAge.value = age >= lead.endingMs ? undefined : age
        }
        if (othersClock.value !== undefined) {
          const clock = othersClock.value + elapsed
          othersClock.value = clock >= duration.value + puffMs ? undefined : clock
        }
        if (playing.value) advanceFlight(elapsed)
      }
      previous = now
      if (ticking.value) frame = requestAnimationFrame(advance)
    }
    function advanceFlight(elapsed: number) {
      // Measure complete callback intervals, including stalls, at every playback speed.
      intervals++
      measuredMs += elapsed
      if (measuredMs >= 500) {
        fps.value = intervals * 1000 / measuredMs
        intervals = 0
        measuredMs = 0
      }

      // After a stall of a second or more, even 2× playback advances at most 20% of the flight.
      const step = elapsed >= 1000 ? Math.min(100, duration.value / 10) : elapsed
      const next = Math.min(duration.value, timeMs.value + step * speed.value)
      const lead = timeline.value
      if (lead?.endingMs && timeMs.value < lead.end && next >= lead.end) endingAge.value = 0
      timeMs.value = next
      if (atEnd.value) {
        fps.value = undefined
        if (camera.value.effects && !reduced.value && accompanied(sample.value, comparison.value)) othersClock.value = next
      }
    }
    cleanup(() => {
      cancelAnimationFrame(frame)
      fps.value = undefined
    })
  }, { immediate: true })

  return {
    comparing, comparison, replayGeneration, earlierReplay, activitySnapshot, pendingReplayGeneration,
    loadLatestComparison, camera, sample, pending, latest, timeMs, duration, playing, speed, fps, toggle, seek, frozen, held,
    timeline, endingAge, secondaryTimeMs,
  }
}
