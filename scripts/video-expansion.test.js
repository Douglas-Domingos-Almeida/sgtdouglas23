import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../js/main.js', import.meta.url), 'utf8');
const start = source.indexOf('function initJuntosPodemosVideos()');
const end = source.indexOf('function initVideoRegistration()', start);
assert.ok(start >= 0 && end > start);

class Element {
  constructor() {
    this.listeners = {};
    this.hidden = false;
    this.dataset = {};
    this.attributes = {};
    const classes = new Set();
    this.classList = {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
      toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name)
    };
  }

  addEventListener(name, callback) {
    (this.listeners[name] ||= []).push(callback);
  }

  dispatch(name, details = {}) {
    for (const callback of this.listeners[name] || []) callback({ target: this, ...details });
  }

  setAttribute(name, value) { this.attributes[name] = value; }
  removeAttribute(name) { delete this.attributes[name]; }
  matches() { return false; }
  contains(element) { return element === this; }
}

function setup() {
  const selectors = [
    '[data-slider-content]', '[data-story]', '[data-stage]', '.juntos-podemos-videos__stage-wrap',
    '[data-media-viewport]', '[data-media-panel]', '[data-video]', '[data-external-video]',
    '[data-external-poster]', '[data-external-fallback]', '[data-external-link]', '[data-title]',
    '[data-description]', '[data-category]', '[data-credit]', '[data-details]', '[data-current]',
    '[data-total]', '[data-previous-poster]', '[data-next-poster]', '[data-previous-label]',
    '[data-next-label]',     '[data-play]', '[data-previous]', '[data-next]', '[data-autoplay-toggle]',
    '[data-autoplay-pause]', '[data-autoplay-play]', '[data-media-status]',
    '[data-announcement]', '[data-registered-video-status]', '[data-empty-state]'
  ];
  const elements = Object.fromEntries(selectors.map((selector) => [selector, new Element()]));
  const section = new Element();
  section.querySelector = (selector) => elements[selector] || null;
  const player = elements['[data-video]'];
  const videoSource = new Element();
  player.querySelector = (selector) => selector === 'source' ? videoSource : null;
  player.paused = true;
  player.play = () => {
    player.paused = false;
    player.dispatch('play');
    player.dispatch('playing');
    return Promise.resolve();
  };
  player.pause = () => {
    if (!player.paused) {
      player.paused = true;
      player.dispatch('pause');
    }
  };
  player.load = () => {};
  const document = {
    hidden: false,
    activeElement: null,
    querySelector: (selector) => selector === '.juntos-podemos-videos' ? section : null,
    addEventListener() {}
  };
  let now = 0;
  let nextTimer = 1;
  const timers = new Map();
  const window = {
    UcaEditorialVideoData: [
      { id: 'one', title: 'Um', src: 'one.mp4', kind: 'local' },
      { id: 'two', title: 'Dois', src: 'two.mp4', kind: 'local' }
    ],
    UcaAdminAuth: {
      apiUrl: (path) => path,
      request: async () => ({ ok: true, json: async () => [] })
    },
    matchMedia: () => ({ matches: true, addEventListener() {} }),
    addEventListener() {},
    setTimeout: (callback, delay) => {
      const id = nextTimer++;
      timers.set(id, { callback, at: now + delay });
      return id;
    },
    clearTimeout: (id) => timers.delete(id)
  };
  vm.runInNewContext(`${source.slice(start, end)}\ninitJuntosPodemosVideos();`, {
    document, window, console, URL
  });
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
  return { section, player, elements, advance };
}

test('expands while playing and restores on pause and natural end', async () => {
  const { section, player } = setup();
  assert.equal(section.classList.contains('is-video-playing'), false);
  await player.play();
  assert.equal(section.classList.contains('is-video-playing'), true);
  player.pause();
  assert.equal(section.classList.contains('is-video-playing'), false);
  await player.play();
  player.paused = true;
  player.dispatch('ended');
  assert.equal(section.classList.contains('is-video-playing'), false);
});

test('restores on playback error and when navigating to another video', async () => {
  const { section, player, elements } = setup();
  await player.play();
  player.dispatch('error');
  assert.equal(section.classList.contains('is-video-playing'), false);
  player.pause();
  await player.play();
  elements['[data-next]'].dispatch('click');
  assert.equal(player.paused, true);
  assert.equal(section.classList.contains('is-video-playing'), false);
  assert.equal(elements['[data-current]'].textContent, '02');
});

test('autoplay pauses only over the featured video and resumes on exit', async () => {
  const { elements, advance } = setup();
  await Promise.resolve();
  elements['[data-autoplay-toggle]'].dispatch('click');
  advance(5000);
  assert.equal(elements['[data-current]'].textContent, '02');

  elements['[data-stage]'].dispatch('pointerenter', { pointerType: 'mouse' });
  advance(5000);
  assert.equal(elements['[data-current]'].textContent, '01');

  elements['[data-media-viewport]'].dispatch('pointerenter', { pointerType: 'mouse' });
  advance(10000);
  assert.equal(elements['[data-current]'].textContent, '01');
  elements['[data-media-viewport]'].dispatch('pointerleave', { pointerType: 'mouse' });
  advance(5000);
  assert.equal(elements['[data-current]'].textContent, '02');
});

test('video playback and the pause control prevent automatic navigation', async () => {
  const { player, elements, advance } = setup();
  await Promise.resolve();
  elements['[data-autoplay-toggle]'].dispatch('click');
  await player.play();
  advance(10000);
  assert.equal(elements['[data-current]'].textContent, '01');
  player.pause();
  advance(5000);
  assert.equal(elements['[data-current]'].textContent, '02');
  elements['[data-autoplay-toggle]'].dispatch('click');
  advance(10000);
  assert.equal(elements['[data-current]'].textContent, '02');
});

test('reduced motion starts with autoplay disabled', async () => {
  const { elements, advance } = setup();
  await Promise.resolve();
  advance(10000);
  assert.equal(elements['[data-current]'].textContent, '01');
  assert.equal(elements['[data-autoplay-toggle]'].attributes['aria-pressed'], 'false');
});
