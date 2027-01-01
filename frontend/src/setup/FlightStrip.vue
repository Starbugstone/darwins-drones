<script setup lang="ts">
import type { Lang } from '../types'
import Icon from '../components/Icon.vue'
import { labels } from './labels'
import type { CourseName } from './course'
import { places } from './places'

defineProps<{ lang: Lang; current: CourseName; memory?: CourseName }>()
const pictures: Partial<Record<CourseName, string>> = places
</script>

<template>
  <ol class="flights" :aria-label="lang === 'fr' ? 'Vols par pilote' : 'Flights per pilot'">
    <li v-for="(course, i) in [current, current, memory ?? current]" :key="i" :class="{ revisit: i === 2 && memory }">
      <img v-if="pictures[course]" :src="pictures[course]" alt="">
      <Icon v-else name="cave" />
      <span>{{ i + 1 }}</span>
      <b>{{ labels[lang].styles[course].name }}</b>
    </li>
  </ol>
</template>

<style scoped>
.flights { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .38rem; margin: 0; padding: 0; list-style: none; }
li { position: relative; overflow: hidden; border: 1px solid #36597e; border-radius: .6rem; color: white; text-align: center; background: #102645; }
img, svg { display: block; width: 100%; height: 2.45rem; object-fit: cover; }
svg { padding: .25rem; color: var(--cyan); }
span { position: absolute; top: .22rem; left: .22rem; background: #08142b; color: var(--cyan); border-radius: 50%; width: 1.3rem; font: 900 .8rem/1.3rem var(--body); }
b { display: block; padding: .3rem .1rem; font-size: .79rem; line-height: 1.2; overflow-wrap: anywhere; }
.revisit { color: var(--amber); border-color: currentColor; background: #30243a; }
.revisit span { color: #14142a; background: var(--amber); }
</style>
