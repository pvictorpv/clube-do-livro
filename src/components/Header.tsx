import React from 'react';
import { BookOpen, Moon, Plus, Sun, User as UserIcon } from 'lucide-react';
import type { Club, UserProfile } from '../types';

interface HeaderProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  clubs: Club[];
  activeClubId: string | null;
  onSelectClub: (clubId: string) => void;
  onOpenNewClub: () => void;
  onOpenProfile: () => void;
  onSignIn: () => void;
  onGoHome: () => void;
  userProfile: UserProfile | null;
  isSignedIn: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  theme,
  onToggleTheme,
  clubs,
  activeClubId,
  onSelectClub,
  onOpenNewClub,
  onOpenProfile,
  onSignIn,
  onGoHome,
  userProfile,
  isSignedIn,
}) => {
  return (
    <header className="topbar">
      <div className="container topbar-inner">
        <div className="brand-group">
          <button
            type="button"
            className="brand-mark"
            id="brand-home-btn"
            onClick={onGoHome}
            aria-label="Ir para o início do Livro Sem Filtro"
          >
            <span className="brand-emblem" aria-hidden="true">
              <BookOpen size={16} strokeWidth={1.8} />
            </span>
            <span>
              <span className="brand-title">Livro Sem Filtro</span>
              <span className="brand-sub">Clube do Livro</span>
            </span>
          </button>

          {isSignedIn && clubs.length > 0 && (
            <select
              id="club-switcher"
              className="club-select"
              aria-label="Selecionar clube do livro"
              value={activeClubId || ''}
              onChange={(e) => onSelectClub(e.target.value)}
            >
              {clubs.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="topbar-actions">
          {isSignedIn && (
            <button
              type="button"
              id="new-club-header-btn"
              className="btn btn-secondary btn-sm"
              onClick={onOpenNewClub}
            >
              <Plus size={14} />
              <span>Clubes</span>
            </button>
          )}

          <button
            type="button"
            id="theme-toggle-btn"
            className="icon-btn"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Alternar para modo claro' : 'Alternar para modo escuro'}
            aria-label={theme === 'dark' ? 'Alternar para modo claro' : 'Alternar para modo escuro'}
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>

          {isSignedIn ? (
            <button
              type="button"
              id="profile-menu-btn"
              className="btn btn-ghost btn-sm"
              onClick={onOpenProfile}
            >
              <UserIcon size={15} />
              <span>{userProfile?.displayName?.split(' ')[0] || 'Perfil'}</span>
            </button>
          ) : (
            <button
              type="button"
              id="header-signin-btn"
              className="btn btn-primary btn-sm"
              onClick={onSignIn}
            >
              Entrar com Google
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
