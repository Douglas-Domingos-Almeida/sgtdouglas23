import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cameraErrorMessage, photoAccept, photoErrorMessage, preparePhoto, previewImageState, readPhoto, visitorInitials, visitorNameError, normalizeVisitorName } from './assistente-profile';

const logoUrl = new URL('../../imagens/UCA (2).png', import.meta.url).href;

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

export function Avatar({ name, photo, assistant = false }: { name: string; photo?: string; assistant?: boolean }) {
  const [failedSource, setFailedSource] = useState<string>();
  const currentSource = useRef(photo);
  const imageRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    currentSource.current = photo;
    setFailedSource((previous) => previous === photo ? previous : undefined);
    const image = imageRef.current;
    if (image?.complete && !image.naturalWidth) setFailedSource(photo);
  }, [photo]);

  return (
    <span className={`uca-chat__avatar${assistant ? ' uca-chat__avatar--assistant' : ' uca-chat__avatar--visitor'}`} aria-hidden="true">
      {assistant ? <img src={logoUrl} alt="" /> : photo && failedSource !== photo
        ? <img key={photo} ref={imageRef} src={photo} alt="" onError={() => {
          if (currentSource.current === photo) setFailedSource(photo);
        }} />
        : <span>{visitorInitials(name)}</span>}
    </span>
  );
}

export function AssistenteUca() {
  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState<{ id: number; text: string }[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [profileShortcutVisible, setProfileShortcutVisible] = useState(false);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  const [choice, setChoice] = useState<'photo' | null>(null);
  const [draftPhoto, setDraftPhoto] = useState('');
  const [previewReady, setPreviewReady] = useState('');
  const [previewGeneration, setPreviewGeneration] = useState(0);
  const [visitor, setVisitor] = useState<{ name: string; photo: string } | null>(null);
  const [photoError, setPhotoError] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [cameraState, setCameraState] = useState<'idle' | 'opening' | 'active'>('idle');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const captureRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const previewRef = useRef<HTMLImageElement>(null);
  const photoChoiceRef = useRef<HTMLButtonElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const cameraRef = useRef<MediaStream | null>(null);
  const cameraRequestRef = useRef(0);
  const photoRequestRef = useRef(0);
  const draftPhotoRef = useRef('');
  const previewGenerationRef = useRef(0);
  const photoErrorRef = useRef<HTMLParagraphElement>(null);
  const messageIdRef = useRef(0);
  const wasOpenRef = useRef(false);

  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${input.scrollHeight}px`;
  }, [isOpen, message, visitor]);

  useLayoutEffect(() => {
    if (messages.length && threadRef.current) threadRef.current.scrollTop = threadRef.current.scrollHeight;
  }, [messages, isOpen]);

  useLayoutEffect(() => {
    if (draftPhoto && previewRef.current) {
      previewResult(draftPhoto, previewImageState(previewRef.current), previewGeneration);
      revealPhotoElement(previewRef.current);
    }
  }, [draftPhoto, previewGeneration]);

  useLayoutEffect(() => {
    if (photoError && photoErrorRef.current) revealPhotoElement(photoErrorRef.current);
  }, [photoError]);

  function revealPhotoElement(element: HTMLElement) {
    const thread = threadRef.current;
    if (!thread) return;
    const bounds = element.getBoundingClientRect();
    const visible = thread.getBoundingClientRect();
    if (bounds.bottom > visible.bottom - 8) thread.scrollTop += bounds.bottom - visible.bottom + 8;
  }

  function stopCamera() {
    cameraRequestRef.current += 1;
    cameraRef.current?.getTracks().forEach((track) => track.stop());
    cameraRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraState('idle');
  }

  useEffect(() => {
    if (cameraState !== 'active' || !videoRef.current || !cameraRef.current) return;
    videoRef.current.srcObject = cameraRef.current;
    void videoRef.current.play().catch(() => {
      setPhotoError('Não foi possível iniciar a prévia da câmera. Tente novamente ou selecione uma imagem.');
      stopCamera();
    });
  }, [cameraState]);

  useEffect(() => () => {
    cameraRequestRef.current += 1;
    photoRequestRef.current += 1;
    cameraRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  useEffect(() => {
    if (!isOpen) stopCamera();
  }, [isOpen]);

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
    if (visitor) inputRef.current?.focus();
    else nameRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && closeButtonRef.current?.closest('.uca-chat')?.contains(document.activeElement)) {
        stopCamera();
        setIsOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);

    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, visitor]);

  function selectPhoto() {
    setChoice('photo');
    setPhotoError('');
  }

  function showDraft(photo: string) {
    draftPhotoRef.current = photo;
    previewGenerationRef.current += 1;
    setPreviewGeneration(previewGenerationRef.current);
    setDraftPhoto(photo);
    setPreviewReady('');
  }

  function retryPreview() {
    previewGenerationRef.current += 1;
    setPreviewGeneration(previewGenerationRef.current);
    setPreviewReady('');
    setPhotoError('');
  }

  function cancelPhoto() {
    photoRequestRef.current += 1;
    showDraft('');
    setPhotoBusy(false);
    setPhotoError('');
  }

  function resetChoice() {
    stopCamera();
    cancelPhoto();
    setChoice(null);
    photoChoiceRef.current?.focus();
  }

  async function openCamera() {
    photoRequestRef.current += 1;
    setPhotoBusy(false);
    showDraft('');
    setPhotoError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      captureRef.current?.click();
      return;
    }
    stopCamera();
    const request = cameraRequestRef.current;
    setCameraState('opening');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      if (cameraRequestRef.current !== request) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      cameraRef.current = stream;
      setCameraState('active');
    } catch (error) {
      if (cameraRequestRef.current !== request) return;
      setCameraState('idle');
      setPhotoError(cameraErrorMessage(error));
    }
  }

  async function selectFile(file?: File) {
    if (!file) return;
    stopCamera();
    const request = ++photoRequestRef.current;
    showDraft('');
    setPhotoError('');
    setPhotoBusy(true);
    try {
      const photo = await readPhoto(file);
      if (photoRequestRef.current === request) showDraft(photo);
    } catch (error) {
      if (photoRequestRef.current === request) {
        setPhotoError(photoErrorMessage(error, 'read'));
      }
    } finally {
      if (photoRequestRef.current === request) setPhotoBusy(false);
    }
  }

  function capturePhoto() {
    const video = videoRef.current;
    if (!video?.videoWidth || !video.videoHeight) {
      setPhotoError('A câmera ainda está iniciando. Aguarde um instante e tente novamente.');
      return;
    }
    try {
      showDraft(preparePhoto(video, video.videoWidth, video.videoHeight));
      setPhotoError('');
      stopCamera();
    } catch (error) {
      setPhotoError(photoErrorMessage(error));
    }
  }

  function previewResult(source: string, state: ReturnType<typeof previewImageState>, generation: number) {
    if (draftPhotoRef.current !== source || previewGenerationRef.current !== generation) return;
    if (state === 'ready') setPreviewReady(source);
    else if (state === 'error') {
      setPreviewReady('');
      setPhotoError(photoErrorMessage(undefined));
    }
  }

  function confirmPhoto() {
    const error = visitorNameError(name);
    setNameError(error);
    if (error) {
      nameRef.current?.focus();
      return;
    }
    if (!draftPhoto || previewReady !== draftPhoto || photoBusy || cameraState !== 'idle') return;
    stopCamera();
    setVisitor({ name: normalizeVisitorName(name), photo: draftPhoto });
    showDraft('');
    setChoice(null);
    setPhotoError('');
  }

  function sendMessage() {
    const text = message.trim();
    if (!visitor || !text) return;
    const id = ++messageIdRef.current;
    setMessages((current) => [...current, { id, text }]);
    setMessage('');
    inputRef.current?.focus();
  }

  return createPortal(
    <div className={`uca-chat-widget${profileShortcutVisible ? ' uca-chat-widget--profile-shortcut-visible' : ''}`}>
      {isOpen ? (
        <section id="uca-chat-panel" className="uca-chat" role="dialog" aria-labelledby="uca-chat-title" aria-describedby="uca-chat-description">
          <header className="uca-chat__header">
            <div className="uca-chat__brand-icon">
              <img src={logoUrl} alt="" />
            </div>
            <div className="uca-chat__heading">
              <h2 id="uca-chat-title">Assistente UCA</h2>
              <p id="uca-chat-description">Converse com nosso assistente e Tire suas dúvidas sobre a UCA Master.</p>
            </div>
            <div className="uca-chat__header-actions">
              <span className="uca-chat__status" title="Interface demonstrativa; atendimento indisponível"><span aria-hidden="true" />Online</span>
              <button type="button" className="uca-chat__header-button" disabled aria-label="Menu indisponível nesta versão" title="Indisponível nesta versão">
                <Icon><circle cx="12" cy="5" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="12" cy="19" r="1" /></Icon>
              </button>
              <button
                ref={closeButtonRef}
                type="button"
                className="uca-chat__header-button"
                onClick={() => { stopCamera(); setIsOpen(false); }}
                aria-label="Fechar Assistente UCA"
                title="Fechar"
              >
                <Icon><path d="M5 5l14 14M19 5 5 19" /></Icon>
              </button>
            </div>
          </header>

          <div className="uca-chat__body" ref={threadRef}>
            {!visitor ? (
              <section className="uca-chat__identification" aria-labelledby="uca-chat-identification-title">
                <h3 id="uca-chat-identification-title">Como podemos chamar você?</h3>
                <p>Identifique-se para entrar na conversa.</p>
                <label htmlFor="uca-chat-name">Nome completo</label>
                <input id="uca-chat-name" ref={nameRef} type="text" autoComplete="name" maxLength={100} value={name}
                  aria-invalid={Boolean(nameError)} aria-describedby={nameError ? 'uca-chat-name-error' : undefined}
                  placeholder="Seu nome e sobrenome" onChange={(event) => { setName(event.target.value); if (nameError) setNameError(''); }} />
                {nameError && <p id="uca-chat-name-error" className="uca-chat__error" role="alert">{nameError}</p>}
                <fieldset className="uca-chat__choices">
                  <legend>Escolha uma alternativa</legend>
                  <button ref={photoChoiceRef} type="button" className="uca-chat__choice" aria-pressed={choice === 'photo'}
                    onClick={selectPhoto}>
                    <span className="uca-chat__choice-icon"><Icon><path d="M4 7h4l2-3h4l2 3h4v13H4z" /><circle cx="12" cy="13" r="3" /></Icon></span>
                    <span><strong>Adicionar foto de perfil</strong><small>Use a câmera ou uma imagem do dispositivo.</small></span>
                    <span className="uca-chat__choice-mark" aria-hidden="true">{choice === 'photo' ? '✓' : ''}</span>
                  </button>
                  <button type="button" className="uca-chat__choice" disabled aria-describedby="uca-chat-contact-status">
                    <span className="uca-chat__choice-icon"><Icon><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" /></Icon></span>
                    <span><strong>Adicionar foto pelo contato</strong><small id="uca-chat-contact-status">Em preparação · e-mail ou WhatsApp.</small></span>
                    <span className="uca-chat__choice-mark" aria-hidden="true" />
                  </button>
                </fieldset>
                {choice === 'photo' && (
                  <div className="uca-chat__photo">
                    <div className="uca-chat__photo-actions">
                      <button type="button" onClick={() => { void openCamera(); }} disabled={photoBusy || cameraState !== 'idle'}>
                        <Icon><path d="M3 7h4l2-3h6l2 3h4v13H3z" /><circle cx="12" cy="13" r="3" /></Icon>Abrir câmera
                      </button>
                      <button type="button" onClick={() => fileRef.current?.click()} disabled={cameraState !== 'idle'}>
                        <Icon><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8" cy="9" r="1" /><path d="m3 17 5-5 4 4 3-3 6 6" /></Icon>Selecionar imagem
                      </button>
                    </div>
                    <input className="uca-chat__sr-only" tabIndex={-1} ref={fileRef} type="file" accept={photoAccept}
                      aria-label="Selecionar imagem do dispositivo" onChange={(event) => {
                        const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void selectFile(file);
                      }} />
                    <input className="uca-chat__sr-only" tabIndex={-1} ref={captureRef} type="file" accept={photoAccept} capture="user"
                      aria-label="Tirar fotografia com a câmera" onChange={(event) => {
                        const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void selectFile(file);
                      }} />
                    <p className="uca-chat__photo-hint">JPG, JPEG, PNG ou WEBP, até 20 MB. Imagens grandes são reduzidas automaticamente. A foto fica somente nesta sessão.</p>
                    {cameraState !== 'idle' && (
                      <div className="uca-chat__camera">
                        {cameraState === 'opening' && <p role="status">Aguardando acesso à câmera…</p>}
                        <video ref={videoRef} autoPlay muted playsInline aria-label="Prévia da câmera" hidden={cameraState !== 'active'} />
                        {cameraState === 'active' && <button type="button" onClick={capturePhoto}>Tirar foto</button>}
                        <button type="button" onClick={stopCamera}>Cancelar câmera</button>
                      </div>
                    )}
                    {photoBusy && <><p role="status">Preparando a fotografia…</p><button type="button" onClick={cancelPhoto}>Cancelar preparação</button></>}
                    {draftPhoto && (
                      <div className="uca-chat__preview">
                        <img key={`${previewGeneration}:${draftPhoto}`} ref={previewRef} src={draftPhoto} alt="Prévia da sua foto de perfil" hidden={Boolean(photoError)}
                          onLoad={(event) => previewResult(draftPhoto, previewImageState(event.currentTarget), previewGeneration)}
                          onError={() => previewResult(draftPhoto, 'error', previewGeneration)} />
                        <span role="status">{previewReady === draftPhoto ? 'Confira sua foto antes de confirmar.' : photoError ? 'Não foi possível exibir a prévia.' : 'Carregando a prévia da fotografia…'}</span>
                        {photoError && <button type="button" onClick={retryPreview}>Tentar novamente</button>}
                        <button type="button" onClick={cancelPhoto}>Cancelar foto</button>
                      </div>
                    )}
                    {photoError && <p ref={photoErrorRef} className="uca-chat__error" role="alert">{photoError}</p>}
                    <button type="button" className="uca-chat__confirm" disabled={!draftPhoto || previewReady !== draftPhoto || photoBusy || cameraState !== 'idle'} onClick={confirmPhoto}>Confirmar fotografia</button>
                    <button type="button" className="uca-chat__switch" onClick={resetChoice}>Trocar alternativa</button>
                  </div>
                )}
              </section>
            ) : (
              <>
                <div className="uca-chat__message">
                  <Avatar assistant name="Assistente UCA" />
                  <div><span className="uca-chat__message-name">Assistente UCA</span><p className="uca-chat__welcome"><span>Olá! 👋</span><span>Sou o Assistente UCA. Como posso ajudar você hoje?</span></p></div>
                </div>
                <div className="uca-chat__actions">
                  {actions.map((action, index) => (
                    <button key={action.label} type="button" disabled aria-describedby="uca-chat-notice" className={`uca-chat__action${index === 0 ? ' uca-chat__action--primary' : ''}`}>
                      <Icon>{action.icon}</Icon>
                      <span>{action.label}</span>
                    </button>
                  ))}
                </div>
                <div className="uca-chat__messages" aria-live="polite" aria-relevant="additions">
                  {messages.map((entry) => (
                    <div key={entry.id} className="uca-chat__message uca-chat__message--visitor">
                      <Avatar name={visitor.name} photo={visitor.photo} />
                      <div><span className="uca-chat__message-name">{visitor.name}</span><p className="uca-chat__visitor-message">{entry.text}</p></div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          <p id="uca-chat-notice" className={visitor ? 'uca-chat__notice' : 'uca-chat__sr-only'}>{visitor ? 'Demonstração: suas mensagens ficam apenas nesta sessão; o atendimento ainda não está disponível.' : 'Conclua a identificação para iniciar.'}</p>
          <form className="uca-chat__composer" onSubmit={(event) => { event.preventDefault(); sendMessage(); }}>
            <label className="uca-chat__sr-only" htmlFor="uca-chat-message">Sua pergunta</label>
            <textarea
              id="uca-chat-message"
              ref={inputRef}
              rows={1}
              value={message}
              disabled={!visitor}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Digite sua pergunta..."
              aria-describedby="uca-chat-notice"
            />
            <button type="submit" className="uca-chat__send" disabled={!visitor || message.trim().length === 0} aria-label="Enviar mensagem" aria-describedby="uca-chat-notice">
              <Icon><path d="m21 3-7.5 18-3.2-7.3L3 10.5 21 3ZM10.3 13.7 21 3" /></Icon>
            </button>
          </form>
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
