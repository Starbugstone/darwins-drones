<script setup lang="ts">
import { computed, onBeforeUnmount, onDeactivated, ref } from 'vue'
import { PopoverRoot, PopoverTrigger, PopoverContent, PopoverClose, PopoverPortal } from 'reka-ui'
import type { Lang } from '../types'
import type { Chassis } from '../bot-ui/chassis'
import Icon from './Icon.vue'
import SoundButton from './SoundButton.vue'
import SoundLevels from './SoundLevels.vue'

const props = defineProps<{ lang: Lang; chassis?: Chassis }>()
const emit = defineEmits<{ open: [value: boolean] }>()
const open = ref(false)
function show(value: boolean) {
  open.value = value
  emit('open', value)
}
// The flight is silent while this is open. A window that gets smaller takes it away without closing it first.
function close() { if (open.value) show(false) }
onDeactivated(close)
onBeforeUnmount(close)

const t = computed(() => props.lang === 'fr' ? { mixer: 'Réglages du son', close: 'Fermer' } : { mixer: 'Sound settings', close: 'Close' })
</script>

<template>
  <div class="sound" :lang>
    <SoundButton class="speaker" :lang />
    <PopoverRoot :open @update:open="show">
      <PopoverTrigger class="mix" :title="t.mixer" :aria-label="t.mixer"><Icon name="settings" /></PopoverTrigger>
      <PopoverPortal>
        <PopoverContent class="preferences" align="end" :side-offset="10" :collision-padding="12"
          :aria-label="t.mixer" :lang>
          <div class="u-flex u-items-center u-justify-between">
            <strong>{{ t.mixer }}</strong>
            <PopoverClose :aria-label="t.close" class="display-button"><Icon name="close" /></PopoverClose>
          </div>
          <SoundLevels :lang :chassis />
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>
  </div>
</template>

<style scoped>
.sound { display: flex; align-items: center; }
.sound button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 2.75rem;
  min-width: 2.75rem;
  padding: .5rem;
  gap: .45rem;
  background: #122541;
  color: var(--muted);
  border: 1px solid #3c5375;
  font-size: .88rem;
  font-weight: 800;
}
.speaker { border-radius: .6rem 0 0 .6rem; }
.sound .mix { border-radius: 0 .6rem .6rem 0; border-left: none; }
.sound button:hover { color: white; background: #223b5d; }
.sound button:is([aria-pressed=true], [data-state=open]) { color: var(--cyan); background: #193958; }
</style>
