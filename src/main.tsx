import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ProjectionView } from './ProjectionView';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Application root not found.');

createRoot(root).render(
  <React.StrictMode>
    {new URLSearchParams(window.location.search).get('view') === 'output' ? <ProjectionView /> : <App />}
  </React.StrictMode>,
);
