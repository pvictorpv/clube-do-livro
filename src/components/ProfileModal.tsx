import React, { useEffect, useState } from 'react';
import { LogOut, Mail, X } from 'lucide-react';
import { EMAIL_REGEX } from '../constants/defaultFields';
import type { UserProfile } from '../types';

interface ProfileModalProps {
  profile: UserProfile;
  onSave: (updates: {
    displayName: string;
    reminderEmail: string;
    remindersEnabled: boolean;
  }) => Promise<void>;
  onSignOut: () => Promise<void>;
  onClose: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  profile,
  onSave,
  onSignOut,
  onClose,
}) => {
  const [displayName, setDisplayName] = useState(profile.displayName || '');
  const [reminderEmail, setReminderEmail] = useState(profile.reminderEmail || profile.email || '');
  const [remindersEnabled, setRemindersEnabled] = useState(profile.remindersEnabled !== false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !saving) onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, saving]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!displayName.trim()) {
      setError('Informe como você quer aparecer no clube.');
      return;
    }
    if (!EMAIL_REGEX.test(reminderEmail.trim())) {
      setError('Informe um e-mail válido para receber lembretes.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        displayName: displayName.trim(),
        reminderEmail: reminderEmail.trim().toLowerCase(),
        remindersEnabled,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar perfil.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Perfil e e-mail de lembretes"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <div>
            <span className="eyebrow">Perfil do Leitor</span>
            <h2>Seus dados e lembretes</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
            <X size={16} />
          </button>
        </div>

        <form className="form-stack" onSubmit={handleSubmit} noValidate>
          {error && (
            <div className="alert alert-error" role="alert">
              {error}
            </div>
          )}

          <div className="field-group">
            <label className="field-label" htmlFor="profile-name">
              Nome exibido nos clubes
            </label>
            <input
              id="profile-name"
              className="input"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={80}
              required
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="profile-email">
              <Mail size={14} /> E-mail para receber lembretes
            </label>
            <input
              id="profile-email"
              type="email"
              className="input"
              value={reminderEmail}
              onChange={(e) => setReminderEmail(e.target.value)}
              maxLength={160}
              required
            />
            <p className="field-helper">
              Usado para avisar perto do dia provável da reunião caso você ainda não tenha enviado
              sua avaliação.
            </p>
          </div>

          <label className="toggle-row" style={{ cursor: 'pointer' }}>
            <span>
              <strong style={{ display: 'block', fontSize: '0.88rem' }}>
                Receber lembretes por e-mail
              </strong>
              <span className="muted" style={{ fontSize: '0.8rem' }}>
                Desative se preferir acompanhar apenas abrindo o aplicativo.
              </span>
            </span>
            <input
              id="profile-reminders-toggle"
              type="checkbox"
              checked={remindersEnabled}
              onChange={(e) => setRemindersEnabled(e.target.checked)}
            />
          </label>

          <div className="modal-footer-split">
            <button
              type="button"
              id="profile-signout-btn"
              className="btn btn-danger-ghost"
              onClick={onSignOut}
            >
              <LogOut size={15} />
              <span>Sair da conta</span>
            </button>

            <div className="modal-footer-actions">
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                Cancelar
              </button>
              <button
                type="submit"
                id="profile-save-btn"
                className="btn btn-primary"
                disabled={saving}
              >
                {saving ? 'Salvando...' : 'Salvar alterações'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
