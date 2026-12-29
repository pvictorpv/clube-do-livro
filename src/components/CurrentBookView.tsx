import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  Feather,
  Lock,
  MapPin,
  Plus,
  Quote,
  Star,
  Trash2,
  Unlock,
  User,
} from 'lucide-react';
import {
  downloadCycleIcs,
  formatDateBr,
  formatNameListPt,
  getGoogleCalendarUrl,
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
  onOpenNewCycle: () => void;
  onEditCycle: (cycle: ReadingCycle) => void;
  onCompleteCycle: (cycle: ReadingCycle) => Promise<void>;
  onSaveEntry: (payload: {
    values: Record<string, FieldValue>;
    stage: 'mid_period' | 'final_review';
  }) => Promise<void>;
}

export const CurrentBookView: React.FC<CurrentBookViewProps> = ({
  club,
  cycle,
  fields,
  entries,
  members,
  currentUserId,
  isAdmin,
  onOpenNewCycle,
  onEditCycle,
  onCompleteCycle,
  onSaveEntry,
}) => {
  const activeFields = useMemo(
    () => fields.filter((f) => !f.archived).sort((a, b) => a.order - b.order),
    [fields]
  );
  const midFields = useMemo(
    () => activeFields.filter((f) => f.stage === 'mid_period'),
    [activeFields]
  );
  const finalFields = useMemo(
    () => activeFields.filter((f) => f.stage === 'final_review'),
    [activeFields]
  );

  const cycleEntries = useMemo(
    () => (cycle ? entries.filter((e) => e.cycleId === cycle.id) : []),
    [entries, cycle]
  );

  const myEntry = useMemo(
    () => cycleEntries.find((e) => e.userId === currentUserId) || null,
    [cycleEntries, currentUserId]
  );

  const [activeStage, setActiveStage] = useState<'mid_period' | 'final_review'>(
    midFields.length > 0 && !myEntry?.hasFinalSubmission ? 'final_review' : 'final_review'
  );
  const [formValues, setFormValues] = useState<Record<string, FieldValue>>({});
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null
  );

  useEffect(() => {
    const initial: Record<string, FieldValue> = {};
    for (const f of activeFields) {
      const existingVal = myEntry?.values?.[f.key];
      if (existingVal !== undefined) {
        initial[f.key] = existingVal;
      } else if (f.type === 'quotes') {
        initial[f.key] = [{ text: '', page: '' }];
      } else if (f.type === 'rating') {
        initial[f.key] = myEntry?.rating || 0;
      } else if (f.type === 'boolean') {
        initial[f.key] = false;
      } else {
        initial[f.key] = '';
      }
    }
    setFormValues(initial);
  }, [cycle?.id, myEntry?.updatedAt, activeFields.length]);

  useEffect(() => {
    if (activeStage === 'mid_period' && midFields.length === 0) {
      setActiveStage('final_review');
    }
  }, [activeStage, midFields.length]);

  if (!cycle) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '48px 24px' }}>
        <div className="spoiler-seal-icon" style={{ margin: '0 auto 14px' }}>
          <BookOpen size={20} />
        </div>
        <span className="eyebrow">Prateleira Pronta</span>
        <h2 style={{ fontSize: '1.65rem', marginBottom: 8 }}>Nenhum livro ativo neste mês ainda</h2>
        <p className="muted" style={{ maxWidth: '48ch', margin: '0 auto 22px' }}>
          Defina o primeiro livro da leitura mensal e agende o dia da reunião para liberar o caderno
          de avaliações da família.
        </p>
        <button
          type="button"
          id="start-first-cycle-btn"
          className="btn btn-primary"
          onClick={onOpenNewCycle}
        >
          <Plus size={16} />
          <span>Cadastrar livro do mês</span>
        </button>
      </div>
    );
  }

  const finalContributors = cycleEntries.filter((e) => e.hasFinalSubmission);
  const midContributors = cycleEntries.filter((e) => e.hasMidPeriodSubmission);
  const averageRating =
    finalContributors.length > 0
      ? (
          finalContributors.reduce((sum, e) => sum + (Number(e.rating) || 0), 0) /
          finalContributors.length
        ).toFixed(1)
      : null;

  const isUnlocked =
    !club.spoilerLock || cycle.status === 'completed' || Boolean(myEntry?.hasFinalSubmission);

  const stageFields = activeStage === 'mid_period' ? midFields : finalFields;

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

  async function handleSubmitStage(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    const payloadValues: Record<string, FieldValue> = {};

    for (const field of stageFields) {
      const val = formValues[field.key];
      if (field.type === 'rating') {
        const num = Number(val || 0);
        if (field.required && (num < 1 || num > 5)) {
          setFeedback({ type: 'error', text: `Selecione uma nota de 1 a 5 em "${field.label}".` });
          return;
        }
        payloadValues[field.key] = num;
      } else if (field.type === 'quotes') {
        const rows = (Array.isArray(val) ? (val as QuoteItem[]) : [])
          .map((q) => ({ text: (q.text || '').trim(), page: (q.page || '').trim() }))
          .filter((q) => q.text.length > 0);
        if (field.required && rows.length === 0) {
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
        if (field.required && !text) {
          setFeedback({ type: 'error', text: `Preencha o campo obrigatório "${field.label}".` });
          return;
        }
        payloadValues[field.key] = text;
      }
    }

    if (activeStage === 'mid_period') {
      const hasAnyValue = Object.values(payloadValues).some((v) =>
        typeof v === 'string'
          ? v.length > 0
          : typeof v === 'number'
            ? v > 0
            : Array.isArray(v)
              ? v.length > 0
              : Boolean(v)
      );
      if (!hasAnyValue) {
        setFeedback({ type: 'error', text: 'Escreva ao menos uma impressão antes de registrar.' });
        return;
      }
    }

    setSaving(true);
    try {
      await onSaveEntry({ values: payloadValues, stage: activeStage });
      setFeedback({
        type: 'success',
        text:
          activeStage === 'final_review'
            ? 'Avaliação registrada! O caderno do mês foi desbloqueado abaixo.'
            : 'Primeiras impressões salvas com sucesso.',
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

  return (
    <div>
      <div className="catalog-header">
        <div>
          <span className="eyebrow">
            {cycle.monthLabel} • {cycle.status === 'completed' ? 'Ciclo Encerrado' : 'Leitura Atual'}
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
              {cycle.status === 'active' && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onCompleteCycle(cycle)}
                >
                  <CheckCircle2 size={14} />
                  <span>Encerrar mês</span>
                </button>
              )}
              <button
                type="button"
                id="new-cycle-btn"
                className="btn btn-primary btn-sm"
                onClick={onOpenNewCycle}
              >
                <Plus size={14} />
                <span>Novo mês</span>
              </button>
            </>
          )}
        </div>
      </div>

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
                {finalContributors.length} de {Math.max(members.length, 1)} avaliaram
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
                  Reunião de debate: {formatDateBr(cycle.meetingDate)}
                  {cycle.meetingTime ? ` às ${cycle.meetingTime}` : ''}
                </span>
                <span className="meeting-sub">
                  {cycle.meetingLocation ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <MapPin size={13} />{' '}
                      {cycle.meetingLocation.startsWith('http') ? (
                        <a href={cycle.meetingLocation} target="_blank" rel="noopener noreferrer">
                          Link da reunião
                        </a>
                      ) : (
                        cycle.meetingLocation
                      )}
                    </span>
                  ) : (
                    'Local ou link a definir'
                  )}
                  {cycle.midPeriodDate && ` • Metade do ciclo: ${formatDateBr(cycle.midPeriodDate)}`}
                </span>
                {cycle.meetingNotes && (
                  <span className="muted" style={{ fontSize: '0.8rem' }}>
                    {cycle.meetingNotes}
                  </span>
                )}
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
        {/* Member Submission Form */}
        <section className="card">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
              marginBottom: 18,
            }}
          >
            <div>
              <span className="eyebrow">Sua Ficha de Leitura</span>
              <h2 style={{ fontSize: '1.45rem' }}>
                {activeStage === 'mid_period' ? 'Primeiras impressões' : 'Avaliação do livro'}
              </h2>
            </div>

            {midFields.length > 0 && (
              <div className="stage-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeStage === 'mid_period'}
                  className={`stage-tab ${activeStage === 'mid_period' ? 'active' : ''}`}
                  onClick={() => {
                    setActiveStage('mid_period');
                    setFeedback(null);
                  }}
                >
                  <span>Meio do mês</span>
                  {myEntry?.hasMidPeriodSubmission && <CheckCircle2 size={13} color="var(--success)" />}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeStage === 'final_review'}
                  className={`stage-tab ${activeStage === 'final_review' ? 'active' : ''}`}
                  onClick={() => {
                    setActiveStage('final_review');
                    setFeedback(null);
                  }}
                >
                  <span>Avaliação final</span>
                  {myEntry?.hasFinalSubmission && <CheckCircle2 size={13} color="var(--success)" />}
                </button>
              </div>
            )}
          </div>

          {feedback && (
            <div
              className={`alert ${feedback.type === 'error' ? 'alert-error' : 'alert-success'}`}
              style={{ marginBottom: 16 }}
            >
              {feedback.text}
            </div>
          )}

          <form className="form-stack" onSubmit={handleSubmitStage}>
            {stageFields.map((field) => {
              const val = formValues[field.key];
              return (
                <div className="field-group" key={field.id}>
                  <label className="field-label" htmlFor={`field-${field.key}`}>
                    <span>{field.label}</span>
                    {field.required && <span className="field-required">Obrigatório</span>}
                  </label>
                  {field.helperText && <p className="field-helper">{field.helperText}</p>}

                  {field.type === 'rating' && (
                    <div className="star-picker" role="radiogroup" aria-label={field.label}>
                      {[1, 2, 3, 4, 5].map((star) => {
                        const current = Number(val || 0);
                        const filled = star <= current;
                        return (
                          <button
                            key={star}
                            type="button"
                            id={`rating-star-${star}`}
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
                      placeholder="Escreva com calma suas percepções sobre a obra..."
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
                              className="textarea"
                              style={{ minHeight: 74, fontFamily: 'var(--font-serif)', fontSize: '1rem' }}
                              placeholder="Transcreva a passagem que mais chamou sua atenção..."
                              value={q.text}
                              onChange={(e) =>
                                updateQuoteRow(field.key, idx, { text: e.target.value })
                              }
                            />
                            <input
                              className="input"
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
                              aria-label="Remover passagem"
                              title="Remover passagem"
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
                          <span>Adicionar outra passagem</span>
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
                  : activeStage === 'mid_period'
                    ? myEntry?.hasMidPeriodSubmission
                      ? 'Atualizar primeiras impressões'
                      : 'Salvar primeiras impressões'
                    : myEntry?.hasFinalSubmission
                      ? 'Atualizar minha avaliação'
                      : 'Publicar avaliação e abrir caderno'}
              </button>
            </div>
          </form>
        </section>

        {/* Mid-period impressions feed (non-spoiler) */}
        {midFields.length > 0 && midContributors.length > 0 && (
          <section>
            <div style={{ marginBottom: 14 }}>
              <span className="eyebrow">Meio do Caminho</span>
              <h2 style={{ fontSize: '1.35rem' }}>Primeiras impressões do grupo</h2>
            </div>
            <div className="reviews-grid">
              {midContributors.map((entry) => (
                <article className="review-card" key={`mid-${entry.id}`}>
                  <div className="review-header">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span className="avatar">{entry.memberName.slice(0, 1).toUpperCase()}</span>
                      <div>
                        <strong style={{ display: 'block', fontSize: '0.93rem' }}>
                          {entry.memberName}
                        </strong>
                        <span className="muted" style={{ fontSize: '0.78rem' }}>
                          Primeiras impressões
                        </span>
                      </div>
                    </div>
                  </div>
                  {midFields.map((f) => {
                    const v = entry.values?.[f.key];
                    if (!v) return null;
                    return (
                      <div key={f.id} style={{ marginTop: 6 }}>
                        {midFields.length > 1 && (
                          <span className="eyebrow" style={{ marginBottom: 2 }}>
                            {f.label}
                          </span>
                        )}
                        <p style={{ margin: 0, color: 'var(--ink-secondary)' }}>{String(v)}</p>
                      </div>
                    );
                  })}
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Family Final Reviews (Anti-Spoiler Sealed or Unlocked) */}
        <section>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              marginBottom: 14,
            }}
          >
            <div>
              <span className="eyebrow">Caderno do Clube</span>
              <h2 style={{ fontSize: '1.45rem' }}>Avaliações e passagens</h2>
            </div>
            <span className={`badge ${isUnlocked ? 'badge-success' : 'badge-warning'}`}>
              {isUnlocked ? <Unlock size={12} /> : <Lock size={12} />}
              <span>{isUnlocked ? 'Caderno aberto' : 'Protegido contra spoilers'}</span>
            </span>
          </div>

          {!isUnlocked ? (
            <div className="spoiler-seal">
              <div className="spoiler-seal-icon">
                <Lock size={20} />
              </div>
              <h3 style={{ fontSize: '1.25rem' }}>
                Envie sua avaliação para revelar o que o clube achou
              </h3>
              <p className="muted" style={{ maxWidth: '52ch', margin: 0, fontSize: '0.9rem' }}>
                {finalContributors.length > 0
                  ? `${formatNameListPt(finalContributors.map((e) => e.memberName))} ${finalContributors.length === 1 ? 'já contribuiu' : 'já contribuíram'} com nota e avaliação.`
                  : 'Ainda ninguém enviou a avaliação final deste mês — seja o primeiro a abrir o caderno!'}
              </p>
              {finalContributors.length > 0 && (
                <div className="contributor-pills">
                  {finalContributors.map((e) => (
                    <span className="badge badge-success" key={e.id}>
                      <User size={12} /> {e.memberName} já avaliou
                    </span>
                  ))}
                </div>
              )}
            </div>
          ) : finalContributors.length === 0 ? (
            <div className="card-subtle" style={{ textAlign: 'center', padding: '26px 20px' }}>
              <p className="muted" style={{ margin: 0 }}>
                Nenhuma avaliação final registrada ainda para este livro.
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
                            ? `Avaliado em ${formatDateBr(entry.finalSubmittedAt.slice(0, 10))}`
                            : 'Avaliação final'}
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
                      .filter((f) => f.stage === 'final_review' && f.type !== 'rating')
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
    </div>
  );
};
