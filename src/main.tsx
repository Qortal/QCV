import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './theme/fonts.css';
import './theme/hub-theme.css';
import './styles/base.css';
import './styles/cv.css';
import { App } from './App';
import { ToastProvider } from './components/Toast';
import { followHubTheme } from './lib/theme';

followHubTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <App />
    </ToastProvider>
  </StrictMode>,
);
