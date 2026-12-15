import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './lib/monaco';
import './index.css';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { useStore } from './lib/store';

// Dev builds expose the store for automated UI checks.
if (import.meta.env.DEV) (window as unknown as { __store: typeof useStore }).__store = useStore;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
