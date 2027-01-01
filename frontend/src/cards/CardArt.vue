<script setup lang="ts">
import { computed } from 'vue'
import type { Look } from '../guest'
import { picture } from './art'
import type { Placed } from './plan'

/** The picture on a card. CardShapes.vue has to be in the page. */
const props = defineProps<{ of: Placed; look?: Look }>()
const inside = computed(() => picture(props.of, props.look))
</script>

<template>
  <svg class="card-art" viewBox="0 0 120 84" preserveAspectRatio="xMidYMid slice" aria-hidden="true" v-html="inside" />
</template>

<style scoped>
.card-art { display: block; width: 100%; height: 100%; forced-color-adjust: none; }
</style>
