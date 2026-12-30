import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {applyTheme, getSavedTheme} from './lib/theme';
import {preloadAppIcons} from './lib/preloadIcons';

applyTheme(getSavedTheme(), false);
preloadAppIcons();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
