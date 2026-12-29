import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../js/news.js', import.meta.url), 'utf8');
const summaryStart = source.indexOf('  function getSummary(item)');
const summaryEnd = source.indexOf('  function hasAvailableCover(item)', summaryStart);
assert.ok(summaryStart >= 0 && summaryEnd > summaryStart);
const getSummary = vm.runInThisContext(`(${source.slice(summaryStart, summaryEnd).trim()})`);
const autoplayStart = source.indexOf('  function syncHomeCarouselAutoplay()');
const autoplayEnd = source.indexOf('  function updateHomeCarousel()', autoplayStart);
const controlsStart = source.indexOf('  function initializeHomeCarouselControls()');
const controlsEnd = source.indexOf('  async function loadStoredNews()', controlsStart);
assert.ok(autoplayStart >= 0 && autoplayEnd > autoplayStart && controlsStart >= 0 && controlsEnd > controlsStart);

class Element {
  constructor() {
    this.listeners = {};
  }

  addEventListener(name, callback) {
    (this.listeners[name] ||= []).push(callback);
  }

  dispatch(name, details = {}) {
    for (const callback of this.listeners[name] || []) callback({ target: this, ...details });
  }

  contains(element) { return element === this; }
}

function setup() {
  let now = 0;
  let nextTimer = 1;
  const timers = new Map();
  const window = {
    setTimeout(callback, delay) {
      const id = nextTimer++;
      timers.set(id, { callback, at: now + delay });
      return id;
    },
    clearTimeout(id) { timers.delete(id); }
  };
  const document = new Element();
  document.hidden = false;
  const homeGrid = new Element();
  const homeCarousel = new Element();
  const homeCarouselPrevious = new Element();
  const homeCarouselNext = new Element();
  const homeCarouselToggle = new Element();
  const homeCarouselIndicators = new Element();
  const center = { dataset: { position: 'center' }, contains: (element) => element === center };
  const side = { dataset: { position: 'left' } };
  center.closest = () => center;
  side.closest = () => side;
  homeGrid.querySelector = () => center;
  const reducedMotionQuery = new Element();
  const context = {
    document, window, homeGrid, homeCarousel, homeCarouselPrevious, homeCarouselNext,
    homeCarouselToggle, homeCarouselIndicators, reducedMotionQuery, performance: { now: () => now }
  };
  vm.runInNewContext(`
    let homeCarouselItems = [{}, {}], homeCarouselIndex = 0, homeCarouselTimer = null;
    let homeCarouselAutoplayEnabled = true, homeCarouselHovered = false, homeCarouselFocused = false;
    let homeCarouselVisible = false, homeCarouselPointerStart = null, suppressCarouselClickUntil = 0;
    ${source.slice(autoplayStart, autoplayEnd)}
    function setHomeCarouselIndex(index) {
      homeCarouselIndex = (index + homeCarouselItems.length) % homeCarouselItems.length;
      syncHomeCarouselAutoplay();
    }
    function updateHomeCarousel() { syncHomeCarouselAutoplay(); }
    ${source.slice(controlsStart, controlsEnd)}
    initializeHomeCarouselControls();
    syncHomeCarouselAutoplay();
    this.currentIndex = () => homeCarouselIndex;
  `, context);

  function advance(milliseconds) {
    const target = now + milliseconds;
    while (true) {
      const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > target) break;
      now = next[1].at;
      timers.delete(next[0]);
      next[1].callback();
    }
    now = target;
  }
  return { homeGrid, homeCarouselToggle, center, side, advance, currentIndex: context.currentIndex };
}

test('news advances in a loop and lateral hover does not pause it', () => {
  const { homeGrid, side, advance, currentIndex } = setup();
  homeGrid.dispatch('pointerover', { pointerType: 'mouse', target: side });
  advance(5000);
  assert.equal(currentIndex(), 1);
  advance(5000);
  assert.equal(currentIndex(), 0);
});

test('news pauses over the featured slide and resumes on exit', () => {
  const { homeGrid, center, side, advance, currentIndex } = setup();
  homeGrid.dispatch('pointerover', { pointerType: 'mouse', target: center });
  advance(10000);
  assert.equal(currentIndex(), 0);
  homeGrid.dispatch('pointerout', { pointerType: 'mouse', target: center, relatedTarget: side });
  advance(5000);
  assert.equal(currentIndex(), 1);
});

test('the existing news pause control remains effective', () => {
  const { homeCarouselToggle, advance, currentIndex } = setup();
  homeCarouselToggle.dispatch('click');
  advance(10000);
  assert.equal(currentIndex(), 0);
  homeCarouselToggle.dispatch('click');
  advance(5000);
  assert.equal(currentIndex(), 1);
});

test('news summary preserves excerpts and strips multiline HTML comments without changing fallback', () => {
  assert.equal(getSummary({ excerpt: 'Resumo explícito', content: 'Corpo' }), 'Resumo explícito');
  assert.equal(getSummary({ excerpt: 'POSTADO EM: 29/12/2026', content: '# Título\n\n<!-- oculto\ncontinuação -->\n\nResumo visível\n\nOutro parágrafo' }), 'Resumo visível');
  assert.equal(getSummary({ content: '<!-- oculto -->Texto visível<!-- outro -->' }), 'Texto visível');
  assert.equal(getSummary({ content: '# Somente título\n\n<!-- oculto -->' }), '');
});
