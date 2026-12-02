const path = require('node:path');
const express = require('express');

/**
 * Middleware global de errores que evita exponer stack traces, SQL o credenciales.
 */
function errorHandler(err, req, res, _next) {
  if (err && (err.type === 'entity.parse.failed' || (err.status === 400 && err instanceof SyntaxError))) {
    return res.status(400).json({ error: 'JSON mal formado en la petición' });
  }

  return res.status(500).json({ error: 'Error interno al acceder a la base de datos' });
}

/**
 * Factoría de la aplicación Express con inyección de dependencias para facilitar testing.
 */
function createApp(_deps = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json());

  app.use('/docs', express.static(path.join(__dirname, '..', 'docs')));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Ruta no encontrada' });
  });

  app.use(errorHandler);

  return app;
}

module.exports = {
  createApp,
  errorHandler
};
