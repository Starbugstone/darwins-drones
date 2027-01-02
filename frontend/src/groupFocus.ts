import { computed, ref, shallowRef, watch, type Ref } from 'vue'
import { frameIndex } from './stage/replay'
import type { Sample } from './types'

// Keep all the annotations paired with their track, both when thinning a
// group and when putting the followed pilot first for the stage and timeline.
export function selectTracks(group: Sample, indices: number[]): Sample {
  const { tracks, pilots, trackProgress, otherEvents, leadEvents } = group
  const events = (i: number) => i ? otherEvents?.[i - 1] : leadEvents
  return {
    ...group, tracks: indices.map(i => tracks[i]),
    ...(pilots && { pilots: indices.map(i => pilots[i]) }),
    trackDeadlinesMs: group.trackDeadlinesMs && indices.map(i => group.trackDeadlinesMs![i]),
    trackHeadings: group.trackHeadings && indices.map(i => group.trackHeadings![i]),
    trackProgress: trackProgress && indices.map(i => trackProgress[i]),
    leadEvents: events(indices[0]),
    otherEvents: otherEvents && indices.slice(1).map(i => events(i)!),
  }
}

const end = (track: number[][]) => track.at(-1)![0]
// A quarter of a percent of valid course distance filters out wall jitter.
// A checkpoint always counts, even between two recorded poses.
function advanced(group: Sample, i: number, ms: number, span: number) {
  const track = group.tracks[i], progress = group.trackProgress![i]
  const before = frameIndex(track, Math.max(0, ms - span))
  const events = i ? group.otherEvents![i - 1] : group.leadEvents!
  return progress[frameIndex(track, ms)] - progress[before] >= 25 ||
    events.some(e => e.kind === 'checkpoint' && e.t > ms - span && e.t <= ms)
}

export function useGroupFocus(group: Ref<Sample | undefined>, time: Ref<number>, reduced: Ref<boolean>, auto: Ref<boolean>) {
  const selected = shallowRef<number[][]>()
  const pinned = ref(false)
  const since = ref(0)
  const switchTime = ref<number>()
  const pan = shallowRef<{ from: number[][], elapsed: number }>()
  const index = computed(() => selected.value && group.value ? Math.max(0, group.value.tracks.indexOf(selected.value)) : 0)
  const enabled = computed(() => {
    const g = group.value
    return !!g && g.tracks.length > 1 && !!g.leadEvents &&
      g.trackProgress?.length === g.tracks.length && g.otherEvents?.length === g.tracks.length - 1
  })
  const number = computed(() => enabled.value ? (group.value!.pilots?.[index.value]?.slot ?? index.value) + 1 : undefined)
  const focused = computed(() => {
    const g = group.value, at = index.value
    if (!g || !at) return g
    return selectTracks(g, g.tracks.map((_, i) => i === 0 ? at : i === at ? 0 : i))
  })
  const automatic = computed(() => enabled.value && auto.value && !pinned.value && !reduced.value)
  const standings = computed(() => {
    if (!enabled.value) return
    const g = group.value!, ms = time.value
    const distance = (i: number) => g.trackProgress![i][frameIndex(g.tracks[i], ms)]
    const current = distance(index.value)
    // Keep only three contenders per frame. Equal distances share a rank,
    // with the earlier slot first when choosing between them.
    const top: { i: number, progress: number }[] = []
    let rank = 1
    for (let i = 0; i < g.tracks.length; i++) {
      if (end(g.tracks[i]) <= ms) continue
      const progress = distance(i)
      if (progress > current) rank++
      if (top.length === 3 && progress <= top[2].progress) continue
      const place = top.findIndex(p => p.progress < progress)
      top.splice(place < 0 ? top.length : place, 0, { i, progress })
      if (top.length > 3) top.pop()
    }
    const ahead = top.find(p => p.progress > current && advanced(g, p.i, ms, 1000))
    return { rank, leader: top[0]?.i, moving: ahead?.i }
  })
  const crashed = computed(() => focused.value?.leadEvents?.at(-1)?.kind === 'loss' &&
    time.value >= end(focused.value.tracks[0]))
  // Cycle in recording order so repeated presses can reach every active pilot.
  const next = computed(() => {
    if (!enabled.value) return
    const { tracks } = group.value!
    for (let step = 1; step < tracks.length; step++) {
      const i = (index.value + step) % tracks.length
      if (end(tracks[i]) > time.value) return i
    }
  })
  const canWatchLeader = computed(() => standings.value?.leader !== undefined && standings.value.leader !== index.value)
  const continuing = computed(() => automatic.value && crashed.value && canWatchLeader.value)
  function candidate(span: number) {
    const ms = time.value
    if (!automatic.value || ms - since.value < span ||
      (switchTime.value !== undefined && ms - switchTime.value < span + 2000)) return
    const next = standings.value?.moving
    if (next !== undefined && !advanced(group.value!, index.value, ms, span)) return next
  }
  const highlight = computed(() => {
    const i = candidate(2000)
    return i === 0 ? index.value : i
  })
  const transition = computed(() => {
    if (!pan.value || reduced.value || !focused.value || switchTime.value === undefined) return
    // A sprinter can finish before a normal pan would reach her. Settle
    // within 80% of the remaining flight, even if playback speeds up.
    const remaining = end(focused.value.tracks[0]) - switchTime.value
    const fraction = Math.max(pan.value.elapsed / 600, (time.value - switchTime.value) / (.8 * remaining))
    if (fraction < 1) return { from: focused.value.tracks.indexOf(pan.value.from), fraction }
  })
  function follow(i: number | undefined, animate: boolean) {
    const g = group.value
    if (!g || i === undefined || i === index.value || end(g.tracks[i]) <= time.value) return
    pan.value = animate && !reduced.value ? { from: g.tracks[index.value], elapsed: 0 } : undefined
    selected.value = g.tracks[i]
    since.value = switchTime.value = time.value
  }
  function advance(elapsed: number) {
    if (pan.value) {
      const age = pan.value.elapsed + elapsed
      pan.value = age >= 600 ? undefined : { ...pan.value, elapsed: age }
    }
    follow(candidate(3000), true)
  }
  function seek(ms: number) {
    since.value = ms
    switchTime.value = undefined
    pan.value = undefined
  }
  watch(group, g => {
    pan.value = undefined
    if (selected.value && g?.tracks.includes(selected.value)) return
    selected.value = g?.tracks[0]
    pinned.value = false
    seek(0)
  }, { flush: 'sync', immediate: true })
  watch([auto, reduced, pinned], () => { since.value = time.value }, { flush: 'sync' })
  function settle() { pan.value = undefined }
  watch(reduced, settle)
  return {
    focused, number, pinned, transition, highlight, canWatchLeader, continuing, advance, seek, settle,
    rank: computed(() => standings.value?.rank),
    switched: computed(() => switchTime.value !== undefined && time.value - switchTime.value < 1800 &&
      !!focused.value && time.value < end(focused.value.tracks[0])),
    canSwitch: computed(() => next.value !== undefined),
    nextPilot: (animate: boolean) => follow(next.value, animate),
    watchLeader: (animate: boolean) => follow(standings.value?.leader, animate),
    afterCrash() {
      if (continuing.value) follow(standings.value?.leader, true)
    },
  }
}
