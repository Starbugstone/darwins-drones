<script setup lang="ts">
import { onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { profile, type Look, type Preferences } from './guest'

const props = defineProps<Preferences>()
const emit = defineEmits<{ saved: [] }>()
const editor = useRoute().name === 'workshop' ? globalThis.DDWorkshop : globalThis.DDProfile
const root = ref<HTMLElement>()
// The bot page offers the accepted look at once, so it needs to hear about a save.
const store = Object.assign(Object.create(profile) as typeof profile, {
  saveLook(look: Look) { const result = profile.saveLook(look); emit('saved'); return result },
})
const context = { ...props, store }
let mounted: ReturnType<typeof editor.mount>

onMounted(() => { mounted = editor.mount(root.value!, context) })
onActivated(() => mounted.refresh())
watch(props, () => {
  Object.assign(context, props)
  mounted.refresh()
})
onBeforeUnmount(() => mounted.destroy())
</script>

<template>
  <div ref="root" />
</template>
