const readline = require('node:readline');
const { createCarteiraPool } = require('../carteira-config');
const { bootstrapCarteiraAdmin } = require('../carteira-bootstrap');

function ask(prompt) {
  const input = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => input.question(prompt, (answer) => {
    input.close();
    resolve(answer);
  }));
}

function askHidden(prompt) {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
    throw new Error('Execute o cadastro administrativo em um terminal interativo.');
  }
  readline.emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdout.write(prompt);
  return new Promise((resolve, reject) => {
    let value = '';
    const cleanup = () => {
      process.stdin.removeListener('keypress', onKeypress);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write('\n');
    };
    const onKeypress = (text, key) => {
      if (key?.ctrl && key.name === 'c') {
        cleanup();
        reject(new Error('Cadastro cancelado.'));
      } else if (key?.name === 'return' || key?.name === 'enter') {
        cleanup();
        resolve(value);
      } else if (key?.name === 'backspace' || key?.name === 'delete') {
        value = Array.from(value).slice(0, -1).join('');
      } else if (text && !key?.ctrl && !key?.meta && text >= ' ') {
        value += text;
      }
    };
    process.stdin.on('keypress', onKeypress);
  });
}

async function main() {
  const email = await ask('E-mail administrativo previamente validado pela UCA: ');
  const password = await askHidden('Senha administrativa (mínimo 16 caracteres): ');
  const confirmation = await askHidden('Confirme a senha: ');
  if (password !== confirmation) throw new Error('As senhas não conferem.');
  const pool = createCarteiraPool();
  try {
    await bootstrapCarteiraAdmin(pool, email, password);
    console.log('Conta criada; confirme o e-mail no primeiro acesso.');
  } finally {
    await pool.end();
  }
}

main().catch(() => {
  console.error('Não foi possível criar a conta administrativa. Verifique a configuração e os dados informados.');
  process.exitCode = 1;
});
