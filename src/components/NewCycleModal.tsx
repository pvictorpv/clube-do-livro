import React, { useEffect, useState } from 'react';
import { Calendar, Check, Edit3, Search, X } from 'lucide-react';
import { computeMidpointDate, formatMonthLabel } from '../constants/defaultFields';
import { searchBooks } from '../services/firestoreService';
import type { BookSearchResult, Club, ClubMember, ReadingCycle } from '../types';

interface NewCycleModalProps {
  club: Club;
  members: ClubMember[];
  currentUserId: string;
  editingCycle?: ReadingCycle | null;
  suggestedChooser?: ClubMember | null;
  onSave: (
    payload: Omit<ReadingCycle, 'id' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<void>;
  onClose: () => void;
}

export const NewCycleModal: React.FC<NewCycleModalProps> = ({
  club,
  members,
  currentUserId,
  editingCycle,
  suggestedChooser,
  onSave,
  onClose,
}) => {
  const today = new Date();
  const defaultMonthKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  const defaultStart = today.toISOString().slice(0, 10);
  const defaultMeeting = new Date(today.getTime() + 28 * 86400000).toISOString().slice(0, 10);

  const [monthKey, setMonthKey] = useState(editingCycle?.monthKey || defaultMonthKey);
  const [chooserId, setChooserId] = useState(
    editingCycle?.chooserMemberId || suggestedChooser?.id || members[0]?.id || ''
  );
  const [bookTitle, setBookTitle] = useState(editingCycle?.bookTitle || '');
  const [bookAuthor, setBookAuthor] = useState(editingCycle?.bookAuthor || '');
  const [bookCoverUrl, setBookCoverUrl] = useState(editingCycle?.bookCoverUrl || '');
  const [bookSynopsis, setBookSynopsis] = useState(editingCycle?.bookSynopsis || '');
  const [bookPages, setBookPages] = useState(
    editingCycle?.bookPages ? String(editingCycle.bookPages) : ''
  );
  const [bookPublishedYear, setBookPublishedYear] = useState(
    editingCycle?.bookPublishedYear || ''
  );
  const [startDate, setStartDate] = useState(editingCycle?.startDate || defaultStart);
  const [meetingDate, setMeetingDate] = useState(editingCycle?.meetingDate || defaultMeeting);
  const [status, setStatus] = useState<ReadingCycle['status']>(editingCycle?.status || 'active');

  const [queryText, setQueryText] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<BookSearchResult[]>([]);
  const [showManualEdit, setShowManualEdit] = useState(Boolean(editingCycle));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasSelectedBook = Boolean(bookTitle.trim() && bookAuthor.trim());

  async function runBookSearch(term: string) {
    const clean = term.trim();
    if (clean.length < 2) {
      setResults([]);
      return;
    }
    setSearching(true);
    setError(null);
    try {
      const books = await searchBooks(clean);
      setResults(books);
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
    }
  }

  // Live automatic debounced search as user types
  useEffect(() => {
    const clean = queryText.trim();
    if (clean.length < 3) {
      if (clean.length === 0) setResults([]);
      return;
    }
    const timer = setTimeout(() => {
      runBookSearch(clean);
    }, 380);
    return () => clearTimeout(timer);
  }, [queryText]);

  function applyBookResult(book: BookSearchResult) {
    setBookTitle(book.title);
    setBookAuthor(book.author);
    setBookCoverUrl(book.coverUrl);
    setBookSynopsis(book.synopsis);
    setBookPages(book.pages ? String(book.pages) : '');
    setBookPublishedYear(book.publishedYear || '');
    setResults([]);
    setQueryText('');
    setShowManualEdit(false);
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!bookTitle.trim() || !bookAuthor.trim()) {
      setError('Busque e selecione um livro acima (ou clique em "Preencher manualmente").');
      return;
    }
    if (!meetingDate) {
      setError('Informe o dia provável da reunião.');
      return;
    }
    const chosenMember = members.find((m) => m.id === chooserId);
    const computedMidDate = computeMidpointDate(startDate, meetingDate);

    setSaving(true);
    setError(null);
    try {
      await onSave(
        {
          clubId: club.id,
          monthKey,
          monthLabel: formatMonthLabel(monthKey),
          chooserMemberId: chosenMember?.id || '',
          chooserName: chosenMember?.name || 'Clube',
          bookTitle: bookTitle.trim(),
          bookAuthor: bookAuthor.trim(),
          bookCoverUrl: bookCoverUrl.trim(),
          bookSynopsis: bookSynopsis.trim(),
          ...(bookPages && Number(bookPages) > 0 ? { bookPages: Number(bookPages) } : {}),
          bookPublishedYear: bookPublishedYear.trim(),
          startDate,
          midPeriodDate: computedMidDate,
          meetingDate,
          status,
          createdBy: editingCycle?.createdBy || currentUserId,
        },
        editingCycle?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar livro do mês.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Cadastrar livro do mês">
      <div className="modal-panel" style={{ maxWidth: 660 }}>
        <div className="modal-header">
          <div>
            <span className="eyebrow">Ciclo Mensal</span>
            <h2>{editingCycle ? 'Editar livro do mês' : 'Escolher livro do mês'}</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
            <X size={16} />
          </button>
        </div>

        <form className="form-stack" onSubmit={handleSubmit}>
          {error && <div className="alert alert-error">{error}</div>}

          {/* Automatic Book Search */}
          <div className="card-subtle">
            <label className="field-label" htmlFor="book-search-input" style={{ marginBottom: 6 }}>
              <Search size={14} /> Buscar livro (preenchimento automático)
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="book-search-input"
                className="input"
                placeholder="Digite o título ou autor (ex.: Dom Casmurro, Torto Arado...)"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    runBookSearch(queryText);
                  }
                }}
              />
              <button
                type="button"
                id="book-search-btn"
                className="btn btn-secondary"
                onClick={() => runBookSearch(queryText)}
                disabled={searching}
              >
                {searching ? 'Buscando...' : 'Buscar'}
              </button>
            </div>
            <p className="field-helper" style={{ marginTop: 6 }}>
              Capa, autor, páginas, ano e sinopse são preenchidos automaticamente ao escolher um resultado.
            </p>

            {results.length > 0 && (
              <div className="search-results-list">
                {results.map((b) => (
                  <button
                    key={b.externalId}
                    type="button"
                    className="search-result-item"
                    onClick={() => applyBookResult(b)}
                  >
                    {b.coverUrl ? (
                      <img src={b.coverUrl} alt="" className="search-thumb" />
                    ) : (
                      <div className="search-thumb" />
                    )}
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ display: 'block', fontSize: '0.9rem' }}>{b.title}</strong>
                      <span className="muted" style={{ fontSize: '0.8rem' }}>
                        {b.author}
                        {b.publishedYear ? ` • ${b.publishedYear}` : ''}
                        {b.pages ? ` • ${b.pages} págs.` : ''}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Auto-filled Book Preview Card */}
          {hasSelectedBook && (
            <div
              className="card"
              style={{
                padding: 16,
                display: 'flex',
                gap: 14,
                alignItems: 'flex-start',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', minWidth: 0 }}>
                {bookCoverUrl ? (
                  <img
                    src={bookCoverUrl}
                    alt={`Capa de ${bookTitle}`}
                    className="search-thumb"
                    style={{ width: 52, height: 76 }}
                  />
                ) : null}
                <div style={{ minWidth: 0 }}>
                  <span className="badge badge-success" style={{ marginBottom: 6 }}>
                    <Check size={11} /> Livro selecionado
                  </span>
                  <strong className="serif" style={{ display: 'block', fontSize: '1.1rem' }}>
                    {bookTitle}
                  </strong>
                  <span className="muted" style={{ fontSize: '0.84rem', display: 'block' }}>
                    {bookAuthor}
                    {bookPublishedYear ? ` • ${bookPublishedYear}` : ''}
                    {bookPages ? ` • ${bookPages} páginas` : ''}
                  </span>
                  {bookSynopsis && (
                    <p
                      className="muted"
                      style={{
                        fontSize: '0.8rem',
                        margin: '6px 0 0',
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {bookSynopsis}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowManualEdit((v) => !v)}
                style={{ flexShrink: 0 }}
              >
                <Edit3 size={14} />
                <span>{showManualEdit ? 'Ocultar edição' : 'Editar manualmente'}</span>
              </button>
            </div>
          )}

          {!hasSelectedBook && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: -8 }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowManualEdit((v) => !v)}
              >
                <Edit3 size={14} />
                <span>{showManualEdit ? 'Ocultar campos manuais' : 'Não encontrou? Preencher manualmente'}</span>
              </button>
            </div>
          )}

          {/* Optional Manual Override Fields */}
          {showManualEdit && (
            <div className="card-subtle form-stack" style={{ gap: 12 }}>
              <strong style={{ fontSize: '0.86rem' }}>Alteração manual dos dados do livro</strong>
              <div className="form-grid-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="cycle-title">
                    Título do livro <span className="field-required">*</span>
                  </label>
                  <input
                    id="cycle-title"
                    className="input"
                    value={bookTitle}
                    onChange={(e) => setBookTitle(e.target.value)}
                    maxLength={160}
                    required
                  />
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="cycle-author">
                    Autor(a) <span className="field-required">*</span>
                  </label>
                  <input
                    id="cycle-author"
                    className="input"
                    value={bookAuthor}
                    onChange={(e) => setBookAuthor(e.target.value)}
                    maxLength={120}
                    required
                  />
                </div>
              </div>

              <div className="form-grid-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="cycle-cover">
                    URL da capa (opcional)
                  </label>
                  <input
                    id="cycle-cover"
                    className="input"
                    placeholder="https://..."
                    value={bookCoverUrl}
                    onChange={(e) => setBookCoverUrl(e.target.value)}
                    maxLength={600}
                  />
                </div>

                <div className="form-grid-2">
                  <div className="field-group">
                    <label className="field-label" htmlFor="cycle-pages">
                      Páginas
                    </label>
                    <input
                      id="cycle-pages"
                      type="number"
                      min={1}
                      max={5000}
                      className="input"
                      value={bookPages}
                      onChange={(e) => setBookPages(e.target.value)}
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label" htmlFor="cycle-year">
                      Ano
                    </label>
                    <input
                      id="cycle-year"
                      className="input"
                      value={bookPublishedYear}
                      onChange={(e) => setBookPublishedYear(e.target.value)}
                      maxLength={10}
                    />
                  </div>
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="cycle-synopsis">
                  Sinopse (opcional)
                </label>
                <textarea
                  id="cycle-synopsis"
                  className="textarea"
                  value={bookSynopsis}
                  onChange={(e) => setBookSynopsis(e.target.value)}
                  maxLength={1800}
                  rows={3}
                />
              </div>
            </div>
          )}

          {/* Month, Chooser & Probable Meeting Day */}
          <div className="form-grid-2">
            <div className="field-group">
              <label className="field-label" htmlFor="cycle-month">
                Mês de referência
              </label>
              <input
                id="cycle-month"
                type="month"
                className="input"
                value={monthKey}
                onChange={(e) => setMonthKey(e.target.value)}
                required
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="cycle-chooser">
                Quem escolheu este livro
              </label>
              <select
                id="cycle-chooser"
                className="select"
                value={chooserId}
                onChange={(e) => setChooserId(e.target.value)}
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                    {suggestedChooser?.id === m.id ? ' (próximo na fila)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
            <span className="eyebrow" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Calendar size={13} /> Datas do Ciclo
            </span>

            <div className="form-grid-2" style={{ marginTop: 10 }}>
              <div className="field-group">
                <label className="field-label" htmlFor="cycle-start">
                  Início da leitura
                </label>
                <input
                  id="cycle-start"
                  type="date"
                  className="input"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  required
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="cycle-meeting">
                  Dia provável da reunião <span className="field-required">*</span>
                </label>
                <input
                  id="cycle-meeting"
                  type="date"
                  className="input"
                  value={meetingDate}
                  onChange={(e) => setMeetingDate(e.target.value)}
                  required
                />
              </div>
            </div>

            {editingCycle && (
              <div className="field-group" style={{ marginTop: 12 }}>
                <label className="field-label" htmlFor="cycle-status">
                  Situação do ciclo
                </label>
                <select
                  id="cycle-status"
                  className="select"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ReadingCycle['status'])}
                >
                  <option value="active">Leitura em andamento (Mês atual)</option>
                  <option value="upcoming">Próxima leitura agendada</option>
                  <option value="completed">Ciclo encerrado (Arquivo)</option>
                </select>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 6 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" id="cycle-save-btn" className="btn btn-primary" disabled={saving}>
              {saving ? 'Salvando...' : editingCycle ? 'Salvar alterações' : 'Iniciar ciclo mensal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
