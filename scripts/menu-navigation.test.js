import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../js/main.js', import.meta.url), 'utf8');
const start = source.indexOf("  const header = menuToggle?.closest('.site-header--home');");
const end = source.indexOf('  const updateNavigationSelection = ', start);
assert.ok(start >= 0 && end > start);

function setup() {
  const classes = new Set(['site-header--frame-one']);
  const header = {
    classList: {
      contains: (name) => classes.has(name),
      toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name)
    }
  };
  const element = () => ({
    listeners: {},
    attributes: {},
    addEventListener(name, callback) { this.listeners[name] = callback; },
    setAttribute(name, value) { this.attributes[name] = value; },
    dispatch(name, event = {}) { this.listeners[name](event); }
  });
  const menuToggle = element();
  menuToggle.closest = () => header;
  menuToggle.focus = () => { menuToggle.focused = true; };
  const mainNavigation = element();
  const closed = [];
  vm.runInNewContext(source.slice(start, end), {
    menuToggle,
    mainNavigation,
    setSubmenuOpen: () => closed.push('submenu'),
    closeAccountMenu: () => closed.push('account'),
    closeMenuSearch: () => closed.push('search')
  });
  return { header, menuToggle, mainNavigation, closed };
}

test('opens the full menu directly and closes it back to the emblem', () => {
  const { header, menuToggle, closed } = setup();
  menuToggle.dispatch('click');
  assert.equal(header.classList.contains('site-header--expanded'), true);
  assert.equal(header.classList.contains('site-header--frame-one'), false);
  assert.equal(menuToggle.attributes['aria-expanded'], 'true');
  assert.equal(menuToggle.attributes['aria-label'], 'Fechar menu de navegação');

  menuToggle.dispatch('click');
  assert.equal(header.classList.contains('site-header--expanded'), false);
  assert.equal(header.classList.contains('site-header--frame-one'), true);
  assert.equal(menuToggle.attributes['aria-expanded'], 'false');
  assert.deepEqual(closed, ['submenu', 'account', 'search']);
});

test('Escape closes the full menu and restores focus to the emblem', () => {
  const { header, menuToggle, mainNavigation } = setup();
  menuToggle.dispatch('click');
  mainNavigation.dispatch('keydown', { key: 'Escape' });
  assert.equal(header.classList.contains('site-header--frame-one'), true);
  assert.equal(header.classList.contains('site-header--expanded'), false);
  assert.equal(menuToggle.focused, true);
});
