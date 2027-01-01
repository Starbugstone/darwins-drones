<script setup lang="ts">
import { defineAsyncComponent, watch } from 'vue'
import { useRoute } from 'vue-router'
import { requested } from '../accounts/mail'
import type { Preferences } from '../guest'
import { useSession } from '../session'
import Editor from '../Editor.vue'
import AccountBenefits from '../shell/AccountBenefits.vue'

defineProps<Preferences>()
const Accounts = import.meta.env.MODE === 'accounts'
  ? defineAsyncComponent(() => import('../accounts/Accounts.vue')) : undefined
const session = useSession()
if (Accounts) {
  const route = useRoute()
  watch(() => route.query.accounts, open => {
    if (open === '1') requested.value = true
  }, { immediate: true })
}
</script>

<template>
  <div class="profile">
    <h1>{{ lang === 'fr' ? 'Profil' : 'Profile' }}</h1>
    <Accounts v-if="Accounts && requested" :lang />
    <template v-else>
      <RouterLink v-if="Accounts" class="test-link" :to="{ name: 'profile', query: { accounts: '1' } }">
        {{ lang === 'fr' ? 'Ouvrir les comptes de test' : 'Open test accounts' }}
      </RouterLink>
      <AccountBenefits :lang />
    </template>
    <h2 v-if="Accounts">{{ lang === 'fr' ? 'Profil invité sur cet appareil' : 'Guest profile on this device' }}</h2>
    <Editor :lang :large :reduced :chassis="session.look.chassis" />
  </div>
</template>

<style scoped>
.test-link { display: inline-block; margin-block: 1rem; padding: .8rem 1rem; border-radius: .6rem; color: var(--void); background: var(--cyan); font-weight: 800; }
h1 { margin: 0; font: italic 900 clamp(1.9rem, 4vw, 2.6rem)/1.05 var(--display); }
/* The page has its own title. The editor's storage status stays. */
.profile :deep(.dp-title h1) { display: none; }
</style>
