const path = require('node:path');
const dotenv = require('dotenv');
const { createPool } = require('./db');
const { createApp } = require('./app');

// Carga las variables de entorno del archivo .env local
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const pool = createPool();
const app = createApp(pool);
const port = Number(process.env.PORT) || 3000;

const server = app.listen(port, () => {
  console.log(`VetCare escuchando en http://localhost:${port}`);
  console.log(`Documentación en http://localhost:${port}/docs`);
});

function shutdown() {
  server.close(async () => {
    try {
      await pool.end();
    } catch (_err) {
      // Cierre silencioso al detener el proceso
    }
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
