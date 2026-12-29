import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Copy,
  Crown,
  LogOut,
  Mail,
  Search,
  Shield,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { EMAIL_REGEX } from '../constants/defaultFields';
import type { Club, ClubMember } from '../types';

interface MembersViewProps {
  club: Club;
  members: ClubMember[];
  currentUserId: string;
  isAdmin: boolean;
  onInviteMember: (payload: { name: string; email: string }) => Promise<void>;
  onToggleRole: (member: ClubMember) => Promise<void>;
  onRemoveMember: (member: ClubMember, confirmName: string) => Promise<void>;
}

export const MembersView: React.FC<MembersViewProps> = ({
  club,
  members,
  currentUserId,
  isAdmin,
  onInviteMember,
  onToggleRole,
  onRemoveMember,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviting, setInviting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null
  );

  const [memberToDelete, setMemberToDelete] = useState<ClubMember | null>(null);
  const [confirmName, setConfirmName] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    if (!memberToDelete) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !removing) setMemberToDelete(null);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [memberToDelete, removing]);

  const sortedMembers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...members]
      .sort((a, b) => {
        if (a.userId === club.ownerId) return -1;
        if (b.userId === club.ownerId) return 1;
        if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
        return a.name.localeCompare(b.name, 'pt-BR');
      })
      .filter((m) => {
        if (!q) return true;
        return (
          m.name.toLowerCase().includes(q) ||
          (m.email || '').toLowerCase().includes(q)
        );
      });
  }, [members, club.ownerId, searchTerm]);

  function copyInviteCode() {
    navigator.clipboard?.writeText(club.inviteCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!inviteName.trim()) {
      setFeedback({ type: 'error', text: 'Informe o nome do convidado.' });
      return;
    }
    if (!EMAIL_REGEX.test(inviteEmail.trim())) {
      setFeedback({ type: 'error', text: 'Informe um e-mail válido para convidar.' });
      return;
    }
    setInviting(true);
    setFeedback(null);
    try {
      await onInviteMember({
        name: inviteName.trim(),
        email: inviteEmail.trim().toLowerCase(),
      });
      setInviteName('');
      setInviteEmail('');
      setFeedback({
        type: 'success',
        text: 'Convidado adicionado como membro. Compartilhe o código do clube para ele entrar!',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao convidar membro.',
      });
    } finally {
      setInviting(false);
    }
  }

  async function handleRoleChange(member: ClubMember) {
    setFeedback(null);
    try {
      await onToggleRole(member);
      setFeedback({
        type: 'success',
        text:
          member.role === 'admin'
            ? `${member.name} agora é membro comum.`
            : `${member.name} agora é administrador do clube.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Não foi possível alterar o papel do membro.',
      });
    }
  }

  const isDeleteNameMatched = Boolean(
    memberToDelete &&
      confirmName.trim().toLowerCase() === memberToDelete.name.trim().toLowerCase()
  );

  async function handleConfirmDelete(e: React.FormEvent) {
    e.preventDefault();
    if (!memberToDelete || !isDeleteNameMatched) return;
    setRemoving(true);
    setDeleteError(null);
    try {
      const removedName = memberToDelete.name;
      await onRemoveMember(memberToDelete, confirmName.trim());
      setMemberToDelete(null);
      setConfirmName('');
      setFeedback({ type: 'success', text: `${removedName} foi removido(a) do clube.` });
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Não foi possível excluir o membro.'
      );
    } finally {
      setRemoving(false);
    }
  }

  const isSelfDelete = Boolean(memberToDelete && memberToDelete.userId === currentUserId);

  return (
    <div>
      <div className="catalog-header">
        <div>
          <span className="eyebrow">Diretório do Clube</span>
          <h1 className="page-title">Membros ({members.length})</h1>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={copyInviteCode}>
          <Copy size={14} />
          <span className="mono">{copied ? 'Código copiado!' : `Código: ${club.inviteCode}`}</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`alert ${feedback.type === 'error' ? 'alert-error' : 'alert-success'}`}
          role="alert"
          style={{ marginBottom: 18 }}
        >
          {feedback.text}
        </div>
      )}

      <div className="form-stack" style={{ gap: 24 }}>
        <section>
          <div style={{ marginBottom: 12 }}>
            <div style={{ position: 'relative', maxWidth: 360 }}>
              <input
                id="members-search-input"
                aria-label="Consultar membro por nome ou e-mail"
                className="input"
                placeholder="Consultar membro por nome..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{ paddingLeft: 36 }}
              />
              <Search
                size={15}
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: 12,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--ink-muted)',
                  pointerEvents: 'none',
                }}
              />
            </div>
          </div>

          {sortedMembers.length === 0 ? (
            <div className="card-subtle" style={{ textAlign: 'center', padding: 24 }}>
              <p className="muted" style={{ margin: 0 }}>
                Nenhum membro encontrado para “{searchTerm}”.
              </p>
            </div>
          ) : (
            <div className="ledger-list">
              {sortedMembers.map((member) => {
                const isOwner = member.userId === club.ownerId;
                const isSelf = Boolean(member.userId && member.userId === currentUserId);
                const canPromoteOrDemote = isAdmin && !isOwner && member.status === 'active';
                const canDeleteThisMember = !isOwner && (isAdmin || isSelf);

                return (
                  <div className="ledger-row" key={member.id}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                      <span className="avatar">{member.name.slice(0, 1).toUpperCase()}</span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                          <strong>{member.name}</strong>
                          {isSelf && <span className="badge badge-accent">Você</span>}
                          {isOwner ? (
                            <span className="badge badge-gold">
                              <Crown size={11} /> Criador & Admin
                            </span>
                          ) : member.role === 'admin' ? (
                            <span className="badge badge-gold">
                              <Crown size={11} /> Admin
                            </span>
                          ) : (
                            <span className="badge">Membro</span>
                          )}
                          {member.status === 'invited' && (
                            <span className="badge">Aguardando 1.º acesso</span>
                          )}
                        </div>
                        {member.email && (
                          <div className="muted" style={{ fontSize: '0.8rem', marginTop: 2 }}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <Mail size={12} /> {member.email}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      {canPromoteOrDemote && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleRoleChange(member)}
                        >
                          <Shield size={14} />
                          <span>{member.role === 'admin' ? 'Remover admin' : 'Tornar admin'}</span>
                        </button>
                      )}
                      {canDeleteThisMember && (
                        <button
                          type="button"
                          className="btn btn-danger-ghost btn-sm"
                          onClick={() => {
                            setMemberToDelete(member);
                            setConfirmName('');
                            setDeleteError(null);
                          }}
                        >
                          {isSelf ? <LogOut size={14} /> : <Trash2 size={14} />}
                          <span>{isSelf ? 'Sair do clube' : 'Excluir'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {isAdmin && (
          <section className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <UserPlus size={18} color="var(--accent)" />
              <h2 style={{ fontSize: '1.3rem' }}>Convidar novo membro</h2>
            </div>
            <p className="muted" style={{ fontSize: '0.86rem', margin: '0 0 18px' }}>
              Todos os convidados entram sempre como <strong>membros</strong>. Após o acesso, apenas
              administradores podem promovê-los a admin nesta página. Compartilhe o código{' '}
              <strong className="mono">{club.inviteCode}</strong> para entrar.
            </p>

            <form className="form-stack" onSubmit={handleInvite} noValidate>
              <div className="form-grid-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="invite-name">
                    Nome <span className="field-required">*</span>
                  </label>
                  <input
                    id="invite-name"
                    className="input"
                    placeholder="Ex.: Ana Paula"
                    value={inviteName}
                    onChange={(e) => setInviteName(e.target.value)}
                    maxLength={80}
                    required
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="invite-email">
                    E-mail para lembretes <span className="field-required">*</span>
                  </label>
                  <input
                    id="invite-email"
                    type="email"
                    className="input"
                    placeholder="ana@exemplo.com"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    maxLength={160}
                    required
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="submit"
                  id="invite-submit-btn"
                  className="btn btn-primary"
                  disabled={inviting}
                >
                  <UserPlus size={15} />
                  <span>{inviting ? 'Adicionando...' : 'Adicionar como membro'}</span>
                </button>
              </div>
            </form>
          </section>
        )}
      </div>

      {memberToDelete && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar exclusão de membro"
          onClick={(e) => {
            if (e.target === e.currentTarget && !removing) setMemberToDelete(null);
          }}
        >
          <div className="modal-panel" style={{ maxWidth: 480 }}>
            <div className="modal-header">
              <div>
                <span className="eyebrow" style={{ color: 'var(--danger)' }}>
                  Confirmar Exclusão
                </span>
                <h2>{isSelfDelete ? 'Sair e excluir-se do clube?' : 'Excluir membro do clube?'}</h2>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setMemberToDelete(null)}
                aria-label="Fechar"
              >
                <X size={16} />
              </button>
            </div>

            <form className="form-stack" onSubmit={handleConfirmDelete} noValidate>
              {deleteError && (
                <div className="alert alert-error" role="alert">
                  {deleteError}
                </div>
              )}

              <div className="alert alert-error">
                <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  {isSelfDelete ? (
                    <>
                      Você tem certeza que deseja sair do clube <strong>{club.name}</strong>? Você
                      perderá acesso às leituras e sairá da fila do rodízio (poderá voltar depois
                      com o código de convite).
                    </>
                  ) : (
                    <>
                      Você tem certeza que deseja remover <strong>{memberToDelete.name}</strong> do
                      clube <strong>{club.name}</strong>? Essa pessoa será retirada da lista de
                      membros e da fila do rodízio.
                    </>
                  )}
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="confirm-member-delete-input">
                  Digite o nome ({memberToDelete.name}) para confirmar
                </label>
                <input
                  id="confirm-member-delete-input"
                  className="input"
                  placeholder={memberToDelete.name}
                  value={confirmName}
                  onChange={(e) => setConfirmName(e.target.value)}
                  autoComplete="off"
                  required
                />
                <p className="field-helper">
                  A exclusão só é liberada quando o nome digitado corresponde a{' '}
                  <strong>{memberToDelete.name}</strong>.
                </p>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setMemberToDelete(null)}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  id="confirm-remove-member-btn"
                  className="btn btn-danger-solid"
                  disabled={!isDeleteNameMatched || removing}
                >
                  <Trash2 size={14} />
                  <span>{removing ? 'Excluindo...' : 'Confirmar exclusão'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
