(() => {
  const publicDataBase = document.querySelector('meta[name="uca-public-data"]')?.content;
  const readOnlyMessage = 'Esta versão é somente para consulta. Faça alterações no ambiente local e publique uma nova versão do site.';
  const configuredApiBase = document.querySelector('meta[name="uca-api-base"]')?.content
    || 'http://127.0.0.1:3000';
  const apiBase = new URL(configuredApiBase);
  if (!['http:', 'https:'].includes(apiBase.protocol)
    || apiBase.pathname !== '/'
    || apiBase.search
    || apiBase.hash
    || apiBase.username
    || apiBase.password) {
    throw new Error('A URL da API administrativa deve ser uma origem HTTP(S) sem caminho ou credenciais.');
  }

  const apiUrl = (pathname) => new URL(pathname.replace(/^\/+/, ''), `${apiBase.origin}/`).href;
  const dialog = document.getElementById('adminAuthDialog');
  const form = document.getElementById('adminAuthForm');
  const secondForm = document.getElementById('adminAuthSecondForm');
  const status = document.getElementById('adminAuthStatus');
  const accountPanel = document.getElementById('adminAuthAccount');
  const scene = document.querySelector('[data-auth-scene]');
  const flipper = document.querySelector('[data-auth-flipper]');
  const frontFace = document.querySelector('[data-auth-face-front]');
  const repeatFace = frontFace?.cloneNode(true);
  if (repeatFace) {
    repeatFace.removeAttribute('data-auth-face-front');
    repeatFace.setAttribute('data-auth-face-repeat', '');
    repeatFace.classList.add('admin-auth-dialog__face--back');
    repeatFace.hidden = true;
    repeatFace.inert = true;
    repeatFace.setAttribute('aria-hidden', 'true');
    const ids = new Map();
    repeatFace.querySelectorAll('[id]').forEach((element) => {
      const originalId = element.id;
      element.id = `${originalId}Repeat`;
      ids.set(originalId, element.id);
    });
    repeatFace.querySelectorAll('[for]').forEach((label) => {
      const target = ids.get(label.getAttribute('for'));
      if (target) label.setAttribute('for', target);
    });
    frontFace.after(repeatFace);
  }
  const repeatForm = repeatFace?.querySelector('form');
  if (repeatForm) {
    repeatForm.reset();
    repeatForm.elements.namedItem('username').value = '';
    repeatForm.elements.namedItem('password').value = '';
  }
  const secondFace = document.querySelector('[data-auth-face-second]');
  const backFace = document.querySelector('[data-auth-face-back]');
  const helpTitle = document.getElementById('adminAuthHelpTitle');
  const helpPanel = document.querySelector('[data-auth-help-panel]');
  const helpBack = document.querySelector('[data-auth-help-back]');
  const passwordChangeForm = document.getElementById('adminPasswordChangeForm');
  const accountStatus = document.getElementById('adminAuthAccountStatus');
  const toggle = document.querySelector('[data-admin-auth-toggle]');
  const accountMenuToggle = document.querySelector('[data-account-menu-toggle]');
  const accountMenu = document.getElementById('account-registration-submenu');
  const userManagement = document.querySelector('[data-user-management]');
  const userForm = document.getElementById('adminUserCreateForm');
  const userList = document.getElementById('adminUserList');
  const userStatus = document.getElementById('adminUserStatus');
  const accountUsername = document.querySelector('[data-auth-username]');
  const memberRegistration = document.querySelector('[data-auth-member-registration]');
  let session = { authenticated: false, username: '', role: '', csrfToken: '' };
  let apiAvailable = true;
  let activeFace = 'login';
  let helpReturnFace = 'login';
  let flipInProgress = false;
  let flipGeneration = 0;
  let closeInProgress = false;
  let dialogGeneration = 0;
  let loginInProgress = false;
  let stopLoginProgress = null;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function setVisualState(state) {
    if (dialog) dialog.dataset.authState = state;
  }

  function resetPasswordVisibility(loginForm) {
    const passwordInput = loginForm.elements.namedItem('password');
    const button = loginForm.querySelector('[data-password-visibility]');
    if (!passwordInput || !button) return;
    passwordInput.type = 'password';
    button.classList.remove('admin-auth-dialog__password-toggle--visible');
    button.setAttribute('aria-label', 'Mostrar senha');
    button.setAttribute('title', 'Mostrar senha');
    button.setAttribute('aria-pressed', 'false');
  }

  function setFaceAccessibility(face) {
    const loginActive = face === 'login';
    if (frontFace) {
      frontFace.inert = !loginActive;
      frontFace.setAttribute('aria-hidden', String(!loginActive));
    }
    if (backFace) {
      backFace.hidden = face === 'second' || face === 'repeat';
      backFace.inert = loginActive || face === 'second' || face === 'repeat';
      backFace.setAttribute('aria-hidden', String(loginActive || face === 'second' || face === 'repeat'));
    }
    if (repeatFace) {
      repeatFace.hidden = face !== 'repeat';
      repeatFace.inert = face !== 'repeat';
      repeatFace.setAttribute('aria-hidden', String(face !== 'repeat'));
    }
    if (secondFace) {
      secondFace.hidden = face !== 'second';
      secondFace.inert = face !== 'second';
      secondFace.setAttribute('aria-hidden', String(face !== 'second'));
    }
    if (helpPanel) helpPanel.hidden = face !== 'help';
    dialog?.setAttribute('aria-labelledby', loginActive ? 'adminAuthTitle'
      : face === 'repeat' ? 'adminAuthTitleRepeat'
        : face === 'second' ? 'adminAuthSecondTitle'
        : 'adminAuthHelpTitle');
  }

  function showFaceImmediately(face) {
    flipGeneration += 1;
    activeFace = face;
    flipInProgress = false;
    flipper?.classList.toggle('is-flipped', face !== 'login');
    dialog?.classList.remove('is-flipping');
    setFaceAccessibility(face);
    setVisualState(face);
  }

  function showFace(face, focusTarget) {
    if (!flipper || flipInProgress || activeFace === face
      || dialog?.dataset.authState === 'submitting') return;
    if (activeFace !== 'login' && face !== 'login') {
      showFaceImmediately(face);
      focusTarget?.focus({ preventScroll: true });
      return;
    }
    flipGeneration += 1;
    const generation = flipGeneration;
    flipInProgress = true;
    dialog?.classList.add('is-flipping');
    setVisualState(`flipping-${face}`);
    if (frontFace) {
      frontFace.inert = true;
      frontFace.setAttribute('aria-hidden', 'true');
    }
    if (backFace) {
      backFace.inert = true;
      backFace.setAttribute('aria-hidden', 'true');
      backFace.hidden = face === 'second' || face === 'repeat' || activeFace === 'repeat';
    }
    if (repeatFace) {
      repeatFace.inert = true;
      repeatFace.setAttribute('aria-hidden', 'true');
      repeatFace.hidden = face !== 'repeat' && activeFace !== 'repeat';
    }
    if (secondFace) {
      secondFace.inert = true;
      secondFace.setAttribute('aria-hidden', 'true');
      secondFace.hidden = face !== 'second';
    }
    if (helpPanel) helpPanel.hidden = face !== 'help';
    flipper.classList.toggle('is-flipped', face !== 'login');

    let fallback;
    const finish = () => {
      if (generation !== flipGeneration) return;
      clearTimeout(fallback);
      flipper.removeEventListener('transitionend', onTransitionEnd);
      activeFace = face;
      flipInProgress = false;
      dialog?.classList.remove('is-flipping');
      setFaceAccessibility(face);
      setVisualState(face);
      focusTarget?.focus({ preventScroll: true });
    };
    const onTransitionEnd = (event) => {
      if (event.target === flipper && event.propertyName === 'transform') finish();
    };

    if (reducedMotion.matches) {
      finish();
      return;
    }
    flipper.addEventListener('transitionend', onTransitionEnd);
    fallback = window.setTimeout(finish, 950);
  }

  function closeDialog() {
    if (!dialog?.open || closeInProgress) return;
    dialogGeneration += 1;
    stopLoginProgress?.();
    if (reducedMotion.matches) {
      dialog.close();
      return;
    }
    closeInProgress = true;
    setVisualState('closing');
    dialog.classList.add('admin-auth-dialog--closing');
    let fallback;
    const finish = () => {
      clearTimeout(fallback);
      dialog.removeEventListener('animationend', onAnimationEnd);
      if (dialog.open) dialog.close();
    };
    const onAnimationEnd = (event) => {
      if (event.target === dialog && event.animationName === 'admin-auth-close') finish();
    };
    dialog.addEventListener('animationend', onAnimationEnd);
    fallback = window.setTimeout(finish, 240);
  }

  function updateInterface() {
    if (accountMenuToggle) {
      accountMenuToggle.hidden = !session.authenticated;
      if (!session.authenticated) {
        accountMenuToggle.setAttribute('aria-expanded', 'false');
        if (accountMenu) accountMenu.hidden = true;
      }
    }
    if (toggle) {
      const label = toggle.querySelector('[data-auth-toggle-label]');
      if (label) {
        label.textContent = session.authenticated ? 'Cadastrar' : 'Acesso UCA';
      } else {
        toggle.textContent = session.authenticated ? 'Cadastrar' : 'Acesso UCA';
      }
      toggle.setAttribute('aria-label', session.authenticated
        ? 'Cadastrar: abrir opções da conta'
        : 'Acesso UCA para membros');
    }
    if (userManagement) userManagement.hidden = true;
    if (accountUsername) accountUsername.textContent = session.username;
    if (memberRegistration) memberRegistration.hidden = !session.authenticated || session.role !== 'admin';
  }

  function announceSessionChange() {
    updateInterface();
    window.dispatchEvent(new Event('uca-admin-auth-change'));
  }

  async function refreshSession() {
    if (publicDataBase) return false;
    const previousSession = session;
    const response = await fetch(apiUrl('/auth/session'), {
      headers: { Accept: 'application/json' },
      credentials: 'include',
      cache: 'no-store'
    });
    if (!response.ok) throw new Error(`A API respondeu com o status ${response.status}.`);
    const result = await response.json();
    if (session !== previousSession) return session.authenticated;
    const authenticated = result.authenticated === true && ['admin', 'member'].includes(result.role);
    session = {
      authenticated,
      username: authenticated ? String(result.username || '') : '',
      role: authenticated ? result.role : '',
      csrfToken: authenticated ? String(result.csrfToken || '') : ''
    };
    return session.authenticated;
  }

  const ready = refreshSession()
    .then((authenticated) => {
      updateInterface();
      if (authenticated) window.dispatchEvent(new Event('uca-admin-auth-change'));
      return authenticated;
    })
    .catch((error) => {
      console.error('Não foi possível consultar a sessão.', error);
      apiAvailable = false;
      session = { authenticated: false, username: '', role: '', csrfToken: '' };
      updateInterface();
      if (status) status.textContent = 'A API de acesso está indisponível. Verifique se o backend está iniciado.';
      return false;
    });

  function showLoginPanel(message = '') {
    if (form) form.hidden = false;
    if (accountPanel) accountPanel.hidden = true;
    if (scene) scene.hidden = false;
    showFaceImmediately('login');
    if (status) status.textContent = message;
  }

  function openDialog(message = '') {
    if (!dialog) return;
    showLoginPanel(message);
    if (!dialog.open) dialog.showModal();
    if (!session.authenticated) form?.elements.namedItem('username')?.focus();
  }

  async function openAccountDialog() {
    if (!dialog) return;
    if (form) form.hidden = true;
    if (scene) scene.hidden = true;
    if (accountPanel) accountPanel.hidden = false;
    setVisualState('account');
    dialog.setAttribute('aria-labelledby', 'adminAuthAccountTitle');
    if (!dialog.open) dialog.showModal();
  }

  async function requireRegistration() {
    await ready;
    const previousSession = session;
    try {
      const authenticated = await refreshSession();
      apiAvailable = true;
      updateInterface();
      return authenticated;
    } catch (error) {
      console.error('Não foi possível validar a sessão de cadastro.', error);
      if (session !== previousSession) return session.authenticated;
      apiAvailable = false;
      session = { authenticated: false, username: '', role: '', csrfToken: '' };
      updateInterface();
      return false;
    }
  }

  async function openRegistrationAccess() {
    await ready;
    openDialog(publicDataBase
      ? readOnlyMessage
      : apiAvailable ? '' : 'A API de acesso está indisponível. Verifique se o backend está iniciado.');
  }

  async function request(url, options = {}) {
    const headers = new Headers(options.headers || {});
    const method = String(options.method || 'GET').toUpperCase();
    if (publicDataBase) {
      const pathname = new URL(url, window.location.href).pathname;
      if (!['GET', 'HEAD'].includes(method)
        || !/^\/(depoimentos|noticias|competicoes|videos|fotos)\/?$/.test(pathname)) {
        throw new Error(readOnlyMessage);
      }
      const collection = pathname.replaceAll('/', '');
      const dataUrl = new URL(`${publicDataBase}${collection}.json`, window.location.href);
      return fetch(dataUrl, { ...options, headers, credentials: 'omit' });
    }
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && session.authenticated) {
      headers.set('X-CSRF-Token', session.csrfToken);
    }
    const response = await fetch(url, {
      ...options,
      headers,
      credentials: 'include'
    });
    if (response.status === 401 && session.authenticated) {
      session = { authenticated: false, username: '', role: '', csrfToken: '' };
      announceSessionChange();
    }
    return response;
  }

  function upload(url, body, onProgress) {
    if (publicDataBase) return Promise.reject(new Error(readOnlyMessage));
    if (!session.authenticated || !session.csrfToken) {
      return Promise.reject(new Error('Entre com uma conta autorizada antes de enviar o vídeo.'));
    }
    const uploadSession = session;
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url);
      xhr.withCredentials = true;
      xhr.setRequestHeader('Accept', 'application/json');
      xhr.setRequestHeader('X-CSRF-Token', uploadSession.csrfToken);
      xhr.upload.addEventListener('progress', (event) => {
        if (event.lengthComputable) onProgress(event.loaded, event.total);
      });
      xhr.addEventListener('load', () => {
        if (!xhr.status) {
          reject(new Error('Não foi possível conectar à API de vídeos.'));
          return;
        }
        if (xhr.status === 401 && session === uploadSession) {
          session = { authenticated: false, username: '', role: '', csrfToken: '' };
          announceSessionChange();
        }
        resolve(new Response(xhr.responseText, { status: xhr.status }));
      });
      xhr.addEventListener('error', () => reject(new Error('Não foi possível conectar à API de vídeos.')));
      xhr.addEventListener('abort', () => reject(new Error('O envio do vídeo foi cancelado.')));
      xhr.send(body);
    });
  }

  async function logout() {
    const response = await request(apiUrl('/auth/logout'), { method: 'POST' });
    if (!response.ok) throw new Error(`A API respondeu com o status ${response.status}.`);
    session = { authenticated: false, username: '', role: '', csrfToken: '' };
    window.location.hash = 'home';
    window.scrollTo({ top: 0, behavior: 'instant' });
    closeDialog();
    announceSessionChange();
  }

  async function loadUsers() {
    if (!userList || session.role !== 'admin') return;
    userList.replaceChildren();
    if (userStatus) userStatus.textContent = 'Carregando usuários...';
    try {
      const response = await request(apiUrl('/auth/users'), { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error(`A API respondeu com o status ${response.status}.`);
      const users = await response.json();
      users.forEach((user) => {
        const item = document.createElement('li');
        const label = document.createElement('span');
        label.textContent = `${user.username} — ${user.role === 'admin' ? 'Administrador UCA' : 'Membro UCA'}`;
        item.append(label);
        if (user.username.toLocaleLowerCase('en-US') !== session.username.toLocaleLowerCase('en-US')) {
          const remove = document.createElement('button');
          remove.type = 'button';
          remove.className = 'button button--secondary';
          remove.textContent = 'Excluir';
          remove.addEventListener('click', () => removeUser(user.username));
          item.append(remove);
        }
        userList.append(item);
      });
      if (userStatus) userStatus.textContent = users.length ? '' : 'Nenhum usuário cadastrado.';
    } catch (error) {
      console.error('Não foi possível carregar os usuários.', error);
      if (userStatus) userStatus.textContent = `Não foi possível carregar usuários: ${error.message}`;
    }
  }

  async function removeUser(username) {
    if (!window.confirm(`Excluir a conta "${username}"?`)) return;
    try {
      const response = await request(apiUrl(`/auth/users/${encodeURIComponent(username)}`), {
        method: 'DELETE'
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.message || `A API respondeu com o status ${response.status}.`);
      }
      await loadUsers();
      if (userStatus) userStatus.textContent = 'Usuário excluído.';
    } catch (error) {
      console.error('Não foi possível excluir o usuário.', error);
      if (userStatus) userStatus.textContent = error.message;
    }
  }

  toggle?.addEventListener('click', async () => {
    await ready;
    if (session.authenticated) {
      await openAccountDialog();
      return;
    }
    openDialog(publicDataBase ? readOnlyMessage : '');
  });

  for (const loginForm of [form, repeatForm].filter(Boolean)) {
    loginForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const formStatus = loginForm.querySelector('[role="status"]');
      const submit = loginForm.querySelector('[type="submit"]');
      const helpOpen = loginForm.querySelector('[data-auth-help-open]');
      if (loginInProgress) {
        if (formStatus) formStatus.textContent = 'Aguarde a validação em andamento.';
        return;
      }
      if (publicDataBase) {
        if (formStatus) formStatus.textContent = readOnlyMessage;
        return;
      }
      const username = loginForm.elements.namedItem('username').value;
      const passwordInput = loginForm.elements.namedItem('password');
      const password = passwordInput.value;
      const submitLabel = submit.textContent;
      const currentDialogGeneration = dialogGeneration;
      loginInProgress = true;
      submit.disabled = true;
      submit.setAttribute('aria-busy', 'true');
      submit.dataset.authProgress = 'pending';
      let progress = 0;
      const setProgress = (value) => {
        progress = Math.min(100, Math.floor(value));
        submit.style.setProperty('--auth-progress', `${progress}%`);
        submit.textContent = `${progress}%`;
      };
      setProgress(0);
      const startedAt = window.performance.now();
      // Reserva o tempo da conclusão visual dentro dos 12 segundos.
      const progressDuration = reducedMotion.matches ? 11750 : 11000;
      const progressReady = new Promise((resolve) => {
        const progressTimer = window.setInterval(() => {
          setProgress(Math.min(95, (window.performance.now() - startedAt) * 95 / progressDuration));
          if (progress === 95) stopLoginProgress();
        }, 50);
        stopLoginProgress = () => {
          window.clearInterval(progressTimer);
          resolve();
        };
      });
      if (helpOpen) helpOpen.disabled = true;
      setVisualState('submitting');
      if (formStatus) formStatus.textContent = 'Validação: progresso visual.';
      try {
        const response = await fetch(apiUrl('/auth/login'), {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ username, password })
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || `A API respondeu com o status ${response.status}.`);
        const authenticated = result.authenticated === true && ['admin', 'member'].includes(result.role);
        session = {
          authenticated,
          username: authenticated ? String(result.username || username) : '',
          role: authenticated ? result.role : '',
          csrfToken: authenticated ? String(result.csrfToken || '') : ''
        };
        apiAvailable = true;
        passwordInput.value = '';
        if (!session.authenticated || !session.csrfToken) {
          session = { authenticated: false, username: '', role: '', csrfToken: '' };
          throw new Error('A API não confirmou uma sessão válida.');
        }
        loginForm.reset();
        resetPasswordVisibility(loginForm);
        updateInterface();
        if (dialog?.open && !closeInProgress && currentDialogGeneration === dialogGeneration) {
          await progressReady;
        }
        if (dialog?.open && !closeInProgress && currentDialogGeneration === dialogGeneration) {
          if (!reducedMotion.matches) {
            const initialProgress = progress;
            await new Promise((resolve) => {
              const completionStartedAt = window.performance.now();
              const completionTimer = window.setInterval(() => {
                const fraction = Math.min(1, (window.performance.now() - completionStartedAt) / 350);
                setProgress(initialProgress + (100 - initialProgress) * fraction);
                if (fraction === 1) stopLoginProgress();
              }, 50);
              stopLoginProgress = () => {
                window.clearInterval(completionTimer);
                resolve();
              };
            });
          }
        }
        if (dialog?.open && !closeInProgress && currentDialogGeneration === dialogGeneration) {
          setProgress(100);
          submit.dataset.authProgress = 'complete';
          submit.textContent = '100% · Concluído';
          if (formStatus) formStatus.textContent = 'Autorização concluída.';
          setVisualState('success');
          await new Promise((resolve) => window.setTimeout(resolve, reducedMotion.matches ? 250 : 650));
        }
        if (dialog?.open && !closeInProgress && currentDialogGeneration === dialogGeneration) {
          if (formStatus) formStatus.textContent = '';
          if (loginForm === form) showFace('repeat', repeatForm?.elements.namedItem('username'));
          else showFace('login', form?.elements.namedItem('username'));
        } else {
          announceSessionChange();
        }
      } catch (error) {
        console.error('Não foi possível iniciar a sessão.', error);
        if (dialog?.open && !closeInProgress && currentDialogGeneration === dialogGeneration) {
          setVisualState('error');
        }
        if (formStatus && dialog?.open && !closeInProgress && currentDialogGeneration === dialogGeneration) {
          formStatus.textContent = error instanceof TypeError
            ? 'Não foi possível conectar à API de acesso. Verifique se o backend está em execução e tente novamente.'
            : error.message;
        }
      } finally {
        stopLoginProgress?.();
        stopLoginProgress = null;
        loginInProgress = false;
        submit.disabled = false;
        submit.removeAttribute('aria-busy');
        delete submit.dataset.authProgress;
        submit.style.removeProperty('--auth-progress');
        submit.textContent = submitLabel;
        if (helpOpen) helpOpen.disabled = false;
      }
    });
  }

  secondForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const formStatus = secondForm.querySelector('[role="status"]');
    const submit = secondForm.querySelector('[type="submit"]');
    submit.disabled = true;
    submit.setAttribute('aria-busy', 'true');
    formStatus.textContent = 'Salvando membro...';
    try {
      const response = await request(apiUrl('/associados'), {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: secondForm.elements.namedItem('name').value,
          birthDate: secondForm.elements.namedItem('birthDate').value,
          bra: secondForm.elements.namedItem('bra').value,
          state: secondForm.elements.namedItem('state').value
        })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || `A API respondeu com o status ${response.status}.`);
      secondForm.reset();
      formStatus.textContent = 'Membro cadastrado com sucesso.';
      secondForm.elements.namedItem('name').focus();
    } catch (error) {
      console.error('Não foi possível cadastrar o membro.', error);
      formStatus.textContent = `Não foi possível cadastrar o membro: ${error.message}`;
    } finally {
      submit.disabled = false;
      submit.removeAttribute('aria-busy');
    }
  });

  passwordChangeForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const currentPassword = passwordChangeForm.elements.namedItem('currentPassword').value;
    const newPasswordInput = passwordChangeForm.elements.namedItem('newPassword');
    try {
      const response = await request(apiUrl('/auth/password'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword: newPasswordInput.value })
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.message || `A API respondeu com o status ${response.status}.`);
      }
      passwordChangeForm.reset();
      session = { authenticated: false, username: '', role: '', csrfToken: '' };
      announceSessionChange();
      showLoginPanel('Senha alterada. Entre novamente com a nova senha.');
      form?.elements.namedItem('username')?.focus();
    } catch (error) {
      console.error('Não foi possível alterar a senha.', error);
      if (accountStatus) accountStatus.textContent = error.message;
    }
  });

  userForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const username = userForm.elements.namedItem('username').value.trim();
    const password = userForm.elements.namedItem('password').value;
    const role = userForm.elements.namedItem('role').value;
    try {
      const response = await request(apiUrl('/auth/users'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ username, password, role })
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.message || `A API respondeu com o status ${response.status}.`);
      }
      userForm.reset();
      if (userStatus) userStatus.textContent = 'Usuário criado.';
      await loadUsers();
    } catch (error) {
      console.error('Não foi possível criar o usuário.', error);
      if (userStatus) userStatus.textContent = error.message;
    }
  });

  dialog?.querySelector('[data-admin-logout]')?.addEventListener('click', async () => {
    try {
      await logout();
    } catch (error) {
      console.error('Não foi possível encerrar a sessão.', error);
      if (accountStatus) accountStatus.textContent = `Não foi possível encerrar a sessão: ${error.message}`;
    }
  });

  dialog?.querySelector('[data-admin-auth-cancel]')?.addEventListener('click', () => {
    closeDialog();
  });

  dialog?.querySelectorAll('[data-auth-home]').forEach((button) => {
    button.addEventListener('click', () => {
      closeDialog();
      window.location.hash = 'home';
      announceSessionChange();
    });
  });

  memberRegistration?.addEventListener('click', () => {
    if (!session.authenticated || session.role !== 'admin') return;
    if (accountPanel) accountPanel.hidden = true;
    if (scene) scene.hidden = false;
    secondForm?.reset();
    showFaceImmediately('second');
    secondForm?.elements.namedItem('name')?.focus();
  });

  dialog?.querySelectorAll('[data-auth-help-open]').forEach((button) => {
    button.addEventListener('click', () => {
      helpReturnFace = button.closest('form') === repeatForm ? 'repeat' : 'login';
      showFace('help', helpTitle);
    });
  });

  helpBack?.addEventListener('click', () => {
    const target = helpReturnFace === 'repeat' ? repeatForm : form;
    showFace(helpReturnFace, target?.querySelector('[data-auth-help-open]'));
  });

  dialog?.querySelectorAll('[data-password-visibility]').forEach((button) => {
    button.addEventListener('click', (event) => {
      const passwordInput = button.closest('form')?.elements.namedItem('password');
      if (!passwordInput) return;
      const reveal = passwordInput.type === 'password';
      passwordInput.type = reveal ? 'text' : 'password';
      const toggleButton = event.currentTarget;
      const label = reveal ? 'Ocultar senha' : 'Mostrar senha';
      toggleButton.classList.toggle('admin-auth-dialog__password-toggle--visible', reveal);
      toggleButton.setAttribute('aria-label', label);
      toggleButton.setAttribute('title', label);
      toggleButton.setAttribute('aria-pressed', String(reveal));
    });
  });

  dialog?.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeDialog();
  });

  dialog?.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    closeDialog();
  });

  dialog?.addEventListener('close', () => {
    dialogGeneration += 1;
    stopLoginProgress?.();
    flipGeneration += 1;
    closeInProgress = false;
    dialog.classList.remove('admin-auth-dialog--closing', 'is-flipping');
    for (const loginForm of [form, repeatForm, secondForm].filter(Boolean)) {
      loginForm.reset();
      resetPasswordVisibility(loginForm);
      loginForm.querySelector('[role="status"]').textContent = '';
    }
    helpReturnFace = 'login';
    showFaceImmediately('login');
    if (scene) scene.hidden = false;
    if (session.authenticated) announceSessionChange();
  });

  setFaceAccessibility('login');

  if (publicDataBase) {
    setVisualState('read-only');
    for (const loginForm of [form, repeatForm, secondForm].filter(Boolean)) {
      for (const input of loginForm.querySelectorAll('input, button[type="submit"]')) input.disabled = true;
    }
  }

  window.UcaAdminAuth = {
    apiUrl,
    isAdmin: () => session.role === 'admin',
    isAuthenticated: () => session.authenticated,
    ready,
    refreshSession,
    request,
    upload,
    requireRegistration,
    openRegistrationAccess
  };
})();
