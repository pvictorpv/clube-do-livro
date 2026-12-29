import React, { useMemo } from 'react';
import { ArrowDown, ArrowUp, Crown, Users } from 'lucide-react';
import type { Club, ClubMember } from '../types';

interface RotationViewProps {
  club: Club;
  members: ClubMember[];
  isAdmin: boolean;
  onReorderRotation: (nextOrder: string[], nextIndex?: number) => Promise<void>;
  onOpenMembers: () => void;
}

export const RotationView: React.FC<RotationViewProps> = ({
  club,
  members,
  isAdmin,
  onReorderRotation,
  onOpenMembers,
}) => {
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

  return (
    <div>
      <div className="catalog-header">
        <div>
          <span className="eyebrow">Ordem Mensal</span>
          <h1 className="page-title">Rodízio de escolhas</h1>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenMembers}>
          <Users size={14} />
          <span>Consultar membros</span>
        </button>
      </div>

      <section>
        <div style={{ marginBottom: 14 }}>
          <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
            A cada mês o próximo integrante da fila escolhe o livro do clube. Administradores podem
            reordenar a fila ou trocar a vez quando alguém precisar.
          </p>
        </div>

        <div className="ledger-list">
          {orderedMembers.map((member, index) => {
            const isNext = index === currentIdx;
            return (
              <div className="ledger-row" key={member.id}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <span className="ledger-index">{String(index + 1).padStart(2, '0')}</span>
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
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
