import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { HoverCardView } from './pages/HoverCardView';
import { TaskbarStripView } from './pages/TaskbarStripView';
import './styles/globals.css';

const view = new URLSearchParams(window.location.search).get('view');

if (view === 'taskbar-strip' || view === 'hover-card') {
  document.documentElement.classList.add('transparent-overlay');
  document.body.classList.add('transparent-overlay');
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {view === 'taskbar-strip' ? (
      <TaskbarStripView />
    ) : view === 'hover-card' ? (
      <HoverCardView />
    ) : (
      <App />
    )}
  </React.StrictMode>
);
