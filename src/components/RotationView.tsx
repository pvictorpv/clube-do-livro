import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Crown,
  Mail,
  Shield,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type { Club, ClubMember } from '../types';

interface RotationViewProps {
  club: Club;
  members: ClubMember[];
  isAdmin: boolean;
  onReorderRotation: (nextOrder: string[], nextIndex?: number) => Promise<void>;
  onInviteMember: (payload: {
    name: string;
    email: string;
    phone?: string;
    role: 'admin' | 'member';
  }) => Promise<void>;
  onToggleRole: (member: ClubMember) => Promise<void>;
  onRemoveMember: (member: ClubMember) => Promise<void>;
}

export const RotationView: React.FC<RotationViewProps> = ({
  club,
  members,
  isAdmin,
  onReorderRotation,
  onInviteMember,
  onToggleRole,
  onRemoveMember,
}) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<'member' | 'admin'>('member');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const orderedMembers = useMemo(() => {
    const byKey = new Map<string, ClubMember>();
    for (const m of members) {
      byKey.set(m.id, m);
      if (m.userId) byKey.set(m.userId, m);
    }
    const seen = new Set<string>();
    const list: ClubMember[] = [];
    for (const key of club.rotationOrder || []) {
      const m = byKey.get(key);
      if (m && !seen.has(m.id)) {
        seen.add(m.id);
        list.push(m);
      }
    }
    for (const m of members) {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        list.push(m);
      }
    }
    return list;
  }, [club.rotationOrder, members]);

  const currentIdx =
    orderedMembers.length > 0 ? (club.currentRotationIndex || 0) % orderedMembers.length : 0;

  async function moveMember(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= orderedMembers.length) return;
    const keys = orderedMembers.map((m) => m.userId || m.id);
    const [moved] = keys.splice(index, 1);
    keys.splice(target, 0, moved);
    await onReorderRotation(keys, currentIdx);
  }

  async function setCurrentTurn(index: number) {
    const keys = orderedMembers.map((m) => m.userId || m.id);
    await onReorderRotation(keys, index);
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !email.includes('@')) {
      setError('Informe nome e um e-mail válido para o novo membro.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onInviteMember({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        role,
      });
      setName('');
      setEmail('');
      setPhone('');
      setRole('member');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao adicionar membro.');
    } finally {
      setSaving(false);
    }
  }

  function copyInviteCode() {
    navigator.clipboard?.writeText(club.inviteCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div>
      <div className="catalog-header">
        <div>
          <span className="eyebrow">Ordem Mensal & Membros</span>
          <h1 className="page-title">Rodízio de escolhas</h1>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={copyInviteCode}>
          <Copy size={14} />
          <span className="mono">{copied ? 'Código copiado!' : `Código: ${club.inviteCode}`}</span>
        </button>
      </div>

      <div className="form-stack" style={{ gap: 26 }}>
        <section>
          <div style={{ marginBottom: 12 }}>
            <h2 style={{ fontSize: '1.35rem' }}>Fila do rodízio</h2>
            <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.88rem' }}>
              Cada mês o próximo integrante da fila escolhe a leitura do clube. Administradores podem
              reordenar a fila ou trocar a vez quando alguém precisar.
            </p>
          </div>

          <div className="ledger-list">
            {orderedMembers.map((member, index) => {
              const isNext = index === currentIdx;
              const isOwner = member.userId === club.ownerId;
              return (
                <div className="ledger-row" key={member.id}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                    <span className="ledger-index">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="avatar">{member.name.slice(0, 1).toUpperCase()}</span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                        <strong>{member.name}</strong>
                        {isNext && <span className="badge badge-accent">Próxima escolha</span>}
                        {member.role === 'admin' && (
                          <span className="badge badge-gold">
                            <Crown size={11} /> Admin
                          </span>
                        )}
                        {member.status === 'invited' && (
                          <span className="badge">Aguardando 1.º acesso</span>
                        )}
                      </div>
                      {(member.email || member.phone) && (
                        <div className="muted" style={{ fontSize: '0.8rem', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                          {member.email && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <Mail size={12} /> {member.email}
                            </span>
                          )}
                          {member.phone && <span>WhatsApp: {member.phone}</span>}
                        </div>
                      )}
                    </div>
                  </div>

                  {isAdmin && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      {!isNext && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setCurrentTurn(index)}
                          title="Definir como próximo a escolher"
                        >
                          Definir vez
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={index === 0}
                        onClick={() => moveMember(index, -1)}
                        aria-label={`Subir ${member.name} na fila`}
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={index === orderedMembers.length - 1}
                        onClick={() => moveMember(index, 1)}
                        aria-label={`Descer ${member.name} na fila`}
                      >
                        <ArrowDown size={14} />
                      </button>
                      {!isOwner && (
                        <>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => onToggleRole(member)}
                            title={member.role === 'admin' ? 'Remover admin' : 'Tornar admin'}
                          >
                            <Shield size={14} />
                            <span>{member.role === 'admin' ? 'Membro' : 'Admin'}</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger-ghost btn-sm"
                            onClick={() => onRemoveMember(member)}
                            aria-label={`Remover ${member.name}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {isAdmin && (
          <section className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <UserPlus size={18} color="var(--accent)" />
              <h2 style={{ fontSize: '1.3rem' }}>Pré-cadastrar membro da família</h2>
            </div>
            <p className="muted" style={{ fontSize: '0.86rem', margin: '0 0 18px' }}>
              Adicione membros com antecedência para já montar a fila do rodízio e enviar lembretes
              por e-mail. Quando entrarem com o código <strong className="mono">{club.inviteCode}</strong>,
              a conta se vincula automaticamente pelo e-mail.
            </p>

            <form className="form-stack" onSubmit={handleInvite}>
              {error && <div className="alert alert-error">{error}</div>}
              <div className="form-grid-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="invite-name">
                    Nome
                  </label>
                  <input
                    id="invite-name"
                    className="input"
                    placeholder="Ex.: Ana Paula"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={80}
                    required
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="invite-email">
                    E-mail para lembretes
                  </label>
                  <input
                    id="invite-email"
                    type="email"
                    className="input"
                    placeholder="ana@exemplo.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    maxLength={160}
                    required
                  />
                </div>
              </div>

              <div className="form-grid-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="invite-phone">
                    WhatsApp (opcional, para atalho manual)
                  </label>
                  <input
                    id="invite-phone"
                    className="input"
                    placeholder="Ex.: 11 99999-9999"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    maxLength={30}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="invite-role">
                    Papel no clube
                  </label>
                  <select
                    id="invite-role"
                    className="select"
                    value={role}
                    onChange={(e) => setRole(e.target.value as 'member' | 'admin')}
                  >
                    <option value="member">Membro</option>
                    <option value="admin">Administrador</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="submit" id="invite-submit-btn" className="btn btn-primary" disabled={saving}>
                  <UserPlus size={15} />
                  <span>{saving ? 'Adicionando...' : 'Adicionar ao clube'}</span>
                </button>
              </div>
            </form>
          </section>
        )}
      </div>
    </div>
  );
};
