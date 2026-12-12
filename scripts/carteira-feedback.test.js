import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../js/carteira.js', import.meta.url), 'utf8');
const start = source.indexOf('function errorMessage(error, action)');
const end = source.indexOf('async function run(', start);
assert.ok(start >= 0 && end > start);
const messageFor = (localCpfOnly) => vm.runInNewContext(
  `(${source.slice(start, end).trim()})`, { localCpfOnly }
);

test('local CPF network failures explain how to start the real wallet service', () => {
  const message = messageFor(true)(new TypeError('Failed to fetch'), 'cpf');
  assert.match(message, /API local da carteira/i);
  assert.match(message, /npm run dev:carteira/);
  assert.match(message, /3001/);
});

test('wallet feedback preserves validation, rate limiting and non-local failures', () => {
  const local = messageFor(true);
  assert.match(local({ status: 400 }, 'cpf'), /CPF válido/);
  assert.match(local({ status: 404 }, 'cpf'), /CPF não encontrado/);
  assert.match(local({ status: 429 }, 'cpf'), /Muitas tentativas/);
  assert.doesNotMatch(local({ status: 503 }, 'cpf'), /npm run dev:carteira/);
  assert.doesNotMatch(messageFor(false)(new TypeError('Failed to fetch'), 'login'), /npm run dev:carteira/);
});

test('card registration displays BRA, handles absent values and clears the previous registration', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const elements = new Map([...html.matchAll(/id="([^"]+)"/g)].map(([, id]) => [id, {
    textContent: '',
    attributes: new Map(),
    setAttribute(name, value) { this.attributes.set(name, value); },
    removeAttribute(name) { this.attributes.delete(name); },
    getComputedTextLength() { return this.textContent.length * 40; },
    focus() {}
  }]));
  assert.ok(elements.has('abram-card-bra'), 'The card artwork needs a dynamic registration field');
  assert.ok(elements.has('abram-detail-bra'), 'The registration needs an accessible text equivalent');
  const fields = source.slice(source.indexOf('const fields = {'), source.indexOf('  let pending = null;'));
  const clear = source.slice(source.indexOf('function clearCard()'), source.indexOf('  function reset()'));
  const render = source.slice(source.indexOf('async function setCard(data)'), source.indexOf('  async function loadCard()'));
  const stages = [];
  const context = {
    document: { getElementById: (id) => elements.get(id) },
    photo: elements.get('abram-card-photo'),
    photoStatus: elements.get('abram-photo-status'),
    generation: 0,
    consultationFlipper: { getAnimations: () => [] },
    frontArt: { getAnimations: () => [] },
    showStage(stage) { stages.push(stage); },
    setStatus() {}
  };
  const { setCard, clearCard } = vm.runInNewContext(`${fields}\n${clear}\n${render}\n({ setCard, clearCard })`, context);
  const card = { nome: 'Pessoa de Teste', cpf: '00000000191', nascimento: null, uf: null, foto: null };
  const catarina = { ...card, uf: 'SC' };
  await setCard(catarina);
  assert.equal(elements.get('abram-card-state').textContent, 'Santa Catarina');
  assert.equal(elements.get('abram-detail-state').textContent, 'Santa Catarina');
  assert.equal(catarina.uf, 'SC');
  await setCard({ ...card, uf: 'SP' });
  assert.equal(elements.get('abram-card-state').textContent, 'SP');
  await setCard(card);
  assert.equal(elements.get('abram-card-state').textContent, 'Não informado');
  await setCard({ ...card, bra: 'BRA 0007' });
  assert.equal(elements.get('abram-card-bra').textContent, 'BRA 0007');
  assert.equal(elements.get('abram-detail-bra').textContent, 'BRA 0007');
  const longBra = `BRA ${'0'.repeat(90)}`;
  await setCard({ ...card, bra: longBra });
  assert.equal(elements.get('abram-detail-bra').textContent, longBra);
  assert.equal(elements.get('abram-card-bra').attributes.get('textLength'), '520');
  await setCard({ ...card, bra: null });
  assert.equal(elements.get('abram-card-bra').textContent, 'Não informado');
  assert.equal(elements.get('abram-detail-bra').textContent, 'Não informado');
  await setCard(card);
  assert.equal(elements.get('abram-detail-bra').textContent, 'Não informado');
  await assert.rejects(setCard({ ...card, bra: 7 }), /invalid response/);
  clearCard();
  assert.equal(elements.get('abram-card-bra').textContent, '');
  assert.equal(elements.get('abram-detail-bra').textContent, '');
  assert.equal(elements.get('abram-card-bra').attributes.has('textLength'), false);

  let finishPanel;
  let finishFront;
  const panelDone = new Promise((resolve) => { finishPanel = resolve; });
  const frontDone = new Promise((resolve) => { finishFront = resolve; });
  context.consultationFlipper.getAnimations = () => [{ transitionProperty: 'transform', finished: panelDone }];
  context.frontArt.getAnimations = () => [{ transitionProperty: 'transform', finished: frontDone }];
  stages.length = 0;
  const loading = setCard(card);
  assert.equal(elements.get('abram-card-name').textContent, 'Pessoa de Teste');
  assert.equal(stages.at(-1), 'transition');
  finishPanel();
  await Promise.resolve();
  assert.equal(stages.at(-1), 'transition');
  finishFront();
  await loading;
  assert.equal(stages.at(-1), 'result');

  clearCard();
  let finishInterrupted;
  context.consultationFlipper.getAnimations = () => [{
    transitionProperty: 'transform',
    finished: new Promise((resolve) => { finishInterrupted = resolve; })
  }];
  context.frontArt.getAnimations = () => [];
  stages.length = 0;
  const interrupted = setCard(card);
  context.generation += 1;
  clearCard();
  finishInterrupted();
  await interrupted;
  assert.equal(elements.get('abram-card-name').textContent, '');
  assert.equal(stages.at(-1), 'transition');
});

test('card transition synchronizes the panel and front and exposes only the active panel', () => {
  const element = () => ({
    hidden: false,
    inert: false,
    attributes: new Map(),
    classes: new Set(),
    setAttribute(name, value) { this.attributes.set(name, value); },
    classList: {
      toggle(name, enabled) {
        if (enabled) this.owner.classes.add(name);
        else this.owner.classes.delete(name);
      }
    }
  });
  const makeElement = () => {
    const value = element();
    value.classList.owner = value;
    return value;
  };
  const forms = Object.fromEntries(['cpf', 'login', 'first', 'code'].map((name) => [name, makeElement()]));
  const context = {
    forms,
    localCpfOnly: true,
    access: makeElement(),
    actions: makeElement(),
    consultationFlipper: makeElement(),
    frontArt: makeElement(),
    details: makeElement(),
    faces: makeElement()
  };
  const stage = source.slice(source.indexOf('function showStage(stage)'), source.indexOf('  function setZoom('));
  const showStage = vm.runInNewContext(`(${stage.trim()})`, context);

  showStage('login');
  assert.equal(forms.cpf.hidden, false);
  assert.equal(context.actions.inert, true);
  assert.equal(context.frontArt.classes.has('is-flipped'), false);

  showStage('transition');
  assert.equal(context.consultationFlipper.classes.has('is-flipped'), true);
  assert.equal(context.frontArt.classes.has('is-flipped'), true);
  assert.equal(context.access.inert, true);
  assert.equal(context.actions.inert, true);
  assert.equal(context.details.hidden, true);

  showStage('result');
  assert.equal(context.actions.inert, false);
  assert.equal(context.details.hidden, false);

  showStage('login');
  assert.equal(context.consultationFlipper.classes.has('is-flipped'), false);
  assert.equal(context.frontArt.classes.has('is-flipped'), false);
  assert.equal(context.actions.inert, true);
  assert.equal(context.access.inert, false);
  assert.equal(context.details.hidden, true);

  context.localCpfOnly = false;
  showStage('login');
  assert.equal(forms.cpf.hidden, true);
  assert.equal(forms.login.hidden, false);
  showStage('first');
  assert.equal(forms.first.hidden, false);
});
