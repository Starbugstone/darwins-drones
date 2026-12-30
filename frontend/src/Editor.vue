<script setup lang="ts">
import { onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { profile, type Look, type Preferences } from './guest'
import { shownLook, useAccess } from './workshop/entitlements'

const props = defineProps<Preferences>()
const emit = defineEmits<{ saved: [] }>()
const editor = useRoute().name === 'workshop' ? globalThis.DDWorkshop : globalThis.DDProfile
const root = ref<HTMLElement>()
// The bot page offers the accepted look at once, so it needs to hear about a save.
const store = Object.assign(Object.create(profile) as typeof profile, {
  saveLook(look: Look) { const result = profile.saveLook(look); emit('saved'); return result },
})
const access = useAccess()
const context = { ...props, store, shownLook: (look: Look) => shownLook(look, access.value) }
let mounted: ReturnType<typeof editor.mount>

onMounted(() => { mounted = editor.mount(root.value!, context) })
onActivated(() => mounted.refresh())
watch([props, access], () => {
  Object.assign(context, props)
  mounted?.refresh()
}, { deep: true })
onBeforeUnmount(() => mounted.destroy())
</script>

<template>
  <div ref="root" />
</template>
