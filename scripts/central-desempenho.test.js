import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import postcss from 'postcss';

const load = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const entries = [
  ['../index.html', 'css/central-desempenho.css'],
  ['../html/index.html', '../css/central-desempenho.css']
];

test('a Central aparece imediatamente antes de Últimas Notícias, sem mudar as seções seguintes', async () => {
  for (const [path, css] of entries) {
    const html = await load(path);
    const central = html.indexOf('<section class="uca-performance"');
    const news = html.indexOf('<section class="news-section" id="atualizacoes">');
    const competitions = html.indexOf('<section class="news-section competition-section" id="proximos-eventos"');
    const videos = html.indexOf('<section class="juntos-podemos-videos" id="inicio"');
    const preceding = html.lastIndexOf('<section class="transformar-uniao"', central);
    assert.ok(preceding >= 0 && central > preceding && news > central && competitions > news, path);
    assert.ok(path === '../index.html' ? videos > competitions : videos >= 0 && videos < central, path);
    assert.doesNotMatch(html.slice(central, news).split('</section>').at(-1), /<section\b/);
    assert.equal((html.match(/<section class="news-section" id="atualizacoes">/g) || []).length, 1);
    assert.equal((html.match(/Últimas Notícias/g) || []).length, 1);
    assert.equal((html.match(/id="central-desempenho"/g) || []).length, 1);
    assert.match(html, /<h2[^>]*>Últimas Notícias<\/h2>/);
    assert.match(html, /id="homeNewsStatus" role="status" aria-live="polite"/);
    assert.match(html, /id="homeNewsGrid"/);
    assert.match(html, /href="#noticias" aria-label="Ver todas as notícias"/);
    assert.ok(html.includes(`href="${css}"`));
    assert.match(html, /data-view="perfil" aria-hidden="true" tabindex="-1"/);
  }
});

test('a Central usa os textos, os links e os ícones solicitados sem alterar o Assistente', async () => {
  for (const [path] of entries) {
    const html = await load(path);
    const section = html.slice(html.indexOf('<section class="uca-performance"'), html.indexOf('<section class="news-section" id="atualizacoes">'));
    assert.match(section, /aria-labelledby="uca-performance-title"/);
    assert.match(section, /SEU DESEMPENHO\. <span>SUA HISTÓRIA\.<\/span>/);
    assert.match(section, /Acompanhe resultados, compare marcas e descubra a evolução dos atletas\./);
    assert.match(section, /Consulte classificações e melhores marcas por ano, prova, gênero e categoria\./);
    assert.match(section, /Pesquise atletas e acompanhe a evolução de suas marcas\./);
    assert.match(section, /HISTÓRICO <span>DE ATLETAS<\/span>/);
    for (const [route, label] of [['resultado-ranking', 'ACESSAR RANKING'], ['resultado-historico', 'ACESSAR HISTÓRICO']]) {
      assert.match(section, new RegExp(`href="#${route}" data-route="${route}">\\s*<span>${label}</span>`));
    }
    assert.equal((section.match(/class="uca-performance__icon"/g) || []).length, 2);
    assert.doesNotMatch(section, /<img\b|id="uca-assistente"|<script/);
    assert.match(section, /<footer class="uca-performance__footer">/);
  }
  const root = await load('../index.html');
  assert.equal((root.match(/id="uca-assistente"/g) || []).length, 1);
  assert.equal((root.match(/src="\/src\/assistente\.tsx"/g) || []).length, 1);
});

test('o CSS da Central é isolado e cobre telas menores, teclado e movimento reduzido', async () => {
  const css = postcss.parse(await load('../css/central-desempenho.css'));
  const selectors = new Set();
  const media = new Set();
  css.walkRules((rule) => {
    rule.selectors.forEach((selector) => {
      assert.match(selector, /^\.uca-performance(?:[^\s]*)/);
      selectors.add(selector);
    });
  });
  css.walkAtRules((rule) => media.add(rule.params));
  assert.ok(selectors.has('.uca-performance__action:focus-visible'));
  assert.ok(selectors.has('.uca-performance__cards'));
  assert.ok(media.has('(min-width: 960px)'));
  assert.ok(media.has('(prefers-reduced-motion: reduce)'));
  assert.ok(media.has('(forced-colors: active)'));
  let cards;
  css.walkRules('.uca-performance__cards', (rule) => {
    if (rule.parent.type === 'atrule' && rule.parent.params === '(min-width: 960px)') cards = rule;
  });
  assert.ok(cards.nodes.some((node) => node.prop === 'grid-template-columns' && node.value === 'repeat(2, minmax(0, 1fr))'));
});

test('os cartões usam as rotas originais e focam a tela de resultados no topo', async () => {
  const source = await load('../js/main.js');
  const start = source.indexOf("  const views = document.querySelectorAll('.page__view');");
  const end = source.indexOf("  window.addEventListener('uca-admin-auth-change', () => {", start);
  assert.ok(start >= 0 && end > start);
  const createView = (name) => ({
    dataset: { view: name },
    classList: { toggle() {}, contains() { return false; } },
    setAttribute() {},
    focus(options) { this.focusOptions = options; }
  });
  const home = createView('home');
  const profile = createView('perfil');
  const links = ['resultado-ranking', 'resultado-historico'].map((route) => ({
    dataset: { route },
    classList: { contains: (name) => name === 'uca-performance__action' },
    addEventListener(name, callback) { this[`${name}Handler`] = callback; },
    click() { this.clickHandler({ preventDefault() {} }); }
  }));
  const events = [];
  const scrolls = [];
  const window = {
    location: { hash: '#home' },
    addEventListener() {},
    dispatchEvent(event) { events.push(event); },
    scrollTo(options) { scrolls.push(options); }
  };
  const document = {
    body: { classList: { toggle() {} } },
    querySelectorAll(selector) {
      if (selector === '.page__view') return [home, profile];
      if (selector === '[data-route]') return links;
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
  for (const [index, detail] of ['ranking', 'history'].entries()) {
    links[index].click();
    assert.equal(window.location.hash, links[index].dataset.route);
    assert.equal(profile.focusOptions, undefined);
    vm.runInContext('handleRoute()', context);
    assert.equal(events.at(-1).type, 'athlete-panel-change');
    assert.equal(events.at(-1).detail, detail);
    assert.equal(profile.focusOptions.preventScroll, true);
    assert.equal(scrolls.at(-1).top, 0);
    assert.equal(scrolls.at(-1).behavior, 'instant');
    delete profile.focusOptions;
  }
});
