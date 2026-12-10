const { normalizeEmail, hashPassword } = require('./carteira-security');

async function bootstrapCarteiraAdmin(pool, email, password) {
  const normalized = normalizeEmail(email);
  const passwordHash = await hashPassword(password);
  const connection = await pool.getConnection();
  let locked = false;
  try {
    const [locks] = await connection.execute(
      "SELECT GET_LOCK(CONCAT('uca_bootstrap:', LEFT(SHA2(DATABASE(), 256), 48)), 5) AS acquired"
    );
    if (locks[0].acquired !== 1) throw new Error('Não foi possível iniciar o cadastro administrativo.');
    locked = true;
    await connection.beginTransaction();
    try {
      const [existing] = await connection.execute(
        "SELECT id FROM carteira_accounts WHERE role = 'admin' LIMIT 1 FOR UPDATE"
      );
      if (existing.length) throw new Error('Já existe uma conta administrativa da carteira.');
      const [account] = await connection.execute(
        "INSERT INTO carteira_accounts (member_id, role, password_hash) VALUES (NULL, 'admin', ?)",
        [passwordHash]
      );
      await connection.execute(
        "INSERT INTO carteira_emails (email, account_id, state) VALUES (?, ?, 'pending')",
        [normalized, account.insertId]
      );
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    }
  } finally {
    try {
      if (locked) {
        await connection.execute(
          "SELECT RELEASE_LOCK(CONCAT('uca_bootstrap:', LEFT(SHA2(DATABASE(), 256), 48)))"
        );
      }
    } finally {
      connection.release();
    }
  }
}

module.exports = { bootstrapCarteiraAdmin };
