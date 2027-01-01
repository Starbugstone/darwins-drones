<script setup lang="ts">
import { shared } from './art'
</script>

<!-- Once in the page. Hidden with display: none, the gradients would paint nothing. -->
<template><svg class="card-shapes" width="0" height="0" aria-hidden="true"><defs v-html="shared" /></svg></template>

<style scoped>.card-shapes { position: absolute; }</style>
