import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../js/competitions.js', import.meta.url), 'utf8');

class Element {
  constructor() {
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.listeners = {};
    this.className = '';
    this.style = { setProperty: (name, value) => { this.style[name] = value; } };
    const classes = () => new Set(this.className.split(/\s+/).filter(Boolean));
    const write = (value) => { this.className = [...value].join(' '); };
    this.classList = {
      add: (name) => { const value = classes(); value.add(name); write(value); },
      toggle: (name, enabled) => { const value = classes(); enabled ? value.add(name) : value.delete(name); write(value); },
      contains: (name) => classes().has(name)
    };
  }

  append(...children) { children.forEach((child) => { child.parentElement = this; this.children.push(child); }); }
  replaceChildren(...children) { this.children.forEach((child) => { child.parentElement = null; }); this.children = []; this.append(...children); }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter((child) => child !== this); }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  querySelectorAll(selector) {
    const names = selector.split(',').map((part) => part.trim().slice(1));
    return this.children.flatMap((child) => [
      ...(child.classList && names.some((name) => child.classList.contains(name)) ? [child] : []),
      ...(child.querySelectorAll ? child.querySelectorAll(selector) : [])
    ]);
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  animate(keyframes, options) {
    const animation = {
      keyframes, options, onfinish: null, oncancel: null,
      finish() { if (this.onfinish) this.onfinish(); },
      cancel() { if (this.oncancel) this.oncancel(); }
    };
    animations.push(animation);
    return animation;
  }
}

let animations = [];

async function setup(entries, { loadFails = false, reducedMotion = false } = {}) {
  animations = [];
  const managementList = new Element();
  const managementStatus = new Element();
  const imageViewer = new Element();
  const expandedImage = new Element();
  const closeImageButton = new Element();
  const imageViewerError = new Element();
  imageViewer.querySelector = (selector) => ({
    '[data-competition-image-expanded]': expandedImage,
    '[data-competition-image-close]': closeImageButton,
    '[data-competition-image-error]': imageViewerError
  })[selector] || null;
  imageViewer.showModal = () => { imageViewer.open = true; };
  imageViewer.close = () => { imageViewer.open = false; };
  const filters = ['Nacional', 'Internacional'].map((category) => {
    const filter = new Element();
    filter.dataset.competitionFilter = category;
    return filter;
  });
  let requests = 0;
  let nextTimerId = 0;
  const timers = new Map();
  const documentListeners = {};
  const motionListeners = {};
  const motion = {
    matches: reducedMotion,
    addEventListener: (name, callback) => { motionListeners[name] = callback; }
  };
  const categories = ['Nacional', 'Internacional'].map((category) => {
    const carousel = new Element();
    const track = new Element();
    const action = new Element();
    const details = new Element();
    const previous = new Element();
    const next = new Element();
    const pause = new Element();
    const viewport = new Element();
    const empty = new Element();
    track.dataset.competitionTrack = category;
    carousel.dataset.competitionCarousel = category;
    track.closest = () => carousel;
    carousel.querySelector = (selector) => ({
      '.competition-carousel__track': track,
      '.competition-carousel__action': action,
      '.competition-carousel__details': details,
      '.news-carousel__button--previous': previous,
      '.news-carousel__button--next': next,
      '.competition-carousel__pause': pause,
      '.news-carousel__viewport': viewport
    })[selector];
    return { category, carousel, track, action, details, previous, next, pause, viewport, empty };
  });
  const document = {
    currentScript: { src: 'http://localhost/js/competitions.js' },
    hidden: false,
    addEventListener: (name, callback) => { documentListeners[name] = callback; },
    getElementById: (id) => ({
      competitionManagementList: managementList,
      competitionManagementStatus: managementStatus
    })[id] || null,
    createElement: () => new Element(),
    createElementNS: () => new Element(),
    createTextNode: (text) => ({ textContent: text }),
    querySelector(selector) {
      if (selector === '[data-competition-image-viewer]') return imageViewer;
      return categories.find(({ category }) => selector === `[data-competition-empty="${category}"]`)?.empty || null;
    },
    querySelectorAll(selector) {
      if (selector === '[data-competition-track]') return categories.map(({ track }) => track);
      if (selector === '[data-competition-filter]') return filters;
      if (selector === '.competition-carousel') return categories.map(({ carousel }) => carousel);
      return [];
    }
  };
  vm.runInNewContext(source, {
    document,
    window: {
      location: { href: 'http://localhost/' },
      matchMedia: () => motion,
      setTimeout: (callback, delay) => {
        const id = ++nextTimerId;
        timers.set(id, { callback, delay });
        return id;
      },
      clearTimeout: (id) => timers.delete(id),
      UcaAdminAuth: { request: async () => {
        requests += 1;
        return loadFails
          ? { ok: false, status: 500, json: async () => ({ message: 'Falha de teste' }) }
          : { ok: true, status: 200, json: async () => entries };
      } }
    },
    URL,
    getComputedStyle: () => ({ opacity: '0.8', filter: 'blur(2px)' }),
    console: loadFails ? { error() {} } : console
  });
  await new Promise((resolve) => setImmediate(resolve));
  categories.management = { list: managementList, status: managementStatus, filters, requests: () => requests };
  categories.imageViewer = { dialog: imageViewer, image: expandedImage, close: closeImageButton, error: imageViewerError };
  categories.playback = {
    timers,
    fire() {
      const [id, timer] = timers.entries().next().value;
      timers.delete(id);
      timer.callback();
    },
    setDocumentHidden(hidden) {
      document.hidden = hidden;
      documentListeners.visibilitychange();
    },
    reduceMotion() { motion.matches = true; motionListeners.change({ matches: true }); }
  };
  return categories;
}

function entry(category, name) {
  return { category, name, image: 'imagens/example.jpg', enrollmentStatus: 'open', expectedDate: '2026-12-01' };
}

test('navegação reorganiza camadas e informações sem afetar a outra categoria', async () => {
  const [national, international] = await setup([
    entry('Nacional', 'Primeira'),
    entry('Nacional', 'Segunda'),
    entry('Nacional', 'Terceira'),
    entry('Internacional', 'Outra')
  ]);
  assert.equal(national.details.children[0].children[0].textContent, 'Primeira');
  assert.equal(national.track.children[0].children[0].alt, 'Imagem da competição: Terceira');
  assert.equal(national.track.children[1].children[0].alt, 'Imagem da competição: Segunda');
  national.next.listeners.click();
  assert.equal(national.carousel.dataset.index, '1');
  assert.equal(national.details.children[0].children[0].textContent, 'Segunda');
  assert.equal(national.track.children[2].classList.contains('competition-card--active'), true);
  assert.equal(national.track.children[0].attributes['aria-hidden'], 'true');
  assert.equal(international.carousel.dataset.index, '0');
  animations[animations.length - 1].finish();
  national.previous.listeners.click();
  assert.equal(national.details.children[0].children[0].textContent, 'Primeira');
  assert.equal(national.previous.disabled, false);
});

test('uma competição não cria camadas fictícias e categoria vazia continua informada', async () => {
  const [national, international] = await setup([entry('Nacional', 'Única')]);
  assert.equal(national.track.children.filter((child) => child.classList.contains('competition-card--active')).length, 1);
  assert.equal(national.track.children.filter((child) => child.classList.contains('competition-card--previous')).length, 0);
  assert.equal(national.next.hidden, true);
  assert.equal(national.previous.hidden, true);
  assert.equal(national.pause.hidden, true);
  assert.equal(national.empty.hidden, true);
  assert.equal(international.track.children.length, 0);
  assert.equal(international.empty.hidden, false);
});

test('visualização ampliada abre a imagem ativa de cada categoria e preserva as seleções', async () => {
  const categories = await setup([
    entry('Nacional', 'Uma'), entry('Nacional', 'Duas'), entry('Internacional', 'Outra')
  ], { reducedMotion: true });
  const [national, international] = categories;
  const { dialog, image, close, error } = categories.imageViewer;
  const active = (category) => category.track.querySelector('.competition-card--active');
  const open = (category) => category.action.querySelector('.competition-card__view').listeners.click();

  assert.equal(active(national).querySelector('.competition-card__view'), null);
  assert.equal(national.action.children.length, 1);
  assert.equal(national.track.children[0].querySelector('.competition-card__view'), null);
  open(national);
  assert.equal(dialog.open, true);
  assert.equal(image.src, active(national).children[0].src);
  assert.equal(image.alt, 'Imagem da competição: Uma');
  image.listeners.error();
  assert.equal(error.hidden, false);
  close.listeners.click();
  assert.equal(dialog.open, false);
  national.next.listeners.click();
  open(national);
  assert.equal(image.alt, 'Imagem da competição: Duas');
  assert.equal(error.hidden, true);
  let prevented = false;
  dialog.listeners.keydown({ key: 'Escape', preventDefault: () => { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(dialog.open, false);
  open(international);
  assert.equal(image.alt, 'Imagem da competição: Outra');
  close.listeners.click();
  assert.equal(national.carousel.dataset.index, '1');
  assert.equal(international.carousel.dataset.index, '0');
});

test('navegação manual é cíclica, sem temporizador e com prévias mesmo para dois itens', async () => {
  const categories = await setup([entry('Nacional', 'Uma'), entry('Nacional', 'Duas')], { reducedMotion: true });
  const [national] = categories;
  assert.equal(categories.playback.timers.size, 0);
  assert.equal(national.pause.hidden, true);
  assert.equal(national.track.children[0].children[0].alt, 'Imagem da competição: Duas');
  assert.equal(national.track.children[1].children[0].alt, 'Imagem da competição: Duas');
  national.previous.listeners.click();
  assert.equal(national.carousel.dataset.index, '1');
  assert.equal(national.track.children[3].textContent, '02 / 02');
  national.next.listeners.click();
  assert.equal(national.carousel.dataset.index, '0');
  assert.equal(animations.length, 0);
});

test('transições de 700 ms enfileiram cliques sem interferir na outra categoria', async () => {
  const [national, international] = await setup([
    entry('Nacional', 'Uma'), entry('Nacional', 'Duas'), entry('Nacional', 'Três'),
    entry('Internacional', 'Outra'), entry('Internacional', 'Mais uma')
  ]);
  national.next.listeners.click();
  assert.ok(animations.every((animation) => animation.options.duration === 700));
  national.next.listeners.click();
  assert.equal(national.carousel.dataset.index, '1');
  international.next.listeners.click();
  assert.equal(international.carousel.dataset.index, '1');
  const nationalFinish = animations.find((animation) => animation.onfinish);
  nationalFinish.finish();
  assert.equal(national.carousel.dataset.index, '2');
});

test('gestos horizontais e teclas navegam sem interpretar rolagem vertical como gesto', async () => {
  const [national] = await setup([entry('Nacional', 'Uma'), entry('Nacional', 'Duas')], { reducedMotion: true });
  const target = { closest: () => null };
  national.viewport.listeners.touchstart({ target, changedTouches: [{ clientX: 100, clientY: 100 }] });
  national.viewport.listeners.touchend({ changedTouches: [{ clientX: 40, clientY: 200 }] });
  assert.equal(national.carousel.dataset.index, '0');
  national.viewport.listeners.touchstart({ target, changedTouches: [{ clientX: 100, clientY: 100 }] });
  national.viewport.listeners.touchend({ changedTouches: [{ clientX: 40, clientY: 110 }] });
  assert.equal(national.carousel.dataset.index, '1');
  let prevented = false;
  national.carousel.listeners.keydown({ key: 'ArrowRight', preventDefault: () => { prevented = true; } });
  assert.equal(national.carousel.dataset.index, '0');
  assert.equal(prevented, true);
});

test('alterar para movimento reduzido conclui a transição e a fila de navegação', async () => {
  const categories = await setup([entry('Nacional', 'Uma'), entry('Nacional', 'Duas'), entry('Nacional', 'Três')]);
  const [national] = categories;
  national.next.listeners.click();
  national.next.listeners.click();
  national.next.listeners.click();
  categories.playback.reduceMotion();
  assert.equal(national.carousel.dataset.index, '0');
  assert.equal(national.track.children.filter((child) => child.classList.contains('competition-card--active')).length, 1);
});

test('filtros alternam categorias e retornam à lista geral sem novas requisições', async () => {
  const { management } = await setup([
    entry('Nacional', 'Nacional 1'),
    entry('Nacional', 'Nacional 2'),
    entry('Internacional', 'Internacional 1')
  ]);
  const [national, international] = management.filters;
  const names = () => management.list.children.map((row) => row.children[1].children[0].textContent);
  assert.deepEqual(names(), ['Nacional 1', 'Nacional 2', 'Internacional 1']);
  national.listeners.click();
  assert.deepEqual(names(), ['Nacional 1', 'Nacional 2']);
  assert.equal(national.attributes['aria-pressed'], 'true');
  assert.equal(international.attributes['aria-pressed'], 'false');
  international.listeners.click();
  assert.deepEqual(names(), ['Internacional 1']);
  assert.equal(national.attributes['aria-pressed'], 'false');
  assert.equal(international.attributes['aria-pressed'], 'true');
  international.listeners.click();
  assert.deepEqual(names(), ['Nacional 1', 'Nacional 2', 'Internacional 1']);
  assert.equal(international.attributes['aria-pressed'], 'false');
  assert.equal(management.requests(), 1);
});

test('filtro vazio informa a categoria e erro de carregamento não é ocultado', async () => {
  const { management } = await setup([entry('Nacional', 'Nacional')]);
  management.filters[1].listeners.click();
  assert.equal(management.list.children.length, 0);
  assert.equal(management.status.textContent, 'Nenhuma competição internacional cadastrada.');

  const failed = await setup([], { loadFails: true });
  assert.equal(failed.management.filters[0].disabled, true);
  assert.match(failed.management.status.textContent, /Falha de teste/);
  assert.equal(failed.management.status.dataset.state, 'error');
});
