import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '../../src/App';
import '../../src/styles.css';
import { presenter } from './presenter';
import './mock.css';

const storage = new Map<string, string>();
const temporaryStorage: Storage = {
  get length() { return storage.size; },
  clear: () => storage.clear(),
  getItem: (key) => storage.get(key) ?? null,
  key: (index) => Array.from(storage.keys())[index] ?? null,
  removeItem: (key) => { storage.delete(key); },
  setItem: (key, value) => { storage.set(key, String(value)); },
};
Object.defineProperty(window, 'localStorage', { value: temporaryStorage });
Object.defineProperty(window, 'presenter', { value: presenter });
Object.defineProperty(navigator, 'clipboard', { value: {
  writeText: async () => { throw new Error('Mock only: clipboard is not modified.'); },
} });

const root = document.getElementById('root');
if (!root) throw new Error('Mock root is missing.');
createRoot(root).render(<React.StrictMode>
  <div className="mock-banner" role="note">INTERACTIVE MOCK · FICTIONAL DATA ONLY · NO REAL FILES, OUTPUT OR SYNC · NEVER ENTER REAL CREDENTIALS · RELOAD RESETS CHANGES
    <span className="mock-banner-detail">Sync screen wording reflects the current application and may not reflect the agreed contract.</span>
    <span className="mock-banner-detail">Keyboard trial: Tab between controls; ↑ / ↓ navigate. Enter selects; press Enter twice quickly on a song or Preview slide for Live. Live clicks and arrows change output.</span>
  </div>
  <App />
</React.StrictMode>);
