<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Lang } from '../types'
import { gateRay, travelRay } from '../sensors'
import { copy, formats, unitName } from './copy'
import { traceLayout, traces } from './geometry'
import { inputAt, isUnit, lookCount, lookRange, pushes, sizes, type Target } from './layout'
import type { Moment } from './recording'
import { useCanvas } from './useCanvas'

/** `looks` is set when the recording holds sensor lines. */
const props = defineProps<{ moments: Moment[], looks: boolean, time: number, target?: Target, lang: Lang }>()
const emit = defineEmits<{ seek: [ms: number], open: [index: number] }>()
const text = computed(() => copy[props.lang])
const fmt = computed(() => formats(props.lang))
const end = computed(() => props.moments.at(-1)!.t)
const unit = computed(() => props.target?.layer === 'memory' ? props.target.index : undefined)
/** An open input gets a full-height trace of its own, if the recording holds it. */
const input = computed(() => {
  const { target, moments } = props
  return isUnit(target) && target.layer === 'input' && moments.some(({ inputs }) => inputs[target.index] !== undefined) ? target.index : undefined
})

const left = 34
const right = 6
const canvas = ref<HTMLCanvasElement>()
const parts = computed(() => traceLayout(props.looks, input.value !== undefined))
const place = (t: number, width: number) => left + (width - left - right) * t / end.value

useCanvas(canvas, () => parts.value.height, () => [props.moments, parts.value, unit.value, input.value, props.lang], (context, width, colours) => {
  const { moments } = props
  const at = parts.value
  const wide = width - left - right
  const [plus, minus, line, muted, ink, look] = ['--plus', '--minus', '--line', '--muted', '--ink', '--look'].map(colours) as [string, string, string, string, string, string]
  // A sample holds until the next one, so every bar covers exactly the time it describes.
  const bars = (centre: number, half: number, read: (moment: Moment) => number | undefined) => {
    context.fillStyle = line
    context.fillRect(left, centre - 0.5, wide, 1)
    // One shape per sign keeps neighbouring bars free of seams.
    const above = new Path2D()
    const below = new Path2D()
    for (let i = 0; i < moments.length; i++) {
      const value = read(moments[i]!)
      if (value === undefined) continue
      const x = place(moments[i]!.t, width)
      const span = Math.max(1, place(moments[i + 1]?.t ?? end.value, width) - x)
      if (value < 0) below.rect(x, centre, span, -value * half)
      else above.rect(x, centre - value * half, span, value * half)
    }
    context.fillStyle = plus
    context.fill(above)
    context.fillStyle = minus
    context.fill(below)
  }
  context.font = '700 12px Manrope, system-ui, sans-serif'
  context.textBaseline = 'middle'
  const name = (label: string, y: number, strong = false) => {
    context.textAlign = 'right'
    context.fillStyle = strong ? ink : muted
    context.fillText(label, left - 8, y)
  }
  const caption = (label: string, top: number) => {
    context.textAlign = 'left'
    context.fillStyle = ink
    context.fillText(label, left, top - traces.caption / 2, wide)
  }

  if (at.own !== undefined) {
    const index = input.value!
    caption(unitName({ layer: 'input', index }, props.lang), at.own)
    const signed = index >= inputAt.jets && index < inputAt.health
    const height = signed ? traces.jet / 2 : traces.jet
    bars(at.own + height, height - 3, ({ inputs }) => inputs[index])
  }
  if (at.short !== undefined && at.long !== undefined) {
    const range = (index: number) => text.value.distance(String(lookRange(index)))
    caption(`${text.value.inputGroups.short} · ${range(0)}`, at.short)
    caption(`${text.value.inputGroups.long} · ${range(16)}`, at.long)
    // The highest long line goes on top.
    const top = (index: number) => index < 16 ? at.short! + index * traces.look : at.long! + (lookCount - 1 - index) * traces.look
    for (let i = 0; i < moments.length; i++) {
      // Whole pixels keep neighbouring samples from blending into seams.
      const from = Math.round(place(moments[i]!.t, width))
      const to = i === moments.length - 1 ? from + 1 : Math.round(place(moments[i + 1]!.t, width))
      if (to <= from) continue
      for (let index = 0; index < lookCount; index++) {
        const share = moments[i]!.inputs[index]
        // A blocked line stays faintly visible. Only a missing one is blank.
        if (share === undefined) continue
        context.fillStyle = index === travelRay ? '#ffa0d5' : index === gateRay ? '#74ffaf' : look
        context.globalAlpha = 0.12 + 0.88 * share
        context.fillRect(from, top(index), to - from, traces.look - 1)
      }
    }
    context.globalAlpha = 1
    for (const [arrow, index] of [['→', 0], ['↑', 4], ['←', 8], ['↓', 12], ['↗', 21], ['→', 18.5], ['↘', 16]] as const) {
      name(arrow, top(index) + traces.look / 2)
    }
    if (input.value !== undefined && input.value < lookCount) {
      context.strokeStyle = ink
      context.lineWidth = 1.5
      context.strokeRect(left - 1.5, top(input.value) - 1.5, wide + 3, traces.look + 2)
    }
  }
  caption(text.value.layers.memory, at.memory)
  for (let index = 0; index < sizes.memory; index++) {
    const top = at.memory + index * traces.memory
    if (index === unit.value) {
      context.fillStyle = '#ffffff17'
      context.fillRect(0, top, width, traces.memory)
    }
    bars(top + traces.memory / 2, traces.memory / 2 - 1, moment => moment.memory[index])
    name('M' + (index + 1), top + traces.memory / 2, index === unit.value)
  }
  caption(text.value.jetPower, at.jets)
  for (const index of pushes.keys()) {
    const base = at.jets + (index + 1) * traces.jet
    bars(base, traces.jet - 5, moment => moment.jets[index])
    name('↑↓←→'[index]!, base - traces.jet / 2 + 3)
  }
})

function seek(event: PointerEvent) {
  if (event.type === 'pointermove' && !(event.buttons & 1)) return
  const box = canvas.value!.getBoundingClientRect()
  const x = event.clientX - box.left
  if (event.type === 'pointerdown' && x < left) {
    const index = Math.floor((event.clientY - box.top - parts.value.memory) / traces.memory)
    if (index >= 0 && index < sizes.memory) emit('open', index)
    return
  }
  emit('seek', Math.max(0, Math.min(end.value, (x - left) / (box.width - left - right) * end.value)))
}
</script>

<template>
  <div class="traces">
    <h4>{{ text.traces }}</h4>
    <p>{{ text.tracesNote }}</p>
    <p>{{ looks ? text.looksKey : text.noLooks }} {{ text.barsKey }}</p>
    <!-- The slider in the transport and the unit buttons in the map offer the same actions to the keyboard. -->
    <div class="plot" aria-hidden="true" @pointerdown="seek" @pointermove="seek">
      <canvas ref="canvas" />
      <i :style="{ left: `calc(${left}px + (100% - ${left + right}px) * ${time / end})` }" />
    </div>
    <div class="axis" aria-hidden="true"><span>0 {{ text.seconds }}</span><span>{{ fmt.seconds(end) }} {{ text.seconds }}</span></div>
  </div>
</template>

<style scoped>
.traces { margin-top: 1.1rem; }
h4 { margin: 0; font: 800 .95rem/1.3 var(--body); color: var(--ink); }
p { max-width: 80ch; font-size: .82rem; }
.plot { position: relative; margin-top: .7rem; cursor: ew-resize; touch-action: pan-y; }
canvas { display: block; width: 100%; }
.plot i { position: absolute; inset-block: 0; width: 2px; margin-left: -1px; background: white; box-shadow: 0 0 0 1px #05102b; pointer-events: none; }
.axis { display: flex; justify-content: space-between; padding: .25rem 6px 0 34px; color: var(--muted); font-size: .76rem; }
</style>
