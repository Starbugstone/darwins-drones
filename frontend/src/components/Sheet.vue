<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import type { Lang } from '../types'
import { idleEscape } from '../shell/escape'
import { useCramped, useMoreInside } from '../shell/media'
import { useSheet } from '../shell/sheet'
import Icon from './Icon.vue'

/** Details over the calm screen. The flight and the training behind it go on. `low` keeps the cave in view above it. The `foot` slot stays in sight under the rest, unless that leaves the rest no room. */
const props = defineProps<{ open: boolean; title: string; lang: Lang; opener: string; low?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const titleId = useId()
const heading = ref<HTMLElement>()
const body = ref<HTMLElement>()
const sheet = ref<HTMLElement>()
const more = useMoreInside(body), whole = useCramped(body), moreBelow = useMoreInside(sheet)
const { guard, settled } = useSheet(() => props.open, heading, () => props.opener)
const close = computed(() => props.lang === 'fr' ? 'Fermer' : 'Close')
</script>

<template>
  <template v-if="open">
    <!-- A press on the shade keeps the focus in the sheet, so closing can hand it back. -->
    <div class="sheet-shade" aria-hidden="true" @mousedown.prevent @click="settled($event) && emit('close')" />
    <section ref="sheet" class="sheet" :class="{ low, whole, more: whole && moreBelow }" role="dialog" :aria-labelledby="titleId" tabindex="-1"
      v-bind="guard" @keydown.esc="idleEscape($event) && emit('close')">
      <div class="sheet-head">
        <h2 :id="titleId" ref="heading" tabindex="-1">{{ title }}</h2>
        <button type="button" class="sheet-close" :aria-label="close" :title="close" @click="emit('close')"><Icon name="close" /></button>
      </div>
      <div ref="body" class="sheet-body"><div><slot /></div></div>
      <div v-if="$slots.foot" class="sheet-foot" :class="{ more }"><slot name="foot" /></div>
    </section>
  </template>
</template>
