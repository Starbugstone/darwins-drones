<script setup lang="ts">
import { inject, ref, watchPostEffect } from 'vue'
import { drawPortrait } from '../stage/pipPortrait'
import type { PipMood } from '../stage/reaction'
import { still, wornLook } from './drawing'

const props = defineProps<{ mood: PipMood, text: string }>()
const look = inject(wornLook)!
const canvas = ref<HTMLCanvasElement>()
watchPostEffect(() => { if (canvas.value) drawPortrait(canvas.value, look.value, still(props.mood)) })
</script>

<template>
  <div class="say">
    <canvas ref="canvas" width="192" height="192" aria-hidden="true" />
    <p>{{ text }}</p>
  </div>
</template>

<style scoped>
.say { display: grid; grid-template-columns: 4.6rem minmax(0, 1fr); gap: .8rem; align-items: center; }
canvas { width: 5.2rem; margin-left: -.3rem; }
p { position: relative; justify-self: start; padding: .7rem .95rem; border: 1px solid #86dfff80; border-radius: 1rem; background: linear-gradient(110deg, #102d51, #0a1a36); font-weight: 700; font-size: 1.05rem; line-height: 1.35; }
p::before { content: ''; position: absolute; left: -.5rem; top: calc(50% - .45rem); width: .9rem; height: .9rem; rotate: 45deg; background: #102c50; border: solid #86dfff80; border-width: 0 0 1px 1px; }
</style>
