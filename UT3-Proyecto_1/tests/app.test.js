const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { getDbConfig } = require('../src/db');
const { createApp } = require('../src/app');

/**
 * Simula un pool mysql2/promise en memoria para probar las rutas HTTP
 * y verificar que todas las consultas usan parámetros (?).
 */
function createMockPool() {
  const propietarios = [];
  const mascotas = [];
  const executedSql = [];
  let nextOwnerId = 1;
  let nextPetId = 1;

  return {
    executedSql,
    async execute(sql, params = []) {
      executedSql.push({ sql, params });
      const normalizedSql = sql.replace(/\s+/g, ' ').trim();

      if (/^SELECT .* FROM propietarios WHERE id = \?/i.test(normalizedSql)) {
        const found = propietarios.find((p) => p.id === Number(params[0]));
        return [found ? [{ ...found }] : []];
      }

      if (/^SELECT .* FROM propietarios ORDER BY/i.test(normalizedSql)) {
        return [[...propietarios].sort((a, b) => b.id - a.id)];
      }

      if (/^INSERT INTO propietarios/i.test(normalizedSql)) {
        const [nombre, apellidos, dni, telefono, email] = params;
        if (propietarios.some((p) => p.dni === dni)) {
          const dupErr = new Error('Duplicate entry');
          dupErr.code = 'ER_DUP_ENTRY';
          dupErr.errno = 1062;
          throw dupErr;
        }
        const record = {
          id: nextOwnerId++,
          nombre,
          apellidos,
          dni,
          telefono,
          email,
          created_at: new Date().toISOString()
        };
        propietarios.push(record);
        return [{ insertId: record.id }];
      }

      if (/^SELECT .* FROM mascotas m INNER JOIN propietarios p .* WHERE m\.id = \?/i.test(normalizedSql)) {
        const pet = mascotas.find((m) => m.id === Number(params[0]));
        if (!pet) return [[]];
        const owner = propietarios.find((p) => p.id === pet.propietario_id);
        return [[{ ...pet, peso_kg: pet.peso_kg.toFixed(2), propietario_nombre: `${owner.nombre} ${owner.apellidos}` }]];
      }

      if (/^SELECT .* FROM mascotas m INNER JOIN propietarios p .* ORDER BY/i.test(normalizedSql)) {
        const rows = [...mascotas]
          .sort((a, b) => b.id - a.id)
          .map((pet) => {
            const owner = propietarios.find((p) => p.id === pet.propietario_id);
            return {
              ...pet,
              peso_kg: pet.peso_kg.toFixed(2),
              propietario_nombre: `${owner.nombre} ${owner.apellidos}`
            };
          });
        return [rows];
      }

      if (/^INSERT INTO mascotas/i.test(normalizedSql)) {
        const [nombre, especie, raza, fecha_nacimiento, peso_kg, propietario_id] = params;
        const owner = propietarios.find((p) => p.id === Number(propietario_id));
        if (!owner) {
          const fkErr = new Error('Foreign key constraint fails');
          fkErr.code = 'ER_NO_REFERENCED_ROW_2';
          fkErr.errno = 1452;
          throw fkErr;
        }
        const record = {
          id: nextPetId++,
          nombre,
          especie,
          raza,
          fecha_nacimiento,
          peso_kg: Number(peso_kg),
          propietario_id: Number(propietario_id),
          created_at: new Date().toISOString()
        };
        mascotas.push(record);
        return [{ insertId: record.id }];
      }

      throw new Error(`Consulta SQL no soportada en mockPool: ${normalizedSql}`);
    }
  };
}

describe('VetCare — Suite Consolidada (Sprint 1 Simplificado)', () => {
  describe('Configuración MySQL (src/db.js)', () => {
    it('RF-ADD-01: habilita allowPublicKeyRetrieval en hosts locales y sin contraseñas hardcodeadas', () => {
      const localDefault = getDbConfig({});
      assert.equal(localDefault.host, '127.0.0.1');
      assert.equal(localDefault.port, 3306);
      assert.equal(localDefault.password, '');
      assert.equal(localDefault.database, 'vetcare_db');
      assert.equal(localDefault.dateStrings, true);
      assert.equal(localDefault.allowPublicKeyRetrieval, true);

      const localhostCfg = getDbConfig({ DB_HOST: 'localhost', DB_PORT: '3307' });
      assert.equal(localhostCfg.port, 3307);
      assert.equal(localhostCfg.allowPublicKeyRetrieval, true);
    });

    it('RF-ADD-02: mantiene allowPublicKeyRetrieval en false en hosts remotos salvo override explícito', () => {
      const remoteDefault = getDbConfig({ DB_HOST: 'db.ejemplo.com' });
      assert.equal(remoteDefault.allowPublicKeyRetrieval, false);

      const remoteEnabled = getDbConfig({
        DB_HOST: 'db.ejemplo.com',
        DB_ALLOW_PUBLIC_KEY_RETRIEVAL: 'true'
      });
      assert.equal(remoteEnabled.allowPublicKeyRetrieval, true);

      const localDisabled = getDbConfig({
        DB_HOST: '127.0.0.1',
        DB_ALLOW_PUBLIC_KEY_RETRIEVAL: 'false'
      });
      assert.equal(localDisabled.allowPublicKeyRetrieval, false);
    });
  });

  describe('API REST Propietarios (GET y POST /api/propietarios)', () => {
    it('GET vacío devuelve 200 [] y POST válido devuelve 201 con DNI/email normalizados y SQL parametrizado', async () => {
      const pool = createMockPool();
      const app = createApp(pool);

      const emptyRes = await request(app).get('/api/propietarios');
      assert.equal(emptyRes.status, 200);
      assert.deepEqual(emptyRes.body, []);

      const createRes = await request(app).post('/api/propietarios').send({
        nombre: '  Ana  ',
        apellidos: ' López Ruiz ',
        dni: ' 12345678a ',
        telefono: '600111222',
        email: ' Ana@Ejemplo.COM '
      });

      assert.equal(createRes.status, 201);
      assert.equal(createRes.body.id, 1);
      assert.equal(createRes.body.nombre, 'Ana');
      assert.equal(createRes.body.dni, '12345678A');
      assert.equal(createRes.body.email, 'ana@ejemplo.com');

      const insertCall = pool.executedSql.find((c) => /INSERT INTO propietarios/i.test(c.sql));
      assert.ok(insertCall);
      assert.ok(!insertCall.sql.includes('12345678A'));
      assert.deepEqual(insertCall.params, ['Ana', 'López Ruiz', '12345678A', '600111222', 'ana@ejemplo.com']);
    });

    it('POST inválido devuelve 400 con details y DNI duplicado devuelve 409; GET ordena descendente', async () => {
      const pool = createMockPool();
      const app = createApp(pool);

      const badRes = await request(app).post('/api/propietarios').send({
        nombre: '   ',
        apellidos: '',
        dni: 'MAL',
        telefono: '12',
        email: 'correo-invalido'
      });
      assert.equal(badRes.status, 400);
      assert.equal(badRes.body.error, 'Datos de propietario inválidos');
      assert.ok(Array.isArray(badRes.body.details) && badRes.body.details.length >= 5);

      await request(app).post('/api/propietarios').send({
        nombre: 'Ana',
        apellidos: 'López',
        dni: '12345678A',
        telefono: '600111222',
        email: 'ana@ejemplo.com'
      });

      const dupRes = await request(app).post('/api/propietarios').send({
        nombre: 'Otra',
        apellidos: 'Persona',
        dni: '12345678a',
        telefono: '611222333',
        email: 'otra@ejemplo.com'
      });
      assert.equal(dupRes.status, 409);
      assert.deepEqual(dupRes.body, { error: 'Ya existe un propietario registrado con ese DNI' });

      await request(app).post('/api/propietarios').send({
        nombre: 'Carlos',
        apellidos: 'Martín',
        dni: 'X1234567L',
        telefono: '+34 622 333 444',
        email: 'carlos@ejemplo.com'
      });

      const listRes = await request(app).get('/api/propietarios');
      assert.equal(listRes.status, 200);
      assert.equal(listRes.body.length, 2);
      assert.equal(listRes.body[0].dni, 'X1234567L');
      assert.equal(listRes.body[1].dni, '12345678A');
    });
  });

  describe('API REST Mascotas (GET y POST /api/mascotas)', () => {
    it('GET vacío devuelve 200 [] y POST válido devuelve 201 con peso numérico y propietario_nombre', async () => {
      const pool = createMockPool();
      const app = createApp(pool);

      const emptyRes = await request(app).get('/api/mascotas');
      assert.equal(emptyRes.status, 200);
      assert.deepEqual(emptyRes.body, []);

      await request(app).post('/api/propietarios').send({
        nombre: 'Ana',
        apellidos: 'López Ruiz',
        dni: '12345678A',
        telefono: '600111222',
        email: 'ana@ejemplo.com'
      });

      const createRes = await request(app).post('/api/mascotas').send({
        nombre: ' Toby ',
        especie: ' Perro ',
        raza: ' Beagle ',
        fecha_nacimiento: '2022-05-10',
        peso_kg: '11.4',
        propietario_id: '1'
      });

      assert.equal(createRes.status, 201);
      assert.equal(createRes.body.nombre, 'Toby');
      assert.equal(createRes.body.peso_kg, 11.4);
      assert.equal(createRes.body.propietario_nombre, 'Ana López Ruiz');

      const insertCall = pool.executedSql.find((c) => /INSERT INTO mascotas/i.test(c.sql));
      assert.ok(insertCall);
      assert.ok(!insertCall.sql.includes('Toby'));
      assert.deepEqual(insertCall.params, ['Toby', 'Perro', 'Beagle', '2022-05-10', 11.4, 1]);

      const listRes = await request(app).get('/api/mascotas');
      assert.equal(listRes.status, 200);
      assert.equal(listRes.body.length, 1);
      assert.equal(listRes.body[0].peso_kg, 11.4);
      assert.equal(listRes.body[0].propietario_nombre, 'Ana López Ruiz');
    });

    it('POST inválido devuelve 400 y propietario inexistente (o error FK 1452) devuelve 404', async () => {
      const pool = createMockPool();
      const app = createApp(pool);

      const badRes = await request(app).post('/api/mascotas').send({
        nombre: '   ',
        especie: '',
        raza: 'Beagle',
        fecha_nacimiento: '2099-02-30',
        peso_kg: 0,
        propietario_id: 'abc'
      });
      assert.equal(badRes.status, 400);
      assert.equal(badRes.body.error, 'Datos de mascota inválidos');
      assert.ok(Array.isArray(badRes.body.details) && badRes.body.details.length >= 5);

      const notFoundRes = await request(app).post('/api/mascotas').send({
        nombre: 'Toby',
        especie: 'Perro',
        raza: 'Beagle',
        fecha_nacimiento: '2022-05-10',
        peso_kg: 11.4,
        propietario_id: 999
      });
      assert.equal(notFoundRes.status, 404);
      assert.deepEqual(notFoundRes.body, { error: 'El propietario indicado no existe' });
    });
  });

  describe('Errores controlados, Frontend simplificado y Documentación /docs', () => {
    it('fallo de BD devuelve 500 sin filtrar SQL ni stack; JSON roto devuelve 400; ruta desconocida devuelve 404', async () => {
      const failingPool = {
        async execute() {
          throw new Error('ECONNREFUSED root@127.0.0.1 SELECT * FROM propietarios');
        }
      };
      const app = createApp(failingPool);

      const errRes = await request(app).get('/api/propietarios');
      assert.equal(errRes.status, 500);
      assert.deepEqual(errRes.body, { error: 'Error interno al acceder a la base de datos' });
      assert.ok(!errRes.text.includes('ECONNREFUSED'));
      assert.ok(!errRes.text.includes('SELECT'));
      assert.ok(!errRes.text.includes('stack'));

      const badJsonRes = await request(app)
        .post('/api/propietarios')
        .set('Content-Type', 'application/json')
        .send('{malformed');
      assert.equal(badJsonRes.status, 400);
      assert.ok(!badJsonRes.text.includes('stack'));

      const notFoundRes = await request(app).get('/api/no-existe');
      assert.equal(notFoundRes.status, 404);
      assert.deepEqual(notFoundRes.body, { error: 'Ruta no encontrada' });
    });

    it('GET /, /styles.css y /app.js (<= 180 líneas, sin .innerHTML) devuelven 200', async () => {
      const app = createApp(createMockPool());

      const htmlRes = await request(app).get('/');
      assert.equal(htmlRes.status, 200);
      assert.match(htmlRes.headers['content-type'], /text\/html/);
      assert.ok(htmlRes.text.includes('id="form-propietario"'));
      assert.ok(htmlRes.text.includes('id="form-mascota"'));

      const cssRes = await request(app).get('/styles.css');
      assert.equal(cssRes.status, 200);
      assert.match(cssRes.headers['content-type'], /text\/css/);

      const jsRes = await request(app).get('/app.js');
      assert.equal(jsRes.status, 200);
      assert.match(jsRes.headers['content-type'], /javascript/);
      assert.ok(jsRes.text.includes('/api/propietarios'));
      assert.ok(jsRes.text.includes('/api/mascotas'));
      assert.ok(!jsRes.text.includes('.innerHTML'));
      const lineCount = jsRes.text.split(/\r?\n/).length;
      assert.ok(lineCount <= 180, `public/app.js tiene ${lineCount} líneas (máximo 180)`);
    });

    it('RF-MOD-04: GET /docs refleja la arquitectura de 3 archivos, tests/app.test.js y SOURCE sin file://', async () => {
      const app = createApp(createMockPool());

      const docsRes = await request(app).get('/docs').redirects(1);
      assert.equal(docsRes.status, 200);
      assert.match(docsRes.headers['content-type'], /text\/html/);
      assert.ok(docsRes.text.includes('href="./styles.css"'));
      assert.ok(!docsRes.text.includes('file://'));
      assert.ok(docsRes.text.includes('src/db.js'));
      assert.ok(docsRes.text.includes('src/app.js'));
      assert.ok(docsRes.text.includes('src/server.js'));
      assert.ok(docsRes.text.includes('tests/app.test.js'));
      assert.ok(docsRes.text.includes('SOURCE sql/01_sprint1_schema.sql;'));
    });
  });
});
