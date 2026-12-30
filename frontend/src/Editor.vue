<script setup lang="ts">
import { onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { profile, type Look, type Preferences } from './guest'
import { shownLook, useAccess } from './workshop/entitlements'

const props = defineProps<Preferences>()
const root = ref<HTMLElement>()
const access = useAccess()
const context = { ...props, store: profile, shownLook: (look: Look) => shownLook(look, access.value) }
let mounted: ReturnType<typeof DDProfile.mount>

onMounted(() => { mounted = globalThis.DDProfile.mount(root.value!, context) })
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
