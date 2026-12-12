document.addEventListener('DOMContentLoaded', () => {
  const page = document.querySelector('[data-view="abram-card"]');
  if (!page) return;

  const forms = {
    cpf: document.getElementById('abram-cpf-form'),
    login: document.getElementById('abram-login-form'),
    first: document.getElementById('abram-first-form'),
    code: document.getElementById('abram-code-form')
  };
  const inputs = {
    cpf: document.getElementById('abram-cpf'),
    loginBra: document.getElementById('abram-login-bra'),
    loginPassword: document.getElementById('abram-login-password'),
    firstBra: document.getElementById('abram-first-bra'),
    firstCpf: document.getElementById('abram-first-cpf'),
    code: document.getElementById('abram-code'),
    newPassword: document.getElementById('abram-new-password'),
    confirmPassword: document.getElementById('abram-confirm-password')
  };
  const status = document.getElementById('abram-card-search-status');
  const resultStatus = document.getElementById('abram-card-result-status');
  const access = document.getElementById('abram-card-access');
  const actions = document.getElementById('abram-result-actions');
  const consultationFlipper = document.getElementById('abram-consultation-flipper');
  const frontArt = document.getElementById('abram-front-art');
  const faces = document.getElementById('abram-card-faces');
  const details = document.getElementById('abram-card-details');
  const photo = document.getElementById('abram-card-photo');
  const photoStatus = document.getElementById('abram-photo-status');
  const zoomIn = document.getElementById('abram-zoom-in');
  const zoomOut = document.getElementById('abram-zoom-out');
  const zoomStatus = document.getElementById('abram-zoom-status');
  const fields = {
    nome: [document.getElementById('abram-card-name'), document.getElementById('abram-detail-name'), 1130],
    cpf: [document.getElementById('abram-card-cpf'), document.getElementById('abram-detail-cpf'), 520],
    nascimento: [document.getElementById('abram-card-birth'), document.getElementById('abram-detail-birth'), 420],
    uf: [document.getElementById('abram-card-state'), document.getElementById('abram-detail-state'), 520],
    bra: [document.getElementById('abram-card-bra'), document.getElementById('abram-detail-bra'), 520]
  };
  let pending = null;
  let generation = 0;
  let zoom = 100;
  let csrfToken = '';
  const localCpfOnly = document.querySelector('meta[name="uca-carteira-local-cpf-only"]')?.content === 'true'
    && ['localhost', '127.0.0.1'].includes(window.location.hostname)
    && apiBase() === 'http://127.0.0.1:3001';

  document.getElementById('abram-auth-description').hidden = localCpfOnly;
  document.getElementById('abram-cpf-description').hidden = !localCpfOnly;

  function apiBase() {
    const value = document.querySelector('meta[name="uca-carteira-api-base"]')?.content.trim();
    if (!value) return '';
    try {
      const url = new URL(value);
      const localHttp = url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
      if ((!localHttp && url.protocol !== 'https:') || url.origin !== value
        || url.username || url.password) return '';
      return url.origin;
    } catch {
      return '';
    }
  }

  function setStatus(message, error = false) {
    const activeStatus = actions.inert ? status : resultStatus;
    const inactiveStatus = actions.inert ? resultStatus : status;
    inactiveStatus.textContent = '';
    activeStatus.textContent = message;
    activeStatus.classList.toggle('abram-card__search-status--error', error);
  }

  function setBusy(busy) {
    access.setAttribute('aria-busy', String(busy));
    page.querySelectorAll('form button, #abram-back').forEach((button) => {
      button.disabled = busy || !apiBase();
    });
  }

  function showStage(stage) {
    const result = stage === 'result';
    const transitioning = stage === 'transition';
    if (!result && !transitioning) {
      forms.cpf.hidden = stage !== 'login' || !localCpfOnly;
      forms.login.hidden = stage !== 'login' || localCpfOnly;
      forms.first.hidden = stage !== 'first';
      forms.code.hidden = stage !== 'code';
    }
    for (const [element, active] of [[access, !result && !transitioning], [actions, result]]) {
      element.inert = !active;
      element.setAttribute('aria-hidden', String(!active));
    }
    consultationFlipper.classList.toggle('is-flipped', result || transitioning);
    frontArt.classList.toggle('is-flipped', result || transitioning);
    details.hidden = !result;
    faces.classList.toggle('abram-card__faces--result', result);
  }

  function setZoom(value) {
    zoom = value;
    faces.querySelectorAll('.abram-card__zoom-content').forEach((content) => {
      content.style.width = `${zoom}%`;
    });
    zoomOut.disabled = zoom === 100;
    zoomIn.disabled = zoom === 300;
    zoomStatus.textContent = `Ampliação: ${zoom}%.`;
  }

  function clearCard() {
    Object.values(fields).forEach(([visual, detail]) => {
      visual.textContent = '';
      visual.removeAttribute('textLength');
      detail.textContent = '';
    });
    photo.removeAttribute('src');
    photo.hidden = true;
    photoStatus.textContent = '';
  }

  function reset() {
    generation += 1;
    if (pending) pending.abort();
    pending = null;
    csrfToken = '';
    Object.values(forms).forEach((form) => form.reset());
    clearCard();
    setZoom(100);
    showStage('login');
    setBusy(false);
    setStatus('');
  }

  async function request(path, { method = 'POST', body } = {}) {
    const base = apiBase();
    if (!base) throw new Error('unavailable');
    const controller = new AbortController();
    const current = generation;
    pending = controller;
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    try {
      const headers = { Accept: 'application/json' };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (method !== 'GET' && csrfToken) headers['X-CSRF-Token'] = csrfToken;
      const response = await fetch(`${base}${path}`, {
        method,
        credentials: 'include',
        cache: 'no-store',
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal
      });
      if (!response.ok) {
        const error = new Error('request');
        error.status = response.status;
        throw error;
      }
      const data = response.status === 204 ? null : await response.json();
      if (current !== generation) throw new DOMException('Solicitação cancelada.', 'AbortError');
      return data;
    } finally {
      window.clearTimeout(timeout);
      if (pending === controller) pending = null;
    }
  }

  function errorMessage(error, action) {
    if (error.status === 429) return 'Muitas tentativas. Aguarde alguns minutos antes de tentar novamente.';
    if (localCpfOnly && action === 'cpf' && error.name === 'TypeError') {
      return 'Não foi possível conectar à API local da carteira na porta 3001. Inicie npm run dev:carteira com o banco configurado e use o endereço exibido no terminal.';
    }
    if (action === 'cpf' && error.status === 400) return 'Informe um CPF válido, com 11 dígitos.';
    if (action === 'cpf' && error.status === 404) return 'CPF não encontrado. Procure a administração da UCA.';
    if (action === 'cpf' && error.status === 409) return 'Não foi possível identificar um cadastro único. Procure a administração da UCA.';
    if (action === 'login' && error.status === 401) {
      return 'BRA ou senha inválidos. Se ainda não criou sua senha, use a opção "Primeiro acesso".';
    }
    if (action === 'verify' && error.status === 401) {
      return 'Código ou dados inválidos. Confira o BRA, os dígitos do CPF e o código recebido por e-mail.';
    }
    if (action === 'verify' && error.status === 400) {
      return 'Confira o código recebido e crie uma senha com pelo menos 10 caracteres.';
    }
    if (action === 'first' && error.status === 400) {
      return 'Confira o número BRA e os cinco últimos dígitos do CPF.';
    }
    if (error.status === 400) return 'Confira os dados informados e tente novamente.';
    if (error.status === 401 || error.status === 403) {
      return 'Sessão expirada ou acesso não autorizado. Entre novamente.';
    }
    if (error.status === 404) return 'Cadastro não encontrado. Procure a administração da UCA.';
    return 'Não foi possível acessar o serviço. Tente novamente mais tarde.';
  }

  async function run(action, operation) {
    if (pending) return;
    const current = generation;
    setBusy(true);
    try {
      await operation();
    } catch (error) {
      if (current !== generation) return;
      setStatus(errorMessage(error, action), true);
    } finally {
      if (current === generation) setBusy(false);
    }
  }

  async function setCard(data) {
    if (!data || typeof data.nome !== 'string'
      || (data.cpf !== null && (typeof data.cpf !== 'string' || !/^\d{11}$/.test(data.cpf)))
      || (data.nascimento !== null && typeof data.nascimento !== 'string')
      || (data.uf !== null && typeof data.uf !== 'string')
      || (data.bra !== undefined && data.bra !== null && typeof data.bra !== 'string')
      || (data.foto !== null && (typeof data.foto !== 'string' || data.foto.length > 2800000
        || !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(data.foto)))) {
      throw new Error('invalid response');
    }
    const values = {
      nome: data.nome || 'Não informado',
      cpf: data.cpf ? data.cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : 'Não informado',
      nascimento: data.nascimento || 'Não informado',
      uf: data.uf === 'SC' ? 'Santa Catarina' : data.uf || 'Não informado',
      bra: data.bra || 'Não informado'
    };
    for (const [key, [visual, detail, maximum]] of Object.entries(fields)) {
      visual.removeAttribute('textLength');
      visual.textContent = values[key];
      detail.textContent = values[key];
      if (visual.getComputedTextLength() > maximum) {
        visual.setAttribute('textLength', String(maximum));
        visual.setAttribute('lengthAdjust', 'spacingAndGlyphs');
      }
    }
    if (data.foto) {
      photo.src = data.foto;
      photo.hidden = false;
      photoStatus.textContent = 'Fotografia cadastrada.';
    } else {
      photo.hidden = true;
      photo.removeAttribute('src');
      photoStatus.textContent = 'Fotografia não cadastrada. Procure a administração da UCA.';
    }
    const current = generation;
    document.getElementById('abram-card-result-title').focus();
    showStage('transition');
    const animations = [consultationFlipper, frontArt].flatMap((element) =>
      element.getAnimations().filter((animation) => animation.transitionProperty === 'transform')
    );
    await Promise.allSettled(animations.map((animation) => animation.finished));
    if (current !== generation) return;
    showStage('result');
    setStatus(data.foto ? 'Carteira carregada.' : 'Carteira carregada. Fotografia não cadastrada.');
  }

  async function loadCard() {
    const card = await request('/carteira', { method: 'GET' });
    forms.login.reset();
    forms.first.reset();
    forms.code.reset();
    await setCard(card);
  }

  async function restore() {
    if (!apiBase() || pending) return;
    const current = generation;
    setBusy(true);
    try {
      const session = await request('/auth/session', { method: 'GET' });
      if (current !== generation) return;
      if (session?.role !== 'member' || session.authMethod !== 'password'
        || typeof session.csrfToken !== 'string') return;
      csrfToken = session.csrfToken;
      setStatus('Carregando carteira...');
      await loadCard();
    } catch {
      if (current === generation) {
        csrfToken = '';
        showStage('login');
        setStatus('');
      }
    } finally {
      if (current === generation) setBusy(false);
    }
  }

  forms.cpf.addEventListener('submit', (event) => {
    event.preventDefault();
    run('cpf', async () => {
      setStatus('Consultando carteira...');
      const card = await request('/consulta/cpf', { body: { cpf: inputs.cpf.value.trim() } });
      forms.cpf.reset();
      await setCard(card);
    });
  });

  inputs.firstCpf.addEventListener('input', () => {
    inputs.firstCpf.value = inputs.firstCpf.value.replace(/\D/g, '').slice(0, 5);
  });

  inputs.code.addEventListener('input', () => {
    inputs.code.value = inputs.code.value.replace(/\D/g, '').slice(0, 6);
  });

  forms.login.addEventListener('submit', (event) => {
    event.preventDefault();
    run('login', async () => {
      setStatus('Entrando...');
      const result = await request('/auth/member/login', {
        body: { bra: inputs.loginBra.value, password: inputs.loginPassword.value }
      });
      if (typeof result?.csrfToken !== 'string') throw new Error('invalid response');
      csrfToken = result.csrfToken;
      await loadCard();
    });
  });

  document.getElementById('abram-first-link').addEventListener('click', () => {
    showStage('first');
    setStatus('');
    inputs.firstBra.focus();
  });

  document.getElementById('abram-first-back').addEventListener('click', () => {
    showStage('login');
    setStatus('');
    inputs.loginBra.focus();
  });

  forms.first.addEventListener('submit', (event) => {
    event.preventDefault();
    run('first', async () => {
      setStatus('Solicitando código...');
      await request('/auth/member/first-access', {
        body: { bra: inputs.firstBra.value, cpf: inputs.firstCpf.value }
      });
      showStage('code');
      setStatus('Se os dados estiverem corretos, enviamos um código ao e-mail validado pela UCA. Ele vale por 10 minutos.');
      inputs.code.focus();
    });
  });

  document.getElementById('abram-code-back').addEventListener('click', () => {
    showStage('first');
    setStatus('');
    inputs.firstBra.focus();
  });

  forms.code.addEventListener('submit', (event) => {
    event.preventDefault();
    if (inputs.newPassword.value !== inputs.confirmPassword.value) {
      setStatus('As senhas informadas não coincidem.', true);
      return;
    }
    run('verify', async () => {
      setStatus('Validando código...');
      const result = await request('/auth/member/first-access/verify', {
        body: {
          bra: inputs.firstBra.value,
          cpf: inputs.firstCpf.value,
          code: inputs.code.value,
          password: inputs.newPassword.value
        }
      });
      if (typeof result?.csrfToken !== 'string') throw new Error('invalid response');
      csrfToken = result.csrfToken;
      await loadCard();
    });
  });

  document.getElementById('abram-back').addEventListener('click', () => {
    if (localCpfOnly) {
      reset();
      setStatus('Consulta encerrada.');
      inputs.cpf.focus();
      return;
    }
    run('logout', async () => {
      try {
        await request('/auth/logout', { body: {} });
      } catch (error) {
        if (error.status !== 401 && error.status !== 403) throw error;
      }
      reset();
      setStatus('Sessão encerrada.');
      inputs.loginBra.focus();
    });
  });

  zoomIn.addEventListener('click', () => setZoom(Math.min(300, zoom + 50)));
  zoomOut.addEventListener('click', () => setZoom(Math.max(100, zoom - 50)));

  faces.querySelectorAll('.abram-card__zoom-view').forEach((view) => {
    view.addEventListener('keydown', (event) => {
      if (view.scrollWidth <= view.clientWidth) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        view.scrollLeft += (event.key === 'ArrowRight' ? 1 : -1) * view.clientWidth / 2;
      } else if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        view.scrollLeft = event.key === 'Home' ? 0 : view.scrollWidth;
      }
    });
  });

  window.addEventListener('hashchange', () => {
    reset();
    if (!apiBase()) {
      setStatus('O acesso ainda não está disponível. O serviço da carteira precisa ser configurado.');
      return;
    }
    if (!localCpfOnly && window.location.hash === '#resultado-carteira') restore();
  });

  window.addEventListener('pagehide', reset);

  setZoom(100);
  showStage('login');
  setBusy(false);
  if (!apiBase()) {
    setStatus('O acesso ainda não está disponível. O serviço da carteira precisa ser configurado.');
  } else if (!localCpfOnly && window.location.hash === '#resultado-carteira') {
    restore();
  }
});
