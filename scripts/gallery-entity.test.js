import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../js/main.js', import.meta.url), 'utf8');
const start = source.indexOf('function renderGalleryEntity(element, name)');
const end = source.indexOf('function getGalleryHighlight(card)', start);
assert.ok(start >= 0 && end > start);
const renderGalleryEntity = vm.runInNewContext(`(${source.slice(start, end).trim()})`, {
  document: {
    createElement: () => ({}),
    createTextNode: (text) => ({ textContent: text })
  }
});
const highlightEnd = source.indexOf('function initGalleryCarousel()', end);
assert.ok(highlightEnd > end);
const getGalleryHighlight = vm.runInNewContext(`(${source.slice(end, highlightEnd).trim()})`);

test('dimensiona o cartão para exibir um cartão e meio no carrossel', () => {
  const start = source.indexOf('  function measureCarousel()');
  const end = source.indexOf('  function handleCarouselResize()', start);
  assert.ok(start >= 0 && end > start);
  let width;
  const viewport = { clientWidth: 0 };
  const measureCarousel = vm.runInNewContext(`(${source.slice(start, end).trim()})`, {
    cardsViewport: viewport,
    activeCycle: null,
    pendingIndex: null,
    isPreparing: false,
    set: {},
    stage: { style: { setProperty: (_name, value) => { width = parseFloat(value); } } },
    window: { getComputedStyle: () => ({ columnGap: '8px' }) }
  });

  for (const viewportWidth of [207, 329, 590]) {
    viewport.clientWidth = viewportWidth;
    measureCarousel();
    assert.ok(Math.abs((viewportWidth - width - 8) / width - 0.5) < 1e-10);
  }
});

test('exibe nome em negrito e categoria como texto', () => {
  const element = { replaceChildren(...children) { this.children = children; } };
  renderGalleryEntity(element, 'Nome de teste (Categoria 45 anos)');
  assert.equal(element.hidden, false);
  assert.equal(element.children[0].textContent, 'Nome de teste');
  assert.equal(element.children[1].textContent, ' | Categoria 45 anos');
  renderGalleryEntity(element, '<img src=x>');
  assert.equal(element.children[0].textContent, '<img src=x>');
});

test('oculta a entidade ausente em fotos antigas', () => {
  const element = {};
  renderGalleryEntity(element, '');
  assert.equal(element.hidden, true);
});

test('organiza os dados apenas do registro de conquista selecionado', () => {
  const dataset = {
    photoId: '415cc65e-1302-4e45-8fa7-a2a6235d0e6e',
    entity: 'Atleta de teste (Categoria 45 anos)',
    event: 'Campeão dos 3.000m e 5.000m de Marcha Atlética no 18º Troféu Brasil de Atletismo Máster e Campeonato Catarinense Master.',
    date: '2026'
  };
  const highlight = getGalleryHighlight({ dataset });
  assert.equal(highlight.entity, 'ATLETA DE TESTE | CATEGORIA 45 ANOS');
  assert.equal(highlight.title, 'CAMPEÃO NA MARCHA ATLÉTICA');
  assert.equal(highlight.distances, '3.000 m e 5.000 m');
  assert.equal(highlight.competition, '18º Troféu Brasil de Atletismo Master');
  assert.equal(highlight.championship, 'E Campeonato Catarinense Master');

  assert.equal(getGalleryHighlight({ dataset: { ...dataset, photoId: 'outra-foto' } }), null);
  assert.equal(getGalleryHighlight({ dataset: { ...dataset, event: 'Outra conquista' } }), null);
  assert.equal(getGalleryHighlight({ dataset: { ...dataset, date: '2027' } }), null);
  assert.equal(getGalleryHighlight({ dataset: { ...dataset, entity: 'Outra entidade' } }), null);
});

test('aplica a hierarquia ao texto cadastrado e preserva datas completas', () => {
  const start = source.indexOf('  function setCurrentCard(index)');
  const end = source.indexOf('  function pauseHold()', start);
  assert.ok(start >= 0 && end > start);
  const card = {
    dataset: { entity: 'Atleta de teste (categoria 45 anos)', event: 'Conquista original', date: '2024-06-11' },
    querySelector: () => null,
    classList: { toggle() {} },
    setAttribute() {},
    removeAttribute() {}
  };
  const entity = { replaceChildren(...children) { this.children = children; } };
  const title = {};
  const distances = {};
  const competitions = { replaceChildren(...children) { this.children = children; } };
  const category = {};
  const classes = new Set();
  const setCurrentCard = vm.runInNewContext(`(() => {
    let currentIndex;
    ${source.slice(start, end)}
    return setCurrentCard;
  })()`, {
    cards: [card], entity, title, distances, competitions, category,
    copy: { classList: {
      add: (value) => classes.add(value),
      toggle: (value, enabled) => enabled ? classes.add(value) : classes.delete(value)
    } },
    measureTitle: {}, measureYear: {},
    modulo: (index, length) => index % length,
    renderGalleryEntity, getGalleryHighlight
  });

  setCurrentCard(0);
  assert.ok(classes.has('is-athlete-highlight'));
  assert.equal(entity.children[0].textContent, 'Atleta de teste');
  assert.equal(entity.children[1].textContent, ' | categoria 45 anos');
  assert.equal(title.textContent, 'Conquista original');
  assert.equal(category.textContent, '11/06/2024');
  assert.equal(distances.hidden, true);
  assert.equal(competitions.hidden, true);

  card.dataset.distance = '3.000 m e 5.000 m';
  card.dataset.competition = 'Troféu Brasil';
  setCurrentCard(0);
  assert.equal(distances.hidden, false);
  assert.equal(distances.textContent, card.dataset.distance);
  assert.equal(competitions.hidden, false);
  assert.equal(competitions.textContent, card.dataset.competition);
  card.dataset.event = 'Conquista '.repeat(10);
  setCurrentCard(0);
  assert.ok(classes.has('is-long-title'));
  card.dataset.event = 'Título curto';
  setCurrentCard(0);
  assert.equal(classes.has('is-long-title'), false);

  Object.assign(card.dataset, {
    photoId: '415cc65e-1302-4e45-8fa7-a2a6235d0e6e',
    event: 'Campeão dos 3.000m e 5.000m de Marcha Atlética no 18º Troféu Brasil de Atletismo Máster e Campeonato Catarinense Master.',
    date: '2026',
    distance: 'Prova cadastrada',
    competition: 'Competição cadastrada'
  });
  setCurrentCard(0);
  assert.equal(title.textContent, card.dataset.event);
  assert.equal(distances.textContent, card.dataset.distance);
  assert.equal(competitions.textContent, card.dataset.competition);
});

test('mantém a miniatura ao terminar a expansão e inicia a pausa', () => {
  const start = source.indexOf('  function finishCycle(cycle)');
  const end = source.indexOf('  async function startCycle(index)', start);
  assert.ok(start >= 0 && end > start);
  const displayed = [];
  const visibility = [];
  let holds = 0;
  const makeCycle = (index) => ({
    index,
    card: { classList: { remove() {} } },
    animation: { cancel() {} },
    effects: [],
    element: { remove() {} },
    needsBackground: false
  });
  const begin = vm.runInNewContext(`(() => {
    let activeCycle;
    let nextIndex, pendingIndex, holdRemaining;
    ${source.slice(start, end)}
    return (cycle) => {
      activeCycle = cycle;
      finishExpansion(cycle);
    };
  })()`, {
    cards: [{}, {}, {}], setCurrentCard: (index) => displayed.push(index),
    stage: { classList: { remove: (name) => visibility.push({ name, index: displayed.at(-1) }) } },
    modulo: (index, length) => index % length,
    holdDuration: 3500, resumeHold: () => { holds += 1; }
  });

  const first = makeCycle(1);
  begin(first);
  assert.deepEqual(displayed, [1]);
  assert.deepEqual(visibility, [{ name: 'is-expanding', index: 1 }]);
  assert.equal(holds, 1);
  const second = makeCycle(2);
  begin(second);
  assert.deepEqual(displayed, [1, 2]);
  assert.deepEqual(visibility[1], { name: 'is-expanding', index: 2 });
  assert.equal(holds, 2);
});

test('restaura o texto quando a expansão é interrompida', () => {
  const start = source.indexOf('  function cancelCurrentCycle(');
  const end = source.indexOf('  function finishCycle(cycle)', start);
  assert.ok(start >= 0 && end > start);
  const classes = new Set(['is-expanding']);
  const cycle = {
    phase: 'expansion',
    animation: { cancel() {} },
    effects: [],
    element: { remove() {} },
    card: { classList: { remove() {} } }
  };
  const cancel = vm.runInNewContext(`(() => {
    let backgroundRequestId = 0, isPreparing = false, pendingIndex = null, activeCycle = cycle;
    ${source.slice(start, end)}
    return cancelCurrentCycle;
  })()`, {
    cycle, stage: { classList: { remove: (name) => classes.delete(name) } },
    set: { style: {} }, pauseHold() {}, resetBackgroundLayers() {}
  });

  cancel();
  assert.equal(classes.has('is-expanding'), false);
});

test('destaque usa a foto selecionada e mantém o carrossel pausado', async () => {
  const start = source.indexOf('  async function openHighlight()');
  const end = source.indexOf('  function closeHighlight()', start);
  assert.ok(start >= 0 && end > start);
  const image = { currentSrc: 'foto-selecionada', alt: 'Fotografia selecionada' };
  const highlightImage = {};
  const highlightContent = { replaceChildren(child) { this.child = child; } };
  const highlightDialog = { showModal() { this.open = true; } };
  const highlightClose = { focus() { this.focused = true; } };
  let cancellations = 0;
  const controls = vm.runInNewContext(`(() => {
    let isHighlightOpen = false, currentIndex = 1, holdRemaining = 0;
    ${source.slice(start, end)}
    return { openHighlight, state: () => ({ isHighlightOpen, currentIndex, holdRemaining }) };
  })()`, {
    cards: [{}, { querySelector: () => image }],
    copy: {
      cloneNode: () => ({ append(child) { this.child = child; } }),
      querySelector: () => ({ cloneNode: () => ({ textContent: 'Mensagem atual' }) })
    },
    highlightDialog, highlightImage, highlightContent, highlightClose,
    cancelCurrentCycle: () => { cancellations += 1; },
    window: { clearTimeout() {} }, scrollTimer: 0, holdDuration: 3500,
    applyPlaybackState() {}, ensureImageReady: async () => {}, console
  });
  await controls.openHighlight();
  await controls.openHighlight();
  assert.equal(controls.state().isHighlightOpen, true);
  assert.equal(controls.state().currentIndex, 1);
  assert.equal(controls.state().holdRemaining, 3500);
  assert.equal(cancellations, 1);
  assert.equal(highlightImage.src, 'foto-selecionada');
  assert.equal(highlightImage.alt, 'Fotografia selecionada');
  assert.equal(highlightContent.child.child.textContent, 'Mensagem atual');
  assert.equal(highlightDialog.open, true);
  assert.equal(highlightClose.focused, true);
});

test('falha de carregamento do destaque é informada e libera o carrossel', async () => {
  const start = source.indexOf('  async function openHighlight()');
  const end = source.indexOf('  function closeHighlight()', start);
  const status = {};
  const controls = vm.runInNewContext(`(() => {
    let isHighlightOpen = false, currentIndex = 0, holdRemaining = 0;
    ${source.slice(start, end)}
    return { openHighlight, isOpen: () => isHighlightOpen };
  })()`, {
    cards: [{ querySelector: () => ({}) }], copy: {},
    highlightDialog: {}, highlightImage: {}, highlightContent: {}, highlightClose: {},
    cancelCurrentCycle() {}, window: { clearTimeout() {} }, scrollTimer: 0,
    holdDuration: 3500, applyPlaybackState() {},
    ensureImageReady: async () => { throw new Error('Imagem indisponível'); },
    status, console: { error() {} }
  });
  await controls.openHighlight();
  assert.equal(controls.isOpen(), false);
  assert.equal(status.hidden, false);
  assert.match(status.textContent, /Não foi possível abrir a foto/);
});
