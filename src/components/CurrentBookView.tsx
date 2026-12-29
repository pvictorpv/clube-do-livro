import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  Feather,
  Lock,
  Plus,
  Quote,
  RotateCcw,
  Star,
  Trash2,
  Unlock,
  User,
  X,
} from 'lucide-react';
import {
  downloadCycleIcs,
  formatDateBr,
  formatIsoTimestampBr,
  formatNameListPt,
  getGoogleCalendarUrl,
  getMonthDateRange,
  getTodayIsoLocal,
} from '../constants/defaultFields';
import type {
  Club,
  ClubField,
  ClubMember,
  FieldValue,
  MemberEntry,
  QuoteItem,
  ReadingCycle,
} from '../types';

interface CurrentBookViewProps {
  club: Club;
  cycle: ReadingCycle | null;
  fields: ClubField[];
  entries: MemberEntry[];
  members: ClubMember[];
  currentUserId: string;
  currentMemberName: string;
  isAdmin: boolean;
  canStartNewCycle: boolean;
  isCurrentTurnChooser: boolean;
  onOpenNewCycle: () => void;
  onEditCycle: (cycle: ReadingCycle) => void;
  onCompleteCycle: (cycle: ReadingCycle) => Promise<void>;
  onReopenCycle: (cycle: ReadingCycle) => Promise<void>;
  onDeleteCycle: (cycle: ReadingCycle, confirmName: string) => Promise<void>;
  onSaveEntry: (payload: { values: Record<string, FieldValue> }) => Promise<void>;
}

export const CurrentBookView: React.FC<CurrentBookViewProps> = ({
  club,
  cycle,
  fields,
  entries,
  members,
  currentUserId,
  currentMemberName,
  isAdmin,
  canStartNewCycle,
  isCurrentTurnChooser,
  onOpenNewCycle,
  onEditCycle,
  onCompleteCycle,
  onReopenCycle,
  onDeleteCycle,
  onSaveEntry,
}) => {
  const reviewFields = useMemo(
    () =>
      fields
        .filter((f) => !f.archived && f.stage !== 'mid_period' && f.key !== 'first_impressions')
        .sort((a, b) => a.order - b.order),
    [fields]
  );

  const cycleEntries = useMemo(
    () => (cycle ? entries.filter((e) => e.cycleId === cycle.id) : []),
    [entries, cycle]
  );

  const myEntry = useMemo(
    () => cycleEntries.find((e) => e.userId === currentUserId) || null,
    [cycleEntries, currentUserId]
  );

  const [formValues, setFormValues] = useState<Record<string, FieldValue>>({});
  const [saving, setSaving] = useState(false);
  const [closingCycle, setClosingCycle] = useState(false);
  const [showCompleteModal, setShowCompleteModal] = useState(false);
  const [completeError, setCompleteError] = useState<string | null>(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmName, setDeleteConfirmName] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletingCycle, setDeletingCycle] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null
  );

  const lastSyncedKeyRef = useRef<string>('');

  // Reset form when switching cycle or receiving a newer saved entry, without wiping unsaved drafts on field list updates
  useEffect(() => {
    const syncKey = `${cycle?.id || ''}:${myEntry?.updatedAt || ''}`;
    const isFullReset = lastSyncedKeyRef.current !== syncKey;
    lastSyncedKeyRef.current = syncKey;

    setFormValues((prev) => {
      const next: Record<string, FieldValue> = isFullReset ? {} : { ...prev };
      for (const f of reviewFields) {
        if (!isFullReset && next[f.key] !== undefined) continue;
        const existingVal = myEntry?.values?.[f.key];
        if (existingVal !== undefined) {
          next[f.key] = existingVal;
        } else if (f.type === 'quotes') {
          next[f.key] = [{ text: '', page: '' }];
        } else if (f.type === 'rating') {
          next[f.key] = myEntry?.rating || 0;
        } else if (f.type === 'boolean') {
          next[f.key] = false;
        } else {
          next[f.key] = '';
        }
      }
      return next;
    });
  }, [cycle?.id, myEntry?.updatedAt, reviewFields]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      if (showDeleteModal && !deletingCycle) setShowDeleteModal(false);
      if (showCompleteModal && !closingCycle) setShowCompleteModal(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showDeleteModal, deletingCycle, showCompleteModal, closingCycle]);

  if (!cycle) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '44px 24px' }}>
        <div className="spoiler-seal-icon" style={{ margin: '0 auto 14px' }}>
          <BookOpen size={20} />
        </div>
        <h2 style={{ fontSize: '1.55rem', marginBottom: 8 }}>Nenhum livro escolhido ainda</h2>
        <p className="muted" style={{ maxWidth: '42ch', margin: '0 auto 20px' }}>
          {!isAdmin && isCurrentTurnChooser
            ? 'É a sua vez no rodízio! Escolha o livro deste mês.'
            : canStartNewCycle
              ? 'Escolha o livro do mês pra começar a leitura.'
              : 'Logo quem está da vez escolhe a leitura deste mês.'}
        </p>
        {canStartNewCycle && (
          <button
            type="button"
            id="start-first-cycle-btn"
            className="btn btn-primary"
            onClick={onOpenNewCycle}
          >
            <Plus size={16} />
            <span>Escolher livro do mês</span>
          </button>
        )}
      </div>
    );
  }

  const activeMembers = members.filter((m) => m.status === 'active' && Boolean(m.userId));
  const finalContributors = cycleEntries.filter((e) => e.hasFinalSubmission && Number(e.rating) > 0);
  const finishedUserIds = new Set(finalContributors.map((e) => e.userId));
  const pendingReaders = activeMembers.filter((m) => !finishedUserIds.has(m.userId!));
  const allMembersFinished = activeMembers.length > 0 && pendingReaders.length === 0;
  const todayIso = getTodayIsoLocal();
  const isBeforeMeeting = Boolean(cycle.meetingDate && todayIso < cycle.meetingDate);
  const canCloseCycle = !isBeforeMeeting || allMembersFinished;

  const averageRating =
    finalContributors.length > 0
      ? (
          finalContributors.reduce((sum, e) => sum + (Number(e.rating) || 0), 0) /
          finalContributors.length
        ).toFixed(1)
      : null;

  const isUnlocked =
    !club.spoilerLock || cycle.status === 'completed' || Boolean(myEntry?.hasFinalSubmission);

  const normalizedTargetName = currentMemberName.trim().toLowerCase();
  const isDeleteNameMatched =
    normalizedTargetName.length > 0 &&
    deleteConfirmName.trim().toLowerCase() === normalizedTargetName;

  function setFieldValue(key: string, val: FieldValue) {
    setFormValues((prev) => ({ ...prev, [key]: val }));
  }

  function updateQuoteRow(key: string, idx: number, patch: Partial<QuoteItem>) {
    const current = Array.isArray(formValues[key]) ? [...(formValues[key] as QuoteItem[])] : [];
    current[idx] = { ...(current[idx] || { text: '', page: '' }), ...patch };
    setFieldValue(key, current);
  }

  function addQuoteRow(key: string) {
    const current = Array.isArray(formValues[key]) ? [...(formValues[key] as QuoteItem[])] : [];
    current.push({ text: '', page: '' });
    setFieldValue(key, current);
  }

  function removeQuoteRow(key: string, idx: number) {
    const current = Array.isArray(formValues[key]) ? [...(formValues[key] as QuoteItem[])] : [];
    const next = current.filter((_, i) => i !== idx);
    setFieldValue(key, next.length > 0 ? next : [{ text: '', page: '' }]);
  }

  async function handleConfirmComplete() {
    if (!cycle || !canCloseCycle) return;
    setClosingCycle(true);
    setCompleteError(null);
    try {
      await onCompleteCycle(cycle);
      setShowCompleteModal(false);
    } catch (err) {
      setCompleteError(
        err instanceof Error ? err.message : 'Não foi possível encerrar o ciclo.'
      );
    } finally {
      setClosingCycle(false);
    }
  }

  async function handleReopenClick() {
    if (!cycle) return;
    setClosingCycle(true);
    setFeedback(null);
    try {
      await onReopenCycle(cycle);
      setFeedback({ type: 'success', text: 'Ciclo reaberto com sucesso.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Não foi possível reabrir o ciclo.',
      });
    } finally {
      setClosingCycle(false);
    }
  }

  async function handleConfirmDelete(e: React.FormEvent) {
    e.preventDefault();
    if (!cycle || !isDeleteNameMatched) return;
    setDeletingCycle(true);
    setDeleteError(null);
    try {
      await onDeleteCycle(cycle, deleteConfirmName.trim());
      setShowDeleteModal(false);
      setDeleteConfirmName('');
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Não foi possível excluir o livro do mês.'
      );
    } finally {
      setDeletingCycle(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!cycle) return;
    if (cycle.status === 'completed') {
      setFeedback({ type: 'error', text: 'Este mês já foi encerrado e está travado para edições.' });
      return;
    }
    setFeedback(null);

    const payloadValues: Record<string, FieldValue> = {};

    for (const field of reviewFields) {
      const val = formValues[field.key];
      if (field.type === 'rating') {
        const num = Number(val || 0);
        if ((field.required || field.isCore) && (num < 1 || num > 5)) {
          setFeedback({ type: 'error', text: `Selecione uma nota de 1 a 5 em "${field.label}".` });
          return;
        }
        payloadValues[field.key] = num;
      } else if (field.type === 'quotes') {
        const rows = (Array.isArray(val) ? (val as QuoteItem[]) : [])
          .map((q) => ({ text: (q.text || '').trim(), page: (q.page || '').trim() }))
          .filter((q) => q.text.length > 0);
        if ((field.required || field.isCore) && rows.length === 0) {
          setFeedback({
            type: 'error',
            text: `Adicione ao menos uma passagem em "${field.label}".`,
          });
          return;
        }
        payloadValues[field.key] = rows;
      } else if (field.type === 'boolean') {
        payloadValues[field.key] = Boolean(val);
      } else {
        const text = String(val || '').trim();
        if ((field.required || field.isCore) && !text) {
          setFeedback({ type: 'error', text: `Preencha o campo obrigatório "${field.label}".` });
          return;
        }
        payloadValues[field.key] = text;
      }
    }

    setSaving(true);
    try {
      await onSaveEntry({ values: payloadValues });
      setFeedback({
        type: 'success',
        text: 'Opinião registrada! O que o pessoal achou já está liberado abaixo.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Não foi possível salvar.',
      });
    } finally {
      setSaving(false);
    }
  }

  const monthRange = getMonthDateRange(cycle.monthKey);
  const isCompleted = cycle.status === 'completed';

  return (
    <div>
      <div className="catalog-header">
        <div>
          <span className="eyebrow">
            {cycle.monthLabel} • {isCompleted ? 'Mês encerrado' : 'Leitura atual'}
          </span>
          <h1 className="page-title">{cycle.bookTitle}</h1>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {isAdmin && (
            <>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onEditCycle(cycle)}
              >
                <Edit3 size={14} />
                <span>Editar ciclo</span>
              </button>
              {!isCompleted ? (
                <button
                  type="button"
                  id="complete-cycle-btn"
                  className="btn btn-secondary btn-sm"
                  disabled={!canCloseCycle || closingCycle}
                  onClick={() => {
                    setCompleteError(null);
                    setShowCompleteModal(true);
                  }}
                  title={
                    canCloseCycle
                      ? 'Encerrar este ciclo mensal'
                      : `Para encerrar antes do encontro, falta a opinião de: ${formatNameListPt(pendingReaders.map((m) => m.name))}`
                  }
                >
                  <CheckCircle2 size={14} />
                  <span>{closingCycle ? 'Encerrando...' : 'Encerrar ciclo'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  id="reopen-cycle-btn"
                  className="btn btn-secondary btn-sm"
                  disabled={closingCycle}
                  onClick={handleReopenClick}
                >
                  <RotateCcw size={14} />
                  <span>{closingCycle ? 'Reabrindo...' : 'Reabrir ciclo'}</span>
                </button>
              )}
              <button
                type="button"
                id="delete-cycle-btn"
                className="btn btn-danger-ghost btn-sm"
                onClick={() => {
                  setDeleteConfirmName('');
                  setDeleteError(null);
                  setShowDeleteModal(true);
                }}
              >
                <Trash2 size={14} />
                <span>Excluir livro</span>
              </button>
            </>
          )}
          {canStartNewCycle && (
            <button
              type="button"
              id="new-cycle-btn"
              className="btn btn-primary btn-sm"
              onClick={onOpenNewCycle}
            >
              <Plus size={14} />
              <span>{!isAdmin && isCurrentTurnChooser ? 'Escolher próximo livro' : 'Novo mês'}</span>
            </button>
          )}
        </div>
      </div>

      {!isAdmin && isCurrentTurnChooser && canStartNewCycle && (
        <div className="alert alert-info" role="status" style={{ marginBottom: 18 }}>
          <span>
            É a sua vez no rodízio! Clique em <strong>Escolher próximo livro</strong> lá em cima pra
            abrir o novo mês.
          </span>
        </div>
      )}

      {isAdmin && !isCompleted && isBeforeMeeting && !allMembersFinished && (
        <div className="alert alert-info" role="status" style={{ marginBottom: 18 }}>
          <span>
            Dá pra encerrar antes do encontro quando todo mundo avaliar. Falta:{' '}
            <strong>{formatNameListPt(pendingReaders.map((m) => m.name))}</strong>.
          </span>
        </div>
      )}

      {/* Book Catalog Hero */}
      <article className="card">
        <div className="book-hero">
          <div className="book-cover-frame">
            {cycle.bookCoverUrl ? (
              <img src={cycle.bookCoverUrl} alt={`Capa de ${cycle.bookTitle}`} className="book-cover-img" />
            ) : (
              <div className="book-cover-cloth">
                <div className="book-cover-cloth-title">{cycle.bookTitle}</div>
                <div className="book-cover-cloth-author">{cycle.bookAuthor}</div>
              </div>
            )}
          </div>

          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-accent">Escolha de {cycle.chooserName}</span>
              {averageRating && isUnlocked && (
                <span className="badge badge-gold">
                  <Star size={12} fill="currentColor" /> Média {averageRating} / 5
                </span>
              )}
              <span className="badge">
                {finalContributors.length} de {Math.max(activeMembers.length, 1)} opinaram
              </span>
            </div>

            <div className="book-meta-row">
              <span className="book-meta-item">
                <Feather size={14} /> {cycle.bookAuthor}
              </span>
              {cycle.bookPages && <span className="book-meta-item">{cycle.bookPages} páginas</span>}
              {cycle.bookPublishedYear && (
                <span className="book-meta-item">{cycle.bookPublishedYear}</span>
              )}
            </div>

            {cycle.bookSynopsis && <p className="book-synopsis">{cycle.bookSynopsis}</p>}

            <div className="meeting-strip">
              <div className="meeting-details">
                <span className="meeting-title">
                  <Calendar size={15} color="var(--accent)" />
                  Dia provável do encontro: {formatDateBr(cycle.meetingDate)}
                </span>
                <span className="meeting-sub">
                  Leitura de {formatDateBr(monthRange.startDate)} a{' '}
                  {formatDateBr(monthRange.endDate)}
                </span>
              </div>

              <div className="meeting-actions">
                <a
                  href={getGoogleCalendarUrl(cycle, club.name)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-secondary btn-sm"
                >
                  <ExternalLink size={13} />
                  <span>Google Agenda</span>
                </a>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => downloadCycleIcs(cycle, club.name)}
                >
                  <Download size={13} />
                  <span>.ics</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </article>

      <div className="cycle-sections">
        {/* Member Submission Form (locked when cycle is completed) */}
        <section className="card">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
              marginBottom: isCompleted ? 10 : 18,
            }}
          >
            <h2 style={{ fontSize: '1.45rem' }}>Sua opinião</h2>
            {isCompleted && (
              <span className="badge">
                <Lock size={12} /> Mês encerrado
              </span>
            )}
          </div>

          {isCompleted ? (
            <div className="alert alert-info" role="status">
              <Lock size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                Este mês já foi encerrado — as opiniões ficam travadas para consulta abaixo.
                {isAdmin && ' Se precisar liberar novas edições, clique em Reabrir ciclo lá em cima.'}
              </div>
            </div>
          ) : (
            <>
              {feedback && (
                <div
                  className={`alert ${feedback.type === 'error' ? 'alert-error' : 'alert-success'}`}
                  role="alert"
                  style={{ marginBottom: 16 }}
                >
                  {feedback.text}
                </div>
              )}

              <form className="form-stack" onSubmit={handleSubmit} noValidate>
                {reviewFields.map((field) => {
                  const val = formValues[field.key];
                  const isGroupField = field.type === 'rating' || field.type === 'quotes';
                  return (
                    <div className="field-group" key={field.id}>
                      {isGroupField ? (
                        <span className="field-label" id={`label-${field.key}`}>
                          <span>{field.label}</span>
                          {(field.required || field.isCore) && (
                            <span className="field-required">Obrigatório</span>
                          )}
                        </span>
                      ) : (
                        <label className="field-label" htmlFor={`field-${field.key}`}>
                          <span>{field.label}</span>
                          {(field.required || field.isCore) && (
                            <span className="field-required">Obrigatório</span>
                          )}
                        </label>
                      )}
                      {field.helperText && <p className="field-helper">{field.helperText}</p>}

                      {field.type === 'rating' && (
                        <div
                          className="star-picker"
                          role="radiogroup"
                          aria-labelledby={`label-${field.key}`}
                        >
                          {[1, 2, 3, 4, 5].map((star) => {
                            const current = Number(val || 0);
                            const filled = star <= current;
                            return (
                              <button
                                key={star}
                                type="button"
                                role="radio"
                                aria-checked={current === star}
                                id={`rating-star-${field.key}-${star}`}
                                className={`star-btn ${filled ? 'filled' : ''}`}
                                onClick={() => setFieldValue(field.key, star)}
                                aria-label={`Nota ${star} de 5`}
                              >
                                <Star size={18} fill={filled ? 'currentColor' : 'none'} />
                              </button>
                            );
                          })}
                          <span className="mono muted" style={{ fontSize: '0.82rem', marginLeft: 6 }}>
                            {Number(val || 0) > 0 ? `${val} / 5` : 'Escolha uma nota'}
                          </span>
                        </div>
                      )}

                      {field.type === 'textarea' && (
                        <textarea
                          id={`field-${field.key}`}
                          className="textarea"
                          value={String(val || '')}
                          onChange={(e) => setFieldValue(field.key, e.target.value)}
                          placeholder="Pode falar sem filtro: o que curtiu ou não curtiu..."
                        />
                      )}

                      {field.type === 'text' && (
                        <input
                          id={`field-${field.key}`}
                          className="input"
                          value={String(val || '')}
                          onChange={(e) => setFieldValue(field.key, e.target.value)}
                        />
                      )}

                      {field.type === 'select' && (
                        <select
                          id={`field-${field.key}`}
                          className="select"
                          value={String(val || '')}
                          onChange={(e) => setFieldValue(field.key, e.target.value)}
                        >
                          <option value="">Selecione...</option>
                          {(field.options || []).map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      )}

                      {field.type === 'boolean' && (
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                          <input
                            id={`field-${field.key}`}
                            type="checkbox"
                            checked={Boolean(val)}
                            onChange={(e) => setFieldValue(field.key, e.target.checked)}
                          />
                          <span>Sim</span>
                        </label>
                      )}

                      {field.type === 'quotes' && (
                        <div className="form-stack" style={{ gap: 10 }}>
                          {(Array.isArray(val) ? (val as QuoteItem[]) : [{ text: '', page: '' }]).map(
                            (q, idx) => (
                              <div className="quote-editor-row" key={idx}>
                                <textarea
                                  id={`quote-text-${field.key}-${idx}`}
                                  aria-label={`Passagem ${idx + 1}`}
                                  className="textarea"
                                  style={{ minHeight: 74, fontFamily: 'var(--font-serif)', fontSize: '1rem' }}
                                  placeholder="Aquele trecho que deu vontade de sublinhar..."
                                  value={q.text}
                                  onChange={(e) =>
                                    updateQuoteRow(field.key, idx, { text: e.target.value })
                                  }
                                />
                                <input
                                  className="input"
                                  aria-label={`Página ou capítulo da passagem ${idx + 1} (opcional)`}
                                  placeholder="Pág. / cap."
                                  value={q.page || ''}
                                  onChange={(e) =>
                                    updateQuoteRow(field.key, idx, { page: e.target.value })
                                  }
                                  maxLength={24}
                                />
                                <button
                                  type="button"
                                  className="icon-btn"
                                  onClick={() => removeQuoteRow(field.key, idx)}
                                  aria-label="Remover trecho"
                                  title="Remover trecho"
                                >
                                  <Trash2 size={15} />
                                </button>
                              </div>
                            )
                          )}
                          <div>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => addQuoteRow(field.key)}
                            >
                              <Plus size={14} />
                              <span>Mais um trecho</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

                <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 4 }}>
                  <button
                    type="submit"
                    id="submit-entry-btn"
                    className="btn btn-primary"
                    disabled={saving}
                  >
                    {saving
                      ? 'Salvando...'
                      : myEntry?.hasFinalSubmission
                        ? 'Atualizar opinião'
                        : 'Enviar minha opinião'}
                  </button>
                </div>
              </form>
            </>
          )}
        </section>

        {/* Family Final Reviews (Anti-Spoiler Sealed or Unlocked) */}
        <section>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
              marginBottom: 14,
            }}
          >
            <div>
              <h2 style={{ fontSize: '1.45rem' }}>O que o pessoal achou</h2>
            </div>
            <span className={`badge ${isUnlocked ? 'badge-success' : 'badge-warning'}`}>
              {isUnlocked ? <Unlock size={12} /> : <Lock size={12} />}
              <span>{isUnlocked ? 'Aberto' : 'Sem spoiler'}</span>
            </span>
          </div>

          {!isUnlocked ? (
            <div className="spoiler-seal">
              <div className="spoiler-seal-icon">
                <Lock size={20} />
              </div>
              <h3 style={{ fontSize: '1.2rem' }}>
                Mande a sua opinião pra liberar a do grupo
              </h3>
              <p className="muted" style={{ maxWidth: '46ch', margin: 0, fontSize: '0.88rem' }}>
                {finalContributors.length > 0
                  ? `${formatNameListPt(finalContributors.map((e) => e.memberName))} já ${finalContributors.length === 1 ? 'opinou' : 'opinaram'}.`
                  : 'Ninguém mandou ainda — seja a primeira pessoa!'}
              </p>
              {finalContributors.length > 0 && (
                <div className="contributor-pills">
                  {finalContributors.map((e) => (
                    <span className="badge badge-success" key={e.id}>
                      <User size={12} /> {e.memberName}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ) : finalContributors.length === 0 ? (
            <div className="card-subtle" style={{ textAlign: 'center', padding: '26px 20px' }}>
              <p className="muted" style={{ margin: 0 }}>
                Ainda ninguém comentou sobre este livro.
              </p>
            </div>
          ) : (
            <div className="reviews-grid">
              {finalContributors.map((entry) => (
                <article className="review-card" key={entry.id}>
                  <div className="review-header">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span className="avatar">{entry.memberName.slice(0, 1).toUpperCase()}</span>
                      <div>
                        <strong style={{ display: 'block', fontSize: '0.95rem' }}>
                          {entry.memberName}
                        </strong>
                        <span className="muted" style={{ fontSize: '0.78rem' }}>
                          {entry.finalSubmittedAt
                            ? formatIsoTimestampBr(entry.finalSubmittedAt)
                            : 'Avaliação'}
                        </span>
                      </div>
                    </div>

                    {entry.rating > 0 && (
                      <div
                        className="badge badge-gold"
                        aria-label={`Nota ${entry.rating} de 5`}
                        style={{ fontWeight: 600 }}
                      >
                        <Star size={13} fill="currentColor" />
                        <span>{entry.rating} / 5</span>
                      </div>
                    )}
                  </div>

                  <div className="form-stack" style={{ gap: 14 }}>
                    {fields
                      .filter(
                        (f) =>
                          f.stage !== 'mid_period' &&
                          f.key !== 'first_impressions' &&
                          f.type !== 'rating'
                      )
                      .map((f) => {
                        const rawVal = entry.values?.[f.key];
                        if (
                          rawVal === undefined ||
                          rawVal === '' ||
                          (Array.isArray(rawVal) && rawVal.length === 0)
                        ) {
                          return null;
                        }

                        if (f.type === 'quotes' && Array.isArray(rawVal)) {
                          return (
                            <div key={f.id}>
                              <span
                                className="eyebrow"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                              >
                                <Quote size={12} /> {f.label}
                              </span>
                              {(rawVal as QuoteItem[]).map((q, idx) => (
                                <blockquote className="literary-quote" key={idx}>
                                  <p>“{q.text}”</p>
                                  {q.page && <cite>— {q.page}</cite>}
                                </blockquote>
                              ))}
                            </div>
                          );
                        }

                        return (
                          <div key={f.id}>
                            <span className="eyebrow">{f.label}</span>
                            <p style={{ margin: '4px 0 0', color: 'var(--ink-secondary)' }}>
                              {typeof rawVal === 'boolean' ? (rawVal ? 'Sim' : 'Não') : String(rawVal)}
                            </p>
                          </div>
                        );
                      })}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Confirm Complete Cycle Modal */}
      {showCompleteModal && isAdmin && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar encerramento do ciclo"
          onClick={(e) => {
            if (e.target === e.currentTarget && !closingCycle) setShowCompleteModal(false);
          }}
        >
          <div className="modal-panel" style={{ maxWidth: 460 }}>
            <div className="modal-header">
              <div>
                <h2>Encerrar este mês?</h2>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowCompleteModal(false)}
                aria-label="Fechar"
              >
                <X size={16} />
              </button>
            </div>
            <div className="form-stack">
              {completeError && (
                <div className="alert alert-error" role="alert">
                  {completeError}
                </div>
              )}
              <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>
                Encerrando <strong>“{cycle.bookTitle}”</strong>, todas as opiniões ficam abertas no
                Acervo. Se precisar, dá pra reabrir depois.
              </p>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowCompleteModal(false)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  id="confirm-complete-cycle-btn"
                  className="btn btn-primary"
                  disabled={closingCycle}
                  onClick={handleConfirmComplete}
                >
                  <CheckCircle2 size={14} />
                  <span>{closingCycle ? 'Encerrando...' : 'Encerrar'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Book Modal */}
      {showDeleteModal && isAdmin && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar exclusão do livro do mês"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deletingCycle) setShowDeleteModal(false);
          }}
        >
          <div className="modal-panel" style={{ maxWidth: 480 }}>
            <div className="modal-header">
              <div>
                <h2>Apagar livro do mês?</h2>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowDeleteModal(false)}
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
                  Quer mesmo apagar <strong>“{cycle.bookTitle}”</strong> ({cycle.monthLabel})? As
                  notas e trechos desse mês somem de vez.
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="delete-confirm-name">
                  Digite seu nome ({currentMemberName}) pra confirmar
                </label>
                <input
                  id="delete-confirm-name"
                  className="input"
                  placeholder={currentMemberName}
                  value={deleteConfirmName}
                  onChange={(e) => setDeleteConfirmName(e.target.value)}
                  autoComplete="off"
                  required
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowDeleteModal(false)}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  id="confirm-delete-cycle-btn"
                  className="btn btn-danger-solid"
                  disabled={!isDeleteNameMatched || deletingCycle}
                >
                  <Trash2 size={14} />
                  <span>{deletingCycle ? 'Excluindo...' : 'Confirmar exclusão'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
