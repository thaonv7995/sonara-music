import { jsx as _jsx } from "react/jsx-runtime";
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
// Import CSS files directly to ensure Vite processes them correctly
import './styles/design-system.css';
import './styles/modern-styles.css';
import './styles/track-card.css';
import './styles/player.css';
import './styles/visualizer.css';
import './styles/crossfade.css';
import './styles/responsive.css';
ReactDOM.createRoot(document.getElementById('root')).render(_jsx(React.StrictMode, { children: _jsx(App, {}) }));
