function normalizeCpf(value) {
  if (typeof value !== 'string') throw new Error('CPF inválido.');
  const cpf = value.trim();
  if (!/^\d{11}$/.test(cpf) && !/^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(cpf)) {
    throw new Error('CPF inválido.');
  }
  return cpf.replace(/\D/g, '');
}

function isValidCpf(value) {
  let cpf;
  try {
    cpf = normalizeCpf(value);
  } catch {
    return false;
  }
  if (/^(\d)\1{10}$/.test(cpf)) return false;
  for (let length = 9; length <= 10; length += 1) {
    let sum = 0;
    for (let index = 0; index < length; index += 1) {
      sum += Number(cpf[index]) * (length + 1 - index);
    }
    const digit = (sum * 10) % 11 % 10;
    if (digit !== Number(cpf[length])) return false;
  }
  return true;
}

module.exports = { normalizeCpf, isValidCpf };
