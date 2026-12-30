import { createRouter, createWebHistory } from 'vue-router';
import Home from '../pages/Home.vue';
import { useAuthStore } from '../stores/auth';

const router = createRouter({
  history: createWebHistory('/taiwan-stock-reviewer/'),
  routes: [
    {
      path: '/',
      name: 'home',
      component: Home,
    },
    {
      path: '/rankings',
      name: 'rankings',
      component: () => import('../pages/Rankings.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/market',
      name: 'market',
      component: () => import('../pages/MarketOverview.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/industries',
      name: 'industries',
      component: () => import('../pages/Industries.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/industries/:industry',
      name: 'industry-stocks',
      component: () => import('../pages/IndustryStocks.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/concepts/:conceptId',
      name: 'concept-stocks',
      component: () => import('../pages/IndustryStocks.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/stock/:symbol',
      name: 'stock-detail',
      component: () => import('../pages/StockDetail.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/',
    },
  ],
});

router.beforeEach(async (to) => {
  const authStore = useAuthStore();
  await authStore.initAuth();
  if (to.meta.requiresAuth && !authStore.isAuthenticated) {
    return { path: '/', replace: true };
  }
  return true;
});

export default router;
