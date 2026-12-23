import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../js/main.js', import.meta.url), 'utf8');
const start = source.indexOf("  const views = document.querySelectorAll('.page__view');");
const end = source.indexOf("  window.addEventListener('uca-admin-auth-change', () => {", start);
assert.ok(start >= 0 && end > start);

function setup(initialHash) {
  const classes = () => {
    const items = new Set();
    return {
      add: (name) => items.add(name),
      contains: (name) => items.has(name),
      toggle(name, enabled) { if (enabled) items.add(name); else items.delete(name); }
    };
  };
  const view = (name) => ({ dataset: { view: name }, classList: classes(), setAttribute() {} });
  const home = { ...view('home'), focusOptions: [], focus(options) { this.focusOptions.push(options); } };
  const profile = view('perfil');
  const shortcuts = [{ hidden: false }, { hidden: false }];
  const links = [];
  for (const athlete of [true, true, false]) {
    const link = {
      dataset: { route: 'home' },
      classList: classes(),
      addEventListener(name, callback) { this[`${name}Handler`] = callback; },
      click() { this.clickHandler({ preventDefault() {} }); }
    };
    if (athlete) link.classList.add('athlete-profile__home-link');
    links.push(link);
  }
  const location = { hash: `#${initialHash}` };
  const events = [];
  const scrolls = [];
  const window = {
    location,
    addEventListener() {},
    dispatchEvent(event) { events.push(event); },
    scrollTo(options) { scrolls.push(options); }
  };
  const document = {
    body: { classList: classes() },
    querySelectorAll(selector) {
      if (selector === '.page__view') return [home, profile];
      if (selector === '[data-route]') return links;
      if (selector === '.athlete-profile__view-shortcut') return shortcuts;
      return [];
    },
    querySelector(selector) {
      if (selector === '.page__view[data-view="home"]') return home;
      if (selector === '.page__view[data-view="perfil"]') return profile;
      return null;
    },
    getElementById() { return null; }
  };
  const context = vm.createContext({
    document, window, CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } }
  });
  vm.runInContext(source.slice(start, end), context);
  const route = () => vm.runInContext('handleRoute()', context);
  route();
  return { home, profile, shortcuts, links, location, events, scrolls, route };
}

test('Ranking e Histórico oferecem links próprios para a tela inicial em ambas as entradas', async () => {
  for (const file of ['../index.html', '../html/index.html']) {
    const html = await readFile(new URL(file, import.meta.url), 'utf8');
    assert.match(html, /<main class="page-home page__view page" data-view="home" aria-hidden="false" tabindex="-1">/);
    const ranking = html.slice(html.indexOf('data-panel="filters"'), html.indexOf('</form>', html.indexOf('data-panel="filters"')));
    const history = html.slice(html.indexOf('data-panel="history"'), html.indexOf('</section>', html.indexOf('data-panel="history"')));
    for (const panel of [ranking, history]) {
      const links = [...panel.matchAll(/<a\b[^>]*class="[^"]*\bathlete-profile__home-link\b[^"]*"[^>]*>Voltar à Página Inicial<\/a>/g)];
      assert.equal(links.length, 1, file);
      assert.match(links[0][0], /href="#home"/);
      assert.match(links[0][0], /data-route="home"/);
    }
    assert.match(html, /data-history-shortcut/);
    assert.match(html, /data-ranking-shortcut/);
  }
});

test('cada link sai da respectiva seção, foca a tela inicial e volta ao topo', () => {
  for (const [index, hash, detail] of [[0, 'resultado-ranking', 'ranking'], [1, 'resultado-historico', 'history']]) {
    const { home, profile, shortcuts, links, location, events, scrolls, route } = setup(hash);
    assert.equal(profile.classList.contains('page__view--hidden'), false);
    assert.equal(home.classList.contains('page__view--hidden'), true);
    assert.equal(events.at(-1).detail, detail);
    links[index].click();
    assert.equal(location.hash, 'home');
    assert.equal(home.focusOptions.length, 0);
    assert.equal(scrolls.length, 0);
    route();
    assert.equal(profile.classList.contains('page__view--hidden'), true);
    assert.equal(home.classList.contains('page__view--hidden'), false);
    assert.equal(home.focusOptions.length, 1);
    assert.equal(home.focusOptions[0].preventScroll, true);
    assert.equal(scrolls.length, 1);
    assert.equal(scrolls[0].top, 0);
    assert.equal(scrolls[0].behavior, 'instant');
    assert.ok(shortcuts.every((shortcut) => shortcut.hidden));
  }
});

test('outros links de início não redirecionam foco ou rolagem', () => {
  const { home, links, scrolls, route } = setup('resultado-ranking');
  links[2].click();
  route();
  assert.equal(home.focusOptions.length, 0);
  assert.equal(scrolls.length, 0);
});
