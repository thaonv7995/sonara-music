
import React from 'react';
import { UserProfile } from './UserProfile';

interface HeaderProps {
  search: string;
  setSearch: (search: string) => void;
  handleSearchSubmit: (event: React.FormEvent) => void;
}

const Header: React.FC<HeaderProps> = ({ search, setSearch, handleSearchSubmit }) => {
  return (
    <header className="header">
      <div className="header__search">
        <form className="header__search-form" onSubmit={handleSearchSubmit}>
          <input
            type="search"
            placeholder="Search songs, artists, albums…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <button type="submit">Search</button>
        </form>
      </div>
      <div className="header__actions">
        <UserProfile />
      </div>
    </header>
  );
};

export default Header;
