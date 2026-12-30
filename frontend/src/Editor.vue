<script setup lang="ts">
import { onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { profile, type Look, type Preferences } from './guest'
import { shownLook, useAccess } from './workshop/entitlements'

const props = defineProps<Preferences>()
const root = ref<HTMLElement>()
const access = useAccess()
const context = { ...props, store: profile, shownLook: (look: Look) => shownLook(look, access.value) }
let mounted: ReturnType<typeof DDProfile.mount>

// Another tab can change or forget the saved profile, or clear the whole storage, which sends no key.
// That also withdraws an open question about it. Settings share the storage and leave the page alone.
const changedElsewhere = ({ key }: StorageEvent) => {
  if (key === null || key === globalThis.DDProfile.KEY) mounted.refresh()
}
onMounted(() => {
  mounted = globalThis.DDProfile.mount(root.value!, context)
  window.addEventListener('storage', changedElsewhere)
})
onActivated(() => mounted.refresh())
watch([props, access], () => {
  Object.assign(context, props)
  mounted?.refresh()
}, { deep: true })
onBeforeUnmount(() => {
  window.removeEventListener('storage', changedElsewhere)
  mounted.destroy()
})
</script>

<template>
  <div ref="root" />
</template>
