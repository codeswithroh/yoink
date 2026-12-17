import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import Landing from './pages/Landing';
import AppShell from './pages/app/AppShell';
import Play from './pages/Play';
import { WipeProvider } from './ui/Wipe';
import './styles.css';
import './landing.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <WipeProvider>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/app/*" element={<AppShell />} />
        <Route path="/play" element={<Play />} />
      </Routes>
      </WipeProvider>
    </BrowserRouter>
  </StrictMode>,
);
