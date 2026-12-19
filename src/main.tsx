import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

if (import.meta.env.PROD) {
  registerSW({
    immediate: true,
    onRegisterError(err) {
      console.warn('Service worker registration failed:', err);
    },
  });
} else if ('serviceWorker' in navigator) {
  // Clean up any stale dev service worker so preview always loads fresh modules
  navigator.serviceWorker
    .getRegistrations()
    .then((regs) => {
      regs.forEach((reg) => {
        if (reg.active?.scriptURL.includes('dev-sw')) {
          void reg.unregister();
        }
      });
    })
    .catch(() => {
      // Ignore in restricted iframes
    });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
