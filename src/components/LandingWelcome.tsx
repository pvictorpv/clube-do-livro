import React, { useEffect, useState } from 'react';
import { BookMarked, ExternalLink, KeyRound, Mail, PlusCircle } from 'lucide-react';
import { ACCENT_THEMES, EMAIL_REGEX } from '../constants/defaultFields';
import type { AccentTheme, UserProfile } from '../types';

interface LandingWelcomeProps {
  theme: 'light' | 'dark';
  isSignedIn: boolean;
  userProfile: UserProfile | null;
  authNotice: string | null;
  showOpenInBrowserLink: boolean;
  standaloneUrl: string;
  onCreateClub: (payload: {
    name: string;
    description: string;
    accentTheme: AccentTheme;
    reminderEmail: string;
    displayName: string;
  }) => Promise<void>;
  onJoinClub: (payload: {
    inviteCode: string;
    displayName: string;
    reminderEmail: string;
  }) => Promise<void>;
  onCloseModal?: () => void;
  isModal?: boolean;
}

export const LandingWelcome: React.FC<LandingWelcomeProps> = ({
  theme,
  isSignedIn,
  userProfile,
  authNotice,
  showOpenInBrowserLink,
  standaloneUrl,
  onCreateClub,
  onJoinClub,
  onCloseModal,
  isModal = false,
}) => {
  const [clubName, setClubName] = useState('');
  const [clubDesc, setClubDesc] = useState('');
  const [accentTheme, setAccentTheme] = useState<AccentTheme>('oxblood');
  const [creatorName, setCreatorName] = useState(userProfile?.displayName || '');
  const [creatorEmail, setCreatorEmail] = useState(
    userProfile?.reminderEmail || userProfile?.email || ''
  );

  const [inviteCode, setInviteCode] = useState('');
  const [joinName, setJoinName] = useState(userProfile?.displayName || '');
  const [joinEmail, setJoinEmail] = useState(
    userProfile?.reminderEmail || userProfile?.email || ''
  );

  const [busyMode, setBusyMode] = useState<'create' | 'join' | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createInvalidField, setCreateInvalidField] = useState<'name' | 'email' | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joinInvalidField, setJoinInvalidField] = useState<'code' | 'email' | null>(null);

  // Sync profile fields once userProfile loads asynchronously
  useEffect(() => {
    if (!userProfile) return;
    const defaultEmail = userProfile.reminderEmail || userProfile.email || '';
    setCreatorName((prev) => prev || userProfile.displayName || '');
    setCreatorEmail((prev) => prev || defaultEmail);
    setJoinName((prev) => prev || userProfile.displayName || '');
    setJoinEmail((prev) => prev || defaultEmail);
  }, [userProfile]);

  useEffect(() => {
    if (!isModal || !onCloseModal) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onCloseModal?.();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isModal, onCloseModal]);

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setCreateError(null);
    setCreateInvalidField(null);

    if (!clubName.trim()) {
      setCreateError('Dê um nome ao seu clube do livro.');
      setCreateInvalidField('name');
      return;
    }
    if (creatorEmail.trim() && !EMAIL_REGEX.test(creatorEmail.trim())) {
      setCreateError('Informe um e-mail válido (ex.: nome@email.com) ou deixe em branco.');
      setCreateInvalidField('email');
      return;
    }

    setBusyMode('create');
    try {
      await onCreateClub({
        name: clubName.trim(),
        description: clubDesc.trim(),
        accentTheme,
        displayName: creatorName.trim(),
        reminderEmail: creatorEmail.trim(),
      });
      onCloseModal?.();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Não foi possível criar o clube.');
    } finally {
      setBusyMode(null);
    }
  }

  async function handleJoinSubmit(e: React.FormEvent) {
    e.preventDefault();
    setJoinError(null);
    setJoinInvalidField(null);

    const cleanCode = inviteCode.trim().toUpperCase();
    if (cleanCode.length < 4) {
      setJoinError('Informe o código de convite do clube (ex.: FAMI-4821).');
      setJoinInvalidField('code');
      return;
    }
    if (joinEmail.trim() && !EMAIL_REGEX.test(joinEmail.trim())) {
      setJoinError('Informe um e-mail válido (ex.: nome@email.com) ou deixe em branco.');
      setJoinInvalidField('email');
      return;
    }

    setBusyMode('join');
    try {
      await onJoinClub({
        inviteCode: cleanCode,
        displayName: joinName.trim(),
        reminderEmail: joinEmail.trim(),
      });
      onCloseModal?.();
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Não foi possível entrar no clube.');
    } finally {
      setBusyMode(null);
    }
  }

  const content = (
    <div className={isModal ? '' : 'welcome-hero'}>
      {!isModal && (
        <>
          <span className="eyebrow">Biblioteca Compartilhada</span>
          <h1>Um espaço calmo para o clube do livro da sua família.</h1>
          <p className="welcome-lead">
            Organize o rodízio mensal de leituras, marque o encontro de debate, colete notas,
            avaliações e passagens marcantes sem spoilers e envie lembretes gentis por e-mail.
          </p>
        </>
      )}

      {authNotice && (
        <div
          className="alert alert-info"
          role="status"
          style={{ marginBottom: 16, textAlign: 'left' }}
        >
          <div>
            <div>{authNotice}</div>
            {showOpenInBrowserLink && (
              <a
                href={standaloneUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary btn-sm"
                style={{ marginTop: 10 }}
              >
                <ExternalLink size={14} />
                <span>Abrir no navegador para entrar</span>
              </a>
            )}
          </div>
        </div>
      )}

      <div className="welcome-cards">
        <section className="card welcome-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <PlusCircle size={18} color="var(--accent)" />
            <h2 style={{ fontSize: '1.3rem' }}>Criar um novo clube</h2>
          </div>
          <p className="muted" style={{ fontSize: '0.86rem', margin: '0 0 18px' }}>
            Comece o clube da família, de amigos ou do trabalho. Você nasce como administrador e
            pode personalizar campos, membros e rodízio.
          </p>

          <form className="form-stack welcome-card-form" onSubmit={handleCreateSubmit} noValidate>
            {createError && (
              <div className="alert alert-error" role="alert" style={{ textAlign: 'left' }}>
                {createError}
              </div>
            )}

            <div className="field-group">
              <label className="field-label" htmlFor="create-club-name">
                <span>Nome do clube</span>
                <span className="field-required">Obrigatório</span>
              </label>
              <input
                id="create-club-name"
                className="input"
                placeholder="Ex.: Clube da Família Silva"
                value={clubName}
                onChange={(e) => {
                  setClubName(e.target.value);
                  if (createInvalidField === 'name') {
                    setCreateInvalidField(null);
                    setCreateError(null);
                  }
                }}
                aria-invalid={createInvalidField === 'name'}
                maxLength={80}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="create-club-desc">
                Propósito ou lema (opcional)
              </label>
              <input
                id="create-club-desc"
                className="input"
                placeholder="Ex.: Um livro por mês e boas conversas"
                value={clubDesc}
                onChange={(e) => setClubDesc(e.target.value)}
                maxLength={240}
              />
            </div>

            <div className="field-group">
              <span className="field-label">Cor da encadernação</span>
              <div className="swatch-row" role="group" aria-label="Cor da encadernação">
                {(Object.keys(ACCENT_THEMES) as AccentTheme[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={accentTheme === key}
                    className={`swatch-btn ${accentTheme === key ? 'active' : ''}`}
                    onClick={() => setAccentTheme(key)}
                  >
                    <span
                      className="swatch-dot"
                      style={{
                        background:
                          theme === 'dark'
                            ? ACCENT_THEMES[key].swatchDark
                            : ACCENT_THEMES[key].swatchLight,
                      }}
                    />
                    <span>{ACCENT_THEMES[key].shortLabel}</span>
                  </button>
                ))}
              </div>
            </div>

            {!isSignedIn && (
              <div className="field-group">
                <label className="field-label" htmlFor="create-club-username">
                  Como prefere ser chamado(a) (opcional)
                </label>
                <input
                  id="create-club-username"
                  className="input"
                  placeholder="Opcional (padrão: conta Google)"
                  value={creatorName}
                  onChange={(e) => setCreatorName(e.target.value)}
                  maxLength={80}
                />
              </div>
            )}

            <div className="field-group">
              <label className="field-label" htmlFor="create-club-email">
                <Mail size={14} /> E-mail para lembretes (opcional)
              </label>
              <input
                id="create-club-email"
                type="email"
                className="input"
                placeholder="Opcional (padrão: conta Google)"
                value={creatorEmail}
                onChange={(e) => {
                  setCreatorEmail(e.target.value);
                  if (createInvalidField === 'email') {
                    setCreateInvalidField(null);
                    setCreateError(null);
                  }
                }}
                aria-invalid={createInvalidField === 'email'}
                maxLength={160}
              />
              <p className="field-helper">
                Usado para avisar perto do dia da reunião caso ainda falte sua avaliação.
              </p>
            </div>

            <button
              type="submit"
              id="create-club-submit"
              className="btn btn-primary welcome-card-cta"
              disabled={busyMode !== null}
            >
              <BookMarked size={16} />
              <span>
                {busyMode === 'create'
                  ? 'Criando clube...'
                  : isSignedIn
                    ? 'Criar clube do livro'
                    : 'Entrar com Google e criar clube'}
              </span>
            </button>
          </form>
        </section>

        <section className="card welcome-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <KeyRound size={18} color="var(--accent)" />
            <h2 style={{ fontSize: '1.3rem' }}>Entrar com código</h2>
          </div>
          <p className="muted" style={{ fontSize: '0.86rem', margin: '0 0 18px' }}>
            Já recebeu o código de um clube? Digite abaixo junto com o e-mail em que prefere
            receber os lembretes de leitura.
          </p>

          <form className="form-stack welcome-card-form" onSubmit={handleJoinSubmit} noValidate>
            {joinError && (
              <div className="alert alert-error" role="alert" style={{ textAlign: 'left' }}>
                {joinError}
              </div>
            )}

            <div className="field-group">
              <label className="field-label" htmlFor="join-club-code">
                <span>Código de convite do clube</span>
                <span className="field-required">Obrigatório</span>
              </label>
              <input
                id="join-club-code"
                className="input mono"
                placeholder="Ex.: FAMI-4821"
                value={inviteCode}
                onChange={(e) => {
                  setInviteCode(e.target.value.toUpperCase());
                  if (joinInvalidField === 'code') {
                    setJoinInvalidField(null);
                    setJoinError(null);
                  }
                }}
                aria-invalid={joinInvalidField === 'code'}
                maxLength={24}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="join-club-name">
                Como prefere ser chamado(a) (opcional)
              </label>
              <input
                id="join-club-name"
                className="input"
                placeholder="Opcional (padrão: conta Google)"
                value={joinName}
                onChange={(e) => setJoinName(e.target.value)}
                maxLength={80}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="join-club-email">
                <Mail size={14} /> E-mail para lembretes (opcional)
              </label>
              <input
                id="join-club-email"
                type="email"
                className="input"
                placeholder="Opcional (padrão: conta Google)"
                value={joinEmail}
                onChange={(e) => {
                  setJoinEmail(e.target.value);
                  if (joinInvalidField === 'email') {
                    setJoinInvalidField(null);
                    setJoinError(null);
                  }
                }}
                aria-invalid={joinInvalidField === 'email'}
                maxLength={160}
              />
              <p className="field-helper">
                Usado para avisar perto do dia da reunião caso ainda falte sua avaliação.
              </p>
            </div>

            <button
              type="submit"
              id="join-club-submit"
              className="btn btn-secondary welcome-card-cta"
              disabled={busyMode !== null}
            >
              <span>
                {busyMode === 'join'
                  ? 'Entrando no clube...'
                  : isSignedIn
                    ? 'Entrar no clube'
                    : 'Entrar com Google e participar'}
              </span>
            </button>
          </form>
        </section>
      </div>

      {!isModal && (
        <div className="welcome-pillars">
          <div className="pillar-card">
            <h3>Rodízio sem atrito</h3>
            <p>
              Fila mensal ordenada com troca fácil e preenchimento automático de capa, autor e
              sinopse em português.
            </p>
          </div>
          <div className="pillar-card">
            <h3>Caderno sem spoilers</h3>
            <p>
              Nota 1–5, breve avaliação e passagens marcantes — as opiniões dos outros só abrem
              depois da sua.
            </p>
          </div>
          <div className="pillar-card">
            <h3>Campos sob medida</h3>
            <p>
              Cada clube personaliza seus próprios campos e envia lembretes gentis por e-mail perto
              da reunião.
            </p>
          </div>
        </div>
      )}
    </div>
  );

  if (isModal) {
    return (
      <div
        className="modal-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="Criar ou entrar em um clube"
        onClick={(e) => {
          if (e.target === e.currentTarget) onCloseModal?.();
        }}
      >
        <div className="modal-panel" style={{ maxWidth: 820 }}>
          <div className="modal-header">
            <div>
              <span className="eyebrow">Multi-clube</span>
              <h2>Criar novo clube ou participar com código</h2>
            </div>
            {onCloseModal && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={onCloseModal}>
                Fechar
              </button>
            )}
          </div>
          {content}
        </div>
      </div>
    );
  }

  return content;
};
