import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { OptionsApp } from './OptionsApp';
import './options.css';

const container = document.getElementById('root');
if (!container) throw new Error('Aloha Player options: #root is missing');

createRoot(container).render(
  <StrictMode>
    <OptionsApp />
  </StrictMode>,
);
