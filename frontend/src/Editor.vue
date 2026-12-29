<script setup lang="ts">
import { onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { profile, type Preferences } from './guest'

const props = defineProps<Preferences>()
const editor = useRoute().name === 'workshop' ? globalThis.DDWorkshop : globalThis.DDProfile
const root = ref<HTMLElement>()
const context = { ...props, store: profile }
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
