import React, { useEffect, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Sliders,
} from 'lucide-react';
import { ACCENT_THEMES, generateInviteCode } from '../constants/defaultFields';
import type { AccentTheme, Club, ClubField, FieldType } from '../types';

interface ClubSettingsViewProps {
  theme: 'light' | 'dark';
  club: Club;
  fields: ClubField[];
  onSaveClubSettings: (
    updates: Partial<
      Pick<
        Club,
        | 'name'
        | 'description'
        | 'inviteCode'
        | 'spoilerLock'
        | 'midPeriodReminderEnabled'
        | 'deadlineReminderDaysBefore'
        | 'accentTheme'
      >
    >
  ) => Promise<void>;
  onSaveField: (field: ClubField) => Promise<void>;
  onToggleArchiveField: (field: ClubField) => Promise<void>;
}

const FIELD_TYPE_LABELS: Record<FieldType, string> = {
  rating: 'Nota (1 a 5 estrelas)',
  textarea: 'Texto longo',
  text: 'Texto curto',
  quotes: 'Passagens / Citações',
  select: 'Seleção (opções)',
  boolean: 'Sim / Não',
};

const INVITE_CODE_REGEX = /^[A-Z0-9-]{4,24}$/;

export const ClubSettingsView: React.FC<ClubSettingsViewProps> = ({
  theme,
  club,
  fields,
  onSaveClubSettings,
  onSaveField,
  onToggleArchiveField,
}) => {
  const [name, setName] = useState(club.name);
  const [description, setDescription] = useState(club.description || '');
  const [inviteCode, setInviteCode] = useState(club.inviteCode);
  const [spoilerLock, setSpoilerLock] = useState(club.spoilerLock);
  const [deadlineDays, setDeadlineDays] = useState(String(club.deadlineReminderDaysBefore ?? 3));
  const [accentTheme, setAccentTheme] = useState<AccentTheme>(club.accentTheme || 'oxblood');
  const [savingClub, setSavingClub] = useState(false);
  const [fieldBusy, setFieldBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null
  );

  // Sync local inputs when switching clubs or receiving external club updates
  useEffect(() => {
    setName(club.name);
    setDescription(club.description || '');
    setInviteCode(club.inviteCode);
    setSpoilerLock(club.spoilerLock);
    setDeadlineDays(String(club.deadlineReminderDaysBefore ?? 3));
    setAccentTheme(club.accentTheme || 'oxblood');
  }, [club.id, club.updatedAt]);

  // New custom field builder state
  const [newLabel, setNewLabel] = useState('');
  const [newHelper, setNewHelper] = useState('');
  const [newType, setNewType] = useState<FieldType>('textarea');
  const [newRequired, setNewRequired] = useState(false);
  const [newOptions, setNewOptions] = useState('');
  const [addingField, setAddingField] = useState(false);

  const sortedFields = [...fields]
    .filter((f) => f.stage !== 'mid_period' && f.key !== 'first_impressions')
    .sort((a, b) => a.order - b.order);

  async function handleSaveClub(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanCode = inviteCode.trim().toUpperCase();
    if (!cleanName) {
      setFeedback({ type: 'error', text: 'Informe o nome do clube.' });
      return;
    }
    if (!INVITE_CODE_REGEX.test(cleanCode)) {
      setFeedback({
        type: 'error',
        text: 'O código de convite deve ter entre 4 e 24 caracteres (apenas letras, números e hífen).',
      });
      return;
    }

    setSavingClub(true);
    setFeedback(null);
    try {
      await onSaveClubSettings({
        name: cleanName,
        description: description.trim(),
        inviteCode: cleanCode,
        spoilerLock,
        midPeriodReminderEnabled: false,
        deadlineReminderDaysBefore: Math.max(1, Math.min(14, Number(deadlineDays) || 3)),
        accentTheme,
      });
      setFeedback({ type: 'success', text: 'Configurações do clube atualizadas.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao salvar configurações.',
      });
    } finally {
      setSavingClub(false);
    }
  }

  async function handleAddField(e: React.FormEvent) {
    e.preventDefault();
    if (!newLabel.trim()) {
      setFeedback({ type: 'error', text: 'Informe o nome do novo campo.' });
      return;
    }
    const slugKey = newLabel
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 28);
    const uniqueKey = `${slugKey || 'campo'}_${Date.now().toString(36).slice(-4)}`;
    const maxOrder = sortedFields.reduce((m, f) => Math.max(m, f.order), 0);
    const parsedOptions =
      newType === 'select'
        ? newOptions
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;

    if (newType === 'select' && (!parsedOptions || parsedOptions.length < 2)) {
      setFeedback({
        type: 'error',
        text: 'Para campo de seleção, informe pelo menos 2 opções separadas por vírgula.',
      });
      return;
    }

    setAddingField(true);
    setFeedback(null);
    try {
      const now = new Date().toISOString();
      await onSaveField({
        id: `${club.id}_${uniqueKey}`,
        clubId: club.id,
        key: uniqueKey,
        label: newLabel.trim(),
        helperText: newHelper.trim(),
        type: newType,
        stage: 'final_review',
        required: newRequired,
        spoilerProtected: true,
        ...(parsedOptions ? { options: parsedOptions } : {}),
        order: maxOrder + 1,
        archived: false,
        isCore: false,
        createdAt: now,
        updatedAt: now,
      });
      setNewLabel('');
      setNewHelper('');
      setNewOptions('');
      setNewRequired(false);
      setFeedback({ type: 'success', text: 'Novo campo adicionado à ficha do clube.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao criar campo.',
      });
    } finally {
      setAddingField(false);
    }
  }

  async function moveField(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= sortedFields.length || fieldBusy) return;
    setFieldBusy(true);
    setFeedback(null);
    try {
      const reordered = [...sortedFields];
      const [moved] = reordered.splice(index, 1);
      reordered.splice(target, 0, moved);
      await Promise.all(
        reordered.map((f, idx) => {
          const nextOrder = idx + 1;
          return f.order !== nextOrder ? onSaveField({ ...f, order: nextOrder }) : Promise.resolve();
        })
      );
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Não foi possível reordenar os campos.',
      });
    } finally {
      setFieldBusy(false);
    }
  }

  async function toggleRequired(field: ClubField) {
    if (field.isCore || fieldBusy) return;
    setFieldBusy(true);
    setFeedback(null);
    try {
      await onSaveField({ ...field, required: !field.required });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Não foi possível atualizar o campo.',
      });
    } finally {
      setFieldBusy(false);
    }
  }

  async function handleToggleArchive(field: ClubField) {
    if (field.isCore || fieldBusy) return;
    setFieldBusy(true);
    setFeedback(null);
    try {
      await onToggleArchiveField(field);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Não foi possível arquivar/reativar o campo.',
      });
    } finally {
      setFieldBusy(false);
    }
  }

  return (
    <div>
      <div className="catalog-header">
        <div>
          <span className="eyebrow">Administração do Clube</span>
          <h1 className="page-title">Configurações & Campos</h1>
        </div>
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

      <div className="form-stack" style={{ gap: 26 }}>
        {/* Custom Field Builder */}
        <section className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <Sliders size={18} color="var(--accent)" />
            <h2 style={{ fontSize: '1.35rem' }}>Campos da ficha de leitura</h2>
          </div>
          <p className="muted" style={{ margin: '0 0 18px', fontSize: '0.86rem' }}>
            Personalize o que os membros preenchem em cada livro. Nota, avaliação e passagens são
            essenciais; você pode criar novos campos, mudar a obrigatoriedade ou arquivá-los sem
            apagar o histórico anterior.
          </p>

          <div className="ledger-list" style={{ marginBottom: 22 }}>
            {sortedFields.map((field, index) => (
              <div
                className="ledger-row"
                key={field.id}
                style={{ opacity: field.archived ? 0.58 : 1 }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                    <strong>{field.label}</strong>
                    <span className="badge">{FIELD_TYPE_LABELS[field.type]}</span>
                    {field.isCore && (
                      <span className="badge badge-accent">
                        <Lock size={10} /> Essencial
                      </span>
                    )}
                    {!field.isCore && field.required && (
                      <span className="badge badge-accent">Obrigatório</span>
                    )}
                    {field.archived && <span className="badge badge-warning">Arquivado</span>}
                  </div>
                  {field.helperText && (
                    <div className="muted" style={{ fontSize: '0.79rem', marginTop: 3 }}>
                      {field.helperText}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  {!field.isCore && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={fieldBusy}
                      onClick={() => toggleRequired(field)}
                    >
                      {field.required ? 'Tornar opcional' : 'Tornar obrigatório'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={fieldBusy || index === 0}
                    onClick={() => moveField(index, -1)}
                    aria-label={`Subir ${field.label}`}
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={fieldBusy || index === sortedFields.length - 1}
                    onClick={() => moveField(index, 1)}
                    aria-label={`Descer ${field.label}`}
                  >
                    <ArrowDown size={14} />
                  </button>
                  {!field.isCore && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={fieldBusy}
                      onClick={() => handleToggleArchive(field)}
                      title={field.archived ? 'Reativar campo' : 'Arquivar campo (reversível)'}
                    >
                      {field.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
                      <span>{field.archived ? 'Reativar' : 'Arquivar'}</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <form
            className="card-subtle form-stack"
            onSubmit={handleAddField}
            style={{ gap: 14 }}
            noValidate
          >
            <strong style={{ fontSize: '0.92rem' }}>Adicionar novo campo personalizado</strong>
            <div className="form-grid-2">
              <div className="field-group">
                <label className="field-label" htmlFor="new-field-label">
                  Nome do campo
                </label>
                <input
                  id="new-field-label"
                  className="input"
                  placeholder="Ex.: Personagem favorito, Recomendaria?"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  maxLength={80}
                  required
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="new-field-type">
                  Tipo de resposta
                </label>
                <select
                  id="new-field-type"
                  className="select"
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as FieldType)}
                >
                  <option value="textarea">Texto longo</option>
                  <option value="text">Texto curto</option>
                  <option value="quotes">Passagens / Citações</option>
                  <option value="rating">Nota (1 a 5)</option>
                  <option value="select">Lista de opções</option>
                  <option value="boolean">Sim / Não</option>
                </select>
              </div>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="new-field-helper">
                Texto de orientação (opcional)
              </label>
              <input
                id="new-field-helper"
                className="input"
                placeholder="Breve dica exibida abaixo do título"
                value={newHelper}
                onChange={(e) => setNewHelper(e.target.value)}
                maxLength={180}
              />
            </div>

            {newType === 'select' && (
              <div className="field-group">
                <label className="field-label" htmlFor="new-field-options">
                  Opções (separadas por vírgula)
                </label>
                <input
                  id="new-field-options"
                  className="input"
                  placeholder="Ex.: Sim com certeza, Talvez, Não recomendaria"
                  value={newOptions}
                  onChange={(e) => setNewOptions(e.target.value)}
                />
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.86rem' }}>
                <input
                  type="checkbox"
                  checked={newRequired}
                  onChange={(e) => setNewRequired(e.target.checked)}
                />
                <span>Campo obrigatório</span>
              </label>

              <button type="submit" id="add-field-btn" className="btn btn-primary btn-sm" disabled={addingField}>
                <Plus size={14} />
                <span>{addingField ? 'Adicionando...' : 'Adicionar campo'}</span>
              </button>
            </div>
          </form>
        </section>

        {/* General Club Settings */}
        <section className="card">
          <h2 style={{ fontSize: '1.35rem', marginBottom: 14 }}>Dados e regras do clube</h2>
          <form className="form-stack" onSubmit={handleSaveClub} noValidate>
            <div className="form-grid-2">
              <div className="field-group">
                <label className="field-label" htmlFor="settings-club-name">
                  Nome do clube
                </label>
                <input
                  id="settings-club-name"
                  className="input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={80}
                  required
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="settings-invite-code">
                  Código de convite
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    id="settings-invite-code"
                    className="input mono"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                    maxLength={24}
                    required
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    title="Gerar novo código"
                    aria-label="Gerar novo código de convite"
                    onClick={() => setInviteCode(generateInviteCode(name))}
                  >
                    <RefreshCw size={15} />
                  </button>
                </div>
              </div>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="settings-club-desc">
                Descrição
              </label>
              <input
                id="settings-club-desc"
                className="input"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={300}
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
                    <span>{ACCENT_THEMES[key].label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="toggle-row" style={{ cursor: 'pointer' }}>
                <span>
                  <strong style={{ display: 'block', fontSize: '0.88rem' }}>
                    Proteção contra spoilers
                  </strong>
                  <span className="muted" style={{ fontSize: '0.8rem' }}>
                    Libera as avaliações dos outros membros somente depois que a pessoa envia a sua.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={spoilerLock}
                  onChange={(e) => setSpoilerLock(e.target.checked)}
                />
              </label>

              <div className="toggle-row">
                <label htmlFor="settings-deadline-days" style={{ cursor: 'pointer' }}>
                  <strong style={{ display: 'block', fontSize: '0.88rem' }}>
                    Lembrete por e-mail: quantos dias antes da reunião?
                  </strong>
                  <span className="muted" style={{ fontSize: '0.8rem' }}>
                    Define quando avisar quem ainda não enviou a avaliação do livro.
                  </span>
                </label>
                <input
                  id="settings-deadline-days"
                  type="number"
                  min={1}
                  max={14}
                  className="input"
                  style={{ width: 84 }}
                  aria-label="Dias antes da reunião para enviar lembrete"
                  value={deadlineDays}
                  onChange={(e) => setDeadlineDays(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="submit"
                id="save-club-settings-btn"
                className="btn btn-primary"
                disabled={savingClub}
              >
                <Save size={15} />
                <span>{savingClub ? 'Salvando...' : 'Salvar configurações'}</span>
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
};
