<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import type { Preferences } from '../guest'
import { useSession } from '../session'
import Editor from '../Editor.vue'
import AccountBenefits from '../shell/AccountBenefits.vue'

defineProps<Preferences>()
const Accounts = import.meta.env.MODE === 'accounts'
  ? defineAsyncComponent(() => import('../accounts/Accounts.vue')) : undefined
const session = useSession()
</script>

<template>
  <div class="profile">
    <h1>{{ lang === 'fr' ? 'Profil' : 'Profile' }}</h1>
    <Accounts v-if="Accounts" :lang />
    <AccountBenefits v-else :lang />
    <h2 v-if="Accounts">{{ lang === 'fr' ? 'Profil invité sur cet appareil' : 'Guest profile on this device' }}</h2>
    <Editor :lang :large :reduced :chassis="session.look.chassis" />
  </div>
</template>

<style scoped>
h1 { margin: 0; font: italic 900 clamp(1.9rem, 4vw, 2.6rem)/1.05 var(--display); }
/* The page has its own title. The editor's storage status stays. */
.profile :deep(.dp-title h1) { display: none; }
</style>
