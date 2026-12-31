<script setup lang="ts">
import { inject, ref } from 'vue'
import { useCanvas } from '../inspector/useCanvas'
import { drawCave, face, ink, line, wornLook } from './drawing'
import type { Flight, Point } from './lesson'

/** One flight up to `clock`. Dashes tell the earlier brain apart without colour. */
const props = defineProps<{ flight: Flight, clock: number, old: boolean, label: string }>()
const look = inject(wornLook)!
const canvas = ref<HTMLCanvasElement>()
const tall = (width: number) => Math.max(110, Math.min(200, width * props.flight.cave.height / props.flight.cave.length))
useCanvas(canvas, tall, () => [props.flight, props.clock, props.old, look.value], (context, width) => {
  const { flight, clock, old } = props
  const { X, Y } = drawCave(context, flight.cave, width, tall(width))
  const flown = flight.path.filter(([ms]) => ms <= clock)
  const [, x, y] = flown.at(-1)!
  context.strokeStyle = old ? ink.rose : ink.cyan
  context.lineWidth = 2.5
  if (old) context.setLineDash([6, 6])
  line(context, flown.map(([, x, y]): Point => [x, y]), X, Y)
  context.setLineDash([])
  face(context, look.value, flown.length < flight.path.length ? 'focus' : flight.finished ? 'proud' : 'tired', X(x), Y(y), 28)
})
</script>

<template><div><canvas ref="canvas" role="img" :aria-label="label" /></div></template>
