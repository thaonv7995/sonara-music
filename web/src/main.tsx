import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { AuthProvider } from './contexts/AuthContext';
// Import CSS files directly to ensure Vite processes them correctly
import './styles/design-system.css';
import './styles/modern-styles.css';
import './styles/track-card.css';
import './styles/player.css';
import './styles/visualizer.css';
import './styles/crossfade.css';
import './styles/responsive.css';
import './styles/auth.css';
import './styles/user-profile.css';
import './styles/loading.css';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </React.StrictMode>
);
