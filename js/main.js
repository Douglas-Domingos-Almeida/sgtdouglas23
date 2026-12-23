const mainScriptUrl = document.currentScript.src;
const mobileVideoUrl = new URL('../Videos/Video UCA.mp4', mainScriptUrl).href;
const apiBaseUrl = document.querySelector('meta[name="uca-api-base"]')?.content || 'http://127.0.0.1:3000';
const athleteRankingApi = 'https://atletismomasters.com.br/wp-json/atletismo-rankings/v1/';
const testimonialsApi = new URL('/depoimentos', apiBaseUrl).href;
const testimonialsById = new Map();
const testimonialImagesById = new Map();
const testimonialCommentsById = new Map();
let activeTestimonialDetailId = '';
const referenceComments = Object.freeze([
  {
    name: 'Carlos Silva',
    date: '27/10/2026',
    message: 'Parabéns pelo depoimento! É muito bom ver o quanto a UCA valoriza seus atletas.'
  },
  {
    name: 'Mariana Costa',
    date: '22/10/2026',
    message: 'Uma história inspiradora! Que venham muitos outros desafios e conquistas.'
  },
  {
    name: 'Roberto Alves',
    date: '24/10/2026',
    message: 'Orgulho em fazer parte dessa equipe! Parabéns pela sua trajetória.'
  }
]);
const athleteFilterFields = [
  { id: 'athlete-year', key: 'year', apiKey: 'ano' },
  { id: 'athlete-discipline', key: 'event', apiKey: 'prova' },
  { id: 'athlete-gender', key: 'gender', apiKey: 'genero' },
  { id: 'athlete-category', key: 'category', apiKey: 'categoria' }
];

function initTestimonialActions() {
  const section = document.getElementById('depoimentos');
  if (!section) return;

  const grid = section.querySelector('.testimonials-grid');
  const carousel = section.querySelector('[data-testimonial-carousel]');
  const stage = section.querySelector('[data-testimonial-stage]');
  const backgroundLayers = Array.from(stage?.querySelectorAll('[data-testimonial-background]') || []);
  const featuredCopy = stage?.querySelector('[data-testimonial-copy]');
  const featuredTitle = stage?.querySelector('[data-testimonial-featured-title]');
  const featuredQuote = stage?.querySelector('[data-testimonial-featured-quote]');
  const featuredAuthor = stage?.querySelector('[data-testimonial-featured-author]');
  const featuredDate = stage?.querySelector('[data-testimonial-featured-date]');
  const featuredLink = stage?.querySelector('[data-testimonial-featured-link]');
  const carouselStatus = stage?.querySelector('[data-testimonial-carousel-status]');
  const carouselControls = stage?.querySelector('[data-testimonial-controls]');
  const previousButton = stage?.querySelector('[data-testimonial-previous]');
  const nextButton = stage?.querySelector('[data-testimonial-next]');
  const toggleButton = stage?.querySelector('[data-testimonial-toggle]');
  const positionLabel = stage?.querySelector('[data-testimonial-position]');
  const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const dialog = section.querySelector('.testimonial-editor');
  const form = dialog.querySelector('form');
  const title = dialog.querySelector('h2');
  const field = dialog.querySelector('.testimonial-editor__field');
  const sourceInput = form.elements.namedItem('source');
  const subjectInput = form.elements.namedItem('subject');
  const input = dialog.querySelector('textarea');
  const confirmation = dialog.querySelector('.testimonial-editor__confirmation');
  const submit = dialog.querySelector('[type="submit"]');
  const status = section.querySelector('.testimonials-section__status');
  const searchForm = section.querySelector('#testimonials-search');
  const searchInput = searchForm?.elements.namedItem('q');
  const searchClear = searchForm?.querySelector('.testimonials-search__clear');
  const searchStatus = section.querySelector('.testimonials-section__search-status');
  const emptyCardTemplate = grid.querySelector('.testimonial-card').cloneNode(true);
  let activeCard = null;
  let activeAction = '';
  let apiReady = false;
  let fallbackCard = null;
  let fallbackVisible = false;
  let featuredCard = null;
  let activeBackgroundIndex = Math.max(0, backgroundLayers.findIndex((layer) => layer.classList.contains('is-active')));
  let carouselRequest = 0;
  let carouselAnimations = [];
  let movingElement = null;
  let movingCard = null;
  let autoplayTimer = 0;
  let manuallyPaused = false;
  let pointerInsideCarousel = false;
  let focusInsideCarousel = false;
  let carouselInView = typeof IntersectionObserver !== 'function';

  function getVisibleTestimonials() {
    return [...grid.querySelectorAll('.testimonial-card')].filter((card) =>
      !card.hidden && (Boolean(card.dataset.testimonialId) || (fallbackVisible && card === fallbackCard))
    );
  }

  function clearCarouselMotion() {
    carouselAnimations.forEach((animation) => animation.cancel());
    carouselAnimations = [];
    movingElement?.remove();
    movingElement = null;
    movingCard?.classList.remove('is-in-motion');
    movingCard = null;
    stage?.classList.remove('is-changing', 'is-resetting');
  }

  function ensureCarouselImage(image) {
    if (!image) return Promise.reject(new Error('A imagem do depoimento não foi encontrada.'));

    const loaded = image.complete
      ? Promise.resolve()
      : new Promise((resolve, reject) => {
        const onLoad = () => {
          image.removeEventListener('error', onError);
          resolve();
        };
        const onError = () => {
          image.removeEventListener('load', onLoad);
          reject(new Error('Falha ao carregar a imagem do depoimento.'));
        };
        image.addEventListener('load', onLoad, { once: true });
        image.addEventListener('error', onError, { once: true });
      });

    return loaded.then(() => {
      if (image.naturalWidth === 0) {
        throw new Error('Falha ao carregar a imagem do depoimento.');
      }
      return typeof image.decode === 'function' ? image.decode() : undefined;
    });
  }

  function renderFeaturedTestimonial(card, cards) {
    if (!card || !featuredCopy) return;

    const subject = card.querySelector('.testimonial-card__name span')?.textContent.trim() || 'Depoimento de atleta';
    const viewLink = card.querySelector('.testimonial-card__view');
    featuredTitle.textContent = subject;
    featuredQuote.textContent = card.querySelector('.testimonial-card__quote p')?.textContent.trim() || '';
    featuredAuthor.textContent = card.querySelector('.testimonial-card__author')?.textContent.trim() || '';
    featuredDate.textContent = card.querySelector('.testimonial-card__date')?.textContent.trim() || '';
    featuredLink.href = viewLink?.href || '#depoimentos';
    featuredLink.hidden = !card.dataset.testimonialId || !viewLink || viewLink.hidden;
    featuredCopy.hidden = false;
    carouselStatus.hidden = true;

    const currentIndex = cards.indexOf(card);
    positionLabel.textContent = `${currentIndex + 1} de ${cards.length}`;
    cards.forEach((item) => {
      const selected = item === card;
      const selectButton = item.querySelector('[data-testimonial-select]');
      item.classList.toggle('is-current', selected);
      if (selectButton) {
        selectButton.setAttribute('aria-pressed', String(selected));
        selectButton.textContent = selected ? 'Em destaque' : 'Destacar';
        selectButton.setAttribute(
          'aria-label',
          `${selected ? 'Depoimento em destaque' : 'Destacar depoimento'}: ${item.querySelector('.testimonial-card__name span')?.textContent.trim() || 'Atleta UCA Master'}`
        );
      }
    });

    const hasMultiple = cards.length > 1;
    carouselControls.hidden = !hasMultiple;
    previousButton.disabled = !hasMultiple;
    nextButton.disabled = !hasMultiple;
    toggleButton.hidden = !hasMultiple || motionPreference.matches;
    toggleButton.textContent = manuallyPaused ? 'Retomar rotação' : 'Pausar rotação';
    toggleButton.setAttribute('aria-pressed', String(manuallyPaused));
  }

  function scheduleTestimonialRotation() {
    window.clearTimeout(autoplayTimer);
    autoplayTimer = 0;
    const cards = getVisibleTestimonials();
    if (
      cards.length < 2
      || !featuredCard
      || manuallyPaused
      || pointerInsideCarousel
      || focusInsideCarousel
      || document.hidden
      || !carouselInView
      || motionPreference.matches
    ) return;

    autoplayTimer = window.setTimeout(() => {
      const visibleCards = getVisibleTestimonials();
      if (visibleCards.length < 2) return;
      const currentIndex = visibleCards.indexOf(featuredCard);
      const nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % visibleCards.length;
      selectTestimonialCard(visibleCards[nextIndex], true);
    }, 9000);
  }

  async function selectTestimonialCard(card, animate = true) {
    const cards = getVisibleTestimonials();
    if (!carousel || !stage || !cards.includes(card)) return;

    const previousCard = featuredCard;
    const image = card.querySelector('.testimonial-card__portrait');
    const source = image?.currentSrc || image?.src;
    const requestId = ++carouselRequest;
    window.clearTimeout(autoplayTimer);
    autoplayTimer = 0;
    clearCarouselMotion();
    if (!image || !source || backgroundLayers.length < 2) {
      carouselStatus.hidden = false;
      carouselStatus.textContent = 'Não foi possível exibir este depoimento porque a foto não está disponível.';
      console.error('Não foi possível iniciar o carrossel de depoimentos: imagem ou camada visual ausente.');
      return;
    }

    featuredCard = card;
    try {
      const nextBackgroundIndex = activeBackgroundIndex === 0 ? 1 : 0;
      const nextBackground = backgroundLayers[nextBackgroundIndex];
      const activeBackground = backgroundLayers[activeBackgroundIndex];
      const activeSource = activeBackground?.currentSrc || activeBackground?.src;
      const sameImage = activeSource === source;

      if (!sameImage) {
        nextBackground.src = source;
        await ensureCarouselImage(nextBackground);
        if (requestId !== carouselRequest) return;

        const stageRect = stage.getBoundingClientRect();
        const imageRect = image.getBoundingClientRect();
        const canAnimate = animate
          && previousCard
          && previousCard !== card
          && !motionPreference.matches
          && imageRect.width > 0
          && imageRect.height > 0
          && stageRect.width > 0
          && stageRect.height > 0
          && imageRect.right > stageRect.left
          && imageRect.left < stageRect.right
          && imageRect.bottom > stageRect.top
          && imageRect.top < stageRect.bottom;

        if (canAnimate) {
          const move = document.createElement('div');
          move.className = 'testimonials-carousel__zoom-transition';
          move.setAttribute('aria-hidden', 'true');
          move.style.left = `${imageRect.left - stageRect.left - stage.clientLeft}px`;
          move.style.top = `${imageRect.top - stageRect.top - stage.clientTop}px`;
          move.style.width = `${imageRect.width}px`;
          move.style.height = `${imageRect.height}px`;
          move.style.borderRadius = window.getComputedStyle(image).borderRadius;

          const movingImage = document.createElement('img');
          movingImage.src = source;
          movingImage.alt = '';
          movingImage.draggable = false;
          const shade = document.createElement('span');
          shade.className = 'testimonials-carousel__zoom-shade';
          move.append(movingImage, shade);
          stage.insertBefore(move, stage.querySelector('.testimonials-carousel__scrim'));
          movingElement = move;
          movingCard = card;
          card.classList.add('is-in-motion');
          stage.classList.add('is-changing');

          const animationOptions = { duration: 1000, easing: 'ease-in-out', fill: 'forwards' };
          const flight = move.animate([
            {
              left: move.style.left,
              top: move.style.top,
              width: move.style.width,
              height: move.style.height,
              borderRadius: move.style.borderRadius
            },
            { left: '0px', top: '0px', width: `${stage.clientWidth}px`, height: `${stage.clientHeight}px`, borderRadius: '0px' }
          ], animationOptions);
          const shadeAnimation = shade.animate([{ opacity: 0 }, { opacity: 1 }], animationOptions);
          carouselAnimations = [flight, shadeAnimation];
          await flight.finished;
          if (requestId !== carouselRequest) return;
        }

        if (motionPreference.matches) {
          stage.classList.add('is-resetting');
          nextBackground.classList.add('is-active');
          activeBackground?.classList.remove('is-active');
          activeBackgroundIndex = nextBackgroundIndex;
          void stage.offsetWidth;
          stage.classList.remove('is-resetting');
        } else {
          nextBackground.classList.add('is-active');
          await new Promise((resolve) => window.setTimeout(resolve, 520));
          if (requestId !== carouselRequest) return;
          activeBackground?.classList.remove('is-active');
          activeBackgroundIndex = nextBackgroundIndex;
        }
      }

      if (requestId !== carouselRequest) return;
      clearCarouselMotion();
      renderFeaturedTestimonial(card, getVisibleTestimonials());
      scheduleTestimonialRotation();
    } catch (error) {
      if (requestId !== carouselRequest) return;
      clearCarouselMotion();
      featuredCard = previousCard && getVisibleTestimonials().includes(previousCard) ? previousCard : null;
      if (featuredCard) renderFeaturedTestimonial(featuredCard, getVisibleTestimonials());
      carouselStatus.hidden = false;
      carouselStatus.textContent = 'Não foi possível carregar a foto deste depoimento. Tente selecionar outro.';
      console.error('Não foi possível atualizar o carrossel de depoimentos.', error);
    }
  }

  function syncTestimonialCarousel() {
    if (!carousel || !stage) return;
    const cards = getVisibleTestimonials();
    if (!cards.length) {
      window.clearTimeout(autoplayTimer);
      autoplayTimer = 0;
      featuredCard = null;
      featuredCopy.hidden = true;
      carouselControls.hidden = true;
      grid.hidden = true;
      const hasSearch = Boolean(searchInput?.value.trim());
      carousel.hidden = hasSearch;
      if (!hasSearch) {
        carouselStatus.hidden = false;
        carouselStatus.textContent = apiReady ? 'Ainda não há depoimentos disponíveis.' : 'Carregando depoimentos...';
      } else {
        carouselStatus.hidden = true;
      }
      return;
    }

    carousel.hidden = false;
    grid.hidden = false;
    const selectedCard = cards.includes(featuredCard) ? featuredCard : cards[0];
    if (selectedCard !== featuredCard) {
      selectTestimonialCard(selectedCard, false);
      return;
    }
    renderFeaturedTestimonial(selectedCard, cards);
    scheduleTestimonialRotation();
  }

  function searchableText(testimonial) {
    return [
      testimonial.source,
      testimonial.subject,
      testimonial.quote,
      testimonial.publicationDate,
      formatPublicationDate(testimonial.publicationDate)
    ].join(' ');
  }

  function applyTestimonialSearch() {
    if (!searchInput || !searchClear || !searchStatus) return;
    const query = window.UCAUtils.normalizeText(searchInput.value);
    const terms = query.split(/\s+/).filter(Boolean);
    let visibleCount = 0;

    grid.querySelectorAll('.testimonial-card').forEach((card) => {
      const isFallback = fallbackVisible && card === fallbackCard && !card.dataset.testimonialId;
      const content = window.UCAUtils.normalizeText(card.dataset.searchText);
      const matches = Boolean(card.dataset.testimonialId)
        || isFallback;
      const matchesQuery = matches && (terms.length === 0 || terms.every((term) => content.includes(term)));
      card.hidden = !matchesQuery;
      if (matchesQuery) visibleCount += 1;
    });

    searchClear.disabled = !searchInput.value.trim();
    if (!terms.length) {
      searchStatus.textContent = '';
    } else if (visibleCount === 0) {
      searchStatus.textContent = `Nenhum depoimento encontrado para "${searchInput.value.trim()}".`;
    } else {
      searchStatus.textContent = `${visibleCount} ${visibleCount === 1 ? 'depoimento encontrado' : 'depoimentos encontrados'}.`;
    }
    syncTestimonialCarousel();
  }

  searchForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    applyTestimonialSearch();
  });
  searchInput?.addEventListener('input', () => {
    if (searchClear) searchClear.disabled = !searchInput.value.trim();
    if (!searchInput.value.trim()) applyTestimonialSearch();
  });
  searchClear?.addEventListener('click', () => {
    searchForm.reset();
    applyTestimonialSearch();
    searchInput.focus();
  });
  applyTestimonialSearch();

  function setCardActions(card, index) {
    const selectButton = document.createElement('button');
    selectButton.type = 'button';
    selectButton.className = 'testimonial-card__select';
    selectButton.dataset.testimonialSelect = '';
    selectButton.setAttribute('aria-pressed', 'false');
    selectButton.setAttribute('aria-label', `Destacar depoimento ${index + 1}`);
    selectButton.textContent = 'Destacar';
    selectButton.hidden = true;
    card.querySelector('.testimonial-card__award').append(selectButton);

    const actions = document.createElement('div');
    actions.className = 'testimonial-card__actions';
    actions.hidden = true;
    [['edit', 'Editar', 'icone-editar.png'], ['delete', 'Excluir', 'icone-excluir.png']].forEach(([action, label, filename]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'testimonial-card__action';
      button.dataset.testimonialAction = action;
      button.title = `${label} depoimento`;
      button.setAttribute('aria-label', `${label} depoimento ${index + 1}`);
      const icon = document.createElement('img');
      icon.src = new URL(`../imagens/Icones/${filename}`, mainScriptUrl).href;
      icon.alt = '';
      button.append(icon);
      actions.append(button);
    });
    card.querySelector('article').append(actions);
  }

  grid.querySelectorAll('.testimonial-card').forEach(setCardActions);
  grid.addEventListener('click', (event) => {
    const selectButton = event.target.closest('[data-testimonial-select]');
    if (!selectButton) return;
    selectTestimonialCard(selectButton.closest('.testimonial-card'), true);
  });
  previousButton?.addEventListener('click', () => {
    const cards = getVisibleTestimonials();
    const index = cards.indexOf(featuredCard);
    if (cards.length > 1) selectTestimonialCard(cards[(index - 1 + cards.length) % cards.length], true);
  });
  nextButton?.addEventListener('click', () => {
    const cards = getVisibleTestimonials();
    const index = cards.indexOf(featuredCard);
    if (cards.length > 1) selectTestimonialCard(cards[(index + 1) % cards.length], true);
  });
  toggleButton?.addEventListener('click', () => {
    manuallyPaused = !manuallyPaused;
    scheduleTestimonialRotation();
    renderFeaturedTestimonial(featuredCard, getVisibleTestimonials());
  });
  stage?.addEventListener('pointerenter', (event) => {
    if (event.pointerType !== 'mouse') return;
    pointerInsideCarousel = true;
    scheduleTestimonialRotation();
  });
  stage?.addEventListener('pointerleave', (event) => {
    if (event.pointerType !== 'mouse') return;
    pointerInsideCarousel = false;
    scheduleTestimonialRotation();
  });
  stage?.addEventListener('focusin', () => {
    focusInsideCarousel = true;
    scheduleTestimonialRotation();
  });
  stage?.addEventListener('focusout', (event) => {
    if (stage.contains(event.relatedTarget)) return;
    focusInsideCarousel = false;
    scheduleTestimonialRotation();
  });
  document.addEventListener('visibilitychange', scheduleTestimonialRotation);
  motionPreference.addEventListener('change', () => {
    if (motionPreference.matches) {
      carouselRequest += 1;
      clearCarouselMotion();
      syncTestimonialCarousel();
    }
    scheduleTestimonialRotation();
  });
  if (typeof IntersectionObserver === 'function' && stage) {
    const observer = new IntersectionObserver((entries) => {
      carouselInView = entries.some((entry) => entry.isIntersecting);
      scheduleTestimonialRotation();
    }, { threshold: 0.01 });
    observer.observe(stage);
  }
  window.addEventListener('uca-admin-auth-change', () => {
    grid.querySelectorAll('.testimonial-card').forEach((card) => {
      const actions = card.querySelector('.testimonial-card__actions');
      actions.hidden = !card.dataset.testimonialId || !window.UcaAdminAuth?.isAuthenticated();
    });
  });

  function createCard() {
    const card = emptyCardTemplate.cloneNode(true);
    setCardActions(card, grid.children.length);
    grid.append(card);
    return card;
  }

  function getEmptyCard() {
    return [...grid.querySelectorAll('.testimonial-card')].find((card) => !card.dataset.testimonialId)
      || createCard();
  }

  function formatPublicationDate(date) {
    if (!date) return '';
    const isoDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';
    if (!isoDate) return date;
    const [year, month, day] = isoDate.split('-');
    return `${day}/${month}/${year}`;
  }

  function renderCard(card, testimonial) {
    card.dataset.testimonialId = testimonial.id;
    card.dataset.source = testimonial.source;
    card.dataset.publicationDate = testimonial.publicationDate;
    testimonialsById.set(String(testimonial.id), testimonial);
    testimonialImagesById.set(String(testimonial.id), card.querySelector('.testimonial-card__portrait').src);
    card.classList.remove('testimonial-card--placeholder');
    const viewLink = card.querySelector('.testimonial-card__view');
    viewLink.href = `#depoimento/${encodeURIComponent(testimonial.id)}`;
    viewLink.hidden = false;
    card.querySelector('.testimonial-card__name span').textContent = testimonial.subject;
    card.querySelector('.testimonial-card__author').textContent = testimonial.source;
    card.querySelector('.testimonial-card__date').textContent =
      `Publicado em ${formatPublicationDate(testimonial.publicationDate)}`;
    card.querySelector('.testimonial-card__quote p').textContent = testimonial.quote;
    const selectButton = card.querySelector('[data-testimonial-select]');
    selectButton.hidden = false;
    selectButton.setAttribute('aria-label', `Destacar depoimento: ${testimonial.subject}`);
    card.querySelector('.testimonial-card__actions').hidden = !window.UcaAdminAuth?.isAuthenticated();
    card.dataset.searchText = searchableText(testimonial);
    applyTestimonialSearch();
    if (activeTestimonialDetailId === String(testimonial.id)) {
      renderTestimonialDetail(activeTestimonialDetailId);
    }
  }

  function clearCard(card) {
    delete card.dataset.testimonialId;
    delete card.dataset.source;
    delete card.dataset.publicationDate;
    card.querySelector('.testimonial-card__view').href = '#depoimentos';
    card.querySelector('.testimonial-card__name span').textContent = 'Atleta UCA Master';
    card.querySelector('.testimonial-card__author').textContent = 'Atletismo Master';
    card.querySelector('.testimonial-card__date').textContent = '';
    card.querySelector('.testimonial-card__quote p').textContent = 'Depoimento em breve.';
    card.querySelector('[data-testimonial-select]').hidden = true;
    card.querySelector('.testimonial-card__actions').hidden = true;
    delete card.dataset.searchText;
    applyTestimonialSearch();
  }

  async function requestApi(url, options = {}) {
    if (!window.UcaAdminAuth) throw new Error('O módulo de autenticação administrativa não está disponível.');
    const response = await window.UcaAdminAuth.request(url, options);
    if (!response.ok) {
      throw new Error(`A API respondeu com o status ${response.status}.`);
    }
    if (response.status === 204) return null;
    return response.json();
  }

  grid.addEventListener('click', (event) => {
    const button = event.target.closest('[data-testimonial-action]');
    if (!button) return;
    activeCard = button.closest('.testimonial-card');
    if (!activeCard?.dataset.testimonialId) return;
    activeAction = button.dataset.testimonialAction;
    const editing = activeAction === 'edit';
    title.textContent = editing ? 'Editar' : 'Excluir depoimento';
    field.hidden = !editing;
    sourceInput.disabled = !editing;
    sourceInput.setCustomValidity('');
    sourceInput.value = activeCard.dataset.source;
    subjectInput.disabled = !editing;
    subjectInput.setCustomValidity('');
    subjectInput.value = activeCard.querySelector('.testimonial-card__name span').textContent;
    input.disabled = !editing;
    input.setCustomValidity('');
    input.value = activeCard.querySelector('.testimonial-card__quote p').textContent;
    confirmation.hidden = editing;
    confirmation.textContent = `Excluir o depoimento de ${activeCard.querySelector('.testimonial-card__name span').textContent}? Esta ação não pode ser desfeita.`;
    submit.textContent = editing ? 'Salvar' : 'Excluir';
    status.textContent = '';
    dialog.showModal();
    (editing ? subjectInput : dialog.querySelector('[data-testimonial-cancel]')).focus();
  });

  dialog.querySelector('[data-testimonial-cancel]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { activeCard = null; });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!activeCard) return;
    if (!apiReady) {
      status.textContent = 'A API de depoimentos não está disponível. Inicie o backend e tente novamente.';
      return;
    }
    if (activeAction === 'edit') {
      for (const control of [sourceInput, subjectInput, input]) {
        if (!control.value.trim()) {
          control.setCustomValidity('Preencha este campo.');
          control.reportValidity();
          return;
        }
      }
      const testimonial = {
        source: sourceInput.value.trim(),
        subject: subjectInput.value.trim(),
        quote: input.value.trim(),
        publicationDate: activeCard.dataset.publicationDate
      };
      submit.disabled = true;
      try {
        const savedTestimonial = await requestApi(
          `${testimonialsApi}/${encodeURIComponent(activeCard.dataset.testimonialId)}`,
          { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(testimonial) }
        );
        renderCard(activeCard, savedTestimonial || { ...testimonial, id: activeCard.dataset.testimonialId });
        dialog.close();
        status.textContent = 'Depoimento atualizado e salvo.';
      } catch (error) {
        status.textContent = `Não foi possível atualizar o depoimento. ${error.message}`;
      } finally {
        submit.disabled = false;
      }
    } else {
      const cardToDelete = activeCard;
      const nextCard = cardToDelete.nextElementSibling || cardToDelete.previousElementSibling;
      submit.disabled = true;
      try {
        await requestApi(`${testimonialsApi}/${encodeURIComponent(cardToDelete.dataset.testimonialId)}`, {
          method: 'DELETE'
        });
        clearCard(cardToDelete);
        dialog.close();
        status.textContent = 'Depoimento excluído do banco de dados.';
        (nextCard?.querySelector('button') || section.querySelector('h2')).focus();
      } catch (error) {
        status.textContent = `Não foi possível excluir o depoimento. ${error.message}`;
      } finally {
        submit.disabled = false;
      }
    }
  });
  [sourceInput, subjectInput, input].forEach((control) => {
    control.addEventListener('input', () => control.setCustomValidity(''));
  });

  const registration = document.querySelector('.testimonial-registration__form');
  if (!registration) return;
  const registrationStatus = registration.querySelector('[role="status"]');
  const publicationDate = registration.elements.namedItem('publicationDate');
  const registrationSubmit = registration.querySelector('[type="submit"]');
  const targets = ['source', 'subject', 'quote'];

  function updatePublicationDate() {
    const today = new Date();
    const day = String(today.getDate()).padStart(2, '0');
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const year = String(today.getFullYear());
    publicationDate.defaultValue = `${day}/${month}/${year}`;
    publicationDate.value = publicationDate.defaultValue;
    return `${year}-${month}-${day}`;
  }

  updatePublicationDate();
  window.addEventListener('hashchange', () => {
    if (window.location.hash === '#cadastro-depoimento') updatePublicationDate();
  });

  registration.addEventListener('input', (event) => {
    if (event.target.matches('input, textarea')) event.target.setCustomValidity('');
    registrationStatus.textContent = '';
  });
  registration.querySelector('[data-testimonial-registration-cancel]').addEventListener('click', () => {
    registration.reset();
    targets.forEach((name) => registration.elements.namedItem(name).setCustomValidity(''));
    publicationDate.setCustomValidity('');
    registrationStatus.textContent = '';
    window.location.hash = 'depoimentos';
  });
  registration.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!apiReady) {
      registrationStatus.textContent = 'A API de depoimentos não está disponível. Inicie o backend e tente novamente.';
      return;
    }
    const values = targets.map((name) => registration.elements.namedItem(name).value.trim());
    const emptyIndex = values.findIndex((value) => !value);
    if (emptyIndex !== -1) {
      const emptyField = registration.elements.namedItem(targets[emptyIndex]);
      emptyField.setCustomValidity('Preencha este campo.');
      emptyField.reportValidity();
      return;
    }
    const testimonial = {
      source: values[0],
      subject: values[1],
      quote: values[2],
      publicationDate: updatePublicationDate()
    };
    registrationSubmit.disabled = true;
    try {
      const savedTestimonial = await requestApi(testimonialsApi, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(testimonial)
      });
      if (!savedTestimonial?.id) {
        throw new Error('A API não retornou o identificador do depoimento salvo.');
      }
      renderCard(getEmptyCard(), savedTestimonial);
      registration.reset();
      status.textContent = 'Depoimento adicionado e salvo no banco de dados.';
      window.location.hash = 'depoimentos';
    } catch (error) {
      registrationStatus.textContent = `Não foi possível salvar o depoimento. ${error.message}`;
    } finally {
      registrationSubmit.disabled = false;
    }
  });

  requestApi(testimonialsApi)
    .then((testimonials) => {
      if (!Array.isArray(testimonials)) {
        throw new Error('A resposta da API não contém uma lista de depoimentos.');
      }
      testimonials.forEach((testimonial) => {
        if (!testimonial.id || !testimonial.source || !testimonial.subject || !testimonial.quote || !testimonial.publicationDate) {
          throw new Error('Há um depoimento incompleto no banco de dados.');
        }
        renderCard(getEmptyCard(), testimonial);
      });
      apiReady = true;
      applyTestimonialSearch();
    })
    .catch((error) => {
      status.textContent = `Não foi possível carregar os depoimentos. Inicie o backend e recarregue a página. ${error.message}`;
      registrationStatus.textContent = 'O backend não está conectado. As alterações não poderão ser salvas.';
      fallbackCard = grid.querySelector('.testimonial-card:not([data-testimonial-id])');
      if (fallbackCard) {
        fallbackVisible = true;
        fallbackCard.classList.add('testimonial-card--placeholder');
        fallbackCard.dataset.searchText = [
          fallbackCard.querySelector('.testimonial-card__name span').textContent,
          fallbackCard.querySelector('.testimonial-card__author').textContent,
          fallbackCard.querySelector('.testimonial-card__quote p').textContent
        ].join(' ');
        fallbackCard.querySelector('.testimonial-card__view').hidden = true;
        applyTestimonialSearch();
      }
    });
}

function getTestimonialComments(id) {
  if (!testimonialCommentsById.has(id)) {
    testimonialCommentsById.set(id, referenceComments.map((comment) => ({ ...comment })));
  }
  return testimonialCommentsById.get(id);
}

function renderTestimonialComments(id) {
  const page = document.querySelector('[data-view="depoimento"]');
  const list = page.querySelector('.testimonial-detail__comment-list');
  const count = page.querySelector('[data-comment-count]');
  const comments = getTestimonialComments(id);

  list.replaceChildren();
  comments.forEach((comment) => {
    const item = document.createElement('li');
    item.className = 'testimonial-detail__comment';
    const avatar = document.createElement('span');
    avatar.className = 'testimonial-detail__comment-avatar';
    avatar.textContent = comment.name.trim().charAt(0).toLocaleUpperCase('pt-BR') || '?';
    avatar.setAttribute('aria-hidden', 'true');
    const body = document.createElement('div');
    body.className = 'testimonial-detail__comment-body';
    const meta = document.createElement('div');
    meta.className = 'testimonial-detail__comment-meta';
    const name = document.createElement('strong');
    name.textContent = comment.name;
    const date = document.createElement('time');
    date.textContent = comment.date;
    const message = document.createElement('p');
    message.textContent = comment.message;
    meta.append(name, date);
    body.append(meta, message);
    item.append(avatar, body);
    list.append(item);
  });
  count.textContent = `(${comments.length})`;
}

function formatTestimonialDate(value) {
  if (!value) return '';
  const [year, month, day] = String(value).split('-');
  return year && month && day ? `${day}/${month}/${year}` : String(value);
}

function renderTestimonialDetail(id) {
  activeTestimonialDetailId = id;
  const page = document.querySelector('[data-view="depoimento"]');
  const status = page.querySelector('.testimonial-detail__status');
  const layout = page.querySelector('.testimonial-detail__layout');
  const testimonial = testimonialsById.get(id);

  if (!testimonial) {
    layout.hidden = true;
    status.hidden = false;
    status.textContent = 'Carregando depoimento...';
    return;
  }

  const imageSrc = testimonialImagesById.get(id)
    || new URL('../imagens/Master/Master%20(1).jfif', mainScriptUrl).href;
  const shareUrl = new URL(`#depoimento/${encodeURIComponent(id)}`, window.location.href).href;
  const publication = page.querySelector('.testimonial-detail__publication');
  status.hidden = true;
  layout.hidden = false;
  page.querySelector('.testimonial-detail__portrait').src = imageSrc;
  page.querySelector('.testimonial-detail__portrait').alt = `Atleta do depoimento ${testimonial.subject}`;
  page.querySelector('.testimonial-detail__athlete-title').textContent = testimonial.subject;
  publication.replaceChildren(
    document.createTextNode(`Publicado por ${testimonial.source}`),
    document.createElement('br'),
    document.createTextNode(`em ${formatTestimonialDate(testimonial.publicationDate)}`)
  );
  page.querySelector('.testimonial-detail__header h1').textContent = testimonial.subject;
  const quote = page.querySelector('.testimonial-detail__message p');
  const closingQuote = document.createElement('span');
  closingQuote.className = 'testimonial-detail__quote-close';
  closingQuote.setAttribute('aria-hidden', 'true');
  closingQuote.textContent = '”';
  quote.replaceChildren(document.createTextNode(testimonial.quote), closingQuote);
  page.querySelector('[data-share="whatsapp"]').href =
    `https://wa.me/?text=${encodeURIComponent(`${testimonial.subject} — ${shareUrl}`)}`;
  page.querySelector('[data-share="facebook"]').href =
    `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`;
  renderTestimonialComments(id);
}

function initTestimonialDetail() {
  const page = document.querySelector('[data-view="depoimento"]');
  if (!page) return;
  const form = page.querySelector('.testimonial-detail__comment-form');
  const commentStatus = page.querySelector('.testimonial-detail__comment-status');
  const shareStatus = page.querySelector('.testimonial-detail__share-status');

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!activeTestimonialDetailId || !form.reportValidity()) return;
    const data = new FormData(form);
    const comments = getTestimonialComments(activeTestimonialDetailId);
    comments.push({
      name: String(data.get('name') || '').trim(),
      date: new Intl.DateTimeFormat('pt-BR').format(new Date()),
      message: String(data.get('message') || '').trim()
    });
    renderTestimonialComments(activeTestimonialDetailId);
    page.querySelector('.testimonial-detail__comment-list').scrollTop =
      page.querySelector('.testimonial-detail__comment-list').scrollHeight;
    form.reset();
    commentStatus.textContent = 'Comentário adicionado nesta sessão.';
  });

  form.addEventListener('input', () => {
    commentStatus.textContent = '';
  });

  page.querySelector('[data-share="instagram"]').addEventListener('click', async () => {
    await copyTestimonialLink(shareStatus);
  });

  page.querySelector('[data-share="copy"]').addEventListener('click', async () => {
    await copyTestimonialLink(shareStatus);
  });
}

async function copyTestimonialLink(status) {
  try {
    await navigator.clipboard.writeText(window.location.href);
    status.textContent = 'Link copiado.';
  } catch (error) {
    status.textContent = 'Não foi possível copiar o link automaticamente.';
  }
}

function initAthleteSearch(form) {
  const results = document.getElementById('athlete-results-content');
  const status = document.getElementById('athlete-results-status');
  const complementPanel = form.parentElement.querySelector('[data-panel="complement"]');
  const complementStatus = document.getElementById('athlete-complement-status');
  const complementContent = document.getElementById('athlete-complement-content');
  const viewButtons = form.querySelectorAll('[data-panel-view]');
  const markModeButtons = form.parentElement.querySelectorAll('[data-mark-mode]');
  const filterPanel = form.parentElement.querySelector('[data-panel="filters"]');
  const rankingPanel = form.parentElement.querySelector('[data-panel="ranking"]');
  const historyPanel = form.parentElement.querySelector('[data-panel="history"]');
  const historySearch = document.getElementById('history-athlete-search');
  const historyOptions = document.getElementById('history-athlete-options');
  const historyToggle = historyPanel?.querySelector('.athlete-profile__combobox-toggle');
  const historyStatus = document.getElementById('athlete-history-status');
  const historyContent = document.getElementById('athlete-history-content');
  const historyMarkModeButtons = form.parentElement.querySelectorAll('[data-history-mark-mode]');
  const historyDownloadButton = document.getElementById('history-download-pdf');
  const historyShortcut = document.querySelector('[data-history-shortcut]');
  const rankingShortcut = document.querySelector('[data-ranking-shortcut]');

  if (!results || !status || !complementPanel || !complementStatus || !complementContent || !filterPanel || !rankingPanel || !historyPanel || !historySearch || !historyOptions || !historyToggle || !historyStatus || !historyContent || !historyDownloadButton || !historyShortcut || !rankingShortcut) return;

  const controls = athleteFilterFields.map((field) => ({
    ...field,
    element: document.getElementById(field.id)
  }));
  const initialHash = window.location.hash.slice(1);
  let activeView = initialHash === 'resultado-historico'
    ? 'history'
    : initialHash === 'resultado-complemento' ? 'complement' : 'ranking';
  let rankingMarkMode = null;
  let marksChosen = false;
  let historyMarkMode = 'best';
  let shortcutFocusPending = false;
  let filterRequest;
  let resultsRequest;
  const profileCard = form.parentElement;
  const historyCardBack = document.createElement('div');
  historyCardBack.className = 'athlete-profile__flip-back';
  profileCard.append(historyCardBack);
  historyCardBack.append(historyPanel);
  profileCard.classList.add('athlete-profile__flip-card');
  profileCard.parentElement.classList.add('athlete-profile__flip-scene');
  profileCard.parentElement.classList.toggle('is-flipped', activeView === 'history');

  function updateCardFaceAccessibility() {
    const showingHistory = activeView === 'history'
      || (activeView === 'complement' && profileCard.parentElement.classList.contains('is-flipped'));
    const rankingFaceHidden = activeView !== 'ranking';
    const complementFaceHidden = activeView !== 'complement' || showingHistory;

    form.inert = showingHistory;
    form.setAttribute('aria-hidden', String(showingHistory));
    rankingPanel.inert = rankingFaceHidden;
    rankingPanel.setAttribute('aria-hidden', String(rankingFaceHidden));
    complementPanel.inert = complementFaceHidden;
    complementPanel.setAttribute('aria-hidden', String(complementFaceHidden));
    historyPanel.inert = !showingHistory;
    historyPanel.setAttribute('aria-hidden', String(!showingHistory));
  }

  profileCard.parentElement.addEventListener('dblclick', (event) => {
    if (activeView !== 'complement' || event.target.closest('select, button, input, a, [role="option"]')) return;
    window.getSelection()?.removeAllRanges();
    profileCard.parentElement.classList.toggle('is-flipped');
    updateCardFaceAccessibility();
  });
  let historyRequest;
  let historySearchRequest;
  let filterRequestVersion = 0;
  let historySuggestions = [];
  let selectedHistoryAthlete = '';
  let activeHistoryOptionIndex = -1;

  const normalize = window.UCAUtils.normalizeText;

  function showError(error) {
    if (error.name === 'AbortError') return;
    const showingHistoryBack = activeView === 'complement'
      && profileCard.parentElement.classList.contains('is-flipped');
    const targetStatus = activeView === 'history' || showingHistoryBack
      ? historyStatus
      : activeView === 'complement' ? complementStatus : status;
    const targetContent = activeView === 'history' || showingHistoryBack
      ? historyContent
      : activeView === 'complement' ? complementContent : results;
    targetStatus.textContent = `Não foi possível consultar os registros de atletas. ${error.message}`;
    targetStatus.dataset.state = 'error';
    targetContent.setAttribute('aria-busy', 'false');
  }

  const filtersComplete = () => controls.every((control) => control.element?.value);
  const resultsVisible = () => marksChosen && filtersComplete();

  function setActiveView(nextView) {
    activeView = nextView;
    markModeButtons.forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.markMode === rankingMarkMode));
    });
    viewButtons.forEach((button) => {
      const isActive = button.dataset.panelView === nextView;
      button.setAttribute('aria-pressed', String(isActive));
      button.classList.toggle('button--primary', isActive);
      button.classList.toggle('button--secondary', !isActive);
    });

    const filtersActive = nextView === 'ranking' || nextView === 'history' || nextView === 'complement';
    filterPanel.classList.toggle('athlete-profile__panel--hidden', !filtersActive);
    filterPanel.hidden = !filtersActive;

    const showRanking = nextView === 'ranking' && resultsVisible();
    rankingPanel.classList.toggle('athlete-profile__panel--hidden', !showRanking);
    rankingPanel.hidden = !showRanking;

    const showComplement = nextView === 'complement' && resultsVisible();
    complementPanel.classList.toggle('athlete-profile__panel--hidden', !showComplement);
    complementPanel.hidden = !showComplement;
    const canFlipCard = nextView === 'ranking' || nextView === 'history' || nextView === 'complement';
    profileCard.parentElement.classList.toggle('athlete-profile__flip-scene', canFlipCard);
    profileCard.parentElement.classList.toggle('is-flipped', nextView === 'history');
    historyCardBack.append(historyPanel);
    historyPanel.classList.remove('athlete-profile__panel--hidden');
    historyPanel.hidden = false;
    historyShortcut.hidden = nextView !== 'ranking';
    rankingShortcut.hidden = nextView !== 'history';
    updateCardFaceAccessibility();

    const hadShortcutFocus = shortcutFocusPending
      || document.activeElement === historyShortcut
      || document.activeElement === rankingShortcut;
    if (hadShortcutFocus) {
      const nextShortcut = nextView === 'history'
        ? rankingShortcut
        : nextView === 'ranking' ? historyShortcut : null;
      nextShortcut?.focus({ preventScroll: true });
    }
    shortcutFocusPending = false;
  }

  setActiveView(activeView);

  function buildQuery({ type = 'geral', excludeKey = '', extra = {} } = {}) {
    const query = new URLSearchParams({ filter: 'brasil', type });

    controls.forEach((control) => {
      if (control.key !== excludeKey && control.element?.value) {
        query.set(control.apiKey, control.element.value);
      }
    });

    Object.entries(extra).forEach(([key, value]) => {
      if (value !== '' && value != null) query.set(key, String(value));
    });

    return query;
  }

  async function requestRanking(path, query, signal) {
    const response = await fetch(`${athleteRankingApi}${path}?${query}`, {
      signal,
      credentials: 'omit',
      headers: { Accept: 'application/json' }
    });
    const body = await response.json();

    if (!response.ok) {
      throw new Error(body.message || `A consulta falhou (HTTP ${response.status}).`);
    }
    if (!body || !Array.isArray(body.data)) {
      throw new Error('A fonte de rankings retornou dados em formato inesperado.');
    }

    return body.data;
  }

  function normalizeOptions(items, control) {
    const seen = new Set();
    return items.flatMap((item) => {
      const value = String(typeof item === 'object' && item !== null ? item.value : item);
      if (!value || seen.has(value)) return [];
      seen.add(value);
      const label = String(typeof item === 'object' && item !== null ? item.label ?? item.value : item);
      return [{
        value,
        label: control.key === 'gender'
          ? ({ M: 'Masculino', W: 'Feminino', X: 'Misto' })[value] || label
          : label,
        group: typeof item === 'object' && item !== null ? item.group : ''
      }];
    });
  }

  function renderFilterOptions(control, items) {
    const selected = control.element.value;
    const options = normalizeOptions(items, control);

    if (control.key === 'year') {
      options.sort((left, right) => Number(right.value) - Number(left.value));
    } else if (control.key === 'event') {
      const groupRank = (group) => {
        const normalizedGroup = normalize(group.replace(/-/g, ''));
        if (normalizedGroup.includes('principais')) return 0;
        if (normalizedGroup.includes('secundarias')) return 1;
        return 2;
      };
      options.sort((left, right) => groupRank(left.group) - groupRank(right.group));
    }

    const placeholder = new Option('Todos', '');
    control.element.replaceChildren(placeholder);
    const groups = new Map();

    options.forEach((option) => {
      let parent = control.element;
      if (option.group) {
        const groupLabel = option.group.replace(/^--\s*|\s*--$/g, '').trim();
        if (!groups.has(groupLabel)) {
          const group = document.createElement('optgroup');
          group.label = groupLabel;
          groups.set(groupLabel, group);
          control.element.append(group);
        }
        parent = groups.get(groupLabel);
      }

      parent.append(new Option(option.label, option.value));
    });

    control.element.value = options.some((option) => option.value === selected) ? selected : '';
    control.element.setAttribute('aria-busy', 'false');
  }

  async function refreshFilterOptions() {
    const version = ++filterRequestVersion;
    filterRequest?.abort();
    filterRequest = new AbortController();
    controls.forEach((control) => control.element.setAttribute('aria-busy', 'true'));

    try {
      const filterLists = await Promise.all(controls.map((control) => {
        const query = buildQuery({
          excludeKey: control.key,
          extra: { field: control.apiKey }
        });
        return requestRanking('filters', query, filterRequest.signal);
      }));

      if (version !== filterRequestVersion) return;
      controls.forEach((control, index) => renderFilterOptions(control, filterLists[index]));
    } catch (error) {
      if (version === filterRequestVersion) {
        controls.forEach((control) => control.element.setAttribute('aria-busy', 'false'));
      }
      throw error;
    }
  }

  function genderFromCategory(category) {
    if (category.startsWith('M')) return 'M';
    if (category.startsWith('W')) return 'W';
    if (category.startsWith('X')) return 'X';
    return '';
  }

  function synchronizeGenderAndCategory(changedKey) {
    const gender = controls.find((control) => control.key === 'gender').element;
    const category = controls.find((control) => control.key === 'category').element;
    const categoryGender = genderFromCategory(category.value);

    if (changedKey === 'category' && categoryGender) {
      gender.value = categoryGender;
    } else if (changedKey === 'gender' && categoryGender && gender.value !== categoryGender) {
      category.value = '';
    }
  }

  function genderLabel(category) {
    const prefix = genderFromCategory(category);
    return ({ M: 'Masculino', W: 'Feminino', X: 'Misto' })[prefix] || '—';
  }

  function rowMatchesFilters(row) {
    const category = String(row.ranking_category || row.category || '');
    const rowYear = String(row.year ?? row.ranking_year ?? '').match(/\d{4}/)?.[0] || '';
    const selected = Object.fromEntries(controls.map((control) => [control.key, control.element.value]));

    return (!selected.year || rowYear === selected.year)
      && (!selected.event || row.event === selected.event)
      && (!selected.gender || genderFromCategory(category) === selected.gender)
      && (!selected.category || category === selected.category);
  }

  function createTable(columns, rows, captionText, regionLabel) {
    const tableRegion = document.createElement('div');
    tableRegion.className = 'athlete-profile__table-wrap';
    tableRegion.setAttribute('role', 'region');
    tableRegion.setAttribute('aria-label', regionLabel);
    tableRegion.tabIndex = 0;

    const table = document.createElement('table');
    table.className = 'athlete-profile__table';
    const caption = document.createElement('caption');
    caption.textContent = captionText;
    table.append(caption);

    const head = document.createElement('thead');
    const headingRow = document.createElement('tr');
    columns.forEach(([label]) => {
      const cell = document.createElement('th');
      cell.scope = 'col';
      cell.textContent = label;
      headingRow.append(cell);
    });
    head.append(headingRow);
    table.append(head);

    const body = document.createElement('tbody');
    rows.forEach((row) => {
      const tableRow = document.createElement('tr');
      columns.forEach(([, getValue]) => {
        const cell = document.createElement('td');
        cell.textContent = String(getValue(row) ?? '—') || '—';
        tableRow.append(cell);
      });
      body.append(tableRow);
    });
    table.append(body);
    tableRegion.append(table);
    return tableRegion;
  }

  function renderRankingResults(rows) {
    results.replaceChildren();
    if (!rows.length) {
      status.textContent = 'Nenhum registro encontrado para os filtros selecionados.';
      status.dataset.state = 'empty';
      results.setAttribute('aria-busy', 'false');
      return;
    }

    const columns = [
      ['ATLETA', (row) => row.athlete || row.athlete_id],
      ['NASCIMENTO / IDADE', (row) => row.birth_date],
      ['EQUIPE', (row) => row.team],
      ['GÊNERO', (row) => genderLabel(row.ranking_category || row.category || '')],
      ['CATEGORIA', (row) => row.ranking_category || row.category],
      ['PROVA', (row) => row.event],
      ['MARCA', (row) => row.mark],
      ['LOCAL', (row) => row.event_location],
      ['DATA DA COMPETIÇÃO', (row) => row.event_date]
    ];

    results.append(createTable(columns, rows, 'Marcas do ranking', 'Resultados do ranking'));
    status.textContent = `${rows.length} registro${rows.length === 1 ? '' : 's'} encontrado${rows.length === 1 ? '' : 's'}.`;
    status.dataset.state = 'success';
    results.setAttribute('aria-busy', 'false');
  }

  async function loadRankingResults() {
    resultsRequest?.abort();
    resultsRequest = new AbortController();
    results.replaceChildren();
    status.textContent = 'Consultando registros...';
    status.dataset.state = 'loading';
    results.setAttribute('aria-busy', 'true');

    const rows = await requestRanking(
      'results',
      buildQuery({ extra: { per_page: 1000, melhor_marca: rankingMarkMode === 'best' ? 1 : 0 } }),
      resultsRequest.signal
    );
    renderRankingResults(rows.filter(rowMatchesFilters));
  }

  function renderComplementResults(rows) {
    complementContent.replaceChildren();
    if (!rows.length) {
      complementStatus.textContent = 'Nenhuma informação complementar encontrada para os filtros selecionados.';
      complementStatus.dataset.state = 'empty';
      complementContent.setAttribute('aria-busy', 'false');
      return;
    }

    const columns = [
      ['ATLETA', (row) => row.athlete || row.athlete_id],
      ['NASCIMENTO / IDADE', (row) => row.birth_date],
      ['EQUIPE', (row) => row.team],
      ['GÊNERO', (row) => genderLabel(row.ranking_category || row.category || '')],
      ['CATEGORIA', (row) => row.ranking_category || row.category],
      ['PROVA', (row) => row.event],
      ['MARCA', (row) => row.mark],
      ['DATA DA COMPETIÇÃO', (row) => row.event_date]
    ];
    complementContent.append(createTable(columns, rows, 'Informações complementares', 'Informações complementares dos resultados'));
    complementStatus.textContent = `${rows.length} registro${rows.length === 1 ? '' : 's'} encontrado${rows.length === 1 ? '' : 's'}.`;
    complementStatus.dataset.state = 'success';
    complementContent.setAttribute('aria-busy', 'false');
  }

  async function loadComplementResults() {
    resultsRequest?.abort();
    resultsRequest = new AbortController();
    complementContent.replaceChildren();
    complementStatus.textContent = 'Consultando informações complementares...';
    complementStatus.dataset.state = 'loading';
    complementContent.setAttribute('aria-busy', 'true');

    const rows = await requestRanking(
      'results',
      buildQuery({ extra: { per_page: 1000, melhor_marca: rankingMarkMode === 'best' ? 1 : 0 } }),
      resultsRequest.signal
    );
    renderComplementResults(rows.filter(rowMatchesFilters));
  }

  function renderHistoryOptions(names) {
    historyOptions.replaceChildren();
    activeHistoryOptionIndex = -1;

    const addOption = (value, label) => {
      const option = document.createElement('li');
      option.className = 'athlete-profile__athlete-option';
      option.id = `history-athlete-option-${historyOptions.children.length}`;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      option.dataset.value = value;
      option.textContent = label;
      historyOptions.append(option);
    };

    names.forEach((name) => addOption(name, name));

    if (!names.length) {
      const empty = document.createElement('li');
      empty.className = 'athlete-profile__athlete-empty';
      empty.setAttribute('role', 'status');
      empty.textContent = 'Nenhum atleta encontrado.';
      historyOptions.append(empty);
    }
  }

  function setHistoryListOpen(isOpen) {
    historyOptions.hidden = !isOpen;
    historySearch.setAttribute('aria-expanded', String(isOpen));
    historyToggle.setAttribute('aria-expanded', String(isOpen));
    historyToggle.setAttribute('aria-label', isOpen ? 'Ocultar nomes de atletas do histórico' : 'Mostrar nomes de atletas do histórico');
    if (!isOpen) historySearch.removeAttribute('aria-activedescendant');
  }

  function setActiveHistoryOption(index) {
    const options = historyOptions.querySelectorAll('[role="option"]');
    if (!options.length) return;

    activeHistoryOptionIndex = (index + options.length) % options.length;
    options.forEach((option, optionIndex) => {
      const isActive = optionIndex === activeHistoryOptionIndex;
      option.setAttribute('aria-selected', String(isActive));
      if (isActive) {
        historySearch.setAttribute('aria-activedescendant', option.id);
        option.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  function chooseHistoryAthlete(option) {
    if (!option) return;
    selectedHistoryAthlete = option.dataset.value;
    historySearch.value = option.dataset.value;
    setHistoryListOpen(false);
    loadHistoryResults().catch(showError);
  }

  async function fetchHistorySuggestions(term) {
    historySearchRequest?.abort();
    historySearchRequest = new AbortController();

    if (!term) {
      historySuggestions = [];
      renderHistoryOptions(historySuggestions);
      return;
    }

    const names = await requestRanking(
      'athletes',
      new URLSearchParams({
        filter: 'brasil',
        type: 'historico-atleta',
        q: term,
        per_page: 25
      }),
      historySearchRequest.signal
    );
    historySuggestions = names;
    renderHistoryOptions(names);
  }

  function renderHistoryResults(rows) {
    historyContent.replaceChildren();
    if (!rows.length) {
      historyStatus.textContent = 'Nenhum histórico encontrado para o atleta selecionado.';
      historyStatus.dataset.state = 'empty';
      historyContent.setAttribute('aria-busy', 'false');
      return;
    }

    const groups = new Map();
    rows.forEach((row) => {
      const event = row.event || 'Prova não informada';
      if (!groups.has(event)) groups.set(event, []);
      groups.get(event).push(row);
    });

    const sortedEvents = Array.from(groups.entries()).sort((left, right) => left[0].localeCompare(right[0], 'pt-BR'));

    sortedEvents.forEach(([event, eventRows]) => {
      const block = document.createElement('section');
      block.className = 'athlete-history__group';
      const title = document.createElement('h3');
      title.className = 'athlete-history__group-title';
      title.textContent = event;
      block.append(title);

      const hasAthletesColumn = eventRows.some((row) => Number(row.is_team) === 1 && row.athlete && row.athlete !== selectedHistoryAthlete);
      const columns = [
        ['Categoria', (row) => row.ranking_category || row.category],
        ['Ano', (row) => String(row.year ?? row.ranking_year ?? '').match(/\d{4}/)?.[0] || '—'],
        ['Marca', (row) => row.mark],
        ['Equipe', (row) => row.team],
        ...(hasAthletesColumn ? [['Atletas', (row) => row.athlete]] : []),
        ['Posição', (row) => row.position],
        ['Competição', (row) => row.ranking_competition || row.competition],
        ['Local', (row) => row.event_location],
        ['Data', (row) => row.event_date]
      ];

      block.append(createTable(columns, eventRows, `Histórico de ${event}`, `Histórico da prova ${event}`));
      historyContent.append(block);
    });

    historyStatus.textContent = `${rows.length} registro${rows.length === 1 ? '' : 's'} encontrado${rows.length === 1 ? '' : 's'} para ${selectedHistoryAthlete}.`;
    historyStatus.dataset.state = 'success';
    historyContent.setAttribute('aria-busy', 'false');
  }

  async function loadHistoryResults() {
    historyRequest?.abort();
    historyRequest = new AbortController();
    historyContent.replaceChildren();
    historyStatus.dataset.state = 'loading';

    if (!selectedHistoryAthlete) {
      historyStatus.textContent = 'Selecione um atleta para visualizar o histórico.';
      historyContent.setAttribute('aria-busy', 'false');
      return;
    }

    historyStatus.textContent = 'Consultando histórico...';
    historyContent.setAttribute('aria-busy', 'true');

    const rows = await requestRanking(
      'athletes/performance',
      new URLSearchParams({
        filter: 'brasil',
        type: 'historico-atleta',
        athlete: selectedHistoryAthlete,
        melhor_marca: historyMarkMode === 'best' ? '1' : '0',
        per_page: '1000'
      }),
      historyRequest.signal
    );
    renderHistoryResults(rows);
  }

  function loadActiveView() {
    if (activeView === 'history') return loadHistoryResults().catch(showError);
    if (!resultsVisible()) return null;
    const load = activeView === 'ranking' ? loadRankingResults : loadComplementResults;
    return load().catch(showError);
  }

  window.addEventListener('athlete-panel-change', (event) => {
    setActiveView(event.detail);
    loadActiveView();
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    loadActiveView();
  });

  controls.forEach((control) => {
    control.element.addEventListener('change', () => {
      synchronizeGenderAndCategory(control.key);
      refreshFilterOptions()
        .then(() => {
          setActiveView(activeView);
          if (activeView !== 'history') return loadActiveView();
          return null;
        })
        .catch(showError);
    });
  });

  markModeButtons.forEach((button) => {
    button.addEventListener('click', () => {
      if (!filtersComplete()) return;
      rankingMarkMode = button.dataset.markMode;
      marksChosen = true;
      setActiveView(activeView);
      loadActiveView();
    });
  });

  historyShortcut.addEventListener('click', () => {
    shortcutFocusPending = true;
    window.location.hash = 'resultado-historico';
  });

  rankingShortcut.addEventListener('click', () => {
    shortcutFocusPending = true;
    window.location.hash = 'resultado-ranking';
  });

  historyMarkModeButtons.forEach((button) => {
    button.addEventListener('click', () => {
      historyMarkMode = button.dataset.historyMarkMode;
      historyMarkModeButtons.forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
      if (activeView === 'history' || activeView === 'complement') loadHistoryResults().catch(showError);
    });
  });

  historySearch.addEventListener('focus', () => {
    renderHistoryOptions(historySuggestions);
    setHistoryListOpen(true);
  });

  historySearch.addEventListener('input', () => {
    selectedHistoryAthlete = '';
    fetchHistorySuggestions(historySearch.value.trim()).catch(showError);
    setHistoryListOpen(true);
  });

  historySearch.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHistoryListOpen(true);
      setActiveHistoryOption(activeHistoryOptionIndex + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveHistoryOption(activeHistoryOptionIndex - 1);
    } else if (event.key === 'Enter' && !historyOptions.hidden && activeHistoryOptionIndex >= 0) {
      event.preventDefault();
      chooseHistoryAthlete(historyOptions.querySelectorAll('[role="option"]')[activeHistoryOptionIndex]);
    } else if (event.key === 'Escape') {
      setHistoryListOpen(false);
    }
  });

  historyToggle.addEventListener('click', () => {
    const isOpen = historyToggle.getAttribute('aria-expanded') === 'true';
    if (isOpen) {
      setHistoryListOpen(false);
      historyToggle.focus();
      return;
    }

    fetchHistorySuggestions(historySearch.value.trim()).catch(showError);
    setHistoryListOpen(true);
    historySearch.focus();
  });

  historyOptions.addEventListener('mousedown', (event) => event.preventDefault());
  historyOptions.addEventListener('click', (event) => {
    const option = event.target.closest('[role="option"]');
    if (option) chooseHistoryAthlete(option);
  });

  document.addEventListener('click', (event) => {
    if (!historyPanel.contains(event.target)) setHistoryListOpen(false);
  });

  historyDownloadButton.addEventListener('click', () => {
    window.print();
  });

  refreshFilterOptions()
    .then(() => loadRankingResults())
    .catch(showError);
}

function initJuntosPodemosVideos() {
  const section = document.querySelector('.juntos-podemos-videos');
  if (!section) return;

  const content = section.querySelector('[data-slider-content]');
  const story = section.querySelector('[data-story]');
  const stage = section.querySelector('[data-stage]');
  const stageWrap = section.querySelector('.juntos-podemos-videos__stage-wrap');
  const mediaViewport = section.querySelector('[data-media-viewport]');
  const mediaPanel = section.querySelector('[data-media-panel]');
  const mainPlayer = section.querySelector('[data-video]');
  const mainSource = mainPlayer?.querySelector('source');
  const externalMedia = section.querySelector('[data-external-video]');
  const externalPoster = section.querySelector('[data-external-poster]');
  const externalFallback = section.querySelector('[data-external-fallback]');
  const externalLink = section.querySelector('[data-external-link]');
  const title = section.querySelector('[data-title]');
  const description = section.querySelector('[data-description]');
  const category = section.querySelector('[data-category]');
  const credit = section.querySelector('[data-credit]');
  const details = section.querySelector('[data-details]');
  const current = section.querySelector('[data-current]');
  const total = section.querySelector('[data-total]');
  const previousPoster = section.querySelector('[data-previous-poster]');
  const nextPoster = section.querySelector('[data-next-poster]');
  const previousLabel = section.querySelector('[data-previous-label]');
  const nextLabel = section.querySelector('[data-next-label]');
  const playButton = section.querySelector('[data-play]');
  const previousButton = section.querySelector('[data-previous]');
  const nextButton = section.querySelector('[data-next]');
  const autoplayToggle = section.querySelector('[data-autoplay-toggle]');
  const autoplayPauseIcon = section.querySelector('[data-autoplay-pause]');
  const autoplayPlayIcon = section.querySelector('[data-autoplay-play]');
  const mediaStatus = section.querySelector('[data-media-status]');
  const announcement = section.querySelector('[data-announcement]');
  const registeredStatus = section.querySelector('[data-registered-video-status]');
  const emptyState = section.querySelector('[data-empty-state]');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const requiredElements = [
    content, story, stage, stageWrap, mediaViewport, mediaPanel, mainPlayer, mainSource, externalMedia, externalPoster, externalFallback,
    externalLink, title, description, category, credit, details, current, total, previousPoster, nextPoster,
    previousLabel, nextLabel, playButton, previousButton, nextButton, autoplayToggle, autoplayPauseIcon, autoplayPlayIcon,
    mediaStatus, announcement, registeredStatus, emptyState
  ];
  if (requiredElements.some((element) => !element)) {
    console.error('Não foi possível iniciar o slider de vídeos: faltam elementos obrigatórios.');
    return;
  }

  const localVideos = window.UcaEditorialVideoData;
  if (!Array.isArray(localVideos) || localVideos.length === 0) {
    content.hidden = true;
    emptyState.hidden = false;
    setStatus(registeredStatus, 'Não foi possível carregar a lista local de vídeos.');
    console.error('Não foi possível iniciar o slider de vídeos: os dados locais estão indisponíveis.');
    return;
  }

  function setStatus(element, message) {
    element.textContent = message;
    element.hidden = !message;
  }

  let videos = [...localVideos];
  let activeIndex = 0;
  let storyTimerId = 0;
  let pointerFrame = 0;
  let pointerPosition = { x: 0, y: 0 };
  let touchStart = null;
  let transition = null;
  let autoplayTimer = null;
  let autoplayEnabled = !reducedMotion.matches;
  let autoplayHovered = false;
  let autoplayFocused = false;
  let autoplayVisible = !('IntersectionObserver' in window);
  const pendingNavigation = [];

  function syncAutoplay(delay = 5000) {
    window.clearTimeout(autoplayTimer);
    autoplayTimer = null;
    autoplayToggle.setAttribute('aria-pressed', String(autoplayEnabled));
    autoplayToggle.setAttribute('aria-label', autoplayEnabled
      ? 'Pausar rotação automática dos vídeos'
      : 'Iniciar rotação automática dos vídeos');
    autoplayPauseIcon.hidden = !autoplayEnabled;
    autoplayPlayIcon.hidden = autoplayEnabled;
    autoplayToggle.disabled = videos.length < 2;
    if (!autoplayEnabled || videos.length < 2 || !autoplayVisible || document.hidden
      || autoplayHovered || autoplayFocused || !mainPlayer.paused || transition) return;
    autoplayTimer = window.setTimeout(() => {
      autoplayTimer = null;
      showSlide(1, false);
    }, delay);
  }

  const formatDuration = (seconds) => {
    const minutes = Math.floor(seconds / 60);
    const remainder = seconds % 60;
    return `${minutes}:${String(remainder).padStart(2, '0')}`;
  };

  function setLayerPreview(image, label, video) {
    if (video.poster) {
      image.src = video.poster;
      image.hidden = false;
      label.hidden = true;
      return;
    }
    image.removeAttribute('src');
    image.hidden = true;
    label.textContent = video.title;
    label.hidden = false;
  }

  function updateLayers() {
    if (videos.length < 2) {
      previousPoster.removeAttribute('src');
      nextPoster.removeAttribute('src');
      previousPoster.hidden = true;
      nextPoster.hidden = true;
      previousLabel.hidden = true;
      nextLabel.hidden = true;
      return;
    }
    const previousIndex = (activeIndex - 1 + videos.length) % videos.length;
    const nextIndex = (activeIndex + 1) % videos.length;
    setLayerPreview(previousPoster, previousLabel, videos[previousIndex]);
    setLayerPreview(nextPoster, nextLabel, videos[nextIndex]);
  }

  function updateNavigation() {
    total.textContent = String(videos.length).padStart(2, '0');
    previousButton.disabled = videos.length < 2;
    nextButton.disabled = videos.length < 2;
  }

  function updateSlide(nextIndex, announceChange) {
    if (videos.length === 0) {
      content.hidden = true;
      emptyState.hidden = false;
      return;
    }

    activeIndex = (nextIndex + videos.length) % videos.length;
    const selected = videos[activeIndex];
    mainPlayer.pause();
    section.classList.remove('is-video-playing');
    mainPlayer.hidden = selected.kind === 'youtube';
    playButton.hidden = selected.kind === 'youtube';
    playButton.setAttribute('aria-label', `Reproduzir vídeo: ${selected.title}`);
    externalMedia.hidden = selected.kind !== 'youtube';
    mainSource.removeAttribute('src');
    mainSource.removeAttribute('type');
    mainPlayer.removeAttribute('poster');
    mainPlayer.setAttribute('aria-label', selected.title);

    if (selected.kind === 'youtube') {
      externalLink.href = selected.src;
      externalLink.setAttribute('aria-label', `Assistir no YouTube: ${selected.title}`);
      externalPoster.hidden = !selected.poster;
      externalPoster.alt = selected.poster ? `Prévia: ${selected.title}` : '';
      externalFallback.textContent = selected.title;
      externalFallback.hidden = Boolean(selected.poster);
      if (selected.poster) externalPoster.src = selected.poster;
      else externalPoster.removeAttribute('src');
      setStatus(mediaStatus, '');
    } else {
      externalPoster.removeAttribute('src');
      externalFallback.hidden = true;
      externalLink.removeAttribute('href');
      mainPlayer.poster = selected.poster || '';
      mainSource.src = selected.src;
      mainSource.type = selected.type || 'video/mp4';
      mainPlayer.load();
      setStatus(mediaStatus, 'Carregando vídeo…');
    }

    title.textContent = selected.title;
    title.classList.toggle('is-compact', selected.id === 'velocista-blumenau');
    description.textContent = selected.description || 'Conteúdo da comunidade UCA sobre Atletismo Master.';
    category.textContent = selected.category || 'Comunidade';
    credit.textContent = selected.credit || '';
    credit.hidden = !selected.credit;
    details.hidden = selected.kind === 'youtube';
    details.textContent = selected.kind === 'youtube' ? '' : selected.duration
      ? `Vídeo • ${formatDuration(selected.duration)}`
      : 'Vídeo cadastrado pela comunidade';
    current.textContent = String(activeIndex + 1).padStart(2, '0');
    section.dataset.tone = selected.tone || 'community';
    updateLayers();

    if (announceChange) {
      announcement.textContent = `Conteúdo ${activeIndex + 1} de ${videos.length}: ${selected.title}`;
    }
    story.classList.add('is-changing');
    window.clearTimeout(storyTimerId);
    storyTimerId = window.setTimeout(() => story.classList.remove('is-changing'), 240);
  }

  function captureMedia() {
    const snapshot = document.createElement('div');
    snapshot.className = 'juntos-podemos-videos__snapshot';
    snapshot.setAttribute('aria-hidden', 'true');
    snapshot.inert = true;

    if (!externalMedia.hidden) {
      snapshot.append(externalMedia.cloneNode(true));
    } else {
      const showFrame = mainPlayer.readyState >= 2 && mainPlayer.videoWidth &&
        (!mainPlayer.paused || mainPlayer.currentTime > 0 || !mainPlayer.poster);
      if (showFrame) {
        const frame = document.createElement('canvas');
        frame.width = mainPlayer.videoWidth;
        frame.height = mainPlayer.videoHeight;
        const context = frame.getContext('2d');
        if (context) {
          try {
            context.drawImage(mainPlayer, 0, 0, frame.width, frame.height);
            snapshot.append(frame);
          } catch (error) {
            console.warn('Não foi possível capturar o quadro do vídeo para a transição.', error);
          }
        } else {
          console.warn('Não foi possível preparar o quadro do vídeo para a transição.');
        }
      }
      if (!snapshot.firstChild && mainPlayer.poster) {
        const poster = document.createElement('img');
        poster.src = mainPlayer.poster;
        poster.alt = '';
        snapshot.append(poster);
      }
      if (!playButton.hidden) {
        const playIcon = playButton.cloneNode(true);
        playIcon.removeAttribute('data-play');
        snapshot.append(playIcon);
      }
    }
    return snapshot;
  }

  function showSlide(direction, announceChange = true) {
    if (videos.length < 2) return;
    window.clearTimeout(autoplayTimer);
    autoplayTimer = null;
    if (transition) {
      pendingNavigation.push({ direction, announceChange });
      return;
    }
    if (reducedMotion.matches || document.hidden) {
      updateSlide(activeIndex + direction, announceChange);
      syncAutoplay();
      return;
    }

    const transitionStartedAt = performance.now();
    const previousTop = stageWrap.getBoundingClientRect().top + window.scrollY;
    const snapshot = captureMedia();
    const snapshotViewport = mediaViewport.cloneNode(false);
    snapshotViewport.removeAttribute('data-media-viewport');
    snapshotViewport.classList.add('juntos-podemos-videos__viewport--snapshot');
    snapshotViewport.setAttribute('aria-hidden', 'true');
    snapshotViewport.inert = true;
    snapshotViewport.append(snapshot);
    stage.append(snapshotViewport);
    stage.classList.add('is-transitioning');
    const layers = Array.from(stage.querySelectorAll('[data-layer]'));
    const layerSnapshots = layers.map((layer) => {
      const copy = layer.cloneNode(true);
      copy.removeAttribute('data-layer');
      stage.append(copy);
      return copy;
    });
    const oldTitle = title.cloneNode(true);
    oldTitle.removeAttribute('data-title');
    oldTitle.classList.add('juntos-podemos-videos__title-snapshot');
    oldTitle.setAttribute('aria-hidden', 'true');
    title.parentElement.append(oldTitle);
    updateSlide(activeIndex + direction, announceChange);
    story.classList.remove('is-changing');
    mediaPanel.inert = true;

    const options = { duration: 700, easing: 'cubic-bezier(0.45, 0, 0.55, 1)' };
    const offset = previousTop - (stageWrap.getBoundingClientRect().top + window.scrollY);
    const alignment = offset ? stageWrap.animate([
      { transform: `translateY(${offset}px)` },
      { transform: 'translateY(0)' }
    ], options) : null;
    const outgoing = snapshotViewport.animate([
      { transform: 'translateY(0%) scale(1)', opacity: 1, filter: 'blur(0px)' },
      { transform: `translateY(${-direction * 20}%) scale(0.9)`, opacity: 0.65, filter: 'blur(2px)' },
      { transform: `translateY(${-direction * 45}%) scale(0.8)`, opacity: 0, filter: 'blur(0px)' }
    ], options);
    const incoming = mediaViewport.animate([
      { transform: `translateY(${direction * 45}%) scale(0.8)`, opacity: 0, filter: 'blur(2px)' },
      { transform: `translateY(${direction * 20}%) scale(0.9)`, opacity: 0.75, filter: 'blur(1px)' },
      { transform: 'translateY(0%) scale(1)', opacity: 1, filter: 'blur(0px)' }
    ], options);
    const layerAnimations = layers.flatMap((layer, index) => {
      const distance = index === 0 ? 20 : 36;
      const opacity = getComputedStyle(layer).opacity;
      return [
        layerSnapshots[index].animate([
          { transform: 'translateY(0)' },
          { transform: `translateY(${-direction * distance}%)`, opacity: 0 }
        ], options),
        layer.animate([
          { transform: `translateY(${direction * distance}%)`, opacity: 0 },
          { transform: 'translateY(0)', opacity }
        ], options)
      ];
    });
    const exitMask = direction > 0 ? 'inset(0 0 100% 0)' : 'inset(100% 0 0 0)';
    const entranceMask = direction > 0 ? 'inset(100% 0 0 0)' : 'inset(0 0 100% 0)';
    const titleAnimations = [
      oldTitle.animate([
        { transform: 'translateY(0)', opacity: 1, clipPath: 'inset(0 0 0 0)' },
        { transform: `translateY(${-direction * 20}%)`, opacity: 0, clipPath: exitMask, offset: 0.45 },
        { transform: `translateY(${-direction * 20}%)`, opacity: 0, clipPath: exitMask }
      ], options),
      title.animate([
        { transform: `translateY(${direction * 20}%)`, opacity: 0, clipPath: entranceMask },
        { transform: `translateY(${direction * 20}%)`, opacity: 0, clipPath: entranceMask, offset: 0.55 },
        { transform: 'translateY(0)', opacity: 1, clipPath: 'inset(0 0 0 0)' }
      ], options)
    ];
    transition = incoming;
    const finish = () => {
      if (transition !== incoming) return;
      outgoing.cancel();
      layerAnimations.forEach((animation) => animation.cancel());
      titleAnimations.forEach((animation) => animation.cancel());
      if (alignment) alignment.cancel();
      snapshotViewport.remove();
      layerSnapshots.forEach((layer) => layer.remove());
      oldTitle.remove();
      stage.classList.remove('is-transitioning');
      mediaPanel.inert = false;
      transition = null;
      autoplayHovered = autoplayHovered && mediaViewport.matches(':hover');
      const next = pendingNavigation.shift();
      if (next) showSlide(next.direction, next.announceChange);
      else syncAutoplay(Math.max(0, 5000 - (performance.now() - transitionStartedAt)));
    };
    incoming.onfinish = finish;
    incoming.oncancel = finish;
  }

  function getYouTubeId(url) {
    const youtubeHosts = ['youtube.com', 'www.youtube.com', 'm.youtube.com'];
    if (youtubeHosts.includes(url.hostname)) {
      if (url.pathname === '/watch') return url.searchParams.get('v') || '';
      return /^\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{11})$/.exec(url.pathname)?.[1] || '';
    }
    if (url.hostname === 'youtu.be') return /^\/([a-zA-Z0-9_-]{11})$/.exec(url.pathname)?.[1] || '';
    return '';
  }

  function registeredVideo(video, index) {
    if (!video || typeof video.title !== 'string' || typeof video.url !== 'string') {
      throw new Error('A lista contém um vídeo inválido.');
    }

    const uploaded = /^\/video-files\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(mp4|webm|mov)$/.exec(video.url);
    const publicSnapshot = Boolean(document.querySelector('meta[name="uca-public-data"]'));
    const url = uploaded
      ? new URL(video.url, publicSnapshot ? window.location.href : window.UcaAdminAuth.apiUrl('/'))
      : new URL(video.url);
    if (!uploaded && (url.protocol !== 'https:' || url.username || url.password)) {
      throw new Error('O link de um vídeo é inválido.');
    }

    const youtubeId = getYouTubeId(url);
    const youtube = Boolean(youtubeId);
    if (!youtube && !uploaded && !/\.mp4$/i.test(url.pathname)) {
      throw new Error('O link de um vídeo é inválido.');
    }

    return {
      id: `registered-${video.id || `${index}-${url.href}`}`,
      title: video.title,
      description: typeof video.description === 'string' ? video.description : '',
      category: youtube ? 'YouTube' : 'Comunidade',
      tone: 'community',
      duration: null,
      src: url.href,
      poster: youtubeId ? `https://img.youtube.com/vi/${youtubeId}/hqdefault.jpg` : '',
      type: uploaded
        ? { mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime' }[uploaded[1]]
        : 'video/mp4',
      kind: youtube ? 'youtube' : 'registered'
    };
  }

  updateNavigation();
  updateSlide(0, false);
  previousButton.addEventListener('click', () => showSlide(-1));
  nextButton.addEventListener('click', () => showSlide(1));
  autoplayToggle.addEventListener('click', () => {
    autoplayEnabled = !autoplayEnabled;
    syncAutoplay();
  });
  mediaViewport.addEventListener('pointerenter', (event) => {
    if (event.pointerType !== 'mouse') return;
    autoplayHovered = true;
    syncAutoplay();
  });
  mediaViewport.addEventListener('pointerleave', (event) => {
    if (event.pointerType !== 'mouse') return;
    autoplayHovered = false;
    syncAutoplay();
  });
  section.addEventListener('focusin', (event) => {
    autoplayFocused = event.target !== autoplayToggle && event.target.matches(':focus-visible');
    syncAutoplay();
  });
  section.addEventListener('focusout', (event) => {
    if (section.contains(event.relatedTarget)) return;
    autoplayFocused = false;
    syncAutoplay();
  });

  mainPlayer.addEventListener('loadeddata', () => setStatus(mediaStatus, ''));
  playButton.addEventListener('click', () => {
    mainPlayer.play().catch((error) => {
      if (mainPlayer.paused) section.classList.remove('is-video-playing');
      console.error('Não foi possível reproduzir o vídeo.', error);
      setStatus(mediaStatus, 'Não foi possível reproduzir este vídeo. Tente novamente.');
      syncAutoplay();
    });
  });
  mainPlayer.addEventListener('play', () => {
    section.classList.add('is-video-playing');
    syncAutoplay();
  });
  mainPlayer.addEventListener('playing', () => {
    if (document.activeElement === playButton) mainPlayer.focus({ preventScroll: true });
    playButton.hidden = true;
  });
  mainPlayer.addEventListener('pause', () => {
    if (mainPlayer.paused) section.classList.remove('is-video-playing');
    if (!mainPlayer.hidden) playButton.hidden = false;
    syncAutoplay();
  });
  mainPlayer.addEventListener('ended', () => {
    section.classList.remove('is-video-playing');
    syncAutoplay();
  });
  mainPlayer.addEventListener('error', () => {
    section.classList.remove('is-video-playing');
    if (!mainPlayer.hidden) {
      setStatus(mediaStatus, 'Não foi possível carregar este vídeo. Tente outro conteúdo ou recarregue a página.');
    }
    syncAutoplay();
  });
  externalPoster.addEventListener('error', () => {
    if (!externalMedia.hidden) {
      externalPoster.hidden = true;
      externalFallback.hidden = false;
    }
  });
  externalPoster.addEventListener('load', () => {
    if (!externalMedia.hidden) {
      externalPoster.hidden = false;
      externalFallback.hidden = true;
    }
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
  });

  function addSwipeNavigation(element) {
    element.addEventListener('touchstart', (event) => {
      if (event.target.closest('button, a, video')) return;
      const touch = event.changedTouches[0];
      if (touch) touchStart = { x: touch.clientX, y: touch.clientY };
    }, { passive: true });

    element.addEventListener('touchmove', (event) => {
      if (!touchStart) return;
      const touch = event.changedTouches[0];
      if (!touch) return;
      const deltaX = touch.clientX - touchStart.x;
      const deltaY = touch.clientY - touchStart.y;
      if (Math.abs(deltaX) > 12 && Math.abs(deltaX) > Math.abs(deltaY)) event.preventDefault();
    }, { passive: false });

    element.addEventListener('touchend', (event) => {
      if (!touchStart) return;
      const touch = event.changedTouches[0];
      const start = touchStart;
      touchStart = null;
      if (!touch) return;
      const deltaX = touch.clientX - start.x;
      const deltaY = touch.clientY - start.y;
      if (Math.abs(deltaX) > 52 && Math.abs(deltaX) > Math.abs(deltaY)) {
        showSlide(deltaX < 0 ? 1 : -1);
      }
    }, { passive: true });

    element.addEventListener('touchcancel', () => { touchStart = null; }, { passive: true });
  }

  addSwipeNavigation(stage);
  addSwipeNavigation(story);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && transition) transition.finish();
    syncAutoplay();
  });
  reducedMotion.addEventListener('change', (event) => {
    if (event.matches && transition) transition.finish();
    if (event.matches) autoplayEnabled = false;
    syncAutoplay();
  });
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      autoplayVisible = entries.some((entry) => entry.isIntersecting);
      syncAutoplay();
    }, { threshold: 0.25 });
    observer.observe(section);
  } else syncAutoplay();

  let galleryRequest = 0;
  async function loadRegisteredVideos() {
    const request = ++galleryRequest;
    try {
      if (!window.UcaAdminAuth) throw new Error('O módulo de acesso não está disponível.');
      const response = await window.UcaAdminAuth.request(window.UcaAdminAuth.apiUrl('/videos'), {
        headers: { Accept: 'application/json' }, cache: 'no-store'
      });
      if (!response.ok) throw new Error(`A API respondeu com o status ${response.status}.`);
      const registered = await response.json();
      if (!Array.isArray(registered)) throw new Error('A lista de vídeos recebida é inválida.');
      if (request !== galleryRequest) return;
      const currentVideo = videos[activeIndex];
      const currentId = currentVideo?.id;
      videos = [...localVideos, ...registered.map(registeredVideo)];
      const selectedIndex = videos.findIndex((video) => video.id === currentId);
      activeIndex = selectedIndex < 0 ? 0 : selectedIndex;
      updateNavigation();
      const selected = videos[activeIndex];
      if (selectedIndex < 0 || selected.src !== currentVideo.src ||
          selected.title !== currentVideo.title || selected.description !== currentVideo.description) {
        updateSlide(activeIndex, false);
      }
      else updateLayers();
      syncAutoplay();
      setStatus(registeredStatus, '');
    } catch (error) {
      if (request !== galleryRequest) return;
      console.error('Não foi possível carregar os vídeos cadastrados.', error);
      setStatus(registeredStatus, 'Não foi possível carregar os vídeos cadastrados. Verifique a conexão e tente novamente.');
    }
  }
  window.addEventListener('uca-videos-change', loadRegisteredVideos);
  loadRegisteredVideos();
}

function initVideoRegistration() {
  const form = document.getElementById('videoRegistrationForm');
  if (!form) return;
  const status = form.querySelector('[role="status"]');
  const linkField = form.querySelector('[data-video-link]');
  const linkInput = form.elements.namedItem('url');
  const uploadField = form.querySelector('[data-video-upload]');
  const fileInput = form.elements.namedItem('file');
  const fileInfo = form.querySelector('[data-video-file-info]');
  const removeFile = form.querySelector('[data-video-file-remove]');
  const progressWrap = form.querySelector('[data-video-progress]');
  const progress = form.querySelector('progress');
  const progressText = form.querySelector('[data-video-progress-text]');
  const maximumFileSize = 50 * 1024 * 1024;

  function updateSource() {
    const upload = form.elements.namedItem('videoSource').value === 'upload';
    linkField.hidden = upload;
    linkInput.disabled = upload;
    linkInput.required = !upload;
    uploadField.hidden = !upload;
    fileInput.disabled = !upload;
    fileInput.required = false;
    progressWrap.hidden = true;
  }

  function updateFileInfo() {
    const file = fileInput.files?.[0];
    const size = file && (file.size < 1024
      ? `${file.size} bytes`
      : file.size < 1024 * 1024
        ? `${(file.size / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} KB`
        : `${(file.size / (1024 * 1024)).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} MB`);
    fileInfo.textContent = file
      ? `${file.name} — ${size}`
      : 'Nenhum arquivo selecionado.';
    removeFile.hidden = !file;
  }

  form.querySelectorAll('[name="videoSource"]').forEach((input) => input.addEventListener('change', updateSource));
  form.querySelector('[data-video-file-select]').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', updateFileInfo);
  removeFile.addEventListener('click', () => {
    fileInput.value = '';
    updateFileInfo();
  });
  updateSource();

  form.addEventListener('input', () => {
    status.textContent = '';
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const upload = form.elements.namedItem('videoSource').value === 'upload';
    const file = fileInput.files?.[0];
    if (upload && (!file || !/\.(mp4|webm|mov)$/i.test(file.name) || !file.size || file.size > maximumFileSize)) {
      status.textContent = 'Selecione um arquivo MP4, WebM ou MOV de até 50 MB.';
      form.querySelector('[data-video-file-select]').focus();
      return;
    }
    const controls = [...form.querySelectorAll('input, textarea, button')];
    const disabledStates = controls.map((control) => control.disabled);
    controls.forEach((control) => { control.disabled = true; });
    status.textContent = 'Salvando vídeo...';
    try {
      if (!window.UcaAdminAuth) throw new Error('O módulo de acesso não está disponível.');
      let response;
      if (upload) {
        const body = new FormData();
        body.append('title', form.elements.namedItem('title').value);
        body.append('description', form.elements.namedItem('description').value);
        body.append('file', file);
        progress.removeAttribute('value');
        progressText.textContent = 'Enviando...';
        progressWrap.hidden = false;
        response = await window.UcaAdminAuth.upload(window.UcaAdminAuth.apiUrl('/videos/upload'), body, (loaded, total) => {
          const percent = Math.round(loaded * 100 / total);
          progress.value = percent;
          progressText.textContent = percent === 100 ? 'Enviado; salvando vídeo...' : `${percent}%`;
        });
      } else {
        response = await window.UcaAdminAuth.request(window.UcaAdminAuth.apiUrl('/videos'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
          title: form.elements.namedItem('title').value,
          url: linkInput.value,
          description: form.elements.namedItem('description').value
          })
        });
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || `A API respondeu com o status ${response.status}.`);
      form.reset();
      updateFileInfo();
      status.textContent = 'Vídeo salvo. Consulte a galeria de vídeos.';
      window.dispatchEvent(new Event('uca-videos-change'));
    } catch (error) {
      console.error('Não foi possível salvar o vídeo.', error);
      status.textContent = `Não foi possível salvar o vídeo: ${error.message}`;
    } finally {
      controls.forEach((control, index) => { control.disabled = disabledStates[index]; });
      updateSource();
    }
  });

  form.querySelector('[data-video-registration-cancel]').addEventListener('click', () => {
    form.reset();
    updateSource();
    updateFileInfo();
    status.textContent = '';
    window.location.hash = 'home';
  });
}

async function readPhotoResponse(response) {
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    if (response.status === 404) {
      throw new Error('A API de fotos não foi encontrada. Reinicie o projeto com npm run dev.');
    }
    throw new Error(`A API retornou uma resposta inesperada (HTTP ${response.status}). Verifique a galeria antes de tentar novamente.`);
  }
  let result;
  try {
    result = await response.json();
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw new Error(`A API retornou dados inválidos (HTTP ${response.status}). Verifique a galeria antes de tentar novamente.`);
  }
  if (!response.ok) throw new Error(result?.message || `A API respondeu com o status ${response.status}.`);
  return result;
}

function initPhotoRegistration() {
  const form = document.getElementById('photoRegistrationForm');
  if (!form) return;
  const page = form.closest('[data-view="cadastro-foto"]');
  const status = form.querySelector('[role="status"]');
  const fileInput = form.elements.namedItem('file');
  const distanceInput = form.elements.namedItem('distance');
  const competitionInput = form.elements.namedItem('competition');
  const submit = form.querySelector('[data-photo-submit]');
  const heading = page.querySelector('[data-photo-form-heading]');
  const help = page.querySelector('#photo-file-help');
  const list = page.querySelector('[data-photo-list]');
  const listStatus = page.querySelector('[data-photo-list-status]');
  const retry = page.querySelector('[data-photo-list-retry]');
  const dialog = page.querySelector('.photo-manager__dialog');
  const deleteDescription = dialog.querySelector('[data-photo-delete-description]');
  const deleteStatus = dialog.querySelector('[data-photo-delete-status]');
  const deleteConfirm = dialog.querySelector('[data-photo-delete-confirm]');
  const deleteCancel = dialog.querySelector('[data-photo-delete-cancel]');
  let editing = null;
  let deleting = null;
  let busy = false;
  let listRequest = 0;

  function resetForm() {
    editing = null;
    form.reset();
    fileInput.required = true;
    distanceInput.required = true;
    competitionInput.required = true;
    submit.textContent = 'Adicionar à galeria';
    heading.textContent = 'Adicione uma foto à galeria:';
    help.replaceChildren('Selecione a imagem da conquista', document.createElement('br'),
      'JPG, PNG ou WEBP (até 2 MB)');
  }

  function reloadAfterChange(message) {
    try {
      sessionStorage.setItem('uca-photo-management-result', message);
    } catch (error) {
      console.warn('Não foi possível preservar a mensagem de confirmação.', error);
    }
    window.location.reload();
  }

  function renderPhotos(photos) {
    list.replaceChildren();
    for (const photo of photos) {
      if (!photo || typeof photo.id !== 'string' || typeof photo.event !== 'string'
        || typeof photo.date !== 'string' || typeof photo.image !== 'string'
        || (photo.entity !== undefined && typeof photo.entity !== 'string')
        || (photo.distance !== undefined && typeof photo.distance !== 'string')
        || (photo.competition !== undefined && typeof photo.competition !== 'string')
        || !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(photo.image)) {
        throw new Error('A lista contém dados de fotografia inválidos.');
      }
      const item = document.createElement('li');
      item.className = 'photo-manager__item';
      const image = document.createElement('img');
      image.src = photo.image;
      image.alt = '';
      image.loading = 'lazy';
      const details = document.createElement('div');
      details.className = 'photo-manager__details';
      const name = document.createElement('h3');
      name.textContent = photo.entity || 'Entidade não informada';
      const event = document.createElement('p');
      event.textContent = photo.event;
      const distance = document.createElement('p');
      distance.textContent = photo.distance || '';
      const competition = document.createElement('p');
      competition.textContent = photo.competition || '';
      const date = document.createElement('p');
      date.textContent = `Ano: ${photo.date.slice(0, 4)}`;
      details.append(name, event);
      if (photo.distance) details.append(distance);
      if (photo.competition) details.append(competition);
      details.append(date);
      const actions = document.createElement('div');
      actions.className = 'photo-manager__actions';
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'button button--secondary';
      edit.textContent = 'Editar';
      edit.setAttribute('aria-label', `Editar fotografia de ${photo.entity || 'entidade não informada'}: ${photo.event}`);
      edit.addEventListener('click', () => {
        editing = photo;
        form.reset();
        form.elements.namedItem('entity').value = photo.entity || '';
        form.elements.namedItem('event').value = photo.event;
        distanceInput.value = photo.distance || '';
        competitionInput.value = photo.competition || '';
        distanceInput.required = Boolean(photo.distance || photo.competition);
        competitionInput.required = distanceInput.required;
        form.elements.namedItem('date').value = photo.date.slice(0, 4);
        fileInput.required = false;
        submit.textContent = 'Salvar alterações';
        heading.textContent = 'Editar fotografia:';
        help.textContent = 'Selecione uma nova imagem para substituí-la ou deixe o campo vazio para manter a atual.';
        status.textContent = '';
        form.elements.namedItem('entity').focus();
      });
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'button button--secondary';
      remove.textContent = 'Excluir';
      remove.setAttribute('aria-label', `Excluir fotografia de ${photo.entity || 'entidade não informada'}: ${photo.event}`);
      remove.addEventListener('click', () => {
        deleting = photo;
        deleteDescription.textContent = `Excluir a fotografia de ${photo.entity || 'entidade não informada'} — ${photo.event} (${photo.date.slice(0, 4)})? Esta ação não pode ser desfeita.`;
        deleteStatus.textContent = '';
        dialog.showModal();
        deleteCancel.focus();
      });
      actions.append(edit, remove);
      item.append(image, details, actions);
      list.append(item);
    }
    listStatus.textContent = photos.length ? '' : 'Nenhuma fotografia cadastrada. Adicione a primeira usando o formulário acima.';
  }

  async function loadPhotoList() {
    const requestId = ++listRequest;
    listStatus.textContent = 'Carregando fotografias...';
    retry.hidden = true;
    try {
      if (!window.UcaAdminAuth) throw new Error('O módulo de acesso não está disponível.');
      const response = await window.UcaAdminAuth.request(window.UcaAdminAuth.apiUrl('/fotos'), {
        headers: { Accept: 'application/json' }, cache: 'no-store'
      });
      const photos = await readPhotoResponse(response);
      if (!Array.isArray(photos)) throw new Error('A lista de fotografias recebida é inválida.');
      if (requestId !== listRequest) return false;
      renderPhotos(photos);
      return true;
    } catch (error) {
      console.error('Não foi possível carregar as fotografias cadastradas.', error);
      if (requestId !== listRequest) return false;
      list.replaceChildren();
      listStatus.textContent = `Não foi possível carregar as fotografias: ${error.message}`;
      retry.hidden = false;
      return false;
    }
  }

  retry.addEventListener('click', loadPhotoList);
  deleteCancel.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', (event) => { if (busy) event.preventDefault(); });
  dialog.addEventListener('close', () => { deleting = null; });
  deleteConfirm.addEventListener('click', async () => {
    if (!deleting || busy) return;
    busy = true;
    deleteConfirm.disabled = true;
    deleteCancel.disabled = true;
    deleteStatus.textContent = 'Excluindo fotografia...';
    let committed = false;
    try {
      const response = await window.UcaAdminAuth.request(
        window.UcaAdminAuth.apiUrl(`/fotos/${encodeURIComponent(deleting.id)}`), { method: 'DELETE' }
      );
      await readPhotoResponse(response);
      committed = true;
      reloadAfterChange('Fotografia excluída da galeria.');
    } catch (error) {
      console.error('Não foi possível excluir a fotografia.', error);
      deleteStatus.textContent = `Não foi possível excluir a fotografia: ${error.message}`;
    } finally {
      if (!committed) {
        busy = false;
        deleteConfirm.disabled = false;
        deleteCancel.disabled = false;
      }
    }
  });

  try {
    const message = sessionStorage.getItem('uca-photo-management-result');
    if (message) {
      status.textContent = message;
      sessionStorage.removeItem('uca-photo-management-result');
    }
  } catch (error) {
    console.warn('Não foi possível recuperar a mensagem de confirmação.', error);
  }
  function loadPhotoListForRoute() {
    if (window.location.hash === '#cadastro-foto') loadPhotoList();
  }
  window.addEventListener('hashchange', loadPhotoListForRoute);
  loadPhotoListForRoute();

  form.addEventListener('input', () => { status.textContent = ''; });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    if (!form.reportValidity()) return;
    if (Boolean(distanceInput.value.trim()) !== Boolean(competitionInput.value.trim())) {
      status.textContent = 'Informe a prova e a competição.';
      (distanceInput.value.trim() ? competitionInput : distanceInput).focus();
      return;
    }
    const file = fileInput.files?.[0];
    if ((!editing && !file) || (file && (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
      || !file.size || file.size > 2 * 1024 * 1024))) {
      status.textContent = 'Selecione uma foto JPG, PNG ou WEBP de até 2 MB.';
      fileInput.focus();
      return;
    }

    busy = true;
    const controls = [...form.querySelectorAll('input, textarea, button'), ...list.querySelectorAll('button')];
    const disabledStates = controls.map((control) => control.disabled);
    controls.forEach((control) => { control.disabled = true; });
    status.textContent = 'Salvando foto...';
    let committed = false;
    try {
      const image = file ? await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.addEventListener('load', () => {
          if (typeof reader.result !== 'string') {
            reject(new Error('Não foi possível processar a foto.'));
            return;
          }
          resolve(reader.result);
        }, { once: true });
        reader.addEventListener('error', () => reject(new Error('Não foi possível ler a foto.')), { once: true });
        reader.readAsDataURL(file);
      }) : undefined;
      if (!window.UcaAdminAuth) throw new Error('O módulo de acesso não está disponível.');
      const url = editing ? `/fotos/${encodeURIComponent(editing.id)}` : '/fotos';
      const response = await window.UcaAdminAuth.request(window.UcaAdminAuth.apiUrl(url), {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          entity: form.elements.namedItem('entity').value,
          event: form.elements.namedItem('event').value,
          ...(distanceInput.value.trim() && competitionInput.value.trim()
            ? { distance: distanceInput.value, competition: competitionInput.value } : {}),
          date: form.elements.namedItem('date').value,
          image
        })
      });
      const result = await readPhotoResponse(response);
      if (editing) {
        committed = true;
        reloadAfterChange('Alterações salvas na galeria.');
        return;
      }
      const update = { photo: result, updated: false };
      window.dispatchEvent(new CustomEvent('uca-photo-added', { detail: update }));
      resetForm();
      const listUpdated = await loadPhotoList();
      status.textContent = update.updated && listUpdated
        ? 'Foto salva e adicionada à galeria.'
        : 'Foto salva, mas não foi possível atualizar a galeria ou a lista. Recarregue a página.';
    } catch (error) {
      console.error('Não foi possível salvar a foto.', error);
      status.textContent = `Não foi possível salvar a foto: ${error.message}`;
    } finally {
      if (!committed) {
        busy = false;
        controls.forEach((control, index) => { control.disabled = disabledStates[index]; });
      }
    }
  });

  form.querySelector('[data-photo-registration-cancel]').addEventListener('click', () => {
    const wasEditing = Boolean(editing);
    resetForm();
    status.textContent = '';
    if (wasEditing) {
      submit.focus();
    } else {
      window.location.hash = 'home';
    }
  });
}

function renderGalleryEntity(element, name) {
  element.hidden = !name.trim();
  if (element.hidden) return;
  const parts = name.match(/^(.*?)\s*(\([^()]*\))$/);
  const strong = document.createElement('strong');
  strong.textContent = parts ? parts[1] : name;
  const suffix = parts ? ` | ${parts[2].slice(1, -1)}` : '';
  element.replaceChildren(strong, document.createTextNode(suffix));
}

function getGalleryHighlight(card) {
  if (card.dataset.photoId !== '415cc65e-1302-4e45-8fa7-a2a6235d0e6e' || card.dataset.date !== '2026') return null;
  const person = card.dataset.entity.match(/^(.*?)\s*\((categoria 45 anos)\)$/i);
  const event = card.dataset.event.match(/^Campeão dos (\d[\d.]*m e \d[\d.]*m) de Marcha Atlética no (18º Troféu Brasil de Atletismo Máster) e (Campeonato Catarinense Master)\.$/i);
  if (!person || !event) return null;
  return {
    entity: `${person[1]} | ${person[2]}`.toLocaleUpperCase('pt-BR'),
    title: 'CAMPEÃO NA MARCHA ATLÉTICA',
    distances: event[1].replace(/(\d)m\b/g, '$1 m'),
    competition: event[2].replace(/Máster/i, 'Master'),
    championship: `E ${event[3]}`
  };
}

function initGalleryCarousel() {
  const stage = document.querySelector('[data-gallery-carousel]');
  const track = stage?.querySelector('[data-gallery-track]');
  const set = track?.querySelector('[data-gallery-set]');

  if (!stage || !track || !set) return;

  const cards = Array.from(set.children);
  const cardsViewport = stage.querySelector('[data-gallery-swipe]');
  const backgroundLayers = Array.from(stage.querySelectorAll('[data-gallery-background-layer]'));
  const book = stage.querySelector('[data-gallery-book]');
  const photoPage = stage.querySelector('[data-gallery-photo-page]');
  const pageImage = stage.querySelector('[data-gallery-page-image]');
  const pageControls = stage.querySelector('[data-gallery-controls]');
  const previousButton = stage.querySelector('[data-gallery-previous]');
  const nextButton = stage.querySelector('[data-gallery-next]');
  const pagePosition = stage.querySelector('[data-gallery-position]');
  const entity = stage.querySelector('[data-gallery-entity]');
  const title = stage.querySelector('[data-gallery-title]');
  const distances = stage.querySelector('[data-gallery-distances]');
  const competitions = stage.querySelector('[data-gallery-competitions]');
  const category = stage.querySelector('[data-gallery-category]');
  const measureTitle = stage.querySelector('[data-gallery-measure-title]');
  const measureYear = stage.querySelector('[data-gallery-measure-year]');
  const copy = stage.querySelector('.card-marquee__copy');
  const status = stage.querySelector('[data-gallery-status]');
  const emptyMessage = stage.querySelector('[data-gallery-empty]');
  const highlightButton = stage.querySelector('[data-gallery-highlight-open]');
  const highlightDialog = stage.querySelector('[data-gallery-highlight]');
  const highlightImage = stage.querySelector('[data-gallery-highlight-image]');
  const highlightContent = stage.querySelector('[data-gallery-highlight-content]');
  const highlightClose = stage.querySelector('[data-gallery-highlight-close]');
  const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const movementDuration = 1000;
  const pageTurnDuration = 3200;
  const stripDuration = 600;
  const backgroundTransitionDuration = 520;
  const holdDuration = 3500;
  let currentIndex = 0;
  let isTurning = false;
  let activePageAnimations = [];
  let swipeStart = null;
  let nextIndex = 0;
  let activeBackgroundIndex = Math.max(0, backgroundLayers.findIndex((layer) => layer.classList.contains('is-active')));
  let backgroundRequestId = 0;
  let activeCycle = null;
  let holdTimer = 0;
  let holdStartedAt = 0;
  let holdRemaining = holdDuration;
  let scrollTimer = 0;
  let programmaticScrollTimer = 0;
  let programmaticScrollIndex = null;
  let isPreparing = false;
  let pendingIndex = null;
  let isVisible = false;
  let isPageVisible = !document.hidden;
  let isHovered = false;
  let isFocused = false;
  let isDragging = false;
  let isHighlightOpen = false;
  let highlightClosing = null;
  let shouldPlay = false;

  if (!book || !photoPage || !pageImage || !pageControls || !previousButton || !nextButton || !pagePosition) {
    console.error('Não foi possível iniciar o livro de fotos da galeria.');
    return;
  }

  if (!highlightButton || !highlightDialog || !highlightImage || !highlightContent || !highlightClose) {
    console.error('Não foi possível iniciar a visualização de destaque da galeria.');
  }

  function modulo(value, divisor) {
    return ((value % divisor) + divisor) % divisor;
  }

  function ensureImageReady(image) {
    if (!image) return Promise.reject(new Error('A imagem da galeria não foi encontrada.'));

    const loaded = image.complete
      ? Promise.resolve()
      : new Promise((resolve, reject) => {
        const onLoad = () => {
          image.removeEventListener('error', onError);
          resolve();
        };
        const onError = () => {
          image.removeEventListener('load', onLoad);
          reject(new Error('Falha ao carregar a imagem da galeria.'));
        };
        image.addEventListener('load', onLoad, { once: true });
        image.addEventListener('error', onError, { once: true });
      });

    return loaded.then(() => {
      if (image.naturalWidth === 0) {
        throw new Error('Falha ao carregar a imagem da galeria.');
      }
      return typeof image.decode === 'function' ? image.decode() : undefined;
    });
  }

  function updateImageStatus(image) {
    if (!status) return;
    const failed = image.complete && image.naturalWidth === 0;
    status.hidden = !failed;
    status.textContent = failed
      ? 'A foto atual não carregou. Use os controles para tentar outra página.'
      : '';
  }

  function reportBackgroundError(requestId, error) {
    if (requestId !== backgroundRequestId) return;
    console.error('Não foi possível atualizar o fundo da galeria; a imagem anterior foi mantida.', error);
    if (status) {
      status.hidden = false;
      status.textContent = 'Não foi possível atualizar o fundo. A fotografia anterior foi mantida.';
    }
  }

  function waitForOpacityTransition(element) {
    return new Promise((resolve) => {
      let timeout = 0;

      function finish(event) {
        if (event && (event.target !== element || event.propertyName !== 'opacity')) return;
        window.clearTimeout(timeout);
        element.removeEventListener('transitionend', finish);
        resolve();
      }

      element.addEventListener('transitionend', finish);
      timeout = window.setTimeout(() => finish(), backgroundTransitionDuration + 100);
    });
  }

  function resetBackgroundLayers() {
    stage.classList.add('is-resetting');
    backgroundLayers.forEach((layer, index) => {
      layer.classList.toggle('is-active', index === activeBackgroundIndex);
    });
    void stage.offsetWidth;
    stage.classList.remove('is-resetting');
  }

  async function updateGalleryBackground(image, animate = true) {
    if (!image || backgroundLayers.length < 2) return;
    const source = image.currentSrc || image.src;
    const requestId = ++backgroundRequestId;
    const activeLayer = backgroundLayers[activeBackgroundIndex];
    if (!source || (activeLayer && (activeLayer.currentSrc || activeLayer.src) === source)) return;

    const nextIndex = activeBackgroundIndex === 0 ? 1 : 0;
    const nextLayer = backgroundLayers[nextIndex];
    if ((nextLayer.currentSrc || nextLayer.src) !== source) nextLayer.src = source;

    try {
      await ensureImageReady(nextLayer);
    } catch (error) {
      reportBackgroundError(requestId, error);
      return;
    }

    if (requestId !== backgroundRequestId) return;

    if (animate && !motionPreference.matches) {
      nextLayer.classList.add('is-active');
      await waitForOpacityTransition(nextLayer);
      if (requestId !== backgroundRequestId) return;
    } else {
      stage.classList.add('is-resetting');
      nextLayer.classList.add('is-active');
      activeLayer?.classList.remove('is-active');
      activeBackgroundIndex = nextIndex;
      void stage.offsetWidth;
      stage.classList.remove('is-resetting');
      return;
    }

    activeLayer?.classList.remove('is-active');
    nextLayer.classList.add('is-active');
    activeBackgroundIndex = nextIndex;
  }

  function setCurrentCard(index) {
    if (!cards.length) return;
    currentIndex = modulo(index, cards.length);
    const image = cards[currentIndex].querySelector('img');
    const [year, month, day] = cards[currentIndex].dataset.date.split('-');
    const event = cards[currentIndex].dataset.event;
    const formattedDate = month && day ? `${day}/${month}/${year}` : year;
    const distance = cards[currentIndex].dataset.distance || '';
    const competition = cards[currentIndex].dataset.competition || '';
    const highlight = distance || competition ? null : getGalleryHighlight(cards[currentIndex]);
    const displayTitle = highlight ? highlight.title : event;
    copy?.classList.add('is-athlete-highlight');
    copy?.classList.toggle('is-long-title', displayTitle.length > 80);
    if (entity) {
      if (highlight) {
        entity.hidden = false;
        entity.textContent = highlight.entity;
      } else {
        renderGalleryEntity(entity, cards[currentIndex].dataset.entity || '');
      }
    }
    if (title) title.textContent = displayTitle;
    if (distances) {
      distances.hidden = !distance && !highlight;
      distances.textContent = distance || (highlight ? highlight.distances : '');
    }
    if (competitions) {
      competitions.hidden = !competition && !highlight;
      if (competition) {
        competitions.textContent = competition;
      } else if (highlight) {
        competitions.replaceChildren(document.createTextNode(highlight.competition), document.createElement('br'),
          document.createTextNode(highlight.championship));
      } else {
        competitions.replaceChildren();
      }
    }
    if (category) category.textContent = formattedDate;
    if (measureTitle) measureTitle.textContent = event;
    if (measureYear) measureYear.textContent = formattedDate;
    if (pageImage && image) {
      pageImage.src = image.currentSrc || image.src;
      pageImage.alt = image.alt;
    }
    if (book) book.hidden = false;
    if (emptyMessage) emptyMessage.hidden = true;
    if (status) status.hidden = true;
    if (image) updateImageStatus(image);
    updateBookControls();
    cards.forEach((card, index) => {
      const isCurrent = index === currentIndex;
      card.classList.toggle('is-current', isCurrent);
      if (isCurrent) card.setAttribute('aria-current', 'true');
      else card.removeAttribute('aria-current');
    });
  }

  function updateBookControls() {
    const hasPhotos = cards.length > 0;
    if (book) book.hidden = !hasPhotos;
    if (pageControls) pageControls.hidden = !hasPhotos;
    if (previousButton) previousButton.disabled = cards.length < 2 || isTurning;
    if (nextButton) nextButton.disabled = cards.length < 2 || isTurning;
    if (pagePosition) {
      pagePosition.textContent = hasPhotos ? `Página ${currentIndex + 1} de ${cards.length}` : '';
    }
    if (highlightButton) {
      highlightButton.disabled = isTurning;
      highlightButton.hidden = !hasPhotos;
    }
  }

  function pauseHold() {
    if (!holdTimer) return;
    window.clearTimeout(holdTimer);
    holdTimer = 0;
    holdRemaining = Math.max(0, holdRemaining - (performance.now() - holdStartedAt));
  }

  function resumeHold() {
    if (!shouldPlay || activeCycle || isPreparing || holdTimer || cards.length < 2) return;
    if (pendingIndex !== null) {
      startCycle(pendingIndex);
      return;
    }
    if (holdRemaining <= 0 && cardsViewport) {
      const card = cards[nextIndex];
      const offset = card.getBoundingClientRect().left - cardsViewport.getBoundingClientRect().left;
      if (Math.abs(offset) > 1 || set.firstElementChild !== card) {
        const animation = set.animate([
          { transform: 'translate3d(0, 0, 0)' },
          { transform: `translate3d(${-offset}px, 0, 0)` }
        ], { duration: stripDuration, easing: 'ease-in-out', fill: 'forwards' });
        const cycle = { index: nextIndex, card, animation, phase: 'positioning' };
        activeCycle = cycle;
        animation.onfinish = () => {
          if (activeCycle !== cycle) return;
          animation.onfinish = null;
          animation.cancel();
          window.clearTimeout(scrollTimer);
          programmaticScrollIndex = cycle.index;
          while (set.firstElementChild && set.firstElementChild !== card) {
            set.append(set.firstElementChild);
          }
          cardsViewport.scrollLeft = 0;
          window.clearTimeout(programmaticScrollTimer);
          programmaticScrollTimer = window.setTimeout(() => {
            programmaticScrollIndex = null;
          }, 100);
          activeCycle = null;
          resumeHold();
        };
        return;
      }
    }
    if (holdRemaining <= 0) {
      startCycle(nextIndex);
      return;
    }

    holdStartedAt = performance.now();
    holdTimer = window.setTimeout(() => {
      holdTimer = 0;
      holdRemaining = 0;
      resumeHold();
    }, holdRemaining);
  }

  function cancelCurrentCycle() {
    backgroundRequestId += 1;
    isPreparing = false;
    pendingIndex = null;
    pauseHold();
    stage.classList.remove('is-expanding');

    const cycle = activeCycle;
    if (!cycle) {
      resetBackgroundLayers();
      return;
    }
    activeCycle = null;
    cycle.animation.onfinish = null;
    cycle.animation.cancel();
    cycle.effects?.forEach((effect) => effect.cancel());
    set.style.transform = '';
    cycle.element?.remove();
    cycle.card.classList.remove('is-in-motion');

    resetBackgroundLayers();
  }

  function finishCycle(cycle) {
    if (activeCycle !== cycle) return;
    cycle.animation.onfinish = null;
    cycle.animation.cancel();
    cycle.card.classList.remove('is-in-motion');
    activeCycle = null;
    nextIndex = modulo(cycle.index + 1, cards.length);
    pendingIndex = null;
    holdRemaining = holdDuration;
    resumeHold();
  }

  function finishExpansion(cycle) {
    if (activeCycle !== cycle) return;
    if (cycle.needsBackground) {
      stage.classList.add('is-resetting');
      cycle.previousLayer?.classList.remove('is-active');
      cycle.nextLayer.classList.add('is-active');
      activeBackgroundIndex = cycle.backgroundIndex;
      void stage.offsetWidth;
      stage.classList.remove('is-resetting');
    }
    setCurrentCard(cycle.index);
    stage.classList.remove('is-expanding');
    cycle.effects.forEach((effect) => effect.cancel());
    cycle.element.remove();
    finishCycle(cycle);
  }

  async function startCycle(index) {
    if (!shouldPlay || activeCycle || isPreparing || cards.length < 2) return;

    const cycleIndex = modulo(index, cards.length);
    const card = cards[cycleIndex];
    const image = card.querySelector('img');
    const source = image?.currentSrc || image?.src;
    if (!image || !source) {
      const requestId = ++backgroundRequestId;
      reportBackgroundError(requestId, new Error(`A fotografia ${cycleIndex + 1} não possui uma imagem válida.`));
      nextIndex = modulo(cycleIndex + 1, cards.length);
      holdRemaining = holdDuration;
      resumeHold();
      return;
    }

    pendingIndex = cycleIndex;
    isPreparing = true;
    const requestId = ++backgroundRequestId;
    const previousLayer = backgroundLayers[activeBackgroundIndex];
    const backgroundIndex = activeBackgroundIndex === 0 ? 1 : 0;
    const nextLayer = backgroundLayers[backgroundIndex];
    const needsBackground = Boolean(
      nextLayer
      && (!previousLayer || (previousLayer.currentSrc || previousLayer.src) !== source)
    );
    if (needsBackground && (nextLayer.currentSrc || nextLayer.src) !== source) nextLayer.src = source;

    try {
      await Promise.all([
        ensureImageReady(image),
        needsBackground ? ensureImageReady(nextLayer) : Promise.resolve()
      ]);
    } catch (error) {
      if (requestId !== backgroundRequestId) return;
      isPreparing = false;
      pendingIndex = null;
      reportBackgroundError(requestId, error);
      nextIndex = modulo(cycleIndex + 1, cards.length);
      holdRemaining = holdDuration;
      resumeHold();
      return;
    }

    if (requestId !== backgroundRequestId) return;
    isPreparing = false;
    if (!shouldPlay) {
      pendingIndex = cycleIndex;
      holdRemaining = 0;
      return;
    }
    pendingIndex = null;

    const stageRect = stage.getBoundingClientRect();
    const viewportRect = cardsViewport?.getBoundingClientRect() || stageRect;
    const cardRect = card.getBoundingClientRect();
    const visible = cardRect.width > 0
      && cardRect.height > 0
      && cardRect.right > viewportRect.left
      && cardRect.left < viewportRect.right
      && cardRect.bottom > viewportRect.top
      && cardRect.top < viewportRect.bottom;
    const startX = visible
      ? cardRect.left - stageRect.left - stage.clientLeft
      : viewportRect.right - stageRect.left - stage.clientLeft;
    const startY = visible
      ? cardRect.top - stageRect.top - stage.clientTop
      : (cards[0].getBoundingClientRect().top - stageRect.top - stage.clientTop);
    const width = cardRect.width || cards[0].getBoundingClientRect().width;
    const height = cardRect.height || cards[0].getBoundingClientRect().height;
    if (width <= 0 || height <= 0 || stageRect.width <= 0 || stageRect.height <= 0) {
      nextIndex = modulo(cycleIndex + 1, cards.length);
      holdRemaining = holdDuration;
      resumeHold();
      return;
    }

    const moveElement = document.createElement('div');
    moveElement.className = 'card-marquee__zoom-transition';
    moveElement.setAttribute('aria-hidden', 'true');
    moveElement.style.left = `${startX}px`;
    moveElement.style.top = `${startY}px`;
    moveElement.style.width = `${width}px`;
    moveElement.style.height = `${height}px`;
    const cardStyle = window.getComputedStyle(card);
    moveElement.style.borderRadius = cardStyle.borderRadius;

    const moveImage = document.createElement('img');
    moveImage.src = source;
    moveImage.alt = '';
    moveImage.draggable = false;
    const moveShade = document.createElement('span');
    moveShade.className = 'card-marquee__zoom-shade';
    moveElement.append(moveImage, moveShade);
    stage.insertBefore(moveElement, stage.querySelector('.card-marquee__scrim'));
    card.classList.add('is-in-motion');
    const activeCardKeyframes = [
      {
        left: `${startX}px`,
        top: `${startY}px`,
        width: `${width}px`,
        height: `${height}px`,
        borderRadius: cardStyle.borderRadius
      },
      {
        left: '0px',
        top: '0px',
        width: `${stage.clientWidth}px`,
        height: `${stage.clientHeight}px`,
        borderRadius: '0px'
      }
    ];
    const animation = moveElement.animate(activeCardKeyframes, {
      duration: movementDuration,
      easing: 'ease-in-out',
      fill: 'forwards'
    });
    const effects = [
      moveImage.animate([
        { filter: 'brightness(1) saturate(1)' },
        { filter: 'brightness(0.88) saturate(0.96)' }
      ], { duration: movementDuration, easing: 'ease-in-out', fill: 'forwards' }),
      moveShade.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: movementDuration,
        easing: 'ease-in-out',
        fill: 'forwards'
      })
    ];
    const sequenceTime = document.timeline.currentTime;
    if (sequenceTime !== null) {
      animation.startTime = sequenceTime;
      effects.forEach((effect) => { effect.startTime = sequenceTime; });
    }

    const cycle = {
      index: cycleIndex,
      card,
      element: moveElement,
      animation,
      effects,
      previousLayer,
      nextLayer,
      backgroundIndex,
      needsBackground,
      phase: 'expansion'
    };
    activeCycle = cycle;
    stage.classList.add('is-expanding');
    animation.onfinish = () => finishExpansion(cycle);
  }

  function measureCarousel() {
    if (!cardsViewport) return;

    const interruptedIndex = activeCycle?.index ?? pendingIndex;
    if (activeCycle || isPreparing) {
      cancelCurrentCycle();
      if (interruptedIndex !== null) {
        nextIndex = interruptedIndex;
        holdRemaining = holdDuration;
      }
    }

    const styles = window.getComputedStyle(set);
    const gap = Number.parseFloat(styles.columnGap || styles.gap) || 0;
    const viewportWidth = cardsViewport.clientWidth;
    if (viewportWidth > 0) {
      const cardWidth = (viewportWidth - gap) / 1.5;
      stage.style.setProperty('--gallery-card-width', `${cardWidth}px`);
    }
  }

  function handleCarouselResize() {
    measureCarousel();
    applyPlaybackState();
  }

  function watchCardImage(card) {
    const image = card.querySelector('img');
    if (!image) return;
    image.addEventListener('error', () => {
      if (card.classList.contains('is-current')) updateImageStatus(image);
    });
  }
  cards.forEach(watchCardImage);

  async function selectCard(index, direction = 1) {
    if (isHighlightOpen || isTurning || !cards.length) return;
    const selectedIndex = modulo(index, cards.length);
    if (selectedIndex === currentIndex) return;

    const currentImage = cards[currentIndex].querySelector('img');
    const nextImage = cards[selectedIndex].querySelector('img');
    if (!currentImage || !nextImage) {
      if (status) {
        status.hidden = false;
        status.textContent = 'Não foi possível abrir esta página porque a foto não está disponível.';
      }
      console.error('Não foi possível virar a página da galeria: foto ausente.');
      return;
    }

    isTurning = true;
    updateBookControls();
    if (status) {
      status.hidden = false;
      status.textContent = 'Preparando a próxima página...';
    }

    let turningPage = null;
    let previousPhoto = null;
    try {
      await Promise.all([ensureImageReady(currentImage), ensureImageReady(nextImage)]);
      if (motionPreference.matches || !photoPage || typeof photoPage.animate !== 'function') {
        setCurrentCard(selectedIndex);
        return;
      }

      const currentSource = currentImage.currentSrc || currentImage.src;
      const nextSource = nextImage.currentSrc || nextImage.src;
      turningPage = document.createElement('div');
      turningPage.className = 'card-marquee__turning-page';
      turningPage.setAttribute('aria-hidden', 'true');
      const width = book.clientWidth;
      const height = book.clientHeight;
      const stripCount = 24;
      const stripWidth = width / (2 * stripCount);
      const strips = [];
      const frontSource = direction < 0 ? nextSource : currentSource;
      const backSource = direction < 0 ? currentSource : nextSource;
      for (let i = 0; i < stripCount; i += 1) {
        const strip = document.createElement('div');
        strip.className = 'card-marquee__turning-strip';
        strip.style.width = `${stripWidth + 0.5}px`;
        for (const [side, source, offset] of [
          ['front', frontSource, width / 2 + i * stripWidth],
          ['back', backSource, width / 2 - (i + 1) * stripWidth]
        ]) {
          const face = document.createElement('div');
          face.className = `card-marquee__turning-page-face card-marquee__turning-page-face--${side}`;
          const image = document.createElement('img');
          image.src = source;
          image.alt = '';
          image.draggable = false;
          image.style.width = `${width}px`;
          image.style.height = `${height}px`;
          image.style.left = `${-offset}px`;
          face.append(image);
          strip.append(face);
        }
        turningPage.append(strip);
        strips.push(strip);
      }

      previousPhoto = pageImage.cloneNode(false);
      previousPhoto.removeAttribute('data-gallery-page-image');
      previousPhoto.classList.add('card-marquee__photo--previous');
      previousPhoto.dataset.direction = direction < 0 ? 'previous' : 'next';
      previousPhoto.alt = '';
      previousPhoto.setAttribute('aria-hidden', 'true');
      book.append(previousPhoto, turningPage);
      pageImage.src = nextSource;
      pageImage.alt = nextImage.alt;
      if (status) status.hidden = true;
      copy?.classList.add('is-turning');
      const frames = strips.map(() => []);
      for (let step = 0; step <= 40; step += 1) {
        const phase = step / 40;
        const turnProgress = Math.max(0, (phase - 0.15) / 0.85);
        const progress = direction < 0 ? 1 - turnProgress : turnProgress;
        const wave = Math.sin(Math.PI * phase);
        let x = 0;
        let z = 0;
        for (let i = 0; i < stripCount; i += 1) {
          const position = i / (stripCount - 1);
          const bend = 0.9 * wave
            * ((direction > 0 ? 1 : -1) * Math.cos(Math.PI * phase) * (2 * position - 1)
              + 0.4 * wave * Math.sin(2 * Math.PI * position));
          const angle = -Math.PI * progress + bend;
          frames[i].push({ transform: `translate3d(${x}px, 0, ${z}px) rotateY(${angle}rad)` });
          x += stripWidth * Math.cos(angle);
          z -= stripWidth * Math.sin(angle);
        }
      }
      activePageAnimations = strips.map((strip, index) => strip.animate(frames[index], {
        duration: pageTurnDuration, easing: 'cubic-bezier(0.76, 0, 0.24, 1)', fill: 'forwards'
      }));
      const animationStart = document.timeline.currentTime;
      if (animationStart !== null) activePageAnimations.forEach((animation) => { animation.startTime = animationStart; });
      await Promise.all(activePageAnimations.map((animation) => animation.finished));
      setCurrentCard(selectedIndex);
    } catch (error) {
      setCurrentCard(currentIndex);
      if (status) {
        status.hidden = false;
        status.textContent = 'Não foi possível virar a página. A fotografia atual foi mantida.';
      }
      console.error('Não foi possível virar a página da galeria.', error);
    } finally {
      activePageAnimations = [];
      turningPage?.remove();
      previousPhoto?.remove();
      copy?.classList.remove('is-turning');
      isTurning = false;
      updateBookControls();
    }
  }

  previousButton?.addEventListener('click', () => selectCard(currentIndex - 1, -1));
  nextButton?.addEventListener('click', () => selectCard(currentIndex + 1, 1));

  stage.addEventListener('keydown', (event) => {
    if (event.target !== stage || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const direction = event.key === 'ArrowRight' ? 1 : -1;
    selectCard(currentIndex + direction, direction);
  });

  photoPage?.addEventListener('pointerdown', (event) => {
    if (event.target.closest('button') || (event.pointerType === 'mouse' && event.button !== 0)) return;
    swipeStart = { x: event.clientX, y: event.clientY };
  });
  photoPage?.addEventListener('pointerup', (event) => {
    if (!swipeStart) return;
    const deltaX = event.clientX - swipeStart.x;
    const deltaY = event.clientY - swipeStart.y;
    swipeStart = null;
    if (Math.abs(deltaX) < 48 || Math.abs(deltaX) < Math.abs(deltaY)) return;
    const direction = deltaX < 0 ? 1 : -1;
    selectCard(currentIndex + direction, direction);
  });
  photoPage?.addEventListener('pointercancel', () => { swipeStart = null; });

  cardsViewport?.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse') return;
    window.clearTimeout(programmaticScrollTimer);
    programmaticScrollIndex = null;
    isDragging = true;
    applyPlaybackState();
  });

  function finishPointerInteraction() {
    isDragging = false;
    applyPlaybackState();
  }

  cardsViewport?.addEventListener('pointerup', finishPointerInteraction);
  cardsViewport?.addEventListener('pointercancel', finishPointerInteraction);

  stage.addEventListener('pointerenter', (event) => {
    if (event.pointerType !== 'mouse') return;
    isHovered = true;
    applyPlaybackState();
  });
  stage.addEventListener('pointerleave', (event) => {
    if (event.pointerType !== 'mouse') return;
    isHovered = false;
    applyPlaybackState();
  });
  stage.addEventListener('focusin', (event) => {
    isFocused = event.target.matches(':focus-visible');
    applyPlaybackState();
  });
  stage.addEventListener('focusout', (event) => {
    if (stage.contains(event.relatedTarget)) return;
    isFocused = false;
    applyPlaybackState();
  });

  document.addEventListener('visibilitychange', () => {
    isPageVisible = !document.hidden;
    applyPlaybackState();
  });

  function syncMotionPreference() {
    if (motionPreference.matches) {
      activePageAnimations.forEach((animation) => {
        if (animation.playState === 'running') animation.finish();
      });
      const cycle = activeCycle;
      const pending = cycle?.index ?? pendingIndex;
      cancelCurrentCycle();
      if (pending !== null && pending !== undefined) {
        nextIndex = pending;
      }
    } else {
      holdRemaining = holdDuration;
    }

    measureCarousel();
    applyPlaybackState();
  }

  function applyPlaybackState() {
    shouldPlay = false;
    stage.classList.toggle('is-playing', shouldPlay);

    if (activeCycle) {
      if (activeCycle.phase === 'expansion') {
        stage.classList.toggle('is-expanding', shouldPlay);
      }
      if (shouldPlay) {
        activeCycle.animation.play();
        activeCycle.effects?.forEach((effect) => effect.play());
      } else {
        activeCycle.animation.pause();
        activeCycle.effects?.forEach((effect) => effect.pause());
      }
      return;
    }

    async function openHighlight() {
      if (isHighlightOpen || isTurning || !cards.length || !copy || !highlightDialog || !highlightImage || !highlightContent || !highlightClose) return;
      isHighlightOpen = true;
      cancelCurrentCycle();
      window.clearTimeout(scrollTimer);
      holdRemaining = holdDuration;
      applyPlaybackState();
      const image = cards[currentIndex].querySelector('img');
      try {
        await ensureImageReady(image);
        const snapshot = copy.cloneNode(false);
        snapshot.append(copy.querySelector('.card-marquee__text').cloneNode(true));
        highlightContent.replaceChildren(snapshot);
        highlightImage.src = image.currentSrc || image.src;
        highlightImage.alt = image.alt;
        highlightDialog.showModal();
        highlightClose.focus({ preventScroll: true });
      } catch (error) {
        isHighlightOpen = false;
        console.error('Não foi possível abrir o destaque da galeria.', error);
        if (status) {
          status.hidden = false;
          status.textContent = 'Não foi possível abrir a foto. Tente novamente ou selecione outra.';
        }
        applyPlaybackState();
      }
    }

    function closeHighlight() {
      if (!highlightDialog?.open || highlightClosing) return;
      if (motionPreference.matches) {
        highlightDialog.close();
        return;
      }
      highlightClosing = highlightDialog.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 180, easing: 'ease-in', fill: 'forwards'
      });
      highlightClosing.onfinish = () => highlightDialog.close();
    }

    highlightButton?.addEventListener('click', openHighlight);
    highlightClose?.addEventListener('click', closeHighlight);
    highlightDialog?.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      closeHighlight();
    });
    highlightDialog?.addEventListener('close', () => {
      if (highlightClosing) highlightClosing.cancel();
      highlightClosing = null;
      isHighlightOpen = false;
      highlightContent?.replaceChildren();
      highlightButton?.focus({ preventScroll: true });
      applyPlaybackState();
    });

    if (shouldPlay) resumeHold();
    else pauseHold();
  }

  if (typeof IntersectionObserver === 'function') {
    const observer = new IntersectionObserver((entries) => {
      isVisible = entries.some((entry) => entry.isIntersecting);
      applyPlaybackState();
    }, { threshold: 0.01 });
    observer.observe(stage);
  } else {
    isVisible = true;
  }

  if (typeof ResizeObserver === 'function') {
    const resizeObserver = new ResizeObserver(handleCarouselResize);
    resizeObserver.observe(cardsViewport);
  } else {
    window.addEventListener('resize', handleCarouselResize);
  }

  if (typeof motionPreference.addEventListener === 'function') {
    motionPreference.addEventListener('change', syncMotionPreference);
  } else {
    motionPreference.addListener(syncMotionPreference);
  }

  const knownPhotoIds = new Set();
  function addPhoto(photo) {
    if (!photo || typeof photo.id !== 'string' || typeof photo.event !== 'string'
      || (photo.entity !== undefined && typeof photo.entity !== 'string')
      || (photo.distance !== undefined && typeof photo.distance !== 'string')
      || (photo.competition !== undefined && typeof photo.competition !== 'string')
      || !photo.event.trim() || typeof photo.date !== 'string'
      || !/^\d{4}(?:-\d{2}-\d{2})?$/.test(photo.date)
      || typeof photo.image !== 'string'
      || !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(photo.image)) {
      throw new Error('A galeria recebeu dados de foto inválidos.');
    }
    if (knownPhotoIds.has(photo.id)) return;
    knownPhotoIds.add(photo.id);
    const card = document.createElement('li');
    card.className = 'card-marquee__card';
    card.dataset.photoId = photo.id;
    card.dataset.entity = photo.entity || '';
    card.dataset.event = photo.event;
    card.dataset.distance = photo.distance || '';
    card.dataset.competition = photo.competition || '';
    card.dataset.date = photo.date;
    const image = document.createElement('img');
    image.src = photo.image;
    image.alt = `Fotografia do evento ${photo.event}`;
    image.draggable = false;
    card.append(image);
    set.append(card);
    cards.push(card);
    watchCardImage(card);
    if (emptyMessage) emptyMessage.hidden = true;
    if (copy) copy.hidden = false;
    if (book) book.hidden = false;
    if (highlightButton) highlightButton.hidden = false;
    if (cards.length === 1) {
      setCurrentCard(0);
    }
    updateBookControls();
    applyPlaybackState();
  }

  window.addEventListener('uca-photo-added', (event) => {
    try {
      addPhoto(event.detail.photo);
      event.detail.updated = true;
    } catch (error) {
      console.error('Não foi possível atualizar a galeria.', error);
      if (emptyMessage && cards.length === 0) emptyMessage.textContent = 'Não foi possível atualizar a galeria. Recarregue a página.';
      if (status && cards.length > 0) {
        status.hidden = false;
        status.textContent = 'Não foi possível atualizar a galeria. Recarregue a página.';
      }
    }
  });

  async function loadPhotos() {
    try {
      if (!window.UcaAdminAuth) throw new Error('O módulo de acesso não está disponível.');
      const response = await window.UcaAdminAuth.request(window.UcaAdminAuth.apiUrl('/fotos'), {
        headers: { Accept: 'application/json' }, cache: 'no-store'
      });
      if (!response.ok) throw new Error(`A API respondeu com o status ${response.status}.`);
      const photos = await response.json();
      if (!Array.isArray(photos)) throw new Error('A lista de fotos recebida é inválida.');
      photos.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
      photos.forEach(addPhoto);
      if (emptyMessage && cards.length === 0) {
        emptyMessage.hidden = false;
        emptyMessage.textContent = 'Nenhuma foto cadastrada nesta galeria.';
      }
    } catch (error) {
      console.error('Não foi possível carregar as fotos da galeria.', error);
      if (emptyMessage && cards.length === 0) {
        emptyMessage.hidden = false;
        emptyMessage.textContent = 'Não foi possível carregar as fotos. Verifique a conexão e recarregue a página.';
      } else if (status) {
        status.hidden = false;
        status.textContent = 'Não foi possível carregar todas as fotos. Recarregue a página.';
      }
    }
  }

  syncMotionPreference();
  loadPhotos();
}

document.addEventListener('DOMContentLoaded', () => {
  initGalleryCarousel();
  initPhotoRegistration();
  initTestimonialActions();
  initTestimonialDetail();
  initJuntosPodemosVideos();
  initVideoRegistration();

  const desktopVideoQuery = window.matchMedia('(min-width: 901px)');
  const responsiveVideoSources = document.querySelectorAll('.transformar-uniao__imagem source');

  responsiveVideoSources.forEach((source) => {
    source.dataset.desktopSrc = mobileVideoUrl;
  });

  const updateResponsiveVideoSources = () => {
    responsiveVideoSources.forEach((source) => {
      const nextSource = desktopVideoQuery.matches ? source.dataset.desktopSrc : mobileVideoUrl;

      if (source.getAttribute('src') !== nextSource) {
        source.setAttribute('src', nextSource);
        source.parentElement.load();
      }
    });
  };

  updateResponsiveVideoSources();
  desktopVideoQuery.addEventListener('change', updateResponsiveVideoSources);

  const menuToggle = document.querySelector('.site-header__menu-toggle');
  const mainNavigation = document.querySelector('.site-header__navigation');
  const submenus = document.querySelectorAll('.site-header__submenu');
  const accountMenuToggle = document.querySelector('[data-account-menu-toggle]');
  const accountMenu = document.getElementById('account-registration-submenu');
  const accountContainer = accountMenuToggle?.closest('.site-header__account');
  const athleteSearchForm = document.querySelector('.athlete-profile__form');
  let closeMenuSearch = () => {};

  const closeAccountMenu = () => {
    if (!accountMenuToggle || !accountMenu) return;
    accountMenuToggle.setAttribute('aria-expanded', 'false');
    accountMenu.hidden = true;
  };

  if (accountMenuToggle && accountMenu && accountContainer) {
    accountMenuToggle.addEventListener('click', () => {
      if (!window.UcaAdminAuth?.isAuthenticated()) return;
      const open = accountMenuToggle.getAttribute('aria-expanded') !== 'true';
      setSubmenuOpen(false);
      accountMenuToggle.setAttribute('aria-expanded', String(open));
      accountMenu.hidden = !open;
    });
    accountMenu.addEventListener('click', closeAccountMenu);
    accountContainer.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !accountMenu.hidden) {
        closeAccountMenu();
        accountMenuToggle.focus();
      }
    });
    window.addEventListener('uca-admin-auth-change', () => {
      if (!window.UcaAdminAuth?.isAuthenticated()) closeAccountMenu();
    });
  }

  const setSubmenuOpen = (isOpen, target = null) => {
    if (isOpen) closeAccountMenu();
    submenus.forEach((submenu) => {
      const open = isOpen && submenu === target;
      submenu.classList.toggle('site-header__submenu--open', open);
      submenu.querySelector('.site-header__submenu-toggle').setAttribute('aria-expanded', String(open));
      submenu.querySelector('.site-header__submenu-panel').hidden = !open;
    });
  };

  submenus.forEach((submenu) => {
    const submenuToggle = submenu.querySelector('.site-header__submenu-toggle');
    const submenuPanel = submenu.querySelector('.site-header__submenu-panel');

    submenuToggle.addEventListener('click', () => {
      const isOpen = submenuToggle.getAttribute('aria-expanded') === 'true';
      setSubmenuOpen(!isOpen, submenu);
    });

    submenuPanel.addEventListener('click', () => {
      setSubmenuOpen(false);
    });
  });

  document.addEventListener('click', (event) => {
    if (![...submenus].some((submenu) => submenu.contains(event.target))) setSubmenuOpen(false);
    if (accountContainer && !accountContainer.contains(event.target)) closeAccountMenu();
  });

  document.querySelectorAll('.site-header__link').forEach((link) => {
    link.addEventListener('click', () => {
      link.classList.add('site-header__link--clicked');
    });
    link.addEventListener('mouseleave', () => link.classList.remove('site-header__link--clicked'));
  });

  document.querySelector('.site-header--home')?.addEventListener('click', (event) => {
    const link = event.target.closest('a[href^="#"]');
    if (!link) return;
    if (/^#(?:resultado-(?:ranking|historico|complemento|carteira)|cadastro(?:-.+)?)$/.test(link.getAttribute('href'))) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  });

  if (athleteSearchForm) initAthleteSearch(athleteSearchForm);

  const header = menuToggle?.closest('.site-header--home');
  if (menuToggle && mainNavigation && header) {
    const setMenuOpen = (isOpen, restoreFocus = false) => {
      if (!isOpen) {
        setSubmenuOpen(false);
        closeAccountMenu();
        closeMenuSearch();
      }

      header.classList.toggle('site-header--frame-one', !isOpen);
      header.classList.toggle('site-header--expanded', isOpen);
      menuToggle.setAttribute('aria-expanded', String(isOpen));
      menuToggle.setAttribute('aria-label', isOpen ? 'Fechar menu de navegação' : 'Abrir menu de navegação');

      if (restoreFocus) menuToggle.focus();
    };

    menuToggle.addEventListener('click', () => {
      setMenuOpen(!header.classList.contains('site-header--expanded'));
    });

    const handleMenuEscape = (event) => {
      if (event.key === 'Escape' && header.classList.contains('site-header--expanded')) {
        setMenuOpen(false, true);
      }
    };

    menuToggle.addEventListener('keydown', handleMenuEscape);
    mainNavigation.addEventListener('keydown', handleMenuEscape);
  }

  const updateNavigationSelection = () => {
    const hash = window.location.hash;
    document.querySelectorAll('.site-header__navigation .site-header__link').forEach((link) => {
      const href = link.getAttribute('href');
      const selected = href === hash || (href === '#resultado-ranking' && /^#resultado-(ranking|historico|complemento|carteira)$/.test(hash));
      link.classList.toggle('site-header__link--active', selected);
      if (href === hash) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  };
  window.addEventListener('hashchange', updateNavigationSelection);
  updateNavigationSelection();

  const searchToggle = document.querySelector('.site-header__search-toggle');
  const siteSearch = document.querySelector('.site-search');

  if (searchToggle && siteSearch) {
    const searchInput = siteSearch.querySelector('.site-search__input');
    const searchClose = siteSearch.querySelector('.site-search__close');
    const searchStatus = siteSearch.querySelector('.site-search__status');
    let highlightTimer = null;

    const normalizeText = window.UCAUtils.normalizeText;

    const setSearchOpen = (isOpen, restoreFocus = false, focusInput = true) => {
      siteSearch.hidden = !isOpen;
      searchToggle.setAttribute('aria-expanded', String(isOpen));
      searchStatus.hidden = true;

      if (isOpen && focusInput) {
        searchInput.focus();
      } else if (!isOpen && restoreFocus) {
        searchToggle.focus();
      }
    };
    closeMenuSearch = () => setSearchOpen(false, false, false);

    const findMatch = (term) => {
      const view = document.querySelector('main.page__view:not(.page__view--hidden)') || document.querySelector('main');
      if (!view) return null;

      const walker = document.createTreeWalker(view, NodeFilter.SHOW_TEXT, {
        acceptNode: (node) => {
          if (!node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
          const parent = node.parentElement;
          if (!parent || parent.closest('script, style, [hidden], [aria-hidden="true"]')) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        }
      });

      while (walker.nextNode()) {
        if (normalizeText(walker.currentNode.nodeValue).includes(term)) {
          return walker.currentNode.parentElement.closest('h1, h2, h3, h4, p, li, label, time, a, button') || walker.currentNode.parentElement;
        }
      }

      return null;
    };

    const runSearch = () => {
      const term = normalizeText(searchInput.value.trim());
      if (!term) return;

      const match = findMatch(term);
      if (!match) {
        searchStatus.textContent = 'Nenhum resultado encontrado.';
        searchStatus.hidden = false;
        return;
      }

      searchStatus.hidden = true;
      document.querySelectorAll('.search-hit').forEach((element) => element.classList.remove('search-hit'));
      window.clearTimeout(highlightTimer);
      setSearchOpen(false);
      match.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
      match.classList.add('search-hit');
      highlightTimer = window.setTimeout(() => match.classList.remove('search-hit'), 3000);
    };

    searchToggle.addEventListener('click', () => setSearchOpen(siteSearch.hidden));
    searchClose.addEventListener('click', () => setSearchOpen(false, true));
    searchInput.addEventListener('input', () => { searchStatus.hidden = true; });
    siteSearch.addEventListener('submit', (event) => {
      event.preventDefault();
      runSearch();
    });
    siteSearch.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') setSearchOpen(false, true);
    });
    document.addEventListener('click', (event) => {
      if (!siteSearch.hidden && !siteSearch.contains(event.target) && !searchToggle.contains(event.target)) setSearchOpen(false);
    });
    setSearchOpen(false, false, false);
  }
  const heroVideo = document.querySelector('.hero__video');
  const heroSection = document.querySelector('.hero');

  if (heroVideo && heroSection) {
    heroVideo.muted = true;
    heroVideo.playsInline = true;
    heroVideo.preload = 'auto';

    const startHeroVideo = () => {
      heroVideo.play().catch(() => {
        // Navegador bloqueia reprodução automática; a interação do usuário será necessária.
      });
    };

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      heroVideo.pause();
    } else {
      const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            startHeroVideo();
          }
        });
      }, { threshold: 0.4 });

      observer.observe(heroSection);
    }
  }

  function initCardCarousel(newsGrid, newsItems, options) {
    if (!newsGrid) return;

    const carousel = newsGrid.closest('.news-carousel');
    const previousButton = carousel?.querySelector('.news-carousel__button--previous');
    const nextButton = carousel?.querySelector('.news-carousel__button--next');
    let carouselIndex = 0;
    let pendingEntry = null;
    let nextNewsId = Date.now();

    function getVisibleCardCount() {
      if (window.matchMedia('(max-width: 640px)').matches) return 1;
      if (window.matchMedia('(max-width: 900px)').matches) return 2;
      return 4;
    }

    function updateCarousel() {
      const visibleCardCount = getVisibleCardCount();
      const maxIndex = Math.max(0, newsItems.length - visibleCardCount);
      carouselIndex = Math.min(carouselIndex, maxIndex);
      const lastVisibleIndex = Math.min(newsItems.length - 1, carouselIndex + visibleCardCount - 1);

      newsGrid.querySelectorAll('.news-card').forEach((card, index) => {
        const isVisibleEdge = index === carouselIndex || index === lastVisibleIndex;
        card.classList.toggle('news-card--edge', index >= carouselIndex && index <= lastVisibleIndex && isVisibleEdge);
        card.querySelectorAll('[data-action="add"], [data-action="delete"]').forEach((button) => {
          button.hidden = !isVisibleEdge;
        });
        const deleteButton = card.querySelector('[data-action="delete"]');
        if (deleteButton && !card.dataset.deleteState) {
          const minimumCardsReached = newsItems.length <= 3;
          deleteButton.disabled = minimumCardsReached;
          deleteButton.classList.toggle('delete-action--limit-locked', minimumCardsReached);
          deleteButton.setAttribute('aria-disabled', String(minimumCardsReached));
          deleteButton.title = minimumCardsReached ? 'Mínimo de 3 cards' : 'Excluir';
        }
        if (!isVisibleEdge) {
          card.querySelector('.news-card__image-frame')?.classList.remove('news-card__image-frame--active');
        }
      });

      newsGrid.style.setProperty('--carousel-index', carouselIndex);
      if (previousButton) {
        previousButton.disabled = carouselIndex === 0;
      }
      if (nextButton) {
        nextButton.disabled = carouselIndex >= maxIndex;
      }
    }

    function moveCarousel(direction) {
      const visibleCardCount = getVisibleCardCount();
      const maxIndex = Math.max(0, newsItems.length - visibleCardCount);
      carouselIndex = Math.max(0, Math.min(carouselIndex + direction, maxIndex));
      updateCarousel();
    }

    function generateNewsId() {
      nextNewsId += 1;
      return nextNewsId;
    }

    function createNewsItem() {
      const nextNumber = newsItems.length + 1;
      const id = generateNewsId();

      return {
        id,
        title: `${options.newTitle} ${nextNumber}`,
        text: options.newText,
        imageClass: options.imageOptions[newsItems.length % options.imageOptions.length],
        ariaLabel: `${options.newTitle} ${nextNumber}`,
        ...options.newItemExtras()
      };
    }

    function insertNewsItem(position, cardIndex) {
      const newItem = createNewsItem();
      const insertionIndex = position === 'left' ? cardIndex : cardIndex + 1;

      newsItems.splice(insertionIndex, 0, newItem);
      pendingEntry = { id: newItem.id, direction: position };

      if (position === 'right') {
        const visibleCardCount = getVisibleCardCount();
        const maxIndex = Math.max(0, newsItems.length - visibleCardCount);
        carouselIndex = Math.min(carouselIndex + 1, maxIndex);
      }

      renderNewsCards();
    }

    function prefersReducedMotion() {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    function waitForAnimation(element, animationName, fallbackDuration) {
      if (prefersReducedMotion()) return Promise.resolve();

      return new Promise((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          element.removeEventListener('animationend', handleAnimationEnd);
          window.clearTimeout(timeoutId);
          resolve();
        };
        const handleAnimationEnd = (event) => {
          if (event.animationName === animationName) finish();
        };
        const timeoutId = window.setTimeout(finish, fallbackDuration + 100);

        element.addEventListener('animationend', handleAnimationEnd);
      });
    }

    function deleteNewsItem(cardId) {
      const currentIndex = newsItems.findIndex((item) => item.id === cardId);
      if (currentIndex === -1) {
        throw new Error(`Card ${cardId} não foi encontrado.`);
      }

      newsItems.splice(currentIndex, 1);
    }

    async function handleDelete(card, cardId, button) {
      if (card.dataset.deleteState || newsItems.length <= 3) return;

      card.dataset.deleteState = 'eating';
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      button.classList.add('delete-action--eating');

      await waitForAnimation(button, 'delete-button-eat', 420);

      card.dataset.deleteState = 'collapsed';
      button.classList.remove('delete-action--eating');
      button.classList.add('delete-action--collapsed');
      await waitForAnimation(button, 'delete-button-collapse', 360);

      card.dataset.deleteState = 'pending';
      button.classList.add('delete-action--pending');

      const startedAt = performance.now();

      try {
        deleteNewsItem(cardId);

        const minimumFeedbackTime = 650;
        const elapsed = performance.now() - startedAt;
        if (!prefersReducedMotion() && elapsed < minimumFeedbackTime) {
          await new Promise((resolve) => window.setTimeout(resolve, minimumFeedbackTime - elapsed));
        }

        card.dataset.deleteState = 'success';
        button.classList.remove('delete-action--pending');
        button.classList.add('delete-action--success');
        await waitForAnimation(button, 'delete-button-success', 260);

        card.classList.add('news-card--removing');
        await waitForAnimation(card, 'news-card-delete-out', 380);
        renderNewsCards();
      } catch (error) {
        console.error('Não foi possível excluir o card.', error);
        card.dataset.deleteState = 'error';
        button.classList.remove('delete-action--pending', 'delete-action--collapsed');
        button.classList.add('delete-action--error');
        await waitForAnimation(button, 'delete-button-error', 360);
        button.classList.remove('delete-action--error');
        card.dataset.deleteState = '';
        button.disabled = false;
        button.setAttribute('aria-busy', 'false');
      }
    }

    function renderNewsCards() {
      newsGrid.innerHTML = newsItems.map((item) => `
        <article class="news-card${pendingEntry?.id === item.id ? ` news-card--entering-${pendingEntry.direction}` : ''}" data-id="${item.id}">
          <div class="news-card__image-frame" tabindex="0" aria-label="${item.ariaLabel}">
            <div class="news-card__image ${item.imageClass}" aria-hidden="true"></div>
            <div class="news-card__toolbar" role="toolbar" aria-label="Ferramentas da imagem">
              <button type="button" class="news-card__toolbar-button" data-action="move-left" aria-label="Mover imagem para esquerda" title="Mover para esquerda">
                <span aria-hidden="true">←</span>
              </button>
              <button type="button" class="news-card__toolbar-button" data-action="move-right" aria-label="Mover imagem para direita" title="Mover para direita">
                <span aria-hidden="true">→</span>
              </button>
              <button type="button" class="news-card__toolbar-button" data-action="add" aria-label="Adicionar imagem" title="Adicionar imagem">
                <span aria-hidden="true">+</span>
              </button>
              <button type="button" class="news-card__toolbar-button news-card__toolbar-button--danger delete-action" data-action="delete" aria-label="Excluir card" aria-busy="false" title="Excluir">
                <span class="delete-action__icon" aria-hidden="true">🗑</span>
                <svg class="delete-action__progress" viewBox="0 0 36 36" aria-hidden="true" focusable="false">
                  <circle cx="18" cy="18" r="15" pathLength="100" />
                </svg>
                <span class="delete-action__success" aria-hidden="true">✓</span>
              </button>
            </div>
          </div>
          <div class="news-card__body">
            <h3>${item.title}</h3>
            ${item.date ? `<time datetime="${item.date}">${item.date}</time>` : `<span class="news-card__meta">${item.meta}</span>`}
            <p>${item.text}</p>
          </div>
        </article>
      `).join('');

      bindToolbarEvents();
      updateCarousel();

      if (pendingEntry) {
        const enteringCard = newsGrid.querySelector(`[data-id="${pendingEntry.id}"]`);
        const entryClass = `news-card--entering-${pendingEntry.direction}`;
        pendingEntry = null;

        if (enteringCard && !prefersReducedMotion()) {
          window.requestAnimationFrame(() => {
            window.requestAnimationFrame(() => enteringCard.classList.remove(entryClass));
          });
        } else {
          enteringCard?.classList.remove(entryClass);
        }
      }
    }

    previousButton?.addEventListener('click', () => {
      moveCarousel(-1);
    });

    nextButton?.addEventListener('click', () => {
      moveCarousel(1);
    });

    window.addEventListener('resize', updateCarousel);

    let touchStartX = null;

    carousel?.querySelector('.news-carousel__viewport')?.addEventListener('touchstart', (event) => {
      touchStartX = event.changedTouches[0].clientX;
    }, { passive: true });

    carousel?.querySelector('.news-carousel__viewport')?.addEventListener('touchend', (event) => {
      if (touchStartX === null) return;

      const touchDistance = event.changedTouches[0].clientX - touchStartX;
      touchStartX = null;

      if (Math.abs(touchDistance) < 40) return;
      moveCarousel(touchDistance < 0 ? 1 : -1);
    }, { passive: true });

    document.addEventListener('keydown', (event) => {
      if (!carousel || (!carousel.matches(':hover') && !carousel.contains(document.activeElement))) return;

      if (event.key === 'ArrowLeft' && previousButton && !previousButton.disabled) {
        event.preventDefault();
        previousButton.click();
      }

      if (event.key === 'ArrowRight' && nextButton && !nextButton.disabled) {
        event.preventDefault();
        nextButton.click();
      }
    });

    function bindToolbarEvents() {
      const imageFrames = newsGrid.querySelectorAll('.news-card__image-frame');

      imageFrames.forEach((frame) => {
        const newsCard = frame.closest('.news-card');
        if (!newsCard) return;

        const showToolbar = () => {
          frame.classList.add('news-card__image-frame--active');
        };

        const hideToolbar = () => {
          const isInsideToolbar = frame.contains(document.activeElement);
          if (!isInsideToolbar) {
            frame.classList.remove('news-card__image-frame--active');
          }
        };

        frame.addEventListener('mouseenter', showToolbar);
        frame.addEventListener('mouseleave', hideToolbar);
        frame.addEventListener('focusin', showToolbar);
        frame.addEventListener('focusout', hideToolbar);
        frame.addEventListener('click', (event) => {
          if (event.target.closest('.news-card__toolbar-button')) return;
          frame.classList.toggle('news-card__image-frame--active');
        });

        frame.addEventListener('touchstart', (event) => {
          event.preventDefault();
          frame.classList.toggle('news-card__image-frame--active');
        }, { passive: false });
      });

      newsGrid.querySelectorAll('.news-card__toolbar-button').forEach((button) => {
        button.addEventListener('click', (event) => {
          event.stopPropagation();
          const card = button.closest('.news-card');
          if (!card) return;

          const cardId = Number(card.dataset.id);
          const action = button.dataset.action;

          if (action === 'move-left') {
            const currentIndex = newsItems.findIndex((item) => item.id === cardId);
            if (currentIndex > 0) {
              [newsItems[currentIndex - 1], newsItems[currentIndex]] = [newsItems[currentIndex], newsItems[currentIndex - 1]];
              renderNewsCards();
            }
          }

          if (action === 'move-right') {
            const currentIndex = newsItems.findIndex((item) => item.id === cardId);
            if (currentIndex >= 0 && currentIndex < newsItems.length - 1) {
              [newsItems[currentIndex], newsItems[currentIndex + 1]] = [newsItems[currentIndex + 1], newsItems[currentIndex]];
              renderNewsCards();
            }
          }

          if (action === 'add') {
            const currentIndex = newsItems.findIndex((item) => item.id === cardId);
            const lastVisibleIndex = Math.min(newsItems.length - 1, carouselIndex + getVisibleCardCount() - 1);
            const position = currentIndex === carouselIndex ? 'left' : 'right';

            if (currentIndex === carouselIndex || currentIndex === lastVisibleIndex) {
              insertNewsItem(position, currentIndex);
            }
          }

          if (action === 'delete') {
            handleDelete(card, cardId, button);
          }
        });
      });
    }

    document.addEventListener('click', (event) => {
      const insideToolbar = event.target.closest('.news-card__image-frame');
      if (!insideToolbar) {
        newsGrid.querySelectorAll('.news-card__image-frame').forEach((frame) => frame.classList.remove('news-card__image-frame--active'));
      }
    });

    renderNewsCards();
  }

  const faqItems = document.querySelectorAll('.transformar-faq__item');

  faqItems.forEach((item) => {
    const button = item.querySelector('.transformar-faq__question');
    const icon = item.querySelector('.transformar-faq__icon');

    if (!button || !icon) return;

    button.addEventListener('click', () => {
      const isActive = item.classList.contains('transformar-faq__item--active');

      faqItems.forEach((faqItem) => {
        const faqButton = faqItem.querySelector('.transformar-faq__question');
        const faqIcon = faqItem.querySelector('.transformar-faq__icon');

        faqItem.classList.remove('transformar-faq__item--active');

        if (faqButton && faqIcon) {
          faqButton.setAttribute('aria-expanded', 'false');
          const faqAnswer = faqItem.querySelector('.transformar-faq__answer');
          if (faqAnswer) faqAnswer.setAttribute('aria-hidden', 'true');
          faqIcon.textContent = '+';
        }
      });

      if (!isActive) {
        item.classList.add('transformar-faq__item--active');
        button.setAttribute('aria-expanded', 'true');
        const answer = item.querySelector('.transformar-faq__answer');
        if (answer) answer.setAttribute('aria-hidden', 'false');
        icon.textContent = '−';
      }
    });
  });

  const toast = document.querySelector('.feedback-toast');
  const toastTrigger = document.querySelector('.feedback-showcase__toast-trigger');
  const toastClose = document.querySelector('.feedback-toast__close');

  if (toast && toastTrigger && toastClose) {
    function setToastVisibility(isVisible) {
      toast.classList.toggle('feedback-toast--visible', isVisible);
      toast.setAttribute('aria-hidden', String(!isVisible));
    }

    toastTrigger.addEventListener('click', () => {
      setToastVisibility(true);
      window.setTimeout(() => setToastVisibility(false), 4500);
    });

    toastClose.addEventListener('click', () => setToastVisibility(false));
  }

  const views = document.querySelectorAll('.page__view');
  const navLinks = document.querySelectorAll('[data-route]');
  let athleteHomeFocusPending = false;
  let athletePerformanceFocusPending = false;

  function showView(route) {
    const activeView = document.querySelector(`.page__view[data-view="${route}"]`);
    if (!activeView) {
      return;
    }

    document.body.classList.toggle('testimonial-detail-active', activeView.dataset.view === 'depoimento');
    document.body.classList.toggle(
      'testimonial-list-active',
      activeView.dataset.view === 'home'
        && window.location.hash.replace('#', '').trim() === 'depoimentos'
    );
    views.forEach((view) => {
      const isCurrent = view === activeView;
      view.classList.toggle('page__view--hidden', !isCurrent);
      view.setAttribute('aria-hidden', String(!isCurrent));
      view.inert = !isCurrent;
    });
    if (activeView.dataset.view !== 'perfil') {
      document.querySelectorAll('.athlete-profile__view-shortcut').forEach((button) => {
        button.hidden = true;
      });
    }
  }

  function handleRoute() {
    const hash = window.location.hash.replace('#', '').trim();
    const homeSectionHashes = ['home', 'inicio', 'quem-somos', 'projetos', 'recursos', 'voluntarios', 'atualizacoes', 'contato', 'doar', ''];
    const registrationRoutes = new Set([
      'cadastro',
      'cadastro-noticia',
      'cadastro-competicao',
      'cadastro-depoimento',
      'cadastro-video',
      'cadastro-foto'
    ]);

    if (registrationRoutes.has(hash)) {
      showView('home');
      if (!window.UcaAdminAuth) {
        showView('acesso-restrito');
        return;
      }
      window.UcaAdminAuth.requireRegistration().then((authorized) => {
        if (window.location.hash.replace('#', '').trim() === hash) {
          showView(authorized ? hash : 'acesso-restrito');
          if (!authorized) document.getElementById('restrictedAccessTitle')?.focus();
        }
      });
      return;
    }

    if (hash === 'noticias') {
      showView('noticias');
      return;
    }

    if (hash.startsWith('noticia/')) {
      showView('noticia');
      return;
    }

    if (hash.startsWith('depoimento/')) {
      let testimonialId = '';
      try {
        testimonialId = decodeURIComponent(hash.slice('depoimento/'.length));
      } catch (error) {
        showView('home');
        window.location.hash = 'depoimentos';
        return;
      }
      showView('depoimento');
      renderTestimonialDetail(testimonialId);
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }

    if (homeSectionHashes.includes(hash)) {
      showView('home');
      if (hash === 'home' && athleteHomeFocusPending) {
        athleteHomeFocusPending = false;
        document.querySelector('.page__view[data-view="home"]')?.focus({ preventScroll: true });
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
      return;
    }

    if (hash === 'resultado-carteira') {
      showView('abram-card');
      return;
    }

    if (hash === 'resultado-ranking' || hash === 'resultado-historico' || hash === 'resultado-complemento') {
      showView('perfil');
      window.dispatchEvent(new CustomEvent('athlete-panel-change', {
        detail: hash === 'resultado-ranking'
          ? 'ranking'
          : hash === 'resultado-historico' ? 'history' : 'complement'
      }));
      if (athletePerformanceFocusPending) {
        athletePerformanceFocusPending = false;
        document.querySelector('.page__view[data-view="perfil"]')?.focus({ preventScroll: true });
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
      return;
    }

    if (hash === 'perfil') {
      showView('perfil');
      return;
    }

    const targetSection = document.getElementById(hash);
    if (targetSection) {
      const homeView = document.querySelector('.page__view[data-view="home"]');
      const homeWasHidden = homeView.classList.contains('page__view--hidden');
      showView('home');
      // A home só atinge a altura final depois da transição de max-height (0.45s).
      setTimeout(() => targetSection.scrollIntoView({ behavior: 'smooth', block: 'start' }), homeWasHidden ? 480 : 0);
      return;
    }

    showView('home');
  }

  navLinks.forEach((link) => {
    link.addEventListener('click', (event) => {
      const route = link.dataset.route;
      if (!route) return;

      event.preventDefault();
      const currentRoute = window.location.hash.replace('#', '').trim();
      if (route === 'home' && link.classList.contains('athlete-profile__home-link')) {
        athleteHomeFocusPending = true;
      }
      if (link.classList.contains('uca-performance__action')) {
        athletePerformanceFocusPending = true;
      }
      window.location.hash = route;
      if (currentRoute === route) handleRoute();

    });
  });

  document.querySelector('[data-restricted-access-login]')?.addEventListener('click', () => {
    if (window.UcaAdminAuth) window.UcaAdminAuth.openRegistrationAccess();
    else {
      console.error('O módulo de autenticação administrativa não está disponível.');
      const status = document.querySelector('[data-restricted-access-status]');
      if (status) status.textContent = 'A tela de acesso está indisponível. Recarregue a página e tente novamente.';
    }
  });

  window.addEventListener('hashchange', handleRoute);
  window.addEventListener('uca-admin-auth-change', () => {
    const hash = window.location.hash.replace('#', '').trim();
    if (hash.startsWith('cadastro')) {
      handleRoute();
    }
  });
  handleRoute();
});
