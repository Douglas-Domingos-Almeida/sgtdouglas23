const mysql = require('mysql2/promise');
const { loadMysqlConfig } = require('./mysql-config');

function createCarteiraPool(environment = process.env) {
  const config = loadMysqlConfig(environment);
  const database = environment.CARTEIRA_DATABASE;
  if (typeof database !== 'string' || !/^[A-Za-z0-9_]+$/.test(database)) {
    throw new Error('CARTEIRA_DATABASE deve identificar explicitamente o banco da carteira.');
  }
  return mysql.createPool({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    database,
    charset: 'utf8mb4',
    waitForConnections: true,
    connectionLimit: 10,
    supportBigNumbers: true
  });
}

module.exports = { createCarteiraPool };
