import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles.css';
import { BlockedApp } from './BlockedApp';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BlockedApp />
  </StrictMode>,
);
