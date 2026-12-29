import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Mail, MessageCircle, RefreshCw, Send } from 'lucide-react';
import { formatDateBr, getWhatsAppLink } from '../constants/defaultFields';
import { fetchReminderPreview, sendCycleReminders } from '../services/firestoreService';
import type { Club, ReadingCycle, ReminderPreviewResponse } from '../types';

interface RemindersViewProps {
  club: Club;
  cycle: ReadingCycle | null;
}

export const RemindersView: React.FC<RemindersViewProps> = ({ club, cycle }) => {
  const [data, setData] = useState<ReminderPreviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [sendingType, setSendingType] = useState<'mid_period' | 'deadline' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null
  );

  async function loadPreview() {
    if (!cycle) return;
    setLoading(true);
    setFeedback(null);
    try {
      const res = await fetchReminderPreview(club.id, cycle.id);
      setData(res);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao carregar prévia dos lembretes.',
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPreview();
  }, [club.id, cycle?.id]);

  async function handleSend(type: 'mid_period' | 'deadline') {
    if (!cycle) return;
    setSendingType(type);
    setFeedback(null);
    try {
      const res = await sendCycleReminders(club.id, cycle.id, type, false);
      const modeText =
        res.providerMode === 'preview'
          ? 'registrados em modo prévia (configure Gmail SMTP ou Brevo nas variáveis de ambiente para envio real)'
          : `enviados via ${res.providerMode.toUpperCase()}`;
      setFeedback({
        type: 'success',
        text: `${res.sentCount} lembrete(s) ${modeText}. ${res.skippedCount > 0 ? `${res.skippedCount} ignorado(s) por já terem recebido ou não possuírem e-mail.` : ''}`,
      });
      await loadPreview();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Não foi possível enviar os lembretes.',
      });
    } finally {
      setSendingType(null);
    }
  }

  if (!cycle) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: 36 }}>
        <p className="muted" style={{ margin: 0 }}>
          Cadastre um livro ativo no mês para gerenciar os lembretes por e-mail.
        </p>
      </div>
    );
  }

  const renderReminderCard = (
    type: 'mid_period' | 'deadline',
    title: string,
    subtitle: string,
    dateHint: string,
    block: ReminderPreviewResponse['midPeriod'] | ReminderPreviewResponse['deadline']
  ) => {
    const unsentWithEmail = block.pending.filter((p) => p.email && !p.alreadyNotified);
    return (
      <section className="card">
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
            marginBottom: 14,
          }}
        >
          <div>
            <span className="eyebrow">{dateHint}</span>
            <h2 style={{ fontSize: '1.35rem' }}>{title}</h2>
            <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.86rem' }}>
              {subtitle}
            </p>
          </div>
          <button
            type="button"
            id={`send-reminder-${type}`}
            className="btn btn-primary btn-sm"
            disabled={sendingType !== null || unsentWithEmail.length === 0}
            onClick={() => handleSend(type)}
          >
            <Send size={14} />
            <span>
              {sendingType === type
                ? 'Enviando...'
                : unsentWithEmail.length > 0
                  ? `Enviar para ${unsentWithEmail.length} pendente(s)`
                  : 'Nenhum pendente novo'}
            </span>
          </button>
        </div>

        <div className="alert alert-info" style={{ marginBottom: 14 }}>
          <div>
            <strong>Resumo inserido no e-mail:</strong> {block.contributorsSummary}
          </div>
        </div>

        <div style={{ marginBottom: 16 }}>
          <span className="eyebrow" style={{ marginBottom: 6 }}>
            Membros pendentes ({block.pending.length})
          </span>
          {block.pending.length === 0 ? (
            <p className="muted" style={{ fontSize: '0.86rem', margin: 0 }}>
              Todos os membros já participaram nesta etapa!
            </p>
          ) : (
            <div className="ledger-list">
              {block.pending.map((p) => {
                const waText = `Oi, ${p.name.split(' ')[0]}! ${block.contributorsSummary} Que tal participar no ${club.name} sobre "${cycle.bookTitle}"?`;
                return (
                  <div className="ledger-row" key={`${type}-${p.memberId}`}>
                    <div>
                      <strong style={{ fontSize: '0.9rem' }}>{p.name}</strong>
                      <div className="muted" style={{ fontSize: '0.8rem' }}>
                        {p.email || 'Sem e-mail cadastrado'}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {p.alreadyNotified ? (
                        <span className="badge badge-success">
                          <CheckCircle2 size={12} /> Já notificado
                        </span>
                      ) : (
                        <span className="badge badge-warning">
                          <Clock size={12} /> Aguardando envio
                        </span>
                      )}
                      <a
                        href={getWhatsAppLink(p.phone, waText)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-secondary btn-sm"
                        title="Abrir mensagem pronta no WhatsApp (opcional)"
                      >
                        <MessageCircle size={13} />
                        <span>WhatsApp</span>
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <span className="eyebrow" style={{ marginBottom: 6 }}>
            Prévia da mensagem por e-mail
          </span>
          <div className="email-preview-box">
            <strong>Assunto:</strong> {block.preview.subject}
            {'\n\n'}
            {block.preview.text}
          </div>
        </div>
      </section>
    );
  };

  return (
    <div>
      <div className="catalog-header">
        <div>
          <span className="eyebrow">Lembretes por E-mail • {cycle.monthLabel}</span>
          <h1 className="page-title">Incentivo à participação</h1>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={loadPreview}
          disabled={loading}
        >
          <RefreshCw size={14} />
          <span>Atualizar pendentes</span>
        </button>
      </div>

      {data && (
        <div className="alert alert-info" style={{ marginBottom: 20 }}>
          <Mail size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Canal de envio ativo:</strong>{' '}
            {data.providerMode === 'smtp'
              ? 'SMTP (Gmail / Servidor configurado) — envios reais ativos.'
              : data.providerMode === 'brevo'
                ? 'Brevo API — envios reais ativos.'
                : 'Modo Prévia / Simulação — para disparar e-mails reais gratuitamente, configure SMTP_HOST / SMTP_USER / SMTP_PASS (Gmail Senha de App) ou BREVO_API_KEY no serviço.'}
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`alert ${feedback.type === 'error' ? 'alert-error' : 'alert-success'}`}
          style={{ marginBottom: 18 }}
        >
          {feedback.text}
        </div>
      )}

      {loading && !data ? (
        <div className="card">Carregando lista de pendentes e prévia dos e-mails...</div>
      ) : data ? (
        <div className="form-stack" style={{ gap: 22 }}>
          {renderReminderCard(
            'mid_period',
            '1.º Lembrete — Metade do período',
            'Enviado apenas para quem ainda não cadastrou nada no clube neste ciclo (nem primeiras impressões, nem avaliação final).',
            `Data sugerida: ${formatDateBr(data.midPeriod.date)}`,
            data.midPeriod
          )}

          {renderReminderCard(
            'deadline',
            '2.º Lembrete — Perto do fim do prazo',
            `Enviado ${data.deadline.daysBefore} dia(s) antes da reunião apenas para quem ainda não concluiu a avaliação final obrigatória.`,
            `Reunião em ${formatDateBr(data.deadline.meetingDate)}`,
            data.deadline
          )}

          {data.logs.length > 0 && (
            <section>
              <h2 style={{ fontSize: '1.25rem', marginBottom: 10 }}>Histórico de disparos</h2>
              <div className="ledger-list">
                {data.logs.map((log) => (
                  <div className="ledger-row" key={log.id}>
                    <div>
                      <strong>{log.recipientName}</strong>{' '}
                      <span className="muted" style={{ fontSize: '0.82rem' }}>
                        ({log.recipientEmail})
                      </span>
                      <div className="muted" style={{ fontSize: '0.79rem' }}>
                        {log.type === 'mid_period' ? 'Metade do período' : 'Perto do prazo'} •{' '}
                        {formatDateBr(log.sentAt.slice(0, 10))}
                      </div>
                    </div>
                    <span
                      className={`badge ${
                        log.status === 'sent'
                          ? 'badge-success'
                          : log.status === 'preview'
                            ? 'badge-accent'
                            : 'badge-warning'
                      }`}
                    >
                      {log.status === 'sent'
                        ? 'Enviado'
                        : log.status === 'preview'
                          ? 'Prévia registrada'
                          : 'Falhou'}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      ) : null}
    </div>
  );
};
