import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHashHistory } from 'vue-router'
import { takeLink } from './accounts/mail'
import App from './App.vue'
import Training from './Training.vue'
import Profile from './pages/Profile.vue'
import BotPage from './pages/Bot.vue'
import Learn from './learn/Learn.vue'
import { creditsHash } from './shell/credits'
import { useSpeaker } from './sound/speaker'
import 'virtual:uno.css'
import './style.css'

// Mail programs may fetch these links. Only a submitted password can use one.
if (import.meta.env.MODE === 'accounts') takeLink()

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'training', component: Training },
    { path: '/bot', name: 'bot', component: BotPage },
    { path: '/bot/record', name: 'record', component: BotPage },
    { path: '/workshop', name: 'workshop', component: BotPage },
    { path: '/learn', name: 'learn', component: Learn },
    { path: '/profile', name: 'profile', component: Profile },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  // Opening a panel changes only the query. Keep the page where it is. The credits scroll into view by themselves.
  scrollBehavior: (to, from) => to.name === from.name || to.hash === creditsHash || to.name === 'learn' && to.hash === '#learn-5' ? false : { top: 0 },
})

const pinia = createPinia()
createApp(App).use(pinia).use(router).mount('#app')
useSpeaker(pinia).listen()
