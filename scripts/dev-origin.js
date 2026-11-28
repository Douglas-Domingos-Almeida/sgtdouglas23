export function getDevOrigin(argumentsList, environment = process.env) {
  if (environment.APP_ORIGIN) return environment.APP_ORIGIN;

  let port = 5173;
  for (let index = 0; index < argumentsList.length; index += 1) {
    const argument = argumentsList[index];
    if (argument === '--port') {
      const value = argumentsList[index + 1];
      if (!/^\d+$/.test(value || '')) {
        throw new Error('A opção --port exige uma porta entre 1 e 65535.');
      }
      port = Number(value);
      index += 1;
    } else if (argument.startsWith('--port=')) {
      const value = argument.slice('--port='.length);
      if (!/^\d+$/.test(value)) {
        throw new Error('A opção --port exige uma porta entre 1 e 65535.');
      }
      port = Number(value);
    } else {
      continue;
    }

    if (port < 1 || port > 65535) {
      throw new Error('A opção --port exige uma porta entre 1 e 65535.');
    }
  }

  return `http://127.0.0.1:${port}`;
}
