import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary fallbackTitle="حدث خطأ غير متوقع في المختبر الافتراضي">
    <App />
  </ErrorBoundary>,
);

const bootLoader = document.getElementById('zlab-boot-loader');
if (bootLoader) {
  requestAnimationFrame(() => {
    bootLoader.classList.add('is-done');
    window.setTimeout(() => {
      bootLoader.remove();
    }, 420);
  });
}
