const mysql = require('mysql2/promise');

/**
 * Construye la configuración de conexión a MySQL exclusivamente desde variables de entorno.
 * En hosts locales (127.0.0.1 / localhost) activa allowPublicKeyRetrieval para evitar
 * el error PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED de MySQL 8 (caching_sha2_password) tras reinicios.
 */
function getDbConfig(env = process.env) {
  const host = env.DB_HOST || '127.0.0.1';
  const isLocalHost = host === '127.0.0.1' || host === 'localhost';
  const allowPublicKeyRetrieval =
    env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL !== undefined
      ? env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true'
      : isLocalHost;

  return {
    host,
    port: Number(env.DB_PORT) || 3306,
    user: env.DB_USER || '',
    password: env.DB_PASSWORD || '',
    database: env.DB_NAME || 'vetcare_db',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    dateStrings: true,
    allowPublicKeyRetrieval
  };
}

/**
 * Crea el pool de conexiones MySQL reutilizable por todas las peticiones HTTP.
 */
function createPool(env = process.env) {
  return mysql.createPool(getDbConfig(env));
}

module.exports = {
  getDbConfig,
  createPool
};
