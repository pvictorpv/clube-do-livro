import React, { useEffect, useState } from 'react';
import { Check, RefreshCw, Search, X } from 'lucide-react';
import {
  computeMidpointDate,
  formatDateBr,
  formatMonthLabel,
  getCurrentMonthKey,
  getMonthDateRange,
} from '../constants/defaultFields';
import { fetchBookPages, searchBooks } from '../services/firestoreService';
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
  const minMonthKey = getCurrentMonthKey();
  const initialMonthKey = editingCycle?.monthKey || minMonthKey;
  const initialRange = getMonthDateRange(initialMonthKey);

  // Allow keeping the original month when editing a past-month cycle
  const inputMinMonth =
    editingCycle && editingCycle.monthKey < minMonthKey ? editingCycle.monthKey : minMonthKey;

  const hasOriginalChooser = Boolean(
    editingCycle?.chooserMemberId &&
      members.some((m) => m.id === editingCycle.chooserMemberId)
  );
  const legacyChooserKey =
    editingCycle && !hasOriginalChooser && editingCycle.chooserName ? '__legacy__' : '';

  const [monthKey, setMonthKey] = useState(initialMonthKey);
  const [chooserId, setChooserId] = useState(
    hasOriginalChooser
      ? editingCycle!.chooserMemberId!
      : legacyChooserKey || suggestedChooser?.id || members[0]?.id || ''
  );
  const [selectedBook, setSelectedBook] = useState<{
    title: string;
    author: string;
    coverUrl: string;
    synopsis: string;
    pages?: number;
    publishedYear: string;
  } | null>(
    editingCycle
      ? {
          title: editingCycle.bookTitle,
          author: editingCycle.bookAuthor,
          coverUrl: editingCycle.bookCoverUrl || '',
          synopsis: editingCycle.bookSynopsis || '',
          pages: editingCycle.bookPages,
          publishedYear: editingCycle.bookPublishedYear || '',
        }
      : null
  );

  const [meetingDate, setMeetingDate] = useState(
    editingCycle?.meetingDate || initialRange.endDate
  );

  const [queryText, setQueryText] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchedOnce, setSearchedOnce] = useState(false);
  const [loadingPages, setLoadingPages] = useState(false);
  const [results, setResults] = useState<BookSearchResult[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const monthRange = getMonthDateRange(monthKey);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !saving) onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, saving]);

  function handleMonthChange(nextMonth: string) {
    if (!nextMonth) return;
    const isKeepingOriginalPast = Boolean(editingCycle && nextMonth === editingCycle.monthKey);
    if (!isKeepingOriginalPast && nextMonth < minMonthKey) {
      setError('Não é possível escolher um mês que já passou.');
      return;
    }
    setError(null);
    setMonthKey(nextMonth);
    const nextRange = getMonthDateRange(nextMonth);
    setMeetingDate(nextRange.endDate);
  }

  async function runBookSearch(term: string) {
    const clean = term.trim();
    if (clean.length < 2) {
      setResults([]);
      setSearchedOnce(false);
      return;
    }
    setSearching(true);
    setError(null);
    try {
      const books = await searchBooks(clean);
      setResults(books);
      setSearchedOnce(true);
    } catch {
      setResults([]);
      setSearchedOnce(true);
    } finally {
      setSearching(false);
    }
  }

  useEffect(() => {
    const clean = queryText.trim();
    if (clean.length < 3) {
      if (clean.length === 0) {
        setResults([]);
        setSearchedOnce(false);
      }
      return;
    }
    const timer = setTimeout(() => {
      runBookSearch(clean);
    }, 360);
    return () => clearTimeout(timer);
  }, [queryText]);

  useEffect(() => {
    if (!selectedBook || selectedBook.pages) return;
    let cancelled = false;
    setLoadingPages(true);
    fetchBookPages(selectedBook.title, selectedBook.author)
      .then((pages) => {
        if (!cancelled && pages) {
          setSelectedBook((prev) => (prev ? { ...prev, pages } : prev));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPages(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedBook?.title, selectedBook?.author, selectedBook?.pages]);

  function applyBookResult(book: BookSearchResult) {
    setSelectedBook({
      title: book.title,
      author: book.author,
      coverUrl: book.coverUrl,
      synopsis: book.synopsis,
      pages: book.pages,
      publishedYear: book.publishedYear || '',
    });
    setResults([]);
    setQueryText('');
    setSearchedOnce(false);
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedBook) {
      setError('Busque e selecione um livro na lista para continuar.');
      return;
    }
    if (!editingCycle && monthKey < minMonthKey) {
      setError('Não é possível escolher um mês que já passou.');
      return;
    }
    if (editingCycle && monthKey !== editingCycle.monthKey && monthKey < minMonthKey) {
      setError('Não é possível alterar para um mês que já passou.');
      return;
    }
    if (!meetingDate) {
      setError('Informe o dia provável da reunião.');
      return;
    }
    const { startDate, endDate } = getMonthDateRange(monthKey);
    if (meetingDate < startDate) {
      setError(`O dia provável da reunião não pode ser anterior a ${formatDateBr(startDate)}.`);
      return;
    }

    const chosenMember = members.find((m) => m.id === chooserId);
    const resolvedChooserId =
      chooserId === '__legacy__' ? editingCycle?.chooserMemberId || '' : chosenMember?.id || '';
    const resolvedChooserName =
      chooserId === '__legacy__'
        ? editingCycle?.chooserName || 'Clube'
        : chosenMember?.name || 'Clube';

    setSaving(true);
    setError(null);
    try {
      await onSave(
        {
          clubId: club.id,
          monthKey,
          monthLabel: formatMonthLabel(monthKey),
          chooserMemberId: resolvedChooserId,
          chooserName: resolvedChooserName,
          bookTitle: selectedBook.title.trim().slice(0, 160),
          bookAuthor: selectedBook.author.trim().slice(0, 120),
          bookCoverUrl: selectedBook.coverUrl.trim().slice(0, 600),
          bookSynopsis: selectedBook.synopsis.trim().slice(0, 2000),
          ...(selectedBook.pages && selectedBook.pages > 0 ? { bookPages: selectedBook.pages } : {}),
          bookPublishedYear: selectedBook.publishedYear.trim().slice(0, 16),
          startDate,
          midPeriodDate: computeMidpointDate(startDate, endDate),
          meetingDate,
          status: editingCycle?.status || 'active',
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
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Cadastrar livro do mês"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="modal-panel" style={{ maxWidth: 640 }}>
        <div className="modal-header">
          <div>
            <span className="eyebrow">Ciclo Mensal</span>
            <h2>{editingCycle ? 'Editar ciclo do mês' : 'Escolher livro do mês'}</h2>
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

          {/* Automatic Book Search (Read-only filled metadata) */}
          {!selectedBook ? (
            <div className="card-subtle">
              <label className="field-label" htmlFor="book-search-input" style={{ marginBottom: 6 }}>
                <Search size={14} /> Buscar livro
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  id="book-search-input"
                  className="input"
                  placeholder="Digite o título ou autor em português..."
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
                Os dados do livro (título, autor, capa, páginas e sinopse) são preenchidos automaticamente.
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

              {searchedOnce && !searching && results.length === 0 && (
                <p className="muted" style={{ fontSize: '0.82rem', margin: '10px 0 0' }}>
                  Nenhum livro encontrado para “{queryText}”. Tente pesquisar pelo título em português ou pelo sobrenome do autor.
                </p>
              )}
            </div>
          ) : (
            <div
              className="card"
              style={{
                padding: 16,
                display: 'flex',
                gap: 14,
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', minWidth: 0, flex: '1 1 240px' }}>
                {selectedBook.coverUrl ? (
                  <img
                    src={selectedBook.coverUrl}
                    alt={`Capa de ${selectedBook.title}`}
                    className="search-thumb"
                    style={{ width: 56, height: 82 }}
                  />
                ) : null}
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                    <span className="badge badge-success">
                      <Check size={11} /> Livro selecionado
                    </span>
                    {loadingPages ? (
                      <span className="badge">Buscando páginas...</span>
                    ) : selectedBook.pages ? (
                      <span className="badge badge-accent">{selectedBook.pages} páginas</span>
                    ) : null}
                  </div>
                  <strong className="serif" style={{ display: 'block', fontSize: '1.12rem' }}>
                    {selectedBook.title}
                  </strong>
                  <span className="muted" style={{ fontSize: '0.85rem', display: 'block' }}>
                    {selectedBook.author}
                    {selectedBook.publishedYear ? ` • ${selectedBook.publishedYear}` : ''}
                  </span>
                  {selectedBook.synopsis && (
                    <p
                      className="muted"
                      style={{
                        fontSize: '0.8rem',
                        margin: '6px 0 0',
                        display: '-webkit-box',
                        WebkitLineClamp: 3,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {selectedBook.synopsis}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSelectedBook(null)}
                style={{ flexShrink: 0 }}
              >
                <RefreshCw size={13} />
                <span>Trocar livro</span>
              </button>
            </div>
          )}

          {/* Month, Chooser & Probable Meeting Day */}
          <div className="form-grid-2">
            <div className="field-group">
              <label className="field-label" htmlFor="cycle-month">
                Mês de referência <span className="field-required">*</span>
              </label>
              <input
                id="cycle-month"
                type="month"
                className="input"
                min={inputMinMonth}
                value={monthKey}
                onChange={(e) => handleMonthChange(e.target.value)}
                required
              />
              <p className="field-helper">
                Período automático: {formatDateBr(monthRange.startDate)} a{' '}
                {formatDateBr(monthRange.endDate)}.
              </p>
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
                {legacyChooserKey && editingCycle && (
                  <option value="__legacy__">{editingCycle.chooserName} (ex-membro)</option>
                )}
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                    {suggestedChooser?.id === m.id ? ' (próximo na fila)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="cycle-meeting">
              Dia provável da reunião <span className="field-required">*</span>
            </label>
            <input
              id="cycle-meeting"
              type="date"
              className="input"
              min={monthRange.startDate}
              value={meetingDate}
              onChange={(e) => setMeetingDate(e.target.value)}
              required
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 6, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancelar
            </button>
            <button
              type="submit"
              id="cycle-save-btn"
              className="btn btn-primary"
              disabled={saving || !selectedBook}
            >
              {saving ? 'Salvando...' : editingCycle ? 'Salvar alterações' : 'Iniciar ciclo mensal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
