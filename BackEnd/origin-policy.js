function requiredOrigin(value, variableName) {
  if (!value) throw new Error(`${variableName} deve ser configurada.`);
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${variableName} deve ser uma URL de origem válida.`);
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.origin !== value) {
    throw new Error(`${variableName} deve conter apenas a origem (protocolo e domínio), sem caminho.`);
  }
  return parsed.origin;
}

function isHttpLoopback(origin) {
  const parsed = new URL(origin);
  return parsed.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(parsed.hostname);
}

function getAllowedOrigins(primaryOrigin, additionalOrigin, nodeEnv) {
  const primary = requiredOrigin(primaryOrigin, 'APP_ORIGIN');
  const allowed = new Set([primary]);
  if (additionalOrigin !== undefined) {
    if (nodeEnv === 'production') {
      throw new Error('APP_LOCAL_ADDITIONAL_ORIGIN não é permitida em produção.');
    }
    const additional = requiredOrigin(additionalOrigin, 'APP_LOCAL_ADDITIONAL_ORIGIN');
    if (!isHttpLoopback(primary) || !isHttpLoopback(additional)) {
      throw new Error('APP_LOCAL_ADDITIONAL_ORIGIN exige origens HTTP locais de loopback.');
    }
    allowed.add(additional);
  }
  return allowed;
}

module.exports = { getAllowedOrigins };
