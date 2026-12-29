import React, { useMemo, useState } from 'react';
import { Award, BookOpen, Quote, Star } from 'lucide-react';
import { formatDateBr } from '../constants/defaultFields';
import type { ClubField, MemberEntry, QuoteItem, ReadingCycle } from '../types';

interface ArchiveStatsViewProps {
  cycles: ReadingCycle[];
  entries: MemberEntry[];
  fields: ClubField[];
  currentUserId: string;
  spoilerLock: boolean;
  onInspectCycle: (cycleId: string) => void;
}

export const ArchiveStatsView: React.FC<ArchiveStatsViewProps> = ({
  cycles,
  entries,
  fields,
  currentUserId,
  spoilerLock,
  onInspectCycle,
}) => {
  const currentYear = String(new Date().getFullYear());
  const [showAllQuotes, setShowAllQuotes] = useState(false);

  const stats = useMemo(() => {
    const unlockedCycleIds = new Set<string>();
    for (const c of cycles) {
      const myFinal = entries.some(
        (e) =>
          e.cycleId === c.id &&
          e.userId === currentUserId &&
          e.hasFinalSubmission &&
          Number(e.rating) > 0
      );
      if (!spoilerLock || c.status === 'completed' || myFinal) {
        unlockedCycleIds.add(c.id);
      }
    }

    const cycleSummaries = cycles.map((cycle) => {
      const finals = entries.filter(
        (e) => e.cycleId === cycle.id && e.hasFinalSubmission && Number(e.rating) > 0
      );
      const avg =
        finals.length > 0
          ? finals.reduce((acc, e) => acc + Number(e.rating), 0) / finals.length
          : 0;
      const unlocked = unlockedCycleIds.has(cycle.id);
      return { cycle, finals, avg, unlocked };
    });

    const booksThisYear = cycles.filter((c) => c.monthKey.startsWith(currentYear)).length;
    const allUnlockedFinals = entries.filter(
      (e) => e.hasFinalSubmission && Number(e.rating) > 0 && unlockedCycleIds.has(e.cycleId)
    );
    const overallAvg =
      allUnlockedFinals.length > 0
        ? (
            allUnlockedFinals.reduce((acc, e) => acc + Number(e.rating), 0) /
            allUnlockedFinals.length
          ).toFixed(1)
        : '—';

    const quoteKeys = fields.filter((f) => f.type === 'quotes').map((f) => f.key);
    const collectedQuotes: Array<{
      text: string;
      page?: string;
      memberName: string;
      bookTitle: string;
      bookAuthor: string;
    }> = [];

    for (const e of entries) {
      if (!e.hasFinalSubmission || !unlockedCycleIds.has(e.cycleId)) continue;
      const cyc = cycles.find((c) => c.id === e.cycleId);
      if (!cyc) continue;
      for (const k of quoteKeys) {
        const val = e.values?.[k];
        if (Array.isArray(val)) {
          for (const q of val as QuoteItem[]) {
            if (q?.text?.trim()) {
              collectedQuotes.push({
                text: q.text.trim(),
                page: q.page,
                memberName: e.memberName,
                bookTitle: cyc.bookTitle,
                bookAuthor: cyc.bookAuthor,
              });
            }
          }
        }
      }
    }

    const ranking = [...cycleSummaries]
      .filter((s) => s.unlocked && s.finals.length > 0)
      .sort((a, b) => b.avg - a.avg);

    return {
      booksThisYear,
      totalBooks: cycles.length,
      overallAvg,
      totalQuotes: collectedQuotes.length,
      ranking,
      cycleSummaries,
      allQuotes: collectedQuotes,
    };
  }, [cycles, entries, fields, currentUserId, spoilerLock, currentYear]);

  const visibleQuotes = showAllQuotes ? stats.allQuotes : stats.allQuotes.slice(0, 12);

  return (
    <div>
      <div className="catalog-header">
        <div>
          <span className="eyebrow">Memória do Clube</span>
          <h1 className="page-title">Acervo & Estatísticas</h1>
        </div>
      </div>

      <div className="stats-strip">
        <div className="stat-tile">
          <div className="stat-label">Livros em {currentYear}</div>
          <div className="stat-value">{stats.booksThisYear}</div>
        </div>
        <div className="stat-tile">
          <div className="stat-label">Total no acervo</div>
          <div className="stat-value">{stats.totalBooks}</div>
        </div>
        <div className="stat-tile">
          <div className="stat-label">Média geral</div>
          <div className="stat-value">{stats.overallAvg}</div>
        </div>
        <div className="stat-tile">
          <div className="stat-label">Passagens salvas</div>
          <div className="stat-value">{stats.totalQuotes}</div>
        </div>
      </div>

      <div className="form-stack" style={{ gap: 28 }}>
        {stats.ranking.length > 0 && (
          <section>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <Award size={18} color="var(--gold)" />
              <h2 style={{ fontSize: '1.35rem' }}>Ranking dos mais bem avaliados</h2>
            </div>

            <div className="ledger-list">
              {stats.ranking.map((item, idx) => (
                <button
                  key={item.cycle.id}
                  type="button"
                  className="ledger-row ledger-row-btn"
                  onClick={() => onInspectCycle(item.cycle.id)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                    <span className="ledger-index">#{idx + 1}</span>
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ display: 'block', color: 'var(--ink)' }}>
                        {item.cycle.bookTitle}
                      </strong>
                      <span className="muted" style={{ fontSize: '0.82rem' }}>
                        {item.cycle.bookAuthor} • {item.cycle.monthLabel} • Escolha de{' '}
                        {item.cycle.chooserName}
                      </span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="muted" style={{ fontSize: '0.8rem' }}>
                      {item.finals.length} {item.finals.length === 1 ? 'nota' : 'notas'}
                    </span>
                    <span className="badge badge-gold">
                      <Star size={12} fill="currentColor" /> {item.avg.toFixed(1)}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        <section>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <BookOpen size={18} color="var(--accent)" />
            <h2 style={{ fontSize: '1.35rem' }}>Estante de leituras</h2>
          </div>

          {stats.cycleSummaries.length === 0 ? (
            <div className="card-subtle" style={{ textAlign: 'center', padding: 28 }}>
              <p className="muted" style={{ margin: 0 }}>
                Os livros lidos pelo clube aparecerão aqui conforme os ciclos forem criados.
              </p>
            </div>
          ) : (
            <div className="archive-grid">
              {stats.cycleSummaries.map(({ cycle, finals, avg, unlocked }) => {
                const shortCoverTitle =
                  cycle.bookTitle.length > 28
                    ? `${cycle.bookTitle.slice(0, 27)}…`
                    : cycle.bookTitle;
                return (
                  <button
                    key={cycle.id}
                    type="button"
                    className="archive-book-card"
                    onClick={() => onInspectCycle(cycle.id)}
                  >
                    <div className="archive-mini-cover">
                      {cycle.bookCoverUrl ? (
                        <img src={cycle.bookCoverUrl} alt="" className="book-cover-img" />
                      ) : (
                        <div
                          className="book-cover-cloth"
                          style={{ padding: 6, fontSize: '0.68rem' }}
                        >
                          <span className="serif">{shortCoverTitle}</span>
                        </div>
                      )}
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <span className="eyebrow" style={{ marginBottom: 2 }}>
                        {cycle.monthLabel}
                      </span>
                      <strong
                        className="serif"
                        style={{
                          display: 'block',
                          fontSize: '1.08rem',
                          color: 'var(--ink)',
                          lineHeight: 1.25,
                        }}
                      >
                        {cycle.bookTitle}
                      </strong>
                      <span className="muted" style={{ fontSize: '0.8rem', display: 'block', marginTop: 2 }}>
                        {cycle.bookAuthor}
                      </span>
                      <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                        {unlocked && finals.length > 0 ? (
                          <span className="badge badge-gold">
                            <Star size={11} fill="currentColor" /> {avg.toFixed(1)}
                          </span>
                        ) : (
                          <span className="badge">Reunião {formatDateBr(cycle.meetingDate)}</span>
                        )}
                        <span className="badge">{cycle.chooserName}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {visibleQuotes.length > 0 && (
          <section>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
                marginBottom: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Quote size={18} color="var(--accent)" />
                <h2 style={{ fontSize: '1.35rem' }}>Caderno de passagens marcantes</h2>
              </div>
              {stats.allQuotes.length > 12 && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowAllQuotes((prev) => !prev)}
                >
                  {showAllQuotes
                    ? 'Mostrar menos'
                    : `Ver todas (${stats.allQuotes.length})`}
                </button>
              )}
            </div>
            <div className="reviews-grid">
              {visibleQuotes.map((q, idx) => (
                <div className="card" style={{ padding: 18 }} key={idx}>
                  <blockquote className="literary-quote" style={{ marginTop: 0 }}>
                    <p>“{q.text}”</p>
                    <cite>
                      — {q.memberName}, em {q.bookTitle}
                      {q.page ? ` (${q.page})` : ''}
                    </cite>
                  </blockquote>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
