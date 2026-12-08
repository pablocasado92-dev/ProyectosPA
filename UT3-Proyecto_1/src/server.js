const path = require('node:path');
const dotenv = require('dotenv');
const { createApp } = require('./app');
const { createPool } = require('./config/db');
const { createPropietariosRepository } = require('./repositories/propietarios.repository');
const { createMascotasRepository } = require('./repositories/mascotas.repository');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const pool = createPool();
const propietariosRepo = createPropietariosRepository(pool);
const mascotasRepo = createMascotasRepository(pool);
const app = createApp({ propietariosRepo, mascotasRepo });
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
      // Cierre silencioso en terminación del proceso
    }
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
