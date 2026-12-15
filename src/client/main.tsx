import { lazy, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ToolLoader } from './components/ToolLoader';
import './styles/theme.css';
import './styles/discovery.css';
import './styles/workspace.css';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found in index.html');
}

const tour = new URLSearchParams(location.search).has('tour');
const Tour = lazy(() => import('./showcase/Tour'));
if (tour) document.title = 'ThoughtLab · 48-second lab tour';

createRoot(rootEl).render(
  <StrictMode>
    {tour ? (
      <ToolLoader name="the video tour" dismiss={() => location.assign(location.pathname)}>
        <Tour />
      </ToolLoader>
    ) : (
      <App />
    )}
  </StrictMode>,
);
