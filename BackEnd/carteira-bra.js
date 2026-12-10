function normalizeBra(value) {
  if (typeof value !== 'string') throw new Error('BRA inválido.');
  const bra = value.trim().toUpperCase();
  if (!bra || bra.length > 100 || /[\u0000-\u001f\u007f]/.test(bra)) {
    throw new Error('BRA inválido.');
  }
  return bra;
}

module.exports = { normalizeBra };
