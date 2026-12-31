<script setup lang="ts">
import { inject, ref } from 'vue'
import { useCanvas } from '../inspector/useCanvas'
import { drawCave, face, ink, line, wornLook } from './drawing'
import type { Crowd } from './lesson'

const props = defineProps<{ crowd: Crowd, label: string }>()
const look = inject(wornLook)!
const canvas = ref<HTMLCanvasElement>()
const tall = (width: number) => Math.max(110, Math.min(200, width * props.crowd.cave.height / props.crowd.cave.length))
useCanvas(canvas, tall, () => [props.crowd, look.value], (context, width) => {
  const { X, Y } = drawCave(context, props.crowd.cave, width, tall(width))
  context.strokeStyle = ink.cyan
  context.lineWidth = 1.8
  context.globalAlpha = .75
  for (const { path } of props.crowd.tracks) line(context, path, X, Y)
  context.globalAlpha = 1
  for (const { path, finished } of props.crowd.tracks) {
    const [x, y] = path.at(-1)!
    face(context, look.value, finished ? 'happy' : 'focus', X(x), Y(y), 19)
  }
})
</script>

<template><div><canvas ref="canvas" role="img" :aria-label="label" /></div></template>
