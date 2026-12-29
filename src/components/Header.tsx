import React from 'react';
import { BookOpen, Download, Moon, Plus, Sun } from 'lucide-react';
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
  showInstallButton: boolean;
  onInstallClick: () => void;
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
  showInstallButton,
  onInstallClick,
  userProfile,
  isSignedIn,
}) => {
  const firstName = userProfile?.displayName?.trim().split(' ')[0] || 'Perfil';
  const initial = firstName.slice(0, 1).toUpperCase();

  return (
    <header className="topbar">
      <div className="topbar-ribbon" aria-hidden="true" />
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
              <span className="brand-bookmark" />
              <BookOpen size={19} strokeWidth={1.85} />
            </span>
            <span className="brand-wordmark">
              <span className="brand-title">
                Livro <em className="brand-title-italic">Sem Filtro</em>
              </span>
              <span className="brand-sub">clube de leitura</span>
            </span>
          </button>

          {isSignedIn && clubs.length > 0 && (
            <div className="club-switcher-wrap">
              <span className="club-switcher-dot" aria-hidden="true" />
              <select
                id="club-switcher"
                className="club-select"
                aria-label="Escolher clube"
                value={activeClubId || ''}
                onChange={(e) => onSelectClub(e.target.value)}
              >
                {clubs.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="topbar-actions">
          {showInstallButton && (
            <button
              type="button"
              id="install-pwa-header-btn"
              className="btn btn-secondary btn-sm topbar-install-btn"
              onClick={onInstallClick}
              title="Instalar app na tela inicial"
              aria-label="Instalar Livro Sem Filtro na tela inicial"
            >
              <Download size={14} />
              <span className="hide-xs">Instalar</span>
            </button>
          )}

          {isSignedIn && (
            <button
              type="button"
              id="new-club-header-btn"
              className="btn btn-secondary btn-sm topbar-pill"
              onClick={onOpenNewClub}
            >
              <Plus size={14} />
              <span>Clubes</span>
            </button>
          )}

          <button
            type="button"
            id="theme-toggle-btn"
            className="icon-btn topbar-icon-btn"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Modo claro' : 'Modo escuro'}
            aria-label={theme === 'dark' ? 'Alternar para modo claro' : 'Alternar para modo escuro'}
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>

          {isSignedIn ? (
            <button
              type="button"
              id="profile-menu-btn"
              className="profile-chip"
              onClick={onOpenProfile}
              aria-label="Abrir seu perfil"
            >
              <span className="profile-chip-avatar" aria-hidden="true">
                {initial}
              </span>
              <span className="profile-chip-name">{firstName}</span>
            </button>
          ) : (
            <button
              type="button"
              id="header-signin-btn"
              className="btn btn-primary btn-sm topbar-cta"
              onClick={onSignIn}
            >
              Entrar<span className="hide-xs"> com Google</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
