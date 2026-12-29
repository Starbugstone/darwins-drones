import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHashHistory } from 'vue-router'
import App from './App.vue'
import Training from './Training.vue'
import Editor from './Editor.vue'
import 'virtual:uno.css'
import './style.css'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'training', component: Training },
    { path: '/workshop', name: 'workshop', component: Editor },
    { path: '/profile', name: 'profile', component: Editor },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  scrollBehavior: () => ({ top: 0 }),
})

createApp(App).use(createPinia()).use(router).mount('#app')
