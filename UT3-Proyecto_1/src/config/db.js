const mysql = require('mysql2/promise');

/**
 * Construye la configuración de conexión a MySQL exclusivamente desde variables de entorno.
 */
function getDbConfig(env = process.env) {
  return {
    host: env.DB_HOST || '127.0.0.1',
    port: Number(env.DB_PORT) || 3306,
    user: env.DB_USER || '',
    password: env.DB_PASSWORD || '',
    database: env.DB_NAME || 'vetcare_db',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    dateStrings: true
  };
}

/**
 * Crea un pool de conexiones mysql2/promise a partir de las variables de entorno.
 */
function createPool(env = process.env) {
  return mysql.createPool(getDbConfig(env));
}

module.exports = {
  getDbConfig,
  createPool
};
