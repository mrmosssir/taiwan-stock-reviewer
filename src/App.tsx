import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import type { ReactElement } from 'react';
import { Home } from './pages/Home';
import { StockDetail } from './pages/StockDetail';
import { MarketOverview } from './pages/MarketOverview';
import { Industries } from './pages/Industries';
import { IndustryStocks } from './pages/IndustryStocks';
import { AuthProvider, useAuth } from './context/AuthContext';
import { WatchlistProvider } from './context/WatchlistContext';
import { LoginModal } from './components/LoginModal';
import { WatchlistImportModal } from './components/WatchlistImportModal';

const RequireAuth = ({ children }: { children: ReactElement }) => {
  const { isAuthenticated, isCheckingAuth } = useAuth();

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center">
        <div className="flex items-center gap-3 px-5 py-3.5 rounded-2xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-sm text-sm text-gray-600 dark:text-gray-300">
          <span className="w-5 h-5 border-2 border-blue-600 dark:border-blue-400 border-t-transparent rounded-full animate-spin" />
          <span>驗證登入狀態中...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  return children;
};

function App() {
  return (
    <BrowserRouter basename="/taiwan-stock-reviewer">
      <AuthProvider>
        <WatchlistProvider>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route
              path="/market"
              element={
                <RequireAuth>
                  <MarketOverview />
                </RequireAuth>
              }
            />
            <Route
              path="/industries"
              element={
                <RequireAuth>
                  <Industries />
                </RequireAuth>
              }
            />
            <Route
              path="/industries/:industry"
              element={
                <RequireAuth>
                  <IndustryStocks />
                </RequireAuth>
              }
            />
            <Route
              path="/concepts/:conceptId"
              element={
                <RequireAuth>
                  <IndustryStocks />
                </RequireAuth>
              }
            />
            <Route
              path="/stock/:symbol"
              element={
                <RequireAuth>
                  <StockDetail />
                </RequireAuth>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <LoginModal />
          <WatchlistImportModal />
        </WatchlistProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
