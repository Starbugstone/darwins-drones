<script setup lang="ts">
import { computed } from 'vue'
import type { Lang } from '../types'
import { useSpeaker } from '../sound/speaker'
import { soundWords } from '../sound/words'

/** Why there is no sound, on a line of its own. The controls keep their places. */
const props = defineProps<{ lang: Lang }>()
const speaker = useSpeaker()
const note = computed(() => soundWords(props.lang, speaker.status).message)
</script>

<template><p class="sound-note" role="status">{{ note }}</p></template>

<style scoped>
.sound-note { margin: 0; padding: 0 1.25rem .55rem; color: var(--amber); font-size: .85rem; line-height: 1.3; }
/* The rows around it in Training.vue have the same edges. */
@media (max-width: 60rem), (max-height: 33rem) { .sound-note { padding-inline: 1rem; } }
.sound-note:empty { padding: 0; }
</style>
