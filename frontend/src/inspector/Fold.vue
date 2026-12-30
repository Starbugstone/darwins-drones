<script setup lang="ts">
/** Secondary details. A phone keeps them closed so the page stays short. */
defineProps<{ fold: boolean, label: string }>()
</script>

<template>
  <details v-if="fold">
    <summary>{{ label }}</summary>
    <slot />
  </details>
  <slot v-else />
</template>
