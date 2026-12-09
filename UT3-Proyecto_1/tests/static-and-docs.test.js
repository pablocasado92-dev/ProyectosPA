const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const request = require('supertest');

const { createApp, errorHandler } = require('../src/app');
const { getDbConfig } = require('../src/config/db');

describe('T1 — Express base, documentación /docs, config MySQL y esquema SQL', () => {
  describe('RF-12 / RNF-04: Documentación estática en /docs', () => {
    it('GET /docs devuelve HTML con título VetCare y rutas relativas sin file://', async () => {
      const app = createApp();
      const res = await request(app).get('/docs').redirects(1);

      assert.equal(res.status, 200);
      assert.match(res.headers['content-type'], /text\/html/);
      assert.match(res.text, /VetCare/);
      assert.ok(res.text.includes('href="./styles.css"'));
      assert.ok(!res.text.includes('file://'));
      assert.ok(!res.text.includes('href="/styles.css"'));
    });

    it('GET /docs/styles.css devuelve CSS válido', async () => {
      const app = createApp();
      const res = await request(app).get('/docs/styles.css');

      assert.equal(res.status, 200);
      assert.match(res.headers['content-type'], /text\/css/);
    });

    it('RF-12 (Cierre Sprint 1): GET /docs refleja arquitectura implementada sin badges pendientes', async () => {
      const app = createApp();
      const res = await request(app).get('/docs').redirects(1);

      assert.equal(res.status, 200);
      assert.ok(res.text.includes('Arquitectura Implementada (Sprint 1)'));
      assert.ok(res.text.includes('01_sprint1_schema.sql'));
      assert.ok(res.text.includes('/api/propietarios'));
      assert.ok(res.text.includes('/api/mascotas'));
      assert.ok(res.text.includes('badge-done'));
      assert.ok(!res.text.includes('badge-plan'));
      assert.ok(res.text.includes('href="./styles.css"'));
      assert.ok(!res.text.includes('file://'));
    });
  });

  describe('Fallback 404 y RF-11: Manejo seguro de errores sin stack traces ni secretos', () => {
    it('GET /api/ruta-inexistente devuelve HTTP 404 con JSON controlado', async () => {
      const app = createApp();
      const res = await request(app).get('/api/ruta-inexistente');

      assert.equal(res.status, 404);
      assert.deepEqual(res.body, { error: 'Ruta no encontrada' });
    });

    it('POST /api/test con JSON mal formado devuelve HTTP 400 sin exponer stack', async () => {
      const app = createApp();
      const res = await request(app)
        .post('/api/test')
        .set('Content-Type', 'application/json')
        .send('{invalid');

      assert.equal(res.status, 400);
      assert.equal(typeof res.body.error, 'string');
      assert.ok(!('stack' in res.body));
      assert.ok(!res.text.includes('stack'));
    });

    it('errorHandler responde HTTP 500 genérico sin filtrar detalles SQL ni credenciales', async () => {
      const miniApp = express();
      miniApp.get('/boom', () => {
        throw new Error('Access denied for user root@localhost SELECT * FROM propietarios');
      });
      miniApp.use(errorHandler);

      const res = await request(miniApp).get('/boom');

      assert.equal(res.status, 500);
      assert.deepEqual(res.body, { error: 'Error interno al acceder a la base de datos' });
      assert.ok(!res.text.includes('Access denied'));
      assert.ok(!res.text.includes('SELECT'));
      assert.ok(!res.text.includes('root'));
      assert.ok(!res.text.includes('stack'));
    });
  });

  describe('RNF-01: Configuración de MySQL mediante variables de entorno', () => {
    it('getDbConfig lee correctamente las variables de entorno proporcionadas', () => {
      const cfg = getDbConfig({
        DB_HOST: '127.0.0.1',
        DB_PORT: '3307',
        DB_USER: 'vet',
        DB_PASSWORD: 'secret',
        DB_NAME: 'vetcare_test'
      });

      assert.equal(cfg.host, '127.0.0.1');
      assert.equal(cfg.port, 3307);
      assert.equal(cfg.user, 'vet');
      assert.equal(cfg.password, 'secret');
      assert.equal(cfg.database, 'vetcare_test');
      assert.equal(cfg.waitForConnections, true);
      assert.equal(cfg.dateStrings, true);
    });

    it('getDbConfig({}) usa valores por defecto seguros sin credenciales hardcodeadas', () => {
      const cfg = getDbConfig({});

      assert.equal(cfg.host, '127.0.0.1');
      assert.equal(cfg.port, 3306);
      assert.equal(cfg.password, '');
      assert.equal(cfg.database, 'vetcare_db');
    });
  });

  describe('RF-01 / RNF-02: Esquema SQL inicial de Sprint 1', () => {
    it('sql/01_sprint1_schema.sql define vetcare_db, propietarios (dni único) y mascotas (ON DELETE RESTRICT)', () => {
      const schemaPath = path.join(__dirname, '..', 'sql', '01_sprint1_schema.sql');
      const sql = fs.readFileSync(schemaPath, 'utf8');

      assert.match(sql, /CREATE\s+DATABASE\s+IF\s+NOT\s+EXISTS\s+vetcare_db/i);
      assert.match(sql, /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+propietarios/i);
      assert.match(sql, /UNIQUE\s+KEY\s+\w+\s*\(\s*dni\s*\)/i);
      assert.match(sql, /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+mascotas/i);
      assert.match(sql, /FOREIGN\s+KEY\s*\(\s*propietario_id\s*\)\s*REFERENCES\s+propietarios\s*\(\s*id\s*\)/i);
      assert.match(sql, /ON\s+DELETE\s+RESTRICT/i);
    });
  });

  describe('T5 — Interfaz Web HTML/CSS/JS en public/ (RF-09, RF-10, Edge Case 3)', () => {
    it('RF-09: GET / devuelve la interfaz HTML con formularios, select, feedback y tablas', async () => {
      const app = createApp();
      const res = await request(app).get('/');

      assert.equal(res.status, 200);
      assert.match(res.headers['content-type'], /text\/html/);
      assert.match(res.text, /VetCare/);
      assert.ok(res.text.includes('href="/docs/"'));
      assert.ok(res.text.includes('href="./styles.css"'));
      assert.ok(res.text.includes('src="./app.js"'));
      for (const expectedId of [
        'form-propietario',
        'form-mascota',
        'mascota-propietario-id',
        'btn-guardar-mascota',
        'propietario-feedback',
        'mascota-feedback',
        'tabla-propietarios',
        'tabla-mascotas'
      ]) {
        assert.ok(res.text.includes(`id="${expectedId}"`), `Falta id="${expectedId}" en public/index.html`);
      }
    });

    it('GET /styles.css devuelve CSS válido', async () => {
      const app = createApp();
      const res = await request(app).get('/styles.css');

      assert.equal(res.status, 200);
      assert.match(res.headers['content-type'], /text\/css/);
    });

    it('GET /app.js devuelve JavaScript consumiendo /api/propietarios y /api/mascotas sin innerHTML', async () => {
      const app = createApp();
      const res = await request(app).get('/app.js');

      assert.equal(res.status, 200);
      assert.match(res.headers['content-type'], /javascript/);
      assert.ok(res.text.includes('/api/propietarios'));
      assert.ok(res.text.includes('/api/mascotas'));
      assert.ok(!res.text.includes('.innerHTML'));
    });

    it('RF-10 y Edge Case 3: helpers puros formatApiError y getOwnerSelectState funcionan correctamente', () => {
      const { formatApiError, getOwnerSelectState } = require('../public/app.js');

      const detailed = formatApiError({
        error: 'Datos de propietario inválidos',
        details: ['Campo DNI inválido', 'Campo email inválido']
      });
      assert.ok(detailed.includes('Datos de propietario inválidos'));
      assert.ok(detailed.includes('Campo DNI inválido'));
      assert.ok(detailed.includes('Campo email inválido'));

      assert.equal(
        formatApiError({ error: 'Ya existe un propietario registrado con ese DNI' }),
        'Ya existe un propietario registrado con ese DNI'
      );

      assert.equal(
        formatApiError(null, 'No se pudo conectar con el servidor.'),
        'No se pudo conectar con el servidor.'
      );

      assert.deepEqual(getOwnerSelectState([]), {
        disabled: true,
        placeholder: 'Primero debes registrar un propietario'
      });

      assert.deepEqual(
        getOwnerSelectState([{ id: 1, nombre: 'Ana', apellidos: 'López', dni: '12345678A' }]),
        {
          disabled: false,
          placeholder: 'Selecciona un propietario...'
        }
      );
    });
  });
});
