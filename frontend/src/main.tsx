import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { SettingsProvider } from './context/SettingsContext.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SettingsProvider>
      <ErrorBoundary fallbackTitle="Đang khởi tạo TOEIC AI Platform">
        <App />
      </ErrorBoundary>
    </SettingsProvider>
  </StrictMode>,
);
