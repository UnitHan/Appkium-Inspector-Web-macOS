import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { AppProvider } from './store/app-store.js';
import { LiveInspectorPanel } from './pages/LiveInspectorPanel.js';
import './styles/global.css';

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('root element not found');

// 라이브 인스펙터 보조 창은 ?view=live-inspector 로 로드된다.
const view = new URLSearchParams(window.location.search).get('view');

createRoot(rootEl).render(
  <StrictMode>
    {view === 'live-inspector' ? (
      <AppProvider>
        <LiveInspectorPanel />
      </AppProvider>
    ) : (
      <App />
    )}
  </StrictMode>,
);
