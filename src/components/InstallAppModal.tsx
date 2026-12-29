import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, MoreVertical, PlusSquare, Share, Smartphone, X } from 'lucide-react';

interface InstallAppModalProps {
  isOpen: boolean;
  onClose: () => void;
  isIos: boolean;
  isIosSafari: boolean;
  isAndroid: boolean;
  canPromptNative: boolean;
  onTriggerNativeInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
}

export const InstallAppModal: React.FC<InstallAppModalProps> = ({
  isOpen,
  onClose,
  isIos,
  isIosSafari,
  isAndroid,
  canPromptNative,
  onTriggerNativeInstall,
}) => {
  const [copied, setCopied] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  async function handleCopyUrl() {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleNativeClick() {
    setInstalling(true);
    try {
      const outcome = await onTriggerNativeInstall();
      if (outcome === 'accepted') onClose();
    } finally {
      setInstalling(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-app-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel" style={{ maxWidth: 460 }}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Smartphone size={20} style={{ color: 'var(--accent)' }} />
            <h2 id="install-app-modal-title" style={{ fontSize: '1.3rem', margin: 0 }}>
              Colocar na tela inicial
            </h2>
          </div>
          <button type="button" className="icon-btn" aria-label="Fechar" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="form-stack" style={{ gap: 14 }}>
          <p className="muted" style={{ fontSize: '0.9rem', lineHeight: 1.55, margin: 0 }}>
            O <strong>Livro Sem Filtro</strong> abre em tela cheia, com ícone próprio na sua tela
            inicial — igual a um aplicativo, sem ocupar memória.
          </p>

          {canPromptNative ? (
            <div className="install-step-box">
              <p style={{ fontSize: '0.88rem', margin: '0 0 12px' }}>
                Seu navegador permite instalar com um toque:
              </p>
              <button
                type="button"
                id="confirm-native-install-btn"
                className="btn btn-primary"
                style={{ width: '100%' }}
                disabled={installing}
                onClick={handleNativeClick}
              >
                <Download size={16} />
                <span>{installing ? 'Instalando...' : 'Instalar Livro Sem Filtro'}</span>
              </button>
            </div>
          ) : isIos ? (
            <div className="install-step-box">
              {!isIosSafari && (
                <div className="banner banner-info" style={{ marginBottom: 12, fontSize: '0.84rem' }}>
                  No iPhone ou iPad, o atalho em tela cheia é instalado pelo <strong>Safari</strong>.
                  Copie o endereço abaixo e abra no Safari:
                  <div style={{ marginTop: 8 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={handleCopyUrl}
                    >
                      {copied ? <Check size={14} /> : <Copy size={14} />}
                      <span>{copied ? 'Link copiado!' : 'Copiar link'}</span>
                    </button>
                  </div>
                </div>
              )}

              <ol className="install-steps-list">
                <li>
                  <span className="install-step-icon" aria-hidden="true">
                    <Share size={15} />
                  </span>
                  <span>
                    Toque no botão <strong>Compartilhar</strong> na barra inferior do Safari.
                  </span>
                </li>
                <li>
                  <span className="install-step-icon" aria-hidden="true">
                    <PlusSquare size={15} />
                  </span>
                  <span>
                    Role as opções e escolha <strong>Adicionar à Tela de Início</strong>.
                  </span>
                </li>
                <li>
                  <span className="install-step-icon" aria-hidden="true">
                    <Check size={15} />
                  </span>
                  <span>
                    Toque em <strong>Adicionar</strong> no canto superior direito. Pronto!
                  </span>
                </li>
              </ol>
            </div>
          ) : isAndroid ? (
            <div className="install-step-box">
              <ol className="install-steps-list">
                <li>
                  <span className="install-step-icon" aria-hidden="true">
                    <MoreVertical size={15} />
                  </span>
                  <span>
                    Toque no menu <strong>⋮</strong> no canto superior direito do navegador.
                  </span>
                </li>
                <li>
                  <span className="install-step-icon" aria-hidden="true">
                    <Download size={15} />
                  </span>
                  <span>
                    Escolha <strong>Instalar aplicativo</strong> ou{' '}
                    <strong>Adicionar à tela inicial</strong>.
                  </span>
                </li>
              </ol>
            </div>
          ) : (
            <div className="install-step-box">
              <p style={{ fontSize: '0.88rem', lineHeight: 1.55, margin: 0 }}>
                Para instalar como atalho:
              </p>
              <ol className="install-steps-list" style={{ marginTop: 10 }}>
                <li>
                  <span className="install-step-icon" aria-hidden="true">
                    <Download size={15} />
                  </span>
                  <span>
                    No <strong>Chrome ou Edge</strong>, clique no ícone de instalar na barra de
                    endereços ou abra o menu <strong>⋮ → Instalar Livro Sem Filtro</strong>.
                  </span>
                </li>
                <li>
                  <span className="install-step-icon" aria-hidden="true">
                    <Smartphone size={15} />
                  </span>
                  <span>
                    No celular, abra este link no <strong>Chrome (Android)</strong> ou{' '}
                    <strong>Safari (iPhone)</strong> e toque em <strong>Instalar</strong>.
                  </span>
                </li>
              </ol>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
              Entendi
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
