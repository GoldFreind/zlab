import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary fallbackTitle="حدث خطأ غير متوقع في المختبر الافتراضي">
    <App />
  </ErrorBoundary>,
);

const bootWin = window as Window & { __zlabBootTimer?: number };
if (bootWin.__zlabBootTimer) {
  window.clearInterval(bootWin.__zlabBootTimer);
}
const bootPct = document.getElementById('zlab-boot-pct');
const bootFill = document.getElementById('zlab-boot-fill');
if (bootPct) bootPct.textContent = '100%';
if (bootFill) bootFill.style.width = '100%';

const bootLoader = document.getElementById('zlab-boot-loader');
if (bootLoader) {
  requestAnimationFrame(() => {
    bootLoader.classList.add('is-done');
    window.setTimeout(() => {
      bootLoader.remove();
    }, 380);
  });
}
