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
    this.style = { setProperty: (name, value) => { this.style[name] = value; } };
    const classes = new Set();
    this.classList = {
      add: (name) => classes.add(name),
      toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name),
      contains: (name) => classes.has(name)
    };
  }

  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  getAnimations() { return []; }
}

async function setup(entries, { loadFails = false, reducedMotion = false } = {}) {
  const managementList = new Element();
  const managementStatus = new Element();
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
  let observerCallback;
  const categories = ['Nacional', 'Internacional'].map((category) => {
    const carousel = new Element();
    const track = new Element();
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
      '.competition-carousel__details': details,
      '.news-carousel__button--previous': previous,
      '.news-carousel__button--next': next,
      '.competition-carousel__pause': pause,
      '.news-carousel__viewport': viewport
    })[selector];
    return { category, carousel, track, details, previous, next, pause, viewport, empty };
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
      IntersectionObserver: class {
        constructor(callback) { observerCallback = callback; }
        observe(carousel) { observerCallback([{ target: carousel, isIntersecting: true }]); }
      },
      UcaAdminAuth: { request: async () => {
        requests += 1;
        return loadFails
          ? { ok: false, status: 500, json: async () => ({ message: 'Falha de teste' }) }
          : { ok: true, status: 200, json: async () => entries };
      } }
    },
    URL,
    console: loadFails ? { error() {} } : console
  });
  await new Promise((resolve) => setImmediate(resolve));
  categories.management = { list: managementList, status: managementStatus, filters, requests: () => requests };
  categories.playback = {
    timers,
    fire() {
      const [id, timer] = timers.entries().next().value;
      timers.delete(id);
      timer.callback();
    },
    setVisible(carousel, visible) { observerCallback([{ target: carousel, isIntersecting: visible }]); },
    setDocumentHidden(hidden) {
      document.hidden = hidden;
      documentListeners.visibilitychange();
    },
    reduceMotion() { motionListeners.change({ matches: true }); }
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
  assert.equal(national.track.children[1].style['--stack-y'], '25%');
  national.next.listeners.click();
  assert.equal(national.carousel.dataset.index, '1');
  assert.equal(national.details.children[0].children[0].textContent, 'Segunda');
  assert.equal(national.track.children[0].style['--stack-y'], '-25%');
  assert.equal(national.track.children[1].style['--stack-y'], '0%');
  assert.equal(national.track.children[2].style['--stack-y'], '25%');
  assert.equal(national.track.children[1].attributes['aria-hidden'], 'false');
  assert.equal(national.track.children[0].attributes['aria-hidden'], 'true');
  assert.equal(international.carousel.dataset.index, '0');
  national.previous.listeners.click();
  assert.equal(national.details.children[0].children[0].textContent, 'Primeira');
  assert.equal(national.previous.disabled, false);
});

test('uma competição não cria camadas fictícias e categoria vazia continua informada', async () => {
  const [national, international] = await setup([entry('Nacional', 'Única')]);
  assert.equal(national.track.children.length, 1);
  assert.equal(national.next.hidden, true);
  assert.equal(national.previous.hidden, true);
  assert.equal(national.pause.hidden, true);
  assert.equal(national.empty.hidden, true);
  assert.equal(international.track.children.length, 0);
  assert.equal(international.empty.hidden, false);
});

test('cinco imagens permanecem distribuídas acima e abaixo em toda a navegação', async () => {
  const [national] = await setup(Array.from({ length: 5 }, (_, i) => entry('Nacional', `Competição ${i + 1}`)));
  const cards = national.track.children;
  for (let index = 0; index < 5; index += 1) {
    assert.deepEqual(cards.map((card) => card.style['--stack-y']).sort(), ['-25%', '-50%', '0%', '25%', '50%']);
    assert.equal(cards.filter((card) => card.classList.contains('competition-card--active')).length, 1);
    assert.equal(national.details.children[0].children[0].textContent, `Competição ${index + 1}`);
    assert.equal(national.previous.disabled, false);
    assert.equal(national.next.disabled, false);
    if (index < 4) national.next.listeners.click();
  }
  national.next.listeners.click();
  assert.equal(national.carousel.dataset.index, '0');
  national.previous.listeners.click();
  assert.equal(national.carousel.dataset.index, '4');
});

test('rotação automática continua após navegação manual e permite pausar e retomar', async () => {
  const categories = await setup(Array.from({ length: 3 }, (_, i) => entry('Nacional', `Competição ${i + 1}`)));
  const [national] = categories;
  const { playback } = categories;
  assert.equal(playback.timers.size, 1);
  assert.equal([...playback.timers.values()][0].delay, 1000);
  playback.fire();
  assert.equal(national.carousel.dataset.index, '1');
  assert.equal(national.details.attributes['aria-live'], 'off');
  national.previous.listeners.click();
  assert.equal(national.carousel.dataset.index, '0');
  assert.equal(national.details.attributes['aria-live'], 'polite');
  assert.equal(playback.timers.size, 1);
  assert.equal([...playback.timers.values()][0].delay, 1000);
  national.previous.listeners.click();
  assert.equal(national.carousel.dataset.index, '2');
  playback.fire();
  assert.equal(national.carousel.dataset.index, '0');
  const animation = {
    playState: 'running',
    currentTime: 1000,
    effect: { getComputedTiming: () => ({ endTime: 3000 }) },
    pause() { this.playState = 'paused'; },
    play() { this.playState = 'running'; }
  };
  national.track.children[0].getAnimations = () => [animation];
  national.pause.listeners.click();
  assert.equal(playback.timers.size, 0);
  assert.equal(animation.playState, 'paused');
  assert.equal(national.pause.textContent, 'Retomar movimento');
  national.pause.listeners.click();
  assert.equal(animation.playState, 'running');
  assert.equal([...playback.timers.values()][0].delay, 2000);
  national.pause.listeners.click();
  national.next.listeners.click();
  assert.equal(animation.playState, 'running');
  assert.equal(playback.timers.size, 0);
  national.pause.listeners.click();
  assert.equal(playback.timers.size, 1);
  playback.fire();
  assert.equal(national.carousel.dataset.index, '2');
});

test('autoplay pauses only while a card is hovered and resumes on mouse leave', async () => {
  const categories = await setup([
    entry('Nacional', 'Nacional 1'),
    entry('Nacional', 'Nacional 2'),
    entry('Internacional', 'Internacional 1'),
    entry('Internacional', 'Internacional 2')
  ]);
  const [national, international] = categories;
  const { playback } = categories;

  assert.equal(playback.timers.size, 2);
  assert.ok([...playback.timers.values()].every(({ delay }) => delay === 1000));
  assert.equal(national.carousel.listeners.mouseenter, undefined);
  const animation = {
    playState: 'running',
    currentTime: 200,
    effect: { getComputedTiming: () => ({ endTime: 550 }) },
    pause() { this.playState = 'paused'; },
    play() { this.playState = 'running'; }
  };
  national.track.children[0].getAnimations = () => [animation];
  national.track.children[0].listeners.mouseenter();
  assert.equal(playback.timers.size, 1);
  assert.equal(animation.playState, 'paused');
  assert.equal([...playback.timers.values()][0].delay, 1000);
  assert.equal(international.carousel.dataset.index, '0');

  national.track.children[0].listeners.mouseleave();
  assert.equal(animation.playState, 'running');
  assert.equal(playback.timers.size, 2);
  assert.ok([...playback.timers.values()].every(({ delay }) => delay === 1000));

  national.track.children[0].listeners.mouseenter();
  national.pause.listeners.click();
  national.track.children[0].listeners.mouseleave();
  assert.equal(animation.playState, 'paused');
  assert.equal(playback.timers.size, 1);
  national.pause.listeners.click();
  assert.equal(animation.playState, 'running');
  assert.equal(playback.timers.size, 2);
});

test('rotação respeita visibilidade, movimento reduzido e ausência de itens', async () => {
  const categories = await setup([entry('Nacional', 'Uma'), entry('Nacional', 'Duas')]);
  const [national] = categories;
  const { playback } = categories;
  playback.setVisible(national.carousel, false);
  assert.equal(playback.timers.size, 0);
  playback.setVisible(national.carousel, true);
  assert.equal(playback.timers.size, 1);
  playback.setDocumentHidden(true);
  assert.equal(playback.timers.size, 0);
  playback.setDocumentHidden(false);
  assert.equal(playback.timers.size, 1);
  assert.equal([...playback.timers.values()][0].delay, 1000);
  playback.reduceMotion();
  assert.equal(playback.timers.size, 0);
  assert.equal(national.pause.textContent, 'Retomar movimento');

  const reduced = await setup([entry('Nacional', 'Uma'), entry('Nacional', 'Duas')], { reducedMotion: true });
  assert.equal(reduced.playback.timers.size, 0);
  assert.equal(reduced[0].pause.textContent, 'Retomar movimento');
  const empty = await setup([]);
  assert.equal(empty.playback.timers.size, 0);
});

test('com duas ou seis imagens a pilha não duplica registros e mantém o limite visível', async () => {
  const [two] = await setup([entry('Nacional', 'Uma'), entry('Nacional', 'Duas')]);
  assert.deepEqual(two.track.children.map((card) => card.style['--stack-y']), ['0%', '25%']);
  two.next.listeners.click();
  assert.deepEqual(two.track.children.map((card) => card.style['--stack-y']), ['-25%', '0%']);

  const [six] = await setup(Array.from({ length: 6 }, (_, i) => entry('Nacional', `Competição ${i + 1}`)));
  assert.equal(six.track.children.length, 6);
  assert.equal(six.track.children.filter((card) => card.classList.contains('competition-card--outside')).length, 1);
  assert.deepEqual(six.track.children.filter((card) => !card.classList.contains('competition-card--outside'))
    .map((card) => card.style['--stack-y']).sort(), ['-25%', '-50%', '0%', '25%', '50%']);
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
