import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cameraErrorMessage, photoAccept, photoErrorMessage, preparePhoto, previewImageState, readPhoto, visitorInitials, visitorNameError, normalizeVisitorName } from './assistente-profile';

const logoUrl = new URL('../../imagens/UCA (2).png', import.meta.url).href;

const topics = [
  'Resultados de competições',
  'Calendário de eventos',
  'Atletas e associações',
  'Informações da UCA',
  'Outras dúvidas sobre o atletismo master'
];

const chatNotice = 'As perguntas são enviadas ao serviço de IA para atendimento. Não informe dados pessoais ou sensíveis.';
const unavailableNotice = 'Atendimento indisponível neste site. Não é possível enviar perguntas no momento.';
const chatErrorNotice = 'Não foi possível responder agora. Verifique sua conexão e tente novamente.';

type ChatEntry = { id: number; role: 'user' | 'assistant'; text: string };

function rankingChatLink(value: string) {
  try {
    const url = new URL(value);
    if (url.origin !== 'https://atletismomasters.com.br' || url.username || url.password || url.hash) return null;
    if (url.pathname === '/ranking-brasil/' && url.search) return { url, label: 'Consultar Ranking Brasil' };
    if (url.pathname === '/ranking-brasil/resultados-historicos/' && ['competicao', 'ano', 'categoria', 'prova'].every((key) => url.searchParams.getAll(key).length <= 1)
      && [...url.searchParams.keys()].every((key) => ['competicao', 'ano', 'categoria', 'prova'].includes(key))) return { url, label: 'Consultar Resultados Históricos' };
    if (url.pathname === '/ranking-brasil/historico-do-atleta/' && url.searchParams.get('atleta')?.trim()
      && ['0', '1'].includes(url.searchParams.get('melhor-marca') || '') && url.searchParams.getAll('atleta').length === 1
      && url.searchParams.getAll('melhor-marca').length === 1 && [...url.searchParams.keys()].every((key) => ['atleta', 'melhor-marca'].includes(key))) return { url, label: 'Consultar Histórico do Atleta' };
  } catch { return null; }
  return null;
}

function assistantMessage(text: string) {
  const lines = text.split('\n');
  const results = lines.some((line) => /^Melhores resultados — .+/.test(line));
  const titleEvent = lines.find((line) => /^Melhores resultados — .+/.test(line))?.split(' — ')[2];
  const output: ReactNode[] = [];
  let summaryContent = false;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (results && line.startsWith('- ')) {
      const items = [];
      while (index < lines.length && lines[index].startsWith('- ')) {
        items.push(<li key={index}>{lines[index].slice(2)}</li>);
        index++;
      }
      index--;
      output.push(<ul className="uca-chat__result-details" key={index}>{'\n'}{items}</ul>);
      continue;
    }
    const title = /^Melhores resultados — .+/.test(line);
    const summary = line === 'Resumo dos desempenhos';
    const section = /^(Melhor marca (?:histórica(?: e na categoria [MWX](?:\d{2,3}|XX))?|na categoria [MWX](?:\d{2,3}|XX))) — (.+?): (.+)$/.exec(line);
    if (title || summary || section) {
      if (summary) summaryContent = true;
      const Heading = title ? 'h4' : 'h5';
      output.push(<Heading className={title ? 'uca-chat__result-title' : summary ? 'uca-chat__result-summary' : 'uca-chat__result-section'} key={index}>
        {section ? <>{section[1]}{titleEvent === section[2] ? '' : ` — ${section[2]}`}: <strong className="uca-chat__result-mark">{section[3]}</strong></> : line}
      </Heading>);
      continue;
    }
    if (results && /^Categoria: [MWX](?:\d{2,3}|XX)$/.test(line)) {
      output.push(<span key={index}>{index ? '\n' : ''}<strong className="uca-chat__result-category">{line}</strong></span>);
      continue;
    }
    const source = /^Fonte: (https:\/\/atletismomasters\.com\.br\/wp-json\/atletismo-rankings\/v1\/)(.*)$/.exec(line);
    if (source) {
      summaryContent = false;
      output.push(<span key={index}>{index ? '\n' : ''}Fonte: <a className="uca-chat__ranking-link uca-chat__source-link" href={source[1]} target="_blank" rel="noopener noreferrer">API oficial de Atletismo Masters</a>{source[2]}</span>);
      continue;
    }
    if (results && summaryContent && line) {
      const parts = line.split(/(\d+[.,]\d+\s*m\b)/);
      output.push(<span key={index}>{index ? '\n' : ''}{parts.map((part, partIndex) => /^\d+[.,]\d+\s*m$/.test(part) ? <strong key={partIndex}>{part}</strong> : part)}</span>);
      continue;
    }
    const match = /^(?:Consultar Ranking Brasil|Consultar Resultados Históricos|Consultar Histórico do Atleta): (https:\/\/atletismomasters\.com\.br\/ranking-brasil\/[^\s]*)$/.exec(line);
    const link = match ? rankingChatLink(match[1]) : null;
    output.push(<span key={index}>{index ? '\n' : ''}{link ? <a className="uca-chat__ranking-link" href={link.url.href} target="_blank" rel="noopener noreferrer">{link.label}</a> : line}</span>);
  }
  return output;
}

function chatEndpoint() {
  const dedicated = document.querySelector<HTMLMetaElement>('meta[name="uca-assistente-api-base"]')?.content.trim();
  if (dedicated === '') return null;
  const snapshot = Boolean(document.querySelector('meta[name="uca-public-data"]'));
  const base = dedicated || (!snapshot ? document.querySelector<HTMLMetaElement>('meta[name="uca-api-base"]')?.content.trim() : '');
  if (!base && snapshot) return new URL('/api/assistente/chat', document.baseURI).href;
  if (!base) return null;
  let url: URL;
  try { url = new URL(base, document.baseURI); } catch { return null; }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) return null;
  return new URL('/api/assistente/chat', url.origin).href;
}

async function sendChat(endpoint: string, message: string, history: { role: 'user' | 'assistant'; content: string }[], signal: AbortSignal) {
  const response = await fetch(endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ message, history }), signal
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(typeof error?.message === 'string' ? error.message : chatErrorNotice);
  }
  const result = await response.json();
  if (typeof result?.message !== 'string' || !result.message.trim()) throw new Error(chatErrorNotice);
  return result.message;
}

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
  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const [pending, setPending] = useState(false);
  const [chatError, setChatError] = useState('');
  const [failedQuestion, setFailedQuestion] = useState('');
  const historyRef = useRef<{ role: 'user' | 'assistant'; content: string }[]>([]);
  const chatRequestRef = useRef<AbortController | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [profileShortcutVisible, setProfileShortcutVisible] = useState(false);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  const [choice, setChoice] = useState<'photo' | 'skip' | null>(null);
  const [draftPhoto, setDraftPhoto] = useState('');
  const [confirmedPhoto, setConfirmedPhoto] = useState('');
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
  const previewGroupRef = useRef<HTMLDivElement>(null);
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
  }, [messages, isOpen, pending, chatError]);

  useLayoutEffect(() => {
    if (draftPhoto && previewRef.current) {
      previewResult(draftPhoto, previewImageState(previewRef.current), previewGeneration);
    }
  }, [draftPhoto, previewGeneration]);

  useLayoutEffect(() => {
    const thread = threadRef.current;
    const preview = previewGroupRef.current;
    if (!thread || !preview) return;
    const reveal = () => { if (!photoError) revealPhotoElement(preview); };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(thread);
    observer.observe(preview);
    return () => observer.disconnect();
  }, [draftPhoto, isOpen, photoError]);

  useLayoutEffect(() => {
    if (photoError && photoErrorRef.current) revealPhotoElement(photoErrorRef.current);
  }, [photoError]);

  function revealPhotoElement(element: HTMLElement) {
    const thread = threadRef.current;
    if (!thread) return;
    const bounds = element.getBoundingClientRect();
    const visible = thread.getBoundingClientRect();
    const margin = Number.parseFloat(getComputedStyle(thread).getPropertyValue('--uca-chat-scroll-margin')) || 8;
    const top = visible.top + margin;
    const bottom = visible.bottom - margin;
    if (bounds.height > bottom - top || bounds.top < top) {
      thread.scrollTop += bounds.top - top;
    } else if (bounds.bottom > bottom) {
      thread.scrollTop += bounds.bottom - bottom;
    }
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
    chatRequestRef.current?.abort();
    chatRequestRef.current = null;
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

  function skipPhoto() {
    stopCamera();
    cancelPhoto();
    setConfirmedPhoto('');
    setChoice('skip');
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
    setConfirmedPhoto('');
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
    setConfirmedPhoto('');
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
    setConfirmedPhoto('');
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
    if (!draftPhoto || previewReady !== draftPhoto || photoBusy || cameraState !== 'idle') return;
    setConfirmedPhoto(draftPhoto);
    setPhotoError('');
  }

  function startConversation() {
    const error = visitorNameError(name);
    setNameError(error);
    if (error) {
      nameRef.current?.focus();
      return;
    }
    stopCamera();
    photoRequestRef.current += 1;
    const photo = choice !== 'skip' ? confirmedPhoto || (draftPhoto && previewReady === draftPhoto ? draftPhoto : '') : '';
    setVisitor({ name: normalizeVisitorName(name), photo });
    cancelPhoto();
    setChoice(null);
    setPhotoError('');
  }

  async function sendMessage(retry = false) {
    const text = retry ? failedQuestion : message.trim();
    if (!visitor || !text || chatRequestRef.current || text.length > 1500) return;
    const endpoint = chatEndpoint();
    if (!endpoint) { setChatError(unavailableNotice); return; }
    if (!retry) {
      const id = ++messageIdRef.current;
      setMessages((current) => [...current, { id, role: 'user', text }]);
      setMessage('');
    }
    setChatError('');
    setFailedQuestion('');
    setPending(true);
    const request = new AbortController();
    chatRequestRef.current = request;
    const timer = window.setTimeout(() => request.abort(), 25_000);
    inputRef.current?.focus();
    try {
      const reply = await sendChat(endpoint, text, historyRef.current, request.signal);
      const id = ++messageIdRef.current;
      setMessages((current) => [...current, { id, role: 'assistant', text: reply }]);
      const history: { role: 'user' | 'assistant'; content: string }[] = [
        ...historyRef.current, { role: 'user', content: text }, { role: 'assistant', content: reply }
      ];
      historyRef.current = history.slice(-8);
      while (historyRef.current.length && historyRef.current.reduce((length, item) => length + item.content.length, 0) > 11000) historyRef.current.splice(0, 2);
    } catch (error) {
      if (chatRequestRef.current !== request) return;
      setChatError(error instanceof TypeError || (error instanceof DOMException && error.name === 'AbortError')
        ? chatErrorNotice : error instanceof Error ? error.message : chatErrorNotice);
      setFailedQuestion(text);
    } finally {
      window.clearTimeout(timer);
      if (chatRequestRef.current === request) {
        chatRequestRef.current = null;
        setPending(false);
      }
    }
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
              <span className="uca-chat__status"><span aria-hidden="true" />Assistente virtual</span>
              <p id="uca-chat-description" className="uca-chat__sr-only">Assistente virtual da UCA.</p>
            </div>
            <div className="uca-chat__header-actions">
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
                <div className="uca-chat__intro">
                  <span className="uca-chat__intro-icon"><Icon><path d="M4 4h16v12H9l-5 4V4Z" fill="currentColor" stroke="none" /><path d="M8 9h8M8 13h6" stroke="#fff" /></Icon></span>
                  <div>
                    <h3 id="uca-chat-identification-title">Olá! Seja bem-vindo!</h3>
                    <p>Como podemos chamar você?</p>
                  </div>
                </div>
                <div className="uca-chat__name-field">
                  <label htmlFor="uca-chat-name">Seu nome completo</label>
                  <div className="uca-chat__name-input">
                    <Icon><circle cx="12" cy="8" r="3" /><path d="M5 21v-2a7 7 0 0 1 14 0v2" /></Icon>
                    <input id="uca-chat-name" ref={nameRef} type="text" autoComplete="name" maxLength={100} value={name}
                      aria-invalid={Boolean(nameError)} aria-describedby={nameError ? 'uca-chat-name-error' : undefined}
                      placeholder="Digite seu nome e sobrenome" onChange={(event) => { setName(event.target.value); if (nameError) setNameError(''); }} />
                  </div>
                  {nameError && <p id="uca-chat-name-error" className="uca-chat__error" role="alert">{nameError}</p>}
                </div>
                <fieldset className="uca-chat__choices">
                  <legend>Foto de perfil <span>(opcional)</span></legend>
                  <div className="uca-chat__choices-grid">
                    <button ref={photoChoiceRef} type="button" className="uca-chat__choice uca-chat__choice--photo" aria-pressed={choice === 'photo'}
                      onClick={selectPhoto}>
                      <Icon><path d="M4 7h4l2-3h4l2 3h4v13H4z" /><circle cx="12" cy="13" r="3" /></Icon>
                      <strong>Adicionar foto</strong>
                    </button>
                    <button type="button" className="uca-chat__choice uca-chat__choice--skip" aria-pressed={choice === 'skip'} onClick={skipPhoto}>
                      <Icon><circle cx="12" cy="8" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2" /></Icon>
                      <strong>Continuar sem foto</strong>
                    </button>
                  </div>
                </fieldset>
                {choice !== 'photo' && <p className="uca-chat__photo-hint">Você pode enviar uma fotografia do seu dispositivo.</p>}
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
                      <div ref={previewGroupRef} className="uca-chat__preview">
                        <img key={`${previewGeneration}:${draftPhoto}`} ref={previewRef} src={draftPhoto} alt="Prévia da sua foto de perfil" hidden={Boolean(photoError)}
                          onLoad={(event) => previewResult(draftPhoto, previewImageState(event.currentTarget), previewGeneration)}
                          onError={() => previewResult(draftPhoto, 'error', previewGeneration)} />
                        <span role="status">{photoError ? 'Não foi possível exibir a prévia.' : confirmedPhoto === draftPhoto ? 'Fotografia confirmada. Clique em Começar conversa.' : previewReady === draftPhoto ? 'Confira sua foto antes de confirmar.' : 'Carregando a prévia da fotografia…'}</span>
                        {photoError && <button type="button" onClick={retryPreview}>Tentar novamente</button>}
                        <div className="uca-chat__preview-actions">
                          <button type="button" onClick={cancelPhoto}>Cancelar foto</button>
                          <button type="button" className="uca-chat__confirm" disabled={!draftPhoto || previewReady !== draftPhoto || photoBusy || cameraState !== 'idle' || confirmedPhoto === draftPhoto} onClick={confirmPhoto}>Confirmar fotografia</button>
                        </div>
                      </div>
                    )}
                    {photoError && <p ref={photoErrorRef} className="uca-chat__error" role="alert">{photoError}</p>}
                    {!draftPhoto && <button type="button" className="uca-chat__confirm" disabled>Confirmar fotografia</button>}
                    <button type="button" className="uca-chat__switch" onClick={resetChoice}>Trocar alternativa</button>
                  </div>
                )}
              </section>
            ) : (
              <>
                <div className="uca-chat__message uca-chat__message--welcome">
                  <Avatar assistant name="Assistente UCA" />
                  <div>
                    <div className="uca-chat__welcome">
                      <h3>Olá, {visitor.name.split(' ')[0]}!</h3>
                      <p>Sou o Assistente UCA. Como posso ajudar você hoje?</p>
                    </div>
                    <span className="uca-chat__message-name">Assistente UCA</span>
                  </div>
                </div>
                <div className="uca-chat__topics">
                  <h3>Posso ajudar com:</h3>
                  <ul>
                    {topics.map((topic) => (
                      <li key={topic}><Icon><path d="m4 12 5 5L20 6" /></Icon><span>{topic}</span></li>
                    ))}
                  </ul>
                </div>
                <div className="uca-chat__messages" aria-live="polite" aria-relevant="additions">
                  {messages.map((entry) => (
                    <div key={entry.id} className={`uca-chat__message${entry.role === 'user' ? ' uca-chat__message--visitor' : ''}`}>
                      <Avatar assistant={entry.role === 'assistant'} name={entry.role === 'assistant' ? 'Assistente UCA' : visitor.name} photo={entry.role === 'user' ? visitor.photo : undefined} />
                      <div><span className="uca-chat__message-name">{entry.role === 'assistant' ? 'Assistente UCA' : visitor.name}</span>{entry.role === 'assistant' ? <div className="uca-chat__assistant-message">{assistantMessage(entry.text)}</div> : <p className="uca-chat__visitor-message">{entry.text}</p>}</div>
                    </div>
                  ))}
                  {pending && <div className="uca-chat__message" role="status"><Avatar assistant name="Assistente UCA" /><div><span className="uca-chat__message-name">Assistente UCA</span><p className="uca-chat__assistant-message">Preparando a resposta…</p></div></div>}
                  {chatError && <div className="uca-chat__chat-error"><p role="alert">{chatError}</p>{failedQuestion && <button type="button" onClick={() => { void sendMessage(true); }}>Tentar novamente</button>}</div>}
                </div>
              </>
            )}
          </div>

          {!visitor ? (
            <div className="uca-chat__identification-footer">
              <button type="button" className="uca-chat__start" onClick={startConversation}>
                <Icon><path d="M3 3 21 12 3 21V3Z" fill="currentColor" stroke="none" /></Icon>
                Começar conversa
              </button>
              <p className="uca-chat__notice">{chatEndpoint() ? 'Atendimento por inteligência artificial. Não informe dados pessoais.' : unavailableNotice}</p>
            </div>
          ) : (
            <>
              <p id="uca-chat-notice" className="uca-chat__notice">{chatEndpoint() ? chatNotice : unavailableNotice}</p>
              <form className="uca-chat__composer" onSubmit={(event) => { event.preventDefault(); void sendMessage(); }}>
                <label className="uca-chat__sr-only" htmlFor="uca-chat-message">Sua pergunta</label>
                <span className="uca-chat__composer-mark" aria-hidden="true"><Icon><circle cx="12" cy="12" r="9" /><path d="M8 14c1 3 7 3 8 0M8 9h.01M16 9h.01" /></Icon></span>
                <textarea
                  id="uca-chat-message"
                  ref={inputRef}
                  rows={1}
                  maxLength={1500}
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
                    event.preventDefault();
                    void sendMessage();
                  }}
                  placeholder="Digite sua pergunta..."
                  aria-describedby="uca-chat-notice"
                />
                <button type="submit" className="uca-chat__send" disabled={message.trim().length === 0 || pending || !chatEndpoint()} aria-label="Enviar mensagem" aria-describedby="uca-chat-notice">
                  <Icon><path d="m21 3-7.5 18-3.2-7.3L3 10.5 21 3ZM10.3 13.7 21 3" /></Icon>
                </button>
              </form>
            </>
          )}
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
