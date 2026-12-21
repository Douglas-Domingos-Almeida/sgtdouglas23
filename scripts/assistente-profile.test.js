import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/components/assistente-profile.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const profile = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const require = createRequire(import.meta.url);
const componentUrl = new URL('../src/components/AssistenteUca.tsx', import.meta.url);
const componentSource = (await readFile(componentUrl, 'utf8')).replaceAll('import.meta.url', JSON.stringify(componentUrl.href));
const componentCompiled = ts.transpileModule(componentSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX }
}).outputText;

function avatarHarness(images = {}) {
  const state = [];
  let cursor = 0;
  let effects = [];
  const hooks = {
    useState(initial) {
      const index = cursor++;
      if (!(index in state)) state[index] = initial;
      return [state[index], (value) => { state[index] = typeof value === 'function' ? value(state[index]) : value; }];
    },
    useRef(initial) {
      const index = cursor++;
      if (!(index in state)) state[index] = { current: initial };
      return state[index];
    },
    useEffect(effect, dependencies) {
      const index = cursor++;
      if (!state[index] || dependencies.some((value, position) => value !== state[index][position])) {
        state[index] = dependencies;
        effects.push(effect);
      }
    }
  };
  const module = { exports: {} };
  const customRequire = (name) => name === 'react' ? hooks : name === './assistente-profile' ? profile : require(name);
  new Function('require', 'module', 'exports', componentCompiled)(customRequire, module, module.exports);

  return (photo, assistant = false) => {
    cursor = 0;
    effects = [];
    const element = module.exports.Avatar({ name: 'Maria da Silva', photo, assistant });
    if (state[2]) state[2].current = null;
    const child = element.props.children;
    if (child.type === 'img' && child.props.ref) child.props.ref.current = images[photo] ?? null;
    effects.forEach((effect) => effect());
    return element.props.children;
  };
}

const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 80, 0, 0, 0, 60]);
const jpeg = Buffer.from([255, 216, 255, 0xc0, 0, 8, 8, 0, 60, 0, 80, 1]);
const webp = Buffer.from('RIFF0000WEBPVP8X000000000000000000');
webp.fill(0, 20, 30);
webp[24] = 79; webp[27] = 59;

function file(bytes, type = '') {
  return new File([bytes], 'foto', { type });
}

test('normaliza o nome completo e usa primeira e última iniciais', () => {
  assert.equal(profile.normalizeVisitorName('  Maria   da Silva  '), 'Maria da Silva');
  assert.equal(profile.visitorNameError(''), 'Informe seu nome completo para continuar.');
  assert.match(profile.visitorNameError('Maria'), /nome e sobrenome/);
  assert.equal(profile.visitorNameError('João da Silva'), '');
  assert.equal(profile.visitorInitials('  Maria da Silva '), 'MS');
  assert.equal(profile.visitorInitials('Érica Ávila'), 'ÉÁ');
  assert.equal(profile.visitorInitials(''), '');
});

test('aceita formatos por assinatura e rejeita extensão ou MIME falsos', async () => {
  assert.equal(profile.photoFormat(png), 'image/png');
  assert.equal(profile.photoFormat(jpeg), 'image/jpeg');
  assert.equal(profile.photoFormat(webp), 'image/webp');
  assert.equal(profile.photoFormat(Buffer.from('not a photo')), '');
  assert.equal(await profile.validatePhotoFile(file(png, 'image/png')), '');
  assert.equal(await profile.validatePhotoFile(file(jpeg)), '');
  assert.equal(await profile.validatePhotoFile(file(webp, 'image/webp')), '');
  assert.match(await profile.validatePhotoFile(file(Buffer.from('not a photo'), 'image/png')), /inválida/);
  assert.match(await profile.validatePhotoFile(file(png, 'image/svg+xml')), /JPG, JPEG, PNG ou WEBP/);
  assert.match(await profile.validatePhotoFile(file(Buffer.alloc(0))), /vazio/);
  assert.match(await profile.validatePhotoFile(file(Buffer.alloc(profile.maximumPhotoSize + 1))), /20 MB/);
  assert.equal(await profile.validatePhotoFile(file(png, 'image/jpg')), '');
  assert.equal(await profile.validatePhotoFile(file(png, 'application/octet-stream')), '');
  assert.match(await profile.validatePhotoFile(file(png.subarray(0, 8))), /inválida/);
  assert.match(await profile.validatePhotoFile({ size: 100, type: 'image/jpeg', slice() { throw new Error('private'); } }), /Falha na leitura/);
});

test('limita dimensões e preserva proporção da foto', () => {
  assert.deepEqual(profile.photoDimensions(1280, 720), { width: 640, height: 360 });
  assert.deepEqual(profile.photoDimensions(300, 400), { width: 300, height: 400 });
  assert.deepEqual(profile.photoDimensions(1, 4000), { width: 1, height: 640 });
  assert.deepEqual(profile.photoDimensions(4097, 1), { width: 640, height: 1 });
  assert.deepEqual(profile.photoDimensions(4000, 4000), { width: 640, height: 640 });
  assert.deepEqual(profile.photoDimensions(4096, 4000), { width: 640, height: 625 });
  assert.deepEqual(profile.photoDimensions(8000, 6000), { width: 640, height: 480 });
  assert.equal(profile.photoDimensions(12001, 1), null);
  assert.equal(profile.photoDimensions(10000, 7000), null);
  assert.equal(profile.photoDimensions(0, 10), null);
  assert.equal(profile.photoDimensions(Number.NaN, 10), null);
});

test('distingue permissões negadas, câmera ausente e câmera ocupada', () => {
  assert.match(profile.cameraErrorMessage({ name: 'NotAllowedError' }), /Permissão da câmera negada/);
  assert.match(profile.cameraErrorMessage({ name: 'NotFoundError' }), /Nenhuma câmera/);
  assert.match(profile.cameraErrorMessage({ name: 'NotReadableError' }), /em uso/);
  assert.match(profile.cameraErrorMessage(new Error('unknown')), /Não foi possível abrir/);
});

test('normaliza a imagem em memória, sem usar o nome do arquivo', () => {
  const original = globalThis.document;
  const draws = [];
  const canvas = {
    getContext: () => ({ fillRect() {}, drawImage: (...args) => draws.push(args) }),
    toDataURL: (type, quality) => `data:${type};base64,${quality}`
  };
  globalThis.document = { createElement: () => canvas };
  try {
    const source = {};
    assert.equal(profile.preparePhoto(source, 1280, 720), 'data:image/jpeg;base64,0.88');
    assert.deepEqual(draws, [[source, 0, 0, 640, 360]]);
    assert.throws(() => profile.preparePhoto(source, 12001, 10), /12000/);
  } finally {
    globalThis.document = original;
  }
});

function exif(orientation, little = false) {
  const bytes = Buffer.alloc(38);
  bytes.write('Exif\0\0', 0, 'ascii');
  bytes.write(little ? 'II' : 'MM', 6, 'ascii');
  bytes.writeUInt16BE(little ? 0x2a00 : 0x002a, 8);
  bytes.writeUInt32BE(little ? 0x08000000 : 8, 10);
  bytes.writeUInt16BE(little ? 0x0100 : 1, 14);
  bytes.writeUInt16BE(little ? 0x1201 : 0x0112, 16);
  bytes.writeUInt16BE(little ? 0x0300 : 3, 18);
  bytes.writeUInt32BE(little ? 0x01000000 : 1, 20);
  bytes.writeUInt16BE(little ? ((orientation & 0xff) << 8) : orientation, 24);
  const marker = Buffer.from([0xff, 0xe1, 0, bytes.length + 2]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), marker, bytes, Buffer.from([0xff, 0xd9])]);
}

test('lê orientação EXIF em ambos endianness e ignora valores inválidos', () => {
  for (const little of [false, true]) {
    for (let orientation = 1; orientation <= 8; orientation++) {
      const bytes = exif(orientation, little);
      const result = profile.jpegOrientation(bytes);
      assert.equal(result.orientation, orientation);
      assert.equal(result.little, little);
      assert.equal(result.offset, 30);
    }
  }
  assert.equal(profile.jpegOrientation(exif(9)).orientation, 1);
  assert.equal(profile.jpegOrientation(jpeg).orientation, 1);
});

test('aplica a orientação sem perder a proporção e mantém o canvas limitado', () => {
  const original = globalThis.document;
  const transforms = [];
  const draws = [];
  const canvas = {
    getContext: () => ({
      fillRect() {}, setTransform: (...args) => transforms.push(args), drawImage: (...args) => draws.push(args)
    }),
    toDataURL: () => 'data:image/jpeg;base64,valid'
  };
  globalThis.document = { createElement: () => canvas };
  try {
    for (const orientation of [5, 6, 7, 8]) {
      profile.preparePhoto({}, 800, 400, orientation);
      assert.equal(canvas.width, 320);
      assert.equal(canvas.height, 640);
      assert.deepEqual(draws.at(-1), [{}, 0, 0, 640, 320]);
    }
    assert.deepEqual(transforms, [[0, 1, 1, 0, 0, 0], [0, 1, -1, 0, 320, 0], [0, -1, -1, 0, 320, 640], [0, -1, 1, 0, 0, 640]]);
  } finally {
    globalThis.document = original;
  }
});

test('identifica dimensões dos formatos e só confirma prévia com pixels reais', () => {
  assert.deepEqual(profile.photoHeaderDimensions('image/png', png), { width: 80, height: 60 });
  assert.deepEqual(profile.photoHeaderDimensions('image/jpeg', jpeg), { width: 80, height: 60 });
  assert.deepEqual(profile.photoHeaderDimensions('image/webp', webp), { width: 80, height: 60 });
  assert.equal(profile.previewImageState({ complete: false, naturalWidth: 0 }), 'loading');
  assert.equal(profile.previewImageState({ complete: true, naturalWidth: 0 }), 'error');
  assert.equal(profile.previewImageState({ complete: true, naturalWidth: 80 }), 'ready');
});

test('o avatar exibe a foto válida e usa iniciais somente para a origem que falhou', () => {
  const render = avatarHarness();
  const first = render('data:image/png;base64,first');
  assert.equal(first.type, 'img');
  assert.equal(first.props.src, 'data:image/png;base64,first');
  assert.equal(first.key, 'data:image/png;base64,first');
  assert.equal(first.props.alt, '');

  first.props.onError();
  const fallback = render('data:image/png;base64,first');
  assert.equal(fallback.type, 'span');
  assert.equal(fallback.props.children, 'MS');

  const second = render('data:image/png;base64,second');
  assert.equal(second.type, 'img');
  assert.equal(second.props.src, 'data:image/png;base64,second');
  assert.equal(render('data:image/png;base64,first').type, 'img');
  assert.equal(render('').props.children, 'MS');
});

test('um evento atrasado da foto antiga não impede que a foto nova seja exibida', () => {
  const render = avatarHarness();
  const old = render('data:image/png;base64,old');
  const current = render('data:image/png;base64,current');
  old.props.onError();
  assert.equal(render('data:image/png;base64,current').type, 'img');
  assert.equal(render('data:image/png;base64,current').props.src, current.props.src);
});

test('um erro já concluído antes da montagem do listener também ativa as iniciais', () => {
  const render = avatarHarness({ 'data:image/png;base64,broken': { complete: true, naturalWidth: 0 } });
  const failed = render('data:image/png;base64,broken');
  assert.equal(failed.type, 'img');
  assert.equal(render('data:image/png;base64,broken').props.children, 'MS');
  assert.equal(render('data:image/png;base64,valid').type, 'img');
});

test('o assistente mantém o logo e não usa o fallback do visitante', () => {
  const render = avatarHarness();
  const logo = render(undefined, true);
  assert.equal(logo.type, 'img');
  assert.match(logo.props.src, /imagens\/UCA%20\(2\)\.png$/);
  assert.equal(logo.props.onError, undefined);
});
