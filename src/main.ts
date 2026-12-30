import { createApp } from 'vue';
import { createPinia } from 'pinia';
import './index.css';
import App from './App.vue';
import router from './router';
import { useAuthStore } from './stores/auth';
import { useWatchlistStore } from './stores/watchlist';

const app = createApp(App);
const pinia = createPinia();

app.use(pinia);

// 提前啟動認證檢查與自選股同步監聽
const authStore = useAuthStore(pinia);
void authStore.initAuth();
useWatchlistStore(pinia);

app.use(router);
app.mount('#app');

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
      .catch((err) => console.warn('ServiceWorker registration failed:', err));
  });
}
