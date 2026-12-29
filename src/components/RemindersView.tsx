import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clock, Mail, RefreshCw, Send } from 'lucide-react';
import { formatDateBr, formatIsoTimestampBr } from '../constants/defaultFields';
import { fetchReminderPreview, sendCycleReminders } from '../services/firestoreService';
import type { Club, ReadingCycle, ReminderPreviewResponse } from '../types';

interface RemindersViewProps {
  club: Club;
  cycle: ReadingCycle | null;
}

export const RemindersView: React.FC<RemindersViewProps> = ({ club, cycle }) => {
  const [data, setData] = useState<ReminderPreviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null
  );
  const requestIdRef = useRef(0);

  async function loadPreview(options?: { preserveFeedback?: boolean }) {
    if (!cycle) {
      setData(null);
      return;
    }
    const reqId = ++requestIdRef.current;
    setLoading(true);
    if (!options?.preserveFeedback) {
      setFeedback(null);
    }
    try {
      const res = await fetchReminderPreview(club.id, cycle.id);
      if (reqId === requestIdRef.current) {
        setData(res);
      }
    } catch (err) {
      if (reqId === requestIdRef.current) {
        setFeedback({
          type: 'error',
          text: err instanceof Error ? err.message : 'Erro ao carregar prévia dos lembretes.',
        });
      }
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    setData(null);
    loadPreview();
  }, [club.id, cycle?.id]);

  async function handleSend() {
    if (!cycle) return;
    setSending(true);
    setFeedback(null);
    try {
      const res = await sendCycleReminders(club.id, cycle.id, false);
      const modeText =
        res.providerMode === 'preview'
          ? 'registrados em modo prévia (configure Gmail SMTP ou Brevo nas variáveis de ambiente para envio real)'
          : `enviados via ${res.providerMode.toUpperCase()}`;
      setFeedback({
        type: 'success',
        text: `${res.sentCount} lembrete(s) ${modeText}. ${res.skippedCount > 0 ? `${res.skippedCount} ignorado(s) por já terem recebido ou não possuírem e-mail.` : ''}`,
      });
      await loadPreview({ preserveFeedback: true });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Não foi possível enviar os lembretes.',
      });
    } finally {
      setSending(false);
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

  const unsentWithEmail = data
    ? data.deadline.pending.filter(
        (p) => (p.hasValidEmail ?? Boolean(p.email && p.email.includes('@'))) && !p.alreadyNotified
      )
    : [];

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
          onClick={() => loadPreview()}
          disabled={loading}
        >
          <RefreshCw size={14} />
          <span>Atualizar pendentes</span>
        </button>
      </div>

      {data && (
        <div className="alert alert-info" role="status" style={{ marginBottom: 20 }}>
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
          role="alert"
          style={{ marginBottom: 18 }}
        >
          {feedback.text}
        </div>
      )}

      {loading && !data ? (
        <div className="card">Carregando lista de pendentes e prévia dos e-mails...</div>
      ) : data ? (
        <div className="form-stack" style={{ gap: 22 }}>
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
                <span className="eyebrow">
                  Dia provável da reunião: {formatDateBr(data.deadline.meetingDate)}
                </span>
                <h2 style={{ fontSize: '1.35rem' }}>Lembrete perto do fim do prazo</h2>
                <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.86rem' }}>
                  Enviado {data.deadline.daysBefore} dia(s) antes do dia provável da reunião apenas
                  para quem ainda não enviou a avaliação do livro.
                </p>
              </div>
              <button
                type="button"
                id="send-reminder-deadline"
                className="btn btn-primary btn-sm"
                disabled={sending || unsentWithEmail.length === 0}
                onClick={handleSend}
              >
                <Send size={14} />
                <span>
                  {sending
                    ? 'Enviando...'
                    : unsentWithEmail.length > 0
                      ? `Enviar para ${unsentWithEmail.length} pendente(s)`
                      : 'Nenhum pendente novo'}
                </span>
              </button>
            </div>

            <div className="alert alert-info" style={{ marginBottom: 14 }}>
              <div>
                <strong>Resumo inserido no e-mail:</strong> {data.deadline.contributorsSummary}
              </div>
            </div>

            <div style={{ marginBottom: 16 }}>
              <span className="eyebrow" style={{ marginBottom: 6 }}>
                Membros pendentes ({data.deadline.pending.length})
              </span>
              {data.deadline.pending.length === 0 ? (
                <p className="muted" style={{ fontSize: '0.86rem', margin: 0 }}>
                  Todos os membros já enviaram sua avaliação neste ciclo!
                </p>
              ) : (
                <div className="ledger-list">
                  {data.deadline.pending.map((p) => {
                    const hasEmail = p.hasValidEmail ?? Boolean(p.email && p.email.includes('@'));
                    return (
                      <div className="ledger-row" key={p.memberId}>
                        <div>
                          <strong style={{ fontSize: '0.9rem' }}>{p.name}</strong>
                          <div className="muted" style={{ fontSize: '0.8rem' }}>
                            {p.email || 'Sem e-mail cadastrado'}
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          {!hasEmail ? (
                            <span className="badge">Sem e-mail</span>
                          ) : p.alreadyNotified ? (
                            <span className="badge badge-success">
                              <CheckCircle2 size={12} /> Já notificado
                            </span>
                          ) : (
                            <span className="badge badge-warning">
                              <Clock size={12} /> Aguardando envio
                            </span>
                          )}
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
                <strong>Assunto:</strong> {data.deadline.preview.subject}
                {'\n\n'}
                {data.deadline.preview.text}
              </div>
            </div>
          </section>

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
                        Lembrete perto do prazo • {formatIsoTimestampBr(log.sentAt)}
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
