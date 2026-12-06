(() => {
  const apiBaseUrl = document.querySelector('meta[name="uca-api-base"]')?.content || 'http://127.0.0.1:3000';
  const competitionsApi = new URL('/competicoes', apiBaseUrl).href;
  const maximumImageSize = 2 * 1024 * 1024;
  const validImageTypes = new Set(['image/jpeg', 'image/png']);
  const form = document.getElementById('competitionForm');
  const formStatus = document.getElementById('competitionFormStatus');
  const managementStatus = document.getElementById('competitionManagementStatus');
  const managementList = document.getElementById('competitionManagementList');
  const managementFilters = [...document.querySelectorAll('[data-competition-filter]')];
  const imageInput = document.getElementById('competitionImage');
  const imageDropzone = document.getElementById('competitionImageDropzone');
  const imagePreviewWrap = document.getElementById('competitionImagePreviewWrap');
  const imagePreview = document.getElementById('competitionImagePreview');
  const imageUploadLabel = document.querySelector('[data-competition-upload-label]');
  const nameCount = document.getElementById('competitionNameCount');
  const descriptionCount = document.getElementById('competitionDescriptionCount');
  const submitButton = document.getElementById('competitionSubmit');
  const cancelEditButton = document.getElementById('competitionCancelEdit');
  const removeImageButton = document.getElementById('competitionRemoveImage');
  const tracks = [...document.querySelectorAll('[data-competition-track]')];
  const imageViewer = document.querySelector('[data-competition-image-viewer]');
  const expandedImage = imageViewer?.querySelector('[data-competition-image-expanded]');
  const closeImageButton = imageViewer?.querySelector('[data-competition-image-close]');
  const imageViewerError = imageViewer?.querySelector('[data-competition-image-error]');
  const carouselEntries = new WeakMap();
  const carouselStates = new WeakMap();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const siteRoot = document.currentScript?.src
    ? new URL('../', document.currentScript.src)
    : new URL('./', window.location.href);
  let competitions = [];
  let competitionsLoaded = false;
  let selectedCategory = null;
  let editingId = null;
  let selectedImage = '';
  let imageRemoved = false;

  if (!form && tracks.length === 0) return;

  if (tracks.length && (!imageViewer || !expandedImage || !closeImageButton || !imageViewerError)) {
    console.error('Não foi possível iniciar a visualização ampliada das competições.');
  }
  closeImageButton?.addEventListener('click', () => imageViewer.close());
  imageViewer?.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    imageViewer.close();
  });
  if (expandedImage && imageViewerError) {
    expandedImage.addEventListener('error', () => { imageViewerError.hidden = false; });
  }

  function resolveImage(source) {
    return /^data:image\//i.test(String(source))
      ? String(source)
      : new URL(String(source).replace(/^\/+/, ''), siteRoot).href;
  }

  function setStatus(element, message, state = '') {
    if (!element) return;
    element.textContent = message;
    if (state) element.dataset.state = state;
    else delete element.dataset.state;
  }

  async function requestApi(url, options = {}) {
    if (!window.UcaAdminAuth) throw new Error('O módulo de autenticação administrativa não está disponível.');
    const response = await window.UcaAdminAuth.request(url, {
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      ...options
    });
    if (!response.ok) {
      let message = `A API respondeu com o status ${response.status}.`;
      try {
        const body = await response.json();
        if (body.message) message = body.message;
      } catch (error) {
        console.error('A resposta de erro da API não continha JSON válido.', error);
      }
      throw new Error(message);
    }
    return response.status === 204 ? null : response.json();
  }

  function formatDate(value) {
    if (!value) return '';
    const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return '';
    const [, year, month, day] = match;
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    if (date.toISOString().slice(0, 10) !== value) return '';
    return date.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
  }

  function formatDateRange(item) {
    const start = formatDate(item.expectedDate);
    const end = formatDate(item.expectedEndDate);
    return start && end ? `${start} a ${end}` : start;
  }

  function createCalendarIcon() {
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('aria-hidden', 'true');
    icon.setAttribute('focusable', 'false');
    icon.classList.add('competition-card__calendar-icon');
    icon.innerHTML = '<rect x="3" y="5" width="18" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 3v4M8 3v4M3 10h18M8 14h2M14 14h2M8 17h2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';
    return icon;
  }

  function createImageCard(item, action = null) {
    const card = document.createElement('div');
    card.className = 'competition-card';

    const image = document.createElement('img');
    image.className = 'competition-card__image';
    image.src = resolveImage(item.image);
    image.alt = `Imagem da competição: ${item.name}`;
    image.loading = 'lazy';
    image.addEventListener('error', () => {
      const unavailable = document.createElement('div');
      unavailable.className = 'competition-card__image-placeholder';
      unavailable.setAttribute('role', 'img');
      unavailable.setAttribute('aria-label', `Imagem indisponível para ${item.name}`);
      unavailable.textContent = 'Imagem indisponível';
      image.replaceWith(unavailable);
      if (viewButton) viewButton.hidden = true;
    }, { once: true });

    card.append(image);
    let viewButton = null;
    if (action && imageViewer && expandedImage && closeImageButton && imageViewerError) {
      viewButton = document.createElement('button');
      viewButton.type = 'button';
      viewButton.className = 'competition-card__view';
      viewButton.textContent = 'Ver Informações';
      viewButton.setAttribute('aria-label', `Ver informações: ${item.name}`);
      viewButton.addEventListener('click', () => {
        imageViewerError.hidden = true;
        expandedImage.src = image.currentSrc || image.src;
        expandedImage.alt = image.alt;
        imageViewer.showModal();
      });
      action.append(viewButton);
    }
    return card;
  }

  function createCompetitionDetails(item) {
    const content = document.createElement('article');
    content.className = 'competition-card__content';
    const title = document.createElement('h4');
    title.className = 'competition-card__title';
    title.textContent = item.name;

    const enrollmentStatus = document.createElement('p');
    enrollmentStatus.className = `competition-card__status competition-card__status--${item.enrollmentStatus}`;
    enrollmentStatus.append(createCalendarIcon());
    const statusLabel = document.createElement('span');
    statusLabel.textContent = item.enrollmentStatus === 'open'
      ? 'Inscrições Abertas'
      : 'Inscrições Encerradas';
    enrollmentStatus.append(statusLabel);

    const date = document.createElement('p');
    date.className = 'competition-card__date';
    const dateLabel = document.createElement('span');
    dateLabel.textContent = 'Data Prevista.:';
    date.append(dateLabel);
    if (formatDate(item.expectedDate)) {
      [item.expectedDate, item.expectedEndDate].forEach((value, index) => {
        const formattedDate = formatDate(value);
        if (!formattedDate) return;
        const time = document.createElement('time');
        time.dateTime = value;
        time.textContent = formattedDate;
        date.append(document.createTextNode(index === 0 ? ' ' : ' a '), time);
      });
    }

    content.append(title, enrollmentStatus);
    if (item.description) {
      const description = document.createElement('p');
      description.className = 'competition-card__description';
      description.textContent = item.description;
      content.append(description);
    }
    content.append(date);
    return content;
  }

  function createManagementItem(item) {
    const row = document.createElement('article');
    row.className = 'competition-management__item';

    const image = document.createElement('img');
    image.src = resolveImage(item.image);
    image.alt = '';
    image.loading = 'lazy';

    const details = document.createElement('div');
    details.className = 'competition-management__details';
    const title = document.createElement('h3');
    title.textContent = item.name;
    const category = document.createElement('p');
    category.textContent = `${item.category} · ${item.enrollmentStatus === 'open' ? 'Inscrições Abertas' : 'Inscrições Encerradas'}`;
    const date = formatDateRange(item);
    if (date) category.textContent += ` · ${date}`;
    details.append(title, category);
    if (item.description) {
      const description = document.createElement('p');
      description.textContent = item.description;
      details.append(description);
    }

    const actions = document.createElement('div');
    actions.className = 'competition-management__actions';
    [['edit', 'Editar'], ['delete', 'Excluir']].forEach(([action, label]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button button--secondary';
      button.dataset.competitionAction = action;
      button.dataset.competitionId = String(item.id);
      button.textContent = label;
      actions.append(button);
    });
    row.append(image, details, actions);
    return row;
  }

  function updateCarousel(carousel) {
    const track = carousel.querySelector('.competition-carousel__track');
    const action = carousel.querySelector('.competition-carousel__action');
    const details = carousel.querySelector('.competition-carousel__details');
    const previous = carousel.querySelector('.news-carousel__button--previous');
    const next = carousel.querySelector('.news-carousel__button--next');
    const pause = carousel.querySelector('.competition-carousel__pause');
    if (!track || !action || !details || !previous || !next || !pause) return;

    const entries = carouselEntries.get(carousel) || [];
    const maxIndex = Math.max(0, entries.length - 1);
    const index = Math.min(Number(carousel.dataset.index || 0), maxIndex);
    carousel.dataset.index = String(index);
    const cards = [];
    action.replaceChildren();
    if (entries.length > 1) {
      [['previous', (index - 1 + entries.length) % entries.length], ['next', (index + 1) % entries.length]]
        .forEach(([position, entryIndex]) => {
          const card = createImageCard(entries[entryIndex]);
          card.classList.add(`competition-card--${position}`);
          card.setAttribute('aria-hidden', 'true');
          cards.push(card);
        });
    }
    if (entries[index]) {
      const card = createImageCard(entries[index], action);
      card.classList.add('competition-card--active');
      cards.push(card);
      const position = document.createElement('p');
      position.className = 'competition-carousel__position';
      position.textContent = `${String(index + 1).padStart(2, '0')} / ${String(entries.length).padStart(2, '0')}`;
      position.setAttribute('aria-label', `Competição ${index + 1} de ${entries.length}`);
      cards.push(position);
    }
    track.replaceChildren(...cards);
    details.replaceChildren(...(entries[index] ? [createCompetitionDetails(entries[index])] : []));
    previous.hidden = maxIndex === 0;
    next.hidden = maxIndex === 0;
    previous.disabled = maxIndex === 0;
    next.disabled = maxIndex === 0;
    pause.hidden = true;
  }

  function moveCarousel(carousel, direction) {
    const entries = carouselEntries.get(carousel) || [];
    const total = entries.length;
    if (total < 2) return;
    const state = carouselStates.get(carousel);
    if (state.transition) {
      state.queue.push(direction);
      return;
    }
    const index = Number(carousel.dataset.index || 0);
    const track = carousel.querySelector('.competition-carousel__track');
    const details = carousel.querySelector('.competition-carousel__details');
    const oldCards = [...track.querySelectorAll('.competition-card')];
    const oldTitle = details.querySelector('.competition-card__title');
    const oldTitleText = oldTitle ? oldTitle.textContent : '';
    carousel.dataset.index = String((index + direction + total) % total);
    updateCarousel(carousel);
    if (reducedMotion.matches || document.hidden) {
      while (state.queue.length) {
        const queued = state.queue.shift();
        carousel.dataset.index = String((Number(carousel.dataset.index) + queued + total) % total);
      }
      updateCarousel(carousel);
      return;
    }

    const newCards = [...track.querySelectorAll('.competition-card')];
    const options = { duration: 700, easing: 'cubic-bezier(0.45, 0, 0.55, 1)' };
    const animations = [];
    oldCards.forEach((card) => {
      card.setAttribute('aria-hidden', 'true');
      card.inert = true;
      track.append(card);
      const active = card.classList.contains('competition-card--active');
      const distance = active ? 45 : card.classList.contains('competition-card--previous') ? 20 : 36;
      const style = getComputedStyle(card);
      animations.push(card.animate(active ? [
        { transform: 'translateY(0) scale(1)', opacity: 1, filter: 'blur(0px)' },
        { transform: `translateY(${-direction * 20}%) scale(0.9)`, opacity: 0.65, filter: 'blur(2px)' },
        { transform: `translateY(${-direction * distance}%) scale(0.8)`, opacity: 0, filter: 'blur(0px)' }
      ] : [
        { transform: 'translateY(0)', opacity: style.opacity, filter: style.filter },
        { transform: `translateY(${-direction * distance}%)`, opacity: 0, filter: style.filter }
      ], options));
    });
    newCards.forEach((card) => {
      const active = card.classList.contains('competition-card--active');
      const distance = active ? 45 : card.classList.contains('competition-card--previous') ? 20 : 36;
      const style = getComputedStyle(card);
      animations.push(card.animate(active ? [
        { transform: `translateY(${direction * distance}%) scale(0.8)`, opacity: 0, filter: 'blur(2px)' },
        { transform: `translateY(${direction * 20}%) scale(0.9)`, opacity: 0.75, filter: 'blur(1px)' },
        { transform: 'translateY(0) scale(1)', opacity: 1, filter: 'blur(0px)' }
      ] : [
        { transform: `translateY(${direction * distance}%)`, opacity: 0, filter: style.filter },
        { transform: 'translateY(0)', opacity: style.opacity, filter: style.filter }
      ], options));
    });
    const newTitle = details.querySelector('.competition-card__title');
    if (newTitle && oldTitleText) {
      const snapshot = document.createElement('span');
      snapshot.className = 'competition-carousel__title-snapshot';
      snapshot.textContent = oldTitleText;
      snapshot.setAttribute('aria-hidden', 'true');
      newTitle.parentElement.append(snapshot);
      const exitMask = direction > 0 ? 'inset(0 0 100% 0)' : 'inset(100% 0 0 0)';
      const entranceMask = direction > 0 ? 'inset(100% 0 0 0)' : 'inset(0 0 100% 0)';
      animations.push(snapshot.animate([
        { transform: 'translateY(0)', opacity: 1, clipPath: 'inset(0)' },
        { transform: `translateY(${-direction * 20}%)`, opacity: 0, clipPath: exitMask, offset: 0.45 },
        { transform: `translateY(${-direction * 20}%)`, opacity: 0, clipPath: exitMask }
      ], options));
      animations.push(newTitle.animate([
        { clipPath: entranceMask },
        { clipPath: entranceMask, offset: 0.55 },
        { clipPath: 'inset(0)' }
      ], options));
      state.titleSnapshot = snapshot;
    }
    const transition = animations[animations.length - 1];
    state.transition = transition;
    state.animations = animations;
    state.oldCards = oldCards;
    const finish = () => {
      if (state.transition !== transition) return;
      state.transition = null;
      animations.forEach((animation) => animation.cancel());
      oldCards.forEach((card) => card.remove());
      if (state.titleSnapshot) state.titleSnapshot.remove();
      state.titleSnapshot = null;
      const queued = state.queue.shift();
      if (queued) moveCarousel(carousel, queued);
    };
    transition.onfinish = finish;
    transition.oncancel = finish;
  }

  function renderCarousels() {
    tracks.forEach((track) => {
      const category = track.dataset.competitionTrack;
      const entries = competitions.filter((item) => item.category === category);
      const carousel = track.closest('.competition-carousel');
      const emptyMessage = document.querySelector(`[data-competition-empty="${category}"]`);
      if (emptyMessage) emptyMessage.hidden = entries.length > 0;
      if (carousel) {
        const state = carouselStates.get(carousel);
        state.queue.length = 0;
        if (state.transition) state.transition.finish();
        carouselEntries.set(carousel, entries);
        carousel.dataset.index = '0';
        updateCarousel(carousel);
      }
    });
  }

  function renderManagementList() {
    if (!managementList || !managementStatus) return;
    const visible = selectedCategory
      ? competitions.filter((item) => item.category === selectedCategory)
      : competitions;
    managementList.replaceChildren(...visible.map(createManagementItem));
    const categoryLabel = selectedCategory === 'Nacional' ? 'nacionais' : 'internacionais';
    const emptyCategory = selectedCategory === 'Nacional' ? ' nacional' : selectedCategory === 'Internacional' ? ' internacional' : '';
    setStatus(managementStatus, visible.length
      ? `${visible.length} competição(ões) cadastrada(s)${selectedCategory ? ` — ${categoryLabel}` : ''}.`
      : `Nenhuma competição${emptyCategory} cadastrada.`);
  }

  managementFilters.forEach((button) => {
    button.addEventListener('click', () => {
      selectedCategory = selectedCategory === button.dataset.competitionFilter
        ? null
        : button.dataset.competitionFilter;
      managementFilters.forEach((filter) => {
        filter.setAttribute('aria-pressed', String(filter.dataset.competitionFilter === selectedCategory));
      });
      if (competitionsLoaded) renderManagementList();
    });
  });

  async function loadCompetitions() {
    try {
      const response = await requestApi(competitionsApi);
      if (!Array.isArray(response)) throw new Error('A API retornou uma lista de competições inválida.');
      competitions = response;
      competitionsLoaded = true;
      managementFilters.forEach((filter) => { filter.disabled = false; });
      renderCarousels();
      renderManagementList();
      return true;
    } catch (error) {
      competitionsLoaded = false;
      managementFilters.forEach((filter) => { filter.disabled = true; });
      console.error('Não foi possível carregar as competições.', error);
      setStatus(managementStatus, `Não foi possível carregar as competições: ${error.message}`, 'error');
      tracks.forEach((track) => {
        const emptyMessage = document.querySelector(`[data-competition-empty="${track.dataset.competitionTrack}"]`);
        if (emptyMessage) {
          emptyMessage.textContent = 'Não foi possível carregar as competições.';
          emptyMessage.hidden = false;
        }
      });
      return false;
    }
  }

  function resetForm() {
    form.reset();
    editingId = null;
    selectedImage = '';
    imageRemoved = false;
    imageInput.required = true;
    imagePreview.removeAttribute('src');
    imagePreviewWrap.hidden = true;
    imageUploadLabel.textContent = 'Clique para selecionar uma imagem';
    submitButton.textContent = 'Salvar Competição';
    cancelEditButton.hidden = true;
    updateCounters();
    setStatus(formStatus, '');
  }

  function updateCounters() {
    nameCount.textContent = `${form.elements.namedItem('name').value.length}/100`;
    descriptionCount.textContent = `${form.elements.namedItem('description').value.length}/500`;
  }

  function readImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.addEventListener('load', () => {
        if (typeof reader.result !== 'string') {
          reject(new Error('Não foi possível processar a imagem selecionada.'));
          return;
        }
        resolve(reader.result);
      }, { once: true });
      reader.addEventListener('error', () => reject(new Error('Não foi possível ler a imagem selecionada.')), { once: true });
      reader.readAsDataURL(file);
    });
  }

  async function loadSelectedImage(file) {
    if (!file) return;
    if (!validImageTypes.has(file.type)) {
      imageInput.value = '';
      selectedImage = '';
      setStatus(formStatus, 'Selecione uma imagem JPG ou PNG.', 'error');
      return;
    }
    if (file.size > maximumImageSize) {
      imageInput.value = '';
      selectedImage = '';
      setStatus(formStatus, 'A imagem deve ter no máximo 2 MB.', 'error');
      return;
    }
    try {
      selectedImage = await readImage(file);
      imageRemoved = false;
      imagePreview.src = selectedImage;
      imagePreviewWrap.hidden = false;
      imageInput.required = false;
      imageUploadLabel.textContent = file.name;
      setStatus(formStatus, '');
    } catch (error) {
      console.error('Não foi possível carregar a prévia da imagem.', error);
      setStatus(formStatus, error.message, 'error');
    }
  }

  imageInput?.addEventListener('change', () => loadSelectedImage(imageInput.files?.[0]));

  ['dragenter', 'dragover'].forEach((eventName) => {
    imageDropzone?.addEventListener(eventName, (event) => {
      event.preventDefault();
      imageDropzone.classList.add('competition-form__dropzone--dragging');
    });
  });
  ['dragleave', 'drop'].forEach((eventName) => {
    imageDropzone?.addEventListener(eventName, (event) => {
      event.preventDefault();
      imageDropzone.classList.remove('competition-form__dropzone--dragging');
    });
  });
  imageDropzone?.addEventListener('drop', (event) => {
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    const transfer = new DataTransfer();
    transfer.items.add(file);
    imageInput.files = transfer.files;
    loadSelectedImage(file);
  });

  removeImageButton?.addEventListener('click', () => {
    selectedImage = '';
    imageRemoved = editingId !== null;
    imageInput.value = '';
    imageInput.required = true;
    imagePreview.removeAttribute('src');
    imagePreviewWrap.hidden = true;
    imageUploadLabel.textContent = 'Clique para selecionar uma imagem';
    setStatus(formStatus, editingId === null ? '' : 'Selecione uma nova imagem para salvar esta competição.');
  });

  form?.elements.namedItem('name').addEventListener('input', updateCounters);
  form?.elements.namedItem('description').addEventListener('input', updateCounters);

  document.querySelectorAll('[data-competition-cancel]').forEach((link) => {
    link.addEventListener('click', resetForm);
  });

  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = form.elements.namedItem('name').value.trim();
    const category = form.elements.namedItem('category').value;
    const enrollmentStatus = form.elements.namedItem('enrollmentStatus').value;
    const expectedDate = form.elements.namedItem('expectedDate').value;
    const expectedEndDate = form.elements.namedItem('expectedEndDate').value;
    const description = form.elements.namedItem('description').value.trim();
    const existing = editingId === null ? null : competitions.find((item) => String(item.id) === String(editingId));
    const image = selectedImage || (!imageRemoved ? existing?.image : '') || '';
    if (!name || name.length > 100) {
      setStatus(formStatus, 'Informe o nome da competição com até 100 caracteres.', 'error');
      form.elements.namedItem('name').focus();
      return;
    }
    if (description.length > 500) {
      setStatus(formStatus, 'A descrição deve ter no máximo 500 caracteres.', 'error');
      form.elements.namedItem('description').focus();
      return;
    }
    if (Boolean(expectedDate) !== Boolean(expectedEndDate)) {
      setStatus(formStatus, 'Informe as datas inicial e final previstas da competição.', 'error');
      form.elements.namedItem(expectedDate ? 'expectedEndDate' : 'expectedDate').focus();
      return;
    }
    if (expectedDate && expectedEndDate < expectedDate) {
      setStatus(formStatus, 'A data final não pode ser anterior à data inicial.', 'error');
      form.elements.namedItem('expectedEndDate').focus();
      return;
    }
    if (!image) {
      setStatus(formStatus, 'Adicione uma imagem para a competição.', 'error');
      return;
    }

    const item = {
      id: existing?.id || (window.crypto?.randomUUID
        ? window.crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`),
      name,
      category,
      enrollmentStatus,
      expectedDate,
      expectedEndDate,
      description,
      image
    };
    const editing = existing !== null;
    submitButton.disabled = true;
    setStatus(formStatus, editing ? 'Salvando alterações...' : 'Cadastrando competição...');
    try {
      await requestApi(editing ? `${competitionsApi}/${encodeURIComponent(item.id)}` : competitionsApi, {
        method: editing ? 'PUT' : 'POST',
        body: JSON.stringify(item)
      });
    } catch (error) {
      console.error('Não foi possível salvar a competição.', error);
      setStatus(formStatus, `Não foi possível salvar a competição: ${error.message}`, 'error');
      submitButton.disabled = false;
      return;
    }

    resetForm();
    setStatus(formStatus, editing ? 'Competição atualizada.' : 'Competição cadastrada.');
    submitButton.disabled = false;
    await loadCompetitions();
  });

  cancelEditButton?.addEventListener('click', resetForm);

  managementList?.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-competition-action]');
    if (!button) return;
    const item = competitions.find((entry) => String(entry.id) === button.dataset.competitionId);
    if (!item) return;

    if (button.dataset.competitionAction === 'edit') {
      editingId = item.id;
      form.elements.namedItem('name').value = item.name;
      form.elements.namedItem('category').value = item.category;
      form.elements.namedItem('enrollmentStatus').value = item.enrollmentStatus;
      form.elements.namedItem('expectedDate').value = item.expectedDate || '';
      form.elements.namedItem('expectedEndDate').value = item.expectedEndDate ?? item.expectedDate ?? '';
      form.elements.namedItem('description').value = item.description || '';
      imageInput.value = '';
      imageInput.required = false;
      selectedImage = '';
      imageRemoved = false;
      imagePreview.src = resolveImage(item.image);
      imagePreviewWrap.hidden = false;
      imageUploadLabel.textContent = 'Imagem atual — selecione para substituir';
      submitButton.textContent = 'Salvar alterações';
      cancelEditButton.hidden = false;
      updateCounters();
      setStatus(formStatus, `Editando: ${item.name}.`);
      form.querySelector('#competitionName').focus();
      return;
    }

    if (!window.confirm(`Excluir a competição "${item.name}"? Esta ação não pode ser desfeita.`)) return;
    button.disabled = true;
    try {
      await requestApi(`${competitionsApi}/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
      if (String(editingId) === String(item.id)) resetForm();
      await loadCompetitions();
      setStatus(managementStatus, `Competição "${item.name}" excluída.`);
    } catch (error) {
      console.error('Não foi possível excluir a competição.', error);
      setStatus(managementStatus, `Não foi possível excluir a competição: ${error.message}`, 'error');
      button.disabled = false;
    }
  });

  const carousels = [...document.querySelectorAll('.competition-carousel')];
  carousels.forEach((carousel) => {
    const previous = carousel.querySelector('.news-carousel__button--previous');
    const next = carousel.querySelector('.news-carousel__button--next');
    const move = (direction) => moveCarousel(carousel, direction);
    carouselStates.set(carousel, { transition: null, queue: [], titleSnapshot: null });
    previous.addEventListener('click', () => move(-1));
    next.addEventListener('click', () => move(1));
    carousel.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft' && !previous.disabled) {
        event.preventDefault();
        move(-1);
      } else if (event.key === 'ArrowRight' && !next.disabled) {
        event.preventDefault();
        move(1);
      }
    });
    const viewport = carousel.querySelector('.news-carousel__viewport');
    const track = carousel.querySelector('.competition-carousel__track');
    let touchStart = null;
    viewport.addEventListener('touchstart', (event) => {
      if (event.target.closest('button, a')) return;
      const touch = event.changedTouches[0];
      touchStart = { x: touch.clientX, y: touch.clientY };
    }, { passive: true });
    viewport.addEventListener('touchmove', (event) => {
      if (!touchStart) return;
      const deltaX = event.changedTouches[0].clientX - touchStart.x;
      const deltaY = event.changedTouches[0].clientY - touchStart.y;
      if (Math.abs(deltaX) > 12 && Math.abs(deltaX) > Math.abs(deltaY)) event.preventDefault();
    }, { passive: false });
    viewport.addEventListener('touchend', (event) => {
      if (!touchStart) return;
      const deltaX = event.changedTouches[0].clientX - touchStart.x;
      const deltaY = event.changedTouches[0].clientY - touchStart.y;
      touchStart = null;
      if (Math.abs(deltaX) > 52 && Math.abs(deltaX) > Math.abs(deltaY)) move(deltaX < 0 ? 1 : -1);
    }, { passive: true });
    viewport.addEventListener('touchcancel', () => { touchStart = null; }, { passive: true });
    let pointerFrame = 0;
    let pointer = { x: 0, y: 0 };
    track.addEventListener('pointermove', (event) => {
      if (reducedMotion.matches || event.pointerType !== 'mouse') return;
      const bounds = track.getBoundingClientRect();
      pointer = { x: (event.clientX - bounds.left) / bounds.width - 0.5, y: (event.clientY - bounds.top) / bounds.height - 0.5 };
      if (pointerFrame) return;
      pointerFrame = window.requestAnimationFrame(() => {
        track.querySelectorAll('.competition-card--previous, .competition-card--next').forEach((card) => {
          const depth = card.classList.contains('competition-card--previous') ? 0.35 : 0.75;
          card.style.setProperty('--pointer-x', `${pointer.x * depth * 14}px`);
          card.style.setProperty('--pointer-y', `${pointer.y * depth * 14}px`);
        });
        pointerFrame = 0;
      });
    });
    track.addEventListener('pointerleave', () => {
      if (pointerFrame) window.cancelAnimationFrame(pointerFrame);
      pointerFrame = 0;
      track.querySelectorAll('.competition-card--previous, .competition-card--next').forEach((card) => {
        card.style.setProperty('--pointer-x', '0px');
        card.style.setProperty('--pointer-y', '0px');
      });
    });
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) carousels.forEach((carousel) => carouselStates.get(carousel).transition?.finish());
  });
  reducedMotion.addEventListener('change', (event) => {
    if (!event.matches) return;
    carousels.forEach((carousel) => carouselStates.get(carousel).transition?.finish());
  });

  loadCompetitions();
})();
