import React from 'react';

interface SidebarProps {
  currentView?: string;
  onNavigate?: (view: string) => void;
}

const Sidebar: React.FC<SidebarProps> = ({ currentView = 'home', onNavigate }) => {
  const handleNavClick = (view: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    if (onNavigate) {
      onNavigate(view);
    }
  };

  return (
    <aside className="sidebar">
      {/* Logo */}
      <div className="sidebar__logo">
        <div className="sidebar__logo-icon">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="24" height="24">
            <path d="M9 18V5l12-2v13"/>
            <circle cx="6" cy="18" r="3"/>
            <circle cx="18" cy="16" r="3"/>
          </svg>
        </div>
        <span className="sidebar__logo-text">Personal Music</span>
      </div>

      {/* Main Navigation */}
      <nav className="sidebar__nav">
        <ul>
          <li className="sidebar__nav-item">
            <a
              href="#"
              className={`sidebar__nav-link ${currentView === 'home' ? 'sidebar__nav-link--active' : ''}`}
              onClick={handleNavClick('home')}
            >
              <span className="sidebar__nav-icon">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="24" height="24">
                  <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
                  <polyline points="9 22 9 12 15 12 15 22"/>
                </svg>
              </span>
              <span>Home</span>
            </a>
          </li>
          <li className="sidebar__nav-item">
            <a
              href="#"
              className={`sidebar__nav-link ${currentView === 'explore' ? 'sidebar__nav-link--active' : ''}`}
              onClick={handleNavClick('explore')}
            >
              <span className="sidebar__nav-icon">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="24" height="24">
                  <circle cx="11" cy="11" r="8"/>
                  <path d="m21 21-4.35-4.35"/>
                </svg>
              </span>
              <span>Explore</span>
            </a>
          </li>
          <li className="sidebar__nav-item">
            <a
              href="#"
              className={`sidebar__nav-link ${currentView === 'library' ? 'sidebar__nav-link--active' : ''}`}
              onClick={handleNavClick('library')}
            >
              <span className="sidebar__nav-icon">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="24" height="24">
                  <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
                  <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
                </svg>
              </span>
              <span>Library</span>
            </a>
          </li>
        </ul>
      </nav>

      {/* Playlists section */}
      <div className="sidebar__section">
        <h3 className="sidebar__section-title">Playlists</h3>
        <ul>
          <li className="sidebar__playlist-item">
            <a 
              href="#" 
              className="sidebar__playlist-link" 
              onClick={handleNavClick('favorites')}
            >
              <span className="sidebar__nav-icon">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" width="20" height="20">
                  <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
                </svg>
              </span>
              <span>Liked Songs</span>
            </a>
          </li>
          <li className="sidebar__playlist-item">
            <a 
              href="#" 
              className="sidebar__playlist-link" 
              onClick={handleNavClick('recent')}
            >
              <span className="sidebar__nav-icon">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="20" height="20">
                  <circle cx="12" cy="12" r="10"/>
                  <polyline points="12 6 12 12 16 14"/>
                </svg>
              </span>
              <span>Recently Played</span>
            </a>
          </li>
          <li className="sidebar__playlist-item">
            <a
              href="#"
              className={`sidebar__playlist-link ${currentView === 'playlists' ? 'sidebar__playlist-link--active' : ''}`}
              onClick={handleNavClick('playlists')}
            >
              <span className="sidebar__nav-icon">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="20" height="20">
                  <path d="M21 15V6"/>
                  <path d="M18.5 18a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z"/>
                  <path d="M12 12H3"/>
                  <path d="M16 6H3"/>
                  <path d="M12 18H3"/>
                </svg>
              </span>
              <span>My Playlists</span>
            </a>
          </li>
          <li className="sidebar__playlist-item">
            <a
              href="#"
              className={`sidebar__playlist-link ${currentView === 'analytics' ? 'sidebar__playlist-link--active' : ''}`}
              onClick={handleNavClick('analytics')}
            >
              <span className="sidebar__nav-icon">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="20" height="20">
                  <line x1="18" y1="20" x2="18" y2="10"/>
                  <line x1="12" y1="20" x2="12" y2="4"/>
                  <line x1="6" y1="20" x2="6" y2="14"/>
                </svg>
              </span>
              <span>Analytics</span>
            </a>
          </li>
          <li className="sidebar__playlist-item">
            <a
              href="#"
              className="sidebar__playlist-link"
              onClick={handleNavClick('mixes')}
            >
              <span className="sidebar__nav-icon">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="20" height="20">
                  <path d="M9 18V5l12-2v13"/>
                  <circle cx="6" cy="18" r="3"/>
                  <circle cx="18" cy="16" r="3"/>
                  <path d="M9 18l6-3"/>
                  <path d="M15 15l6-3"/>
                </svg>
              </span>
              <span>Mixes</span>
            </a>
          </li>
          <li className="sidebar__playlist-item">
            <a
              href="#"
              className="sidebar__playlist-link"
              onClick={handleNavClick('upload')}
            >
              <span className="sidebar__nav-icon">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="20" height="20">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                  <polyline points="17 8 12 3 7 8"/>
                  <line x1="12" y1="3" x2="12" y2="15"/>
                </svg>
              </span>
              <span>Upload Music</span>
            </a>
          </li>
        </ul>
      </div>

      {/* Quick picks */}
      <div className="sidebar__section">
        <h3 className="sidebar__section-title">Quick Access</h3>
        <ul>
          <li className="sidebar__playlist-item">
            <a 
              href="#" 
              className="sidebar__playlist-link" 
              onClick={handleNavClick('random')}
            >
              <span className="sidebar__nav-icon">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="20" height="20">
                  <polyline points="16 3 21 3 21 8"/>
                  <line x1="4" y1="20" x2="21" y2="3"/>
                  <polyline points="21 16 21 21 16 21"/>
                  <line x1="15" y1="15" x2="21" y2="21"/>
                  <line x1="4" y1="4" x2="9" y2="9"/>
                </svg>
              </span>
              <span>Random Mix</span>
            </a>
          </li>
          <li className="sidebar__playlist-item">
            <a 
              href="#" 
              className={`sidebar__playlist-link ${currentView === 'settings' ? 'sidebar__playlist-link--active' : ''}`}
              onClick={handleNavClick('settings')}
            >
              <span className="sidebar__nav-icon">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="20" height="20">
                  <circle cx="12" cy="12" r="3"/>
                  <path d="M12 1v6m0 6v6M5.64 5.64l4.24 4.24m4.24 4.24l4.24 4.24M1 12h6m6 0h6M5.64 18.36l4.24-4.24m4.24-4.24l4.24-4.24"/>
                </svg>
              </span>
              <span>Settings</span>
            </a>
          </li>
        </ul>
      </div>
    </aside>
  );
};

export default Sidebar;
