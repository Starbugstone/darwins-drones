<script setup lang="ts">
import { computed } from 'vue'
import pip from '../../../arcade/art/pip.webp'
import { namedLook, sameAppearance } from '../bot-ui/look'
import type { Look } from '../guest'

const props = defineProps<{ look?: Look; label?: string }>()
const standard = namedLook('Pip')
// The name never enters the trusted decorative SVG.
const art = computed(() => !props.look || sameAppearance(props.look, standard)
  ? undefined : globalThis.DDLook.render(namedLook('', props.look)))
</script>

<template>
  <span v-if="art" class="portrait" :role="label ? 'img' : undefined" :aria-label="label" :aria-hidden="!label" v-html="art" />
  <img v-else :src="pip" class="portrait" width="72" height="72" :alt="label ?? ''">
</template>

<style scoped>
.portrait { display: block; width: var(--portrait, 3rem); height: var(--portrait, 3rem); flex: none; }
.portrait :deep(svg) { width: 100%; height: 100%; display: block; }
</style>
