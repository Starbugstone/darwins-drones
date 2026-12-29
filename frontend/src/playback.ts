import { computed, ref, shallowRef, watch, type Ref } from 'vue'
import type { Sample } from './types'
import type { useSession } from './session'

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

export function usePlayback(session: ReturnType<typeof useSession>, visible: Ref<number>, reduced: Ref<boolean>, onScreen: Ref<boolean>) {
  const comparing = ref(false)
  const recording = shallowRef<Sample>()
  const sample = computed(() => visibleSample(recording.value, visible.value))
  const comparison = computed(() => comparing.value ? session.snapshot?.comparison : undefined)
  const timeMs = ref(0)
  const speed = ref(1)
  const fps = ref<number>()
  const paused = ref(reduced.value)
  const duration = computed(() => {
    const pair = comparison.value
    if (pair) return Math.max(pair.early.ms, pair.latest.ms)
    const tracks = sample.value?.tracks
    return tracks?.reduce((end, track) => Math.max(end, track.at(-1)?.[0] ?? 0), 0) ?? 0
  })
  const atEnd = computed(() => timeMs.value >= duration.value)
  const frozen = computed(() => !comparing.value && session.phase === 'paused')
  const playing = computed(() => onScreen.value && !paused.value && !atEnd.value && !frozen.value)
  const pending = computed(() => !!recording.value && session.sample !== recording.value)

  function latest() {
    recording.value = session.sample
    timeMs.value = 0
  }

  // At most the displayed tracks and the worker's newest batch stay alive.
  // Never restart a moving scene for each fast worker update.
  watch([() => session.sample, visible, comparing], () => {
    if (!visible.value || comparing.value || !session.sample) recording.value = undefined
    else if (!recording.value || (pending.value && atEnd.value)) latest()
  }, { immediate: true })
  watch([recording, comparing], () => { timeMs.value = 0 })
  // The replay cave is fixed. Keep a scrubbed position when the champion
  // changes and avoid rewinding on every short generation.
  watch(duration, end => { timeMs.value = Math.min(timeMs.value, end) })
  watch([comparing, reduced], () => { paused.value = reduced.value })
  watch(() => session.plan, (plan, previous) => {
    if (!plan || !previous || !session.snapshot?.comparison) comparing.value = false
  })
  watch(() => session.phase, (phase, previous) => {
    if (phase === 'running' && previous !== 'paused') {
      comparing.value = false
      paused.value = reduced.value
    }
    if (phase === 'cancelled' || phase === 'failed') paused.value = true
  })

  function toggle() {
    if (atEnd.value) {
      timeMs.value = 0
      paused.value = false
    } else paused.value = !paused.value
  }

  function seek(ms: number) {
    paused.value = true
    timeMs.value = Math.max(0, Math.min(ms, duration.value))
  }

  watch(playing, (enabled, _, cleanup) => {
    if (!enabled) return
    let previous: number | undefined
    let intervals = 0
    let measuredMs = 0
    let frame = requestAnimationFrame(advance)
    function advance(now: number) {
      if (!playing.value) return
      if (previous !== undefined) {
        // Measure complete callback intervals, including stalls, at every playback speed.
        const elapsed = now - previous
        intervals++
        measuredMs += elapsed
        if (measuredMs >= 500) {
          fps.value = intervals * 1000 / measuredMs
          intervals = 0
          measuredMs = 0
        }

        // After a stall of a second or more, even 2× playback advances at most 20% of the flight.
        const step = elapsed >= 1000 ? Math.min(100, duration.value / 10) : elapsed
        timeMs.value = Math.min(duration.value, timeMs.value + step * speed.value)
        if (atEnd.value && pending.value) latest()
      }
      previous = now
      if (playing.value) frame = requestAnimationFrame(advance)
    }
    cleanup(() => {
      cancelAnimationFrame(frame)
      fps.value = undefined
    })
  }, { immediate: true })

  return { comparing, comparison, sample, pending, latest, timeMs, duration, playing, speed, fps, toggle, seek, frozen }
}
