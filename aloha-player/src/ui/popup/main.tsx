import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { PopupApp } from './PopupApp';
import './popup.css';

const container = document.getElementById('root');
if (!container) throw new Error('Aloha Player popup: #root is missing');

createRoot(container).render(
  <StrictMode>
    <PopupApp />
  </StrictMode>,
);
