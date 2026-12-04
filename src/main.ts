import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { PiniaColada } from '@pinia/colada'
import { i18n } from './i18n/index.ts'
import { useSettingsStore, applyToDOM } from './modules/settings/store'

import App from './App.vue'
import router from './router'
import './assets/main.css'

const pinia = createPinia()
const app = createApp(App)

app.use(pinia)
app.use(PiniaColada, {})

app.use(router)
app.use(i18n)

app.mount('#app')

const settings = useSettingsStore()
applyToDOM(settings.state)

// Chiusura finestra: non serve un handler JS. I processi avviati con
// spawnStream vengono terminati dal backend all'uscita dell'app
// (RunEvent::Exit in src-tauri/src/lib.rs).
