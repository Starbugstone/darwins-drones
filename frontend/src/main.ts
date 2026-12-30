import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHashHistory } from 'vue-router'
import App from './App.vue'
import Training from './Training.vue'
import Profile from './pages/Profile.vue'
import BotPage from './pages/Bot.vue'
import 'virtual:uno.css'
import './style.css'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'training', component: Training },
    { path: '/bot', name: 'bot', component: BotPage },
    { path: '/bot/record', name: 'record', component: BotPage },
    { path: '/workshop', name: 'workshop', component: BotPage },
    { path: '/profile', name: 'profile', component: Profile },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  // Opening a panel changes only the query. Keep the page where it is.
  scrollBehavior: (to, from) => to.name === from.name ? false : { top: 0 },
})

createApp(App).use(createPinia()).use(router).mount('#app')
