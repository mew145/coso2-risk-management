import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.js';

// Apply saved theme before React mounts to prevent flash
const savedTheme = localStorage.getItem('theme');
if (
  savedTheme === 'dark' ||
  (!savedTheme && window.matchMedia('(prefers-color-scheme: dark)').matches)
) {
  document.documentElement.classList.add('dark');
}

const rootEl = document.getElementById('root');
if (!rootEl) {
  document.body.innerHTML =
    '<pre style="padding:32px;color:red">Error: no se encontró el elemento #root en el DOM.</pre>';
} else {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
