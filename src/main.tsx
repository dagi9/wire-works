import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { initFeatures } from './platform/features';
import './app/styles.css';

// Feature flags come from the persisted app configuration.
initFeatures(typeof window === 'undefined' ? undefined : window.localStorage);

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root');
createRoot(container).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
