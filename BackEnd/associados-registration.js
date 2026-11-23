const states = new Set('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '));

function validateAssociado(input) {
  const fields = ['name', 'birthDate', 'bra', 'state'];
  if (!input || typeof input !== 'object' || Array.isArray(input)
    || Object.keys(input).some((key) => !fields.includes(key))
    || fields.some((key) => typeof input[key] !== 'string')) {
    throw new Error('Os dados do membro são inválidos.');
  }
  const name = input.name.trim();
  const birthDate = input.birthDate.trim();
  const bra = input.bra.trim();
  const state = input.state.trim().toUpperCase();
  if (!name || name.length > 200 || !bra || bra.length > 100
    || /[\u0000-\u001f\u007f]/.test(name + bra)) {
    throw new Error('Informe um nome e um BRA válidos.');
  }
  if (bra.toUpperCase() === 'ADMBRA 0460') {
    throw new Error('Este BRA é reservado à administração.');
  }
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(birthDate);
  if (!match) throw new Error('Informe a data de nascimento no formato DD/MM/AAAA.');
  const [, day, month, year] = match;
  const date = new Date(`${year}-${month}-${day}T00:00:00Z`);
  if (Number(year) < 1900 || Number.isNaN(date.getTime())
    || date.toISOString().slice(0, 10) !== `${year}-${month}-${day}`
    || date.getTime() > Date.now()) {
    throw new Error('Informe uma data de nascimento válida.');
  }
  if (!states.has(state)) throw new Error('Informe uma UF válida.');
  return { name, birthDate, bra, state };
}

async function createAssociado(pool, associado) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [last] = await connection.query(
      'SELECT `linha_planilha` FROM `ABRAM_SC`.`Associados` ORDER BY `linha_planilha` DESC LIMIT 1 FOR UPDATE'
    );
    const [duplicates] = await connection.execute(
      'SELECT `linha_planilha` FROM `ABRAM_SC`.`Associados` WHERE UPPER(TRIM(`BRA`)) = ? LIMIT 1 FOR UPDATE',
      [associado.bra.toUpperCase()]
    );
    if (duplicates.length) {
      const error = new Error('Já existe um membro com esse BRA.');
      error.code = 'ASSOCIADO_DUPLICATE';
      throw error;
    }
    const line = last.length ? Number(last[0].linha_planilha) + 1 : 2;
    if (!Number.isSafeInteger(line) || line > 4294967295) throw new Error('Limite de registros de associados atingido.');
    await connection.execute(
      'INSERT INTO `ABRAM_SC`.`Associados` (`linha_planilha`, `BRA`, `Nome`, `D. NASC`, `UF`) VALUES (?, ?, ?, ?, ?)',
      [line, associado.bra, associado.name, associado.birthDate, associado.state]
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = { validateAssociado, createAssociado };
