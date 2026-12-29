import React, { useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  Plus,
  RefreshCw,
  Save,
  Sliders,
} from 'lucide-react';
import { ACCENT_THEMES, generateInviteCode } from '../constants/defaultFields';
import type { AccentTheme, Club, ClubField, FieldStage, FieldType } from '../types';

interface ClubSettingsViewProps {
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

export const ClubSettingsView: React.FC<ClubSettingsViewProps> = ({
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
  const [midPeriodReminderEnabled, setMidPeriodReminderEnabled] = useState(
    club.midPeriodReminderEnabled !== false
  );
  const [deadlineDays, setDeadlineDays] = useState(String(club.deadlineReminderDaysBefore ?? 3));
  const [accentTheme, setAccentTheme] = useState<AccentTheme>(club.accentTheme || 'oxblood');
  const [savingClub, setSavingClub] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null
  );

  // New custom field builder state
  const [newLabel, setNewLabel] = useState('');
  const [newHelper, setNewHelper] = useState('');
  const [newType, setNewType] = useState<FieldType>('textarea');
  const [newStage, setNewStage] = useState<FieldStage>('final_review');
  const [newRequired, setNewRequired] = useState(false);
  const [newOptions, setNewOptions] = useState('');
  const [addingField, setAddingField] = useState(false);

  const sortedFields = [...fields].sort((a, b) => a.order - b.order);

  async function handleSaveClub(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSavingClub(true);
    setFeedback(null);
    try {
      await onSaveClubSettings({
        name: name.trim(),
        description: description.trim(),
        inviteCode: inviteCode.trim().toUpperCase(),
        spoilerLock,
        midPeriodReminderEnabled,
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
    if (!newLabel.trim()) return;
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
        stage: newStage,
        required: newRequired,
        spoilerProtected: newStage === 'final_review',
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
    if (target < 0 || target >= sortedFields.length) return;
    const a = sortedFields[index];
    const b = sortedFields[target];
    await Promise.all([
      onSaveField({ ...a, order: b.order }),
      onSaveField({ ...b, order: a.order }),
    ]);
  }

  async function toggleRequired(field: ClubField) {
    await onSaveField({ ...field, required: !field.required });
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
            Personalize o que os membros preenchem em cada livro. Você pode criar novos campos,
            mudar a obrigatoriedade ou arquivar campos (como <em>Primeiras impressões</em>) sem
            apagar o histórico dos livros anteriores.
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
                    <span className="badge">
                      {field.stage === 'mid_period' ? 'Meio do mês' : 'Avaliação final'}
                    </span>
                    <span className="badge">{FIELD_TYPE_LABELS[field.type]}</span>
                    {field.required && <span className="badge badge-accent">Obrigatório</span>}
                    {field.archived && <span className="badge badge-warning">Arquivado</span>}
                  </div>
                  {field.helperText && (
                    <div className="muted" style={{ fontSize: '0.79rem', marginTop: 3 }}>
                      {field.helperText}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => toggleRequired(field)}
                  >
                    {field.required ? 'Tornar opcional' : 'Tornar obrigatório'}
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={index === 0}
                    onClick={() => moveField(index, -1)}
                    aria-label={`Subir ${field.label}`}
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={index === sortedFields.length - 1}
                    onClick={() => moveField(index, 1)}
                    aria-label={`Descer ${field.label}`}
                  >
                    <ArrowDown size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onToggleArchiveField(field)}
                    title={field.archived ? 'Reativar campo' : 'Arquivar/desativar campo'}
                  >
                    {field.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
                    <span>{field.archived ? 'Reativar' : 'Remover'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>

          <form
            className="card-subtle form-stack"
            onSubmit={handleAddField}
            style={{ gap: 14 }}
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
                  placeholder="Ex.: Personagem favorito, Trilha sonora, Recomendaria?"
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

            <div className="form-grid-2">
              <div className="field-group">
                <label className="field-label" htmlFor="new-field-stage">
                  Momento da leitura
                </label>
                <select
                  id="new-field-stage"
                  className="select"
                  value={newStage}
                  onChange={(e) => setNewStage(e.target.value as FieldStage)}
                >
                  <option value="final_review">Avaliação final</option>
                  <option value="mid_period">Meio do mês (Primeiras impressões)</option>
                </select>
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
          <form className="form-stack" onSubmit={handleSaveClub}>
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
                      style={{ background: ACCENT_THEMES[key].swatchLight }}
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

              <label className="toggle-row" style={{ cursor: 'pointer' }}>
                <span>
                  <strong style={{ display: 'block', fontSize: '0.88rem' }}>
                    Lembrete de metade do período
                  </strong>
                  <span className="muted" style={{ fontSize: '0.8rem' }}>
                    Avisa na metade do ciclo quem ainda não cadastrou nada no app.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={midPeriodReminderEnabled}
                  onChange={(e) => setMidPeriodReminderEnabled(e.target.checked)}
                />
              </label>

              <div className="toggle-row">
                <span>
                  <strong style={{ display: 'block', fontSize: '0.88rem' }}>
                    2.º lembrete: quantos dias antes da reunião?
                  </strong>
                  <span className="muted" style={{ fontSize: '0.8rem' }}>
                    Define quando disparar o lembrete da reta final.
                  </span>
                </span>
                <input
                  type="number"
                  min={1}
                  max={14}
                  className="input"
                  style={{ width: 84 }}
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
