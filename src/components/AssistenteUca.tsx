import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

const actions: { label: string; icon: ReactNode }[] = [
  {
    label: 'Como me inscrever?',
    icon: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-1a6 6 0 0 1 12 0v1H3Zm16-12v6m-3-3h6" /></>
  },
  {
    label: 'Calendário de competições',
    icon: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18" /></>
  },
  {
    label: 'Categorias e idades',
    icon: <><circle cx="12" cy="8" r="3" /><path d="M5 20v-1a7 7 0 0 1 14 0v1H5ZM5 9a2.5 2.5 0 0 0-2 4m16-4a2.5 2.5 0 0 1 2 4" /></>
  },
  {
    label: 'Falar com a equipe',
    icon: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" /></>
  }
];

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg className="uca-chat__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

export function AssistenteUca() {
  const [message, setMessage] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [profileShortcutVisible, setProfileShortcutVisible] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${input.scrollHeight}px`;
  }, [isOpen, message]);

  useEffect(() => {
    const shortcuts = Array.from(document.querySelectorAll<HTMLButtonElement>('.athlete-profile__view-shortcut'));
    const updateVisibility = () => {
      setProfileShortcutVisible(shortcuts.some((button) => !button.hidden));
    };

    updateVisibility();
    const observer = new MutationObserver(updateVisibility);
    shortcuts.forEach((button) => observer.observe(button, { attributes: true, attributeFilter: ['hidden'] }));

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isOpen) {
      if (wasOpenRef.current) launcherRef.current?.focus();
      wasOpenRef.current = false;
      return;
    }

    wasOpenRef.current = true;
    closeButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && closeButtonRef.current?.closest('.uca-chat')?.contains(document.activeElement)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);

    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  return createPortal(
    <div className={`uca-chat-widget${profileShortcutVisible ? ' uca-chat-widget--profile-shortcut-visible' : ''}`}>
      {isOpen ? (
        <section id="uca-chat-panel" className="uca-chat" role="dialog" aria-labelledby="uca-chat-title" aria-describedby="uca-chat-description">
          <header className="uca-chat__header">
            <div className="uca-chat__brand-icon">
              <Icon><path d="M20 11a8 8 0 0 1-8 8 9 9 0 0 1-3-.5L4 20l1.5-4A8 8 0 1 1 20 11Z" /><path d="M8 11h.01M12 11h.01M16 11h.01" strokeWidth="3" /></Icon>
            </div>
            <div className="uca-chat__heading">
              <h2 id="uca-chat-title">Assistente UCA</h2>
              <p id="uca-chat-description">Tire suas dúvidas sobre a UCA Master</p>
            </div>
            <div className="uca-chat__header-actions">
              <span className="uca-chat__status"><span aria-hidden="true" />Online</span>
              <button type="button" className="uca-chat__header-button" disabled aria-label="Menu indisponível nesta versão" title="Indisponível nesta versão">
                <Icon><circle cx="12" cy="5" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="12" cy="19" r="1" /></Icon>
              </button>
              <button
                ref={closeButtonRef}
                type="button"
                className="uca-chat__header-button"
                onClick={() => setIsOpen(false)}
                aria-label="Fechar Assistente UCA"
                title="Fechar"
              >
                <Icon><path d="M5 5l14 14M19 5 5 19" /></Icon>
              </button>
            </div>
          </header>

          <div className="uca-chat__body">
            <p className="uca-chat__welcome">
              <span>Olá! 👋</span>
              <span>Sou o Assistente UCA. Como posso ajudar você hoje?</span>
            </p>

            <div className="uca-chat__actions">
              {actions.map((action, index) => (
                <button key={action.label} type="button" disabled aria-describedby="uca-chat-notice" className={`uca-chat__action${index === 0 ? ' uca-chat__action--primary' : ''}`}>
                  <Icon>{action.icon}</Icon>
                  <span>{action.label}</span>
                </button>
              ))}
            </div>
          </div>

          <p id="uca-chat-notice" className="uca-chat__sr-only">Interface demonstrativa: envio e ações ainda não estão disponíveis.</p>
          <div className="uca-chat__composer">
            <label className="uca-chat__sr-only" htmlFor="uca-chat-message">Sua pergunta</label>
            <textarea
              id="uca-chat-message"
              ref={inputRef}
              rows={1}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Digite sua pergunta..."
              aria-describedby="uca-chat-notice"
            />
            <button type="button" className="uca-chat__send" disabled={message.length === 0} aria-label="Enviar mensagem" aria-describedby="uca-chat-notice">
              <Icon><path d="m21 3-7.5 18-3.2-7.3L3 10.5 21 3ZM10.3 13.7 21 3" /></Icon>
            </button>
          </div>
        </section>
      ) : (
        <button
          ref={launcherRef}
          type="button"
          className="uca-chat__launcher"
          onClick={() => setIsOpen(true)}
          aria-label="Abrir Assistente UCA"
          aria-expanded={false}
          title="Assistente UCA"
        >
          <Icon><path d="M20 11a8 8 0 0 1-8 8 9 9 0 0 1-3-.5L4 20l1.5-4A8 8 0 1 1 20 11Z" /><path d="M8 11h.01M12 11h.01M16 11h.01" strokeWidth="3" /></Icon>
        </button>
      )}
    </div>,
    document.body
  );
}
