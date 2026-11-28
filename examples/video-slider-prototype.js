const slider = document.querySelector('[data-slider]');
if (!slider) throw new Error('O protótipo do slider editorial não encontrou seu elemento raiz.');
const editorialVideos = window.UcaEditorialVideoData;

const required = (selector) => {
  const element = slider.querySelector(selector);
  if (!element) throw new Error(`O protótipo do slider editorial não encontrou ${selector}.`);
  return element;
};

const content = required('[data-content]');
const story = required('[data-story]');
const stage = required('[data-stage]');
const video = required('[data-video]');
const source = video.querySelector('source');
const mediaStatus = required('[data-media-status]');
const announcement = required('[data-announcement]');
const emptyState = required('[data-empty-state]');
const title = required('[data-title]');
const description = required('[data-description]');
const category = required('[data-category]');
const details = required('[data-details]');
const current = required('[data-current]');
const total = required('[data-total]');
const previousPoster = required('[data-previous-poster]');
const nextPoster = required('[data-next-poster]');
const indicators = required('[data-indicators]');
const previousButton = required('[data-previous]');
const nextButton = required('[data-next]');
const autoplayButton = required('[data-autoplay]');
const autoplayLabel = required('[data-autoplay-label]');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const slideInterval = 7500;

if (!source) throw new Error('O player principal do protótipo não contém uma fonte de vídeo.');

if (editorialVideos.length === 0) {
  content.hidden = true;
  emptyState.hidden = false;
  slider.dataset.empty = 'true';
} else {
  let activeIndex = 0;
  let timerId = 0;
  let storyTimerId = 0;
  let autoPlaying = !reducedMotion.matches;
  let pointerFrame = 0;
  let pointerPosition = { x: 0, y: 0 };
  let touchStart = null;

  const formatDuration = (seconds) => {
    const minutes = Math.floor(seconds / 60);
    const remainder = seconds % 60;
    return `${minutes}:${String(remainder).padStart(2, '0')}`;
  };

  const setMediaStatus = (message) => {
    mediaStatus.textContent = message;
    mediaStatus.hidden = !message;
  };

  const updateLayers = () => {
    const previousIndex = (activeIndex - 1 + editorialVideos.length) % editorialVideos.length;
    const nextIndex = (activeIndex + 1) % editorialVideos.length;
    previousPoster.src = editorialVideos[previousIndex].poster;
    nextPoster.src = editorialVideos[nextIndex].poster;
  };

  const updateAutoplayControl = () => {
    autoplayButton.setAttribute('aria-pressed', String(autoPlaying));
    autoplayButton.setAttribute(
      'aria-label',
      autoPlaying ? 'Pausar avanço automático' : 'Retomar avanço automático'
    );
    autoplayLabel.textContent = autoPlaying ? 'Pausar sequência' : 'Retomar sequência';
  };

  const scheduleAutoplay = () => {
    window.clearInterval(timerId);
    timerId = 0;
    if (!autoPlaying || editorialVideos.length < 2 || document.hidden) return;
    timerId = window.setInterval(() => showSlide(activeIndex + 1, false), slideInterval);
  };

  const updateSlide = (nextIndex, announceChange) => {
    activeIndex = (nextIndex + editorialVideos.length) % editorialVideos.length;
    const selected = editorialVideos[activeIndex];

    video.pause();
    video.poster = selected.poster;
    source.src = selected.src;
    video.load();

    title.textContent = selected.title;
    description.textContent = selected.description;
    category.textContent = selected.category;
    details.textContent = `MP4 · ${formatDuration(selected.duration)}`;
    current.textContent = String(activeIndex + 1).padStart(2, '0');
    slider.dataset.tone = selected.tone;
    updateLayers();

    indicators.querySelectorAll('button').forEach((button, index) => {
      button.setAttribute('aria-pressed', String(index === activeIndex));
    });

    if (announceChange) {
      announcement.textContent = `Conteúdo ${activeIndex + 1} de ${editorialVideos.length}: ${selected.title}`;
    }

    story.classList.add('is-changing');
    window.clearTimeout(storyTimerId);
    storyTimerId = window.setTimeout(() => story.classList.remove('is-changing'), 240);
    setMediaStatus('Carregando vídeo…');
  };

  const showSlide = (nextIndex, announceChange = true) => {
    updateSlide(nextIndex, announceChange);
    scheduleAutoplay();
  };

  const setAutoplay = (enabled) => {
    autoPlaying = enabled;
    updateAutoplayControl();
    scheduleAutoplay();
  };

  total.textContent = String(editorialVideos.length).padStart(2, '0');
  indicators.replaceChildren(...editorialVideos.map((item, index) => {
    const button = document.createElement('button');
    button.className = 'editorial-slider__indicator';
    button.type = 'button';
    button.setAttribute('aria-label', `Mostrar vídeo ${index + 1}: ${item.title}`);
    button.setAttribute('aria-pressed', String(index === activeIndex));
    button.addEventListener('click', () => showSlide(index));
    return button;
  }));

  previousButton.addEventListener('click', () => showSlide(activeIndex - 1));
  nextButton.addEventListener('click', () => showSlide(activeIndex + 1));
  autoplayButton.addEventListener('click', () => setAutoplay(!autoPlaying));

  video.addEventListener('loadeddata', () => setMediaStatus(''));
  video.addEventListener('playing', () => setAutoplay(false));
  video.addEventListener('error', () => {
    setMediaStatus('Não foi possível carregar este vídeo. Tente outro conteúdo ou recarregue a página.');
  });

  stage.addEventListener('pointermove', (event) => {
    if (reducedMotion.matches || event.pointerType !== 'mouse') return;
    const bounds = stage.getBoundingClientRect();
    pointerPosition = {
      x: (event.clientX - bounds.left) / bounds.width - 0.5,
      y: (event.clientY - bounds.top) / bounds.height - 0.5
    };
    if (pointerFrame) return;
    pointerFrame = window.requestAnimationFrame(() => {
      stage.querySelectorAll('[data-layer]').forEach((layer) => {
        const depth = Number(layer.dataset.depth) || 0;
        layer.style.setProperty('--pointer-x', `${pointerPosition.x * depth * 14}px`);
        layer.style.setProperty('--pointer-y', `${pointerPosition.y * depth * 14}px`);
      });
      video.style.setProperty('--pointer-x', `${pointerPosition.x * 5}px`);
      video.style.setProperty('--pointer-y', `${pointerPosition.y * 5}px`);
      pointerFrame = 0;
    });
  });

  stage.addEventListener('pointerleave', () => {
    if (pointerFrame) window.cancelAnimationFrame(pointerFrame);
    pointerFrame = 0;
    stage.querySelectorAll('[data-layer]').forEach((layer) => {
      layer.style.setProperty('--pointer-x', '0px');
      layer.style.setProperty('--pointer-y', '0px');
    });
    video.style.setProperty('--pointer-x', '0px');
    video.style.setProperty('--pointer-y', '0px');
  });

  stage.addEventListener('touchstart', (event) => {
    const touch = event.changedTouches[0];
    if (!touch) return;
    const videoBounds = video.getBoundingClientRect();
    if (event.target === video && touch.clientY > videoBounds.bottom - 34) return;
    touchStart = { x: touch.clientX, y: touch.clientY };
  }, { passive: true });

  stage.addEventListener('touchmove', (event) => {
    if (!touchStart) return;
    const touch = event.changedTouches[0];
    if (!touch) return;
    const deltaX = touch.clientX - touchStart.x;
    const deltaY = touch.clientY - touchStart.y;
    if (Math.abs(deltaX) > 12 && Math.abs(deltaX) > Math.abs(deltaY)) {
      event.preventDefault();
    }
  }, { passive: false });

  stage.addEventListener('touchend', (event) => {
    if (!touchStart) return;
    const touch = event.changedTouches[0];
    const start = touchStart;
    touchStart = null;
    if (!touch) return;
    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;
    if (Math.abs(deltaX) > 52 && Math.abs(deltaX) > Math.abs(deltaY)) {
      showSlide(activeIndex + (deltaX < 0 ? 1 : -1));
    }
  }, { passive: true });

  stage.addEventListener('touchcancel', () => { touchStart = null; }, { passive: true });

  slider.addEventListener('focusin', (event) => {
    if (autoPlaying && !autoplayButton.contains(event.target)) setAutoplay(false);
  });

  document.addEventListener('visibilitychange', scheduleAutoplay);
  reducedMotion.addEventListener('change', (event) => {
    if (event.matches) setAutoplay(false);
  });

  updateSlide(activeIndex, false);
  updateAutoplayControl();
  scheduleAutoplay();
}
