import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './ui/styles.css';

// The figure lab is a development tool, reached with ?lab. In a production
// build the condition is false and the lab is never bundled.
const lab = import.meta.env.DEV && new URLSearchParams(location.search).has('lab');
const FigureLab = lab ? lazy(() => import('./ui/FigureLab')) : null;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {FigureLab ? (
      <Suspense fallback={null}>
        <FigureLab />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
);
