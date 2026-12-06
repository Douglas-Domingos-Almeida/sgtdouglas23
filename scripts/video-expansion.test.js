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

  dispatch(name) {
    for (const callback of this.listeners[name] || []) callback({ target: this });
  }

  setAttribute(name, value) { this.attributes[name] = value; }
  removeAttribute(name) { delete this.attributes[name]; }
}

function setup() {
  const selectors = [
    '[data-slider-content]', '[data-story]', '[data-stage]', '.juntos-podemos-videos__stage-wrap',
    '[data-media-viewport]', '[data-media-panel]', '[data-video]', '[data-external-video]',
    '[data-external-poster]', '[data-external-fallback]', '[data-external-link]', '[data-title]',
    '[data-description]', '[data-category]', '[data-credit]', '[data-details]', '[data-current]',
    '[data-total]', '[data-previous-poster]', '[data-next-poster]', '[data-previous-label]',
    '[data-next-label]', '[data-play]', '[data-previous]', '[data-next]', '[data-media-status]',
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
    setTimeout: () => 1,
    clearTimeout() {}
  };
  vm.runInNewContext(`${source.slice(start, end)}\ninitJuntosPodemosVideos();`, {
    document, window, console, URL
  });
  return { section, player, elements };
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
