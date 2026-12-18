const fs = require('node:fs');
const path = require('node:path');
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { getDbConfig } = require('../src/db');
const { createApp } = require('../src/app');
const {
  SESSION_COOKIE_NAME,
  hashPassword,
  verifyPassword,
  createSessionStore,
  parseCookies,
  buildSessionCookie,
  buildClearSessionCookie
} = require('../src/auth');

/**
 * Simula un pool mysql2/promise en memoria para probar las rutas HTTP
 * y verificar que todas las consultas usan parámetros (?).
 */
function createMockPool({ seedAuth = false } = {}) {
  const propietarios = [];
  const mascotas = [];
  const usuarios = [];
  const executedSql = [];
  let nextOwnerId = 1;
  let nextPetId = 1;
  let nextUserId = 1;

  if (seedAuth) {
    usuarios.push({
      id: nextUserId++,
      email: 'recepcion@vetcare.local',
      password_hash: hashPassword('recepcion123'),
      rol: 'recepcion',
      propietario_id: null,
      created_at: new Date().toISOString()
    });
  }

  return {
    propietarios,
    mascotas,
    usuarios,
    executedSql,
    async execute(sql, params = []) {
      executedSql.push({ sql, params });
      const normalizedSql = sql.replace(/\s+/g, ' ').trim();

      if (/^SELECT .* FROM usuarios WHERE email = \?/i.test(normalizedSql)) {
        const found = usuarios.find((u) => u.email === params[0]);
        return [found ? [{ ...found }] : []];
      }

      if (/^INSERT INTO usuarios/i.test(normalizedSql)) {
        const [email, password_hash, rol, propietario_id] = params;
        if (usuarios.some((u) => u.email === email)) {
          const dupErr = new Error('Duplicate entry');
          dupErr.code = 'ER_DUP_ENTRY';
          dupErr.errno = 1062;
          throw dupErr;
        }
        const record = {
          id: nextUserId++,
          email,
          password_hash,
          rol,
          propietario_id: propietario_id === null || propietario_id === undefined ? null : Number(propietario_id),
          created_at: new Date().toISOString()
        };
        usuarios.push(record);
        return [{ insertId: record.id }];
      }

      if (/^DELETE FROM propietarios WHERE id = \?/i.test(normalizedSql)) {
        const idx = propietarios.findIndex((p) => p.id === Number(params[0]));
        if (idx >= 0) propietarios.splice(idx, 1);
        return [{ affectedRows: idx >= 0 ? 1 : 0 }];
      }

      if (/^SELECT .* FROM mascotas WHERE propietario_id = \?/i.test(normalizedSql)) {
        const rows = mascotas
          .filter((m) => m.propietario_id === Number(params[0]))
          .sort((a, b) => b.id - a.id)
          .map((pet) => ({ ...pet, peso_kg: pet.peso_kg.toFixed(2) }));
        return [rows];
      }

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

async function loginCookie(app, email, password) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  assert.equal(res.status, 200, `Login falló para ${email}: ${res.status}`);
  return res.headers['set-cookie'][0].split(';')[0];
}

describe('VetCare — Suite Consolidada (Sprint 1 Simplificado)', () => {
  describe('Seguridad y Sesiones (src/auth.js)', () => {
    it('RF-ADD-01 / RNF-01: genera hashes scrypt con salt único y verifica correctamente', () => {
      const h1 = hashPassword('secreto123');
      const h2 = hashPassword('secreto123');
      assert.notEqual(h1, h2);
      assert.ok(h1.startsWith('scrypt$'));
      assert.ok(!h1.includes('secreto123'));
      assert.equal(verifyPassword('secreto123', h1), true);
      assert.equal(verifyPassword('otro123', h1), false);
      assert.equal(verifyPassword('secreto123', 'formato-invalido'), false);
      assert.equal(verifyPassword('', h1), false);
      assert.equal(verifyPassword('secreto123', ''), false);
    });

    it('RNF-04: gestiona sesiones con expiración, invalidación y parseo seguro de cookies', () => {
      let now = 1000;
      const store = createSessionStore(5000, () => now);
      const token = store.create({ id: 7, email: 'ana@ejemplo.com', rol: 'cliente', propietario_id: 2 });
      assert.ok(typeof token === 'string' && token.length >= 64);
      assert.deepEqual(store.get(token), { id: 7, email: 'ana@ejemplo.com', rol: 'cliente', propietario_id: 2 });

      now = 7000;
      assert.equal(store.get(token), null);

      const token2 = store.create({ id: 1, email: 'recepcion@vetcare.local', rol: 'recepcion', propietario_id: null });
      store.destroy(token2);
      assert.equal(store.get(token2), null);
      assert.equal(store.get(''), null);

      const cookies = parseCookies(`foo=bar; ${SESSION_COOKIE_NAME}=${token2}; extra=1`);
      assert.equal(cookies[SESSION_COOKIE_NAME], token2);
      assert.equal(Object.getPrototypeOf(cookies), null);
      assert.deepEqual(Object.keys(parseCookies('')), []);

      const setCookie = buildSessionCookie('tok123', 28800);
      assert.match(setCookie, /HttpOnly/);
      assert.match(setCookie, /SameSite=Lax/);
      assert.match(setCookie, /Path=\//);
      assert.match(setCookie, /Max-Age=28800/);

      const clearCookie = buildClearSessionCookie();
      assert.match(clearCookie, /Max-Age=0/);
      assert.match(clearCookie, /HttpOnly/);
    });
  });

  describe('Autenticación (/api/auth/login, /api/auth/me, /api/auth/logout)', () => {
    it('RF-ADD-02 / RF-ADD-04 / RF-ADD-05: login crea cookie HttpOnly sin exponer hash, /me devuelve sesión y /logout invalida', async () => {
      const pool = createMockPool({ seedAuth: true });
      const app = createApp(pool);

      const loginRes = await request(app).post('/api/auth/login').send({
        email: '  RECEPCION@VetCare.LOCAL  ',
        password: 'recepcion123'
      });

      assert.equal(loginRes.status, 200);
      assert.equal(loginRes.body.email, 'recepcion@vetcare.local');
      assert.equal(loginRes.body.rol, 'recepcion');
      assert.equal(loginRes.body.propietario_id, null);
      assert.equal('password_hash' in loginRes.body, false);

      const setCookie = loginRes.headers['set-cookie'];
      assert.ok(Array.isArray(setCookie) && setCookie.length > 0);
      assert.match(setCookie[0], /vetcare_session=/);
      assert.match(setCookie[0], /HttpOnly/);
      assert.match(setCookie[0], /SameSite=Lax/);

      const cookieHeader = setCookie[0].split(';')[0];
      const meRes = await request(app).get('/api/auth/me').set('Cookie', cookieHeader);
      assert.equal(meRes.status, 200);
      assert.equal(meRes.body.email, 'recepcion@vetcare.local');
      assert.equal(meRes.body.rol, 'recepcion');

      const logoutRes = await request(app).post('/api/auth/logout').set('Cookie', cookieHeader);
      assert.equal(logoutRes.status, 200);
      assert.deepEqual(logoutRes.body, { ok: true });
      assert.match(logoutRes.headers['set-cookie'][0], /Max-Age=0/);

      const meAfterLogout = await request(app).get('/api/auth/me').set('Cookie', cookieHeader);
      assert.equal(meAfterLogout.status, 401);

      // Re-login debe invalidar el token previo
      const firstLogin = await request(app).post('/api/auth/login').send({
        email: 'recepcion@vetcare.local',
        password: 'recepcion123'
      });
      const oldCookie = firstLogin.headers['set-cookie'][0].split(';')[0];
      const secondLogin = await request(app)
        .post('/api/auth/login')
        .set('Cookie', oldCookie)
        .send({ email: 'recepcion@vetcare.local', password: 'recepcion123' });
      assert.equal(secondLogin.status, 200);
      assert.equal((await request(app).get('/api/auth/me').set('Cookie', oldCookie)).status, 401);
    });

    it('RF-ADD-03 / RF-ADD-04: login inválido devuelve 400 o 401 genérico y /me sin sesión devuelve 401', async () => {
      const pool = createMockPool({ seedAuth: true });
      const app = createApp(pool);

      const badInput = await request(app).post('/api/auth/login').send({ email: 'no-valido', password: '' });
      assert.equal(badInput.status, 400);
      assert.ok(Array.isArray(badInput.body.details) && badInput.body.details.length >= 2);

      const wrongPass = await request(app).post('/api/auth/login').send({
        email: 'recepcion@vetcare.local',
        password: 'incorrecta'
      });
      assert.equal(wrongPass.status, 401);
      assert.deepEqual(wrongPass.body, { error: 'Credenciales inválidas' });

      const unknownUser = await request(app).post('/api/auth/login').send({
        email: 'nadie@ejemplo.com',
        password: 'cualquiera'
      });
      assert.equal(unknownUser.status, 401);
      assert.deepEqual(unknownUser.body, { error: 'Credenciales inválidas' });

      const noSession = await request(app).get('/api/auth/me');
      assert.equal(noSession.status, 401);

      const forgedCookie = await request(app).get('/api/auth/me').set('Cookie', 'vetcare_session=token-falso');
      assert.equal(forgedCookie.status, 401);
    });
  });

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
    it('RF-MOD-01: rechaza peticiones sin sesión (401) o con rol cliente (403)', async () => {
      const pool = createMockPool({ seedAuth: true });
      const app = createApp(pool);
      const recepCookie = await loginCookie(app, 'recepcion@vetcare.local', 'recepcion123');

      assert.equal((await request(app).get('/api/propietarios')).status, 401);
      assert.equal((await request(app).post('/api/propietarios').send({})).status, 401);
      assert.equal((await request(app).get('/api/mascotas')).status, 401);
      assert.equal((await request(app).post('/api/mascotas').send({})).status, 401);

      await request(app).post('/api/propietarios').set('Cookie', recepCookie).send({
        nombre: 'Ana',
        apellidos: 'López Ruiz',
        dni: '12345678A',
        telefono: '600111222',
        email: 'ana@ejemplo.com',
        password: 'cliente123'
      });
      const clientCookie = await loginCookie(app, 'ana@ejemplo.com', 'cliente123');

      assert.equal((await request(app).get('/api/propietarios').set('Cookie', clientCookie)).status, 403);
      assert.equal((await request(app).post('/api/propietarios').set('Cookie', clientCookie).send({})).status, 403);
      assert.equal((await request(app).get('/api/mascotas').set('Cookie', clientCookie)).status, 403);
      assert.equal((await request(app).post('/api/mascotas').set('Cookie', clientCookie).send({})).status, 403);
    });

    it('GET vacío devuelve 200 [] y POST válido devuelve 201 con DNI/email normalizados y SQL parametrizado', async () => {
      const pool = createMockPool({ seedAuth: true });
      const app = createApp(pool);
      const cookie = await loginCookie(app, 'recepcion@vetcare.local', 'recepcion123');

      const emptyRes = await request(app).get('/api/propietarios').set('Cookie', cookie);
      assert.equal(emptyRes.status, 200);
      assert.deepEqual(emptyRes.body, []);

      const createRes = await request(app).post('/api/propietarios').set('Cookie', cookie).send({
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
      assert.equal(pool.usuarios.length, 1); // sin password no crea usuario cliente

      const insertCall = pool.executedSql.find((c) => /INSERT INTO propietarios/i.test(c.sql));
      assert.ok(insertCall);
      assert.ok(!insertCall.sql.includes('12345678A'));
      assert.deepEqual(insertCall.params, ['Ana', 'López Ruiz', '12345678A', '600111222', 'ana@ejemplo.com']);
    });

    it('RF-ADD-08 / RF-ADD-09: POST con password opcional crea cuenta cliente; rechaza <6 chars (400) y email duplicado sin huérfano (409)', async () => {
      const pool = createMockPool({ seedAuth: true });
      const app = createApp(pool);
      const cookie = await loginCookie(app, 'recepcion@vetcare.local', 'recepcion123');

      const shortPassRes = await request(app).post('/api/propietarios').set('Cookie', cookie).send({
        nombre: 'Ana',
        apellidos: 'López',
        dni: '12345678A',
        telefono: '600111222',
        email: 'ana@ejemplo.com',
        password: '123'
      });
      assert.equal(shortPassRes.status, 400);
      assert.equal(pool.propietarios.length, 0);

      const dupEmailRes = await request(app).post('/api/propietarios').set('Cookie', cookie).send({
        nombre: 'Recep',
        apellidos: 'Dup',
        dni: '12345678A',
        telefono: '600111222',
        email: 'recepcion@vetcare.local',
        password: 'cliente123'
      });
      assert.equal(dupEmailRes.status, 409);
      assert.equal(pool.propietarios.length, 0); // sin propietario huérfano

      const createdRes = await request(app).post('/api/propietarios').set('Cookie', cookie).send({
        nombre: 'Ana',
        apellidos: 'López Ruiz',
        dni: '12345678A',
        telefono: '600111222',
        email: 'ana@ejemplo.com',
        password: 'cliente123'
      });
      assert.equal(createdRes.status, 201);
      assert.equal('password' in createdRes.body, false);
      assert.equal('password_hash' in createdRes.body, false);

      const clientLogin = await request(app).post('/api/auth/login').send({
        email: 'ana@ejemplo.com',
        password: 'cliente123'
      });
      assert.equal(clientLogin.status, 200);
      assert.equal(clientLogin.body.rol, 'cliente');
      assert.equal(clientLogin.body.propietario_id, createdRes.body.id);
    });

    it('RF-ADD-08 / RF-ADD-09: usa transacción (commit/rollback/release) cuando pool.getConnection está disponible', async () => {
      const basePool = createMockPool({ seedAuth: true });
      const txLog = [];
      let failNextUserInsert = false;

      const txPool = {
        execute: (sql, params) => basePool.execute(sql, params),
        async getConnection() {
          const state = { ownersBackup: null, usersBackup: null };
          return {
            async beginTransaction() {
              txLog.push('begin');
              state.ownersBackup = basePool.propietarios.map((p) => ({ ...p }));
              state.usersBackup = basePool.usuarios.map((u) => ({ ...u }));
            },
            async execute(sql, params) {
              if (failNextUserInsert && /^INSERT INTO usuarios/i.test(sql.trim())) {
                failNextUserInsert = false;
                const dupErr = new Error('Duplicate entry race');
                dupErr.code = 'ER_DUP_ENTRY';
                dupErr.errno = 1062;
                throw dupErr;
              }
              return basePool.execute(sql, params);
            },
            async commit() {
              txLog.push('commit');
            },
            async rollback() {
              txLog.push('rollback');
              basePool.propietarios.splice(0, basePool.propietarios.length, ...state.ownersBackup);
              basePool.usuarios.splice(0, basePool.usuarios.length, ...state.usersBackup);
            },
            release() {
              txLog.push('release');
            }
          };
        }
      };

      const app = createApp(txPool);
      const cookie = await loginCookie(app, 'recepcion@vetcare.local', 'recepcion123');

      const okRes = await request(app).post('/api/propietarios').set('Cookie', cookie).send({
        nombre: 'Ana',
        apellidos: 'López',
        dni: '12345678A',
        telefono: '600111222',
        email: 'ana@ejemplo.com',
        password: 'cliente123'
      });
      assert.equal(okRes.status, 201);
      assert.deepEqual(txLog, ['begin', 'commit', 'release']);

      txLog.length = 0;
      failNextUserInsert = true;
      const raceRes = await request(app).post('/api/propietarios').set('Cookie', cookie).send({
        nombre: 'Carlos',
        apellidos: 'Martín',
        dni: '87654321B',
        telefono: '611222333',
        email: 'carlos@ejemplo.com',
        password: 'cliente123'
      });
      assert.equal(raceRes.status, 409);
      assert.deepEqual(txLog, ['begin', 'rollback', 'release']);
      assert.equal(basePool.propietarios.length, 1);
    });

    it('POST inválido devuelve 400 con details y DNI duplicado devuelve 409; GET ordena descendente', async () => {
      const pool = createMockPool({ seedAuth: true });
      const app = createApp(pool);
      const cookie = await loginCookie(app, 'recepcion@vetcare.local', 'recepcion123');

      const badRes = await request(app).post('/api/propietarios').set('Cookie', cookie).send({
        nombre: '   ',
        apellidos: '',
        dni: 'MAL',
        telefono: '12',
        email: 'correo-invalido'
      });
      assert.equal(badRes.status, 400);
      assert.equal(badRes.body.error, 'Datos de propietario inválidos');
      assert.ok(Array.isArray(badRes.body.details) && badRes.body.details.length >= 5);

      await request(app).post('/api/propietarios').set('Cookie', cookie).send({
        nombre: 'Ana',
        apellidos: 'López',
        dni: '12345678A',
        telefono: '600111222',
        email: 'ana@ejemplo.com'
      });

      const dupRes = await request(app).post('/api/propietarios').set('Cookie', cookie).send({
        nombre: 'Otra',
        apellidos: 'Persona',
        dni: '12345678a',
        telefono: '611222333',
        email: 'otra@ejemplo.com'
      });
      assert.equal(dupRes.status, 409);
      assert.deepEqual(dupRes.body, { error: 'Ya existe un propietario registrado con ese DNI' });

      await request(app).post('/api/propietarios').set('Cookie', cookie).send({
        nombre: 'Carlos',
        apellidos: 'Martín',
        dni: 'X1234567L',
        telefono: '+34 622 333 444',
        email: 'carlos@ejemplo.com'
      });

      const listRes = await request(app).get('/api/propietarios').set('Cookie', cookie);
      assert.equal(listRes.status, 200);
      assert.equal(listRes.body.length, 2);
      assert.equal(listRes.body[0].dni, 'X1234567L');
      assert.equal(listRes.body[1].dni, '12345678A');
    });
  });

  describe('API REST Mascotas (GET y POST /api/mascotas)', () => {
    it('GET vacío devuelve 200 [] y POST válido devuelve 201 con peso numérico y propietario_nombre', async () => {
      const pool = createMockPool({ seedAuth: true });
      const app = createApp(pool);
      const cookie = await loginCookie(app, 'recepcion@vetcare.local', 'recepcion123');

      const emptyRes = await request(app).get('/api/mascotas').set('Cookie', cookie);
      assert.equal(emptyRes.status, 200);
      assert.deepEqual(emptyRes.body, []);

      await request(app).post('/api/propietarios').set('Cookie', cookie).send({
        nombre: 'Ana',
        apellidos: 'López Ruiz',
        dni: '12345678A',
        telefono: '600111222',
        email: 'ana@ejemplo.com'
      });

      const createRes = await request(app).post('/api/mascotas').set('Cookie', cookie).send({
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

      const listRes = await request(app).get('/api/mascotas').set('Cookie', cookie);
      assert.equal(listRes.status, 200);
      assert.equal(listRes.body.length, 1);
      assert.equal(listRes.body[0].peso_kg, 11.4);
      assert.equal(listRes.body[0].propietario_nombre, 'Ana López Ruiz');
    });

    it('POST inválido devuelve 400 y propietario inexistente (o error FK 1452) devuelve 404', async () => {
      const pool = createMockPool({ seedAuth: true });
      const app = createApp(pool);
      const cookie = await loginCookie(app, 'recepcion@vetcare.local', 'recepcion123');

      const badRes = await request(app).post('/api/mascotas').set('Cookie', cookie).send({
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

      const notFoundRes = await request(app).post('/api/mascotas').set('Cookie', cookie).send({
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

  describe('Portal Cliente (GET /api/cliente/perfil)', () => {
    it('RF-ADD-06 / RNF-02: devuelve exclusivamente los datos y mascotas del cliente autenticado', async () => {
      const pool = createMockPool({ seedAuth: true });
      const app = createApp(pool);
      const recepCookie = await loginCookie(app, 'recepcion@vetcare.local', 'recepcion123');

      const anaRes = await request(app).post('/api/propietarios').set('Cookie', recepCookie).send({
        nombre: 'Ana',
        apellidos: 'López Ruiz',
        dni: '12345678A',
        telefono: '600111222',
        email: 'ana@ejemplo.com',
        password: 'cliente123'
      });
      const carlosRes = await request(app).post('/api/propietarios').set('Cookie', recepCookie).send({
        nombre: 'Carlos',
        apellidos: 'Martín Gómez',
        dni: '87654321B',
        telefono: '611222333',
        email: 'carlos@ejemplo.com',
        password: 'cliente123'
      });

      await request(app).post('/api/mascotas').set('Cookie', recepCookie).send({
        nombre: 'Toby',
        especie: 'Perro',
        raza: 'Beagle',
        fecha_nacimiento: '2022-05-10',
        peso_kg: 11.4,
        propietario_id: anaRes.body.id
      });
      await request(app).post('/api/mascotas').set('Cookie', recepCookie).send({
        nombre: 'Misu',
        especie: 'Gato',
        raza: 'Europeo',
        fecha_nacimiento: '2023-09-18',
        peso_kg: 4.2,
        propietario_id: carlosRes.body.id
      });

      const anaCookie = await loginCookie(app, 'ana@ejemplo.com', 'cliente123');
      const perfilRes = await request(app)
        .get(`/api/cliente/perfil?propietario_id=${carlosRes.body.id}`)
        .set('Cookie', anaCookie);

      assert.equal(perfilRes.status, 200);
      assert.equal(perfilRes.body.propietario.dni, '12345678A');
      assert.equal(perfilRes.body.mascotas.length, 1);
      assert.equal(perfilRes.body.mascotas[0].nombre, 'Toby');
      assert.equal(perfilRes.body.mascotas[0].peso_kg, 11.4);
    });

    it('RF-ADD-07: devuelve 401 sin sesión, 403 si es recepción, 200 con [] si sin mascotas y 404 si propietario no existe', async () => {
      const pool = createMockPool({ seedAuth: true });
      const app = createApp(pool);
      const recepCookie = await loginCookie(app, 'recepcion@vetcare.local', 'recepcion123');

      assert.equal((await request(app).get('/api/cliente/perfil')).status, 401);
      assert.equal((await request(app).get('/api/cliente/perfil').set('Cookie', recepCookie)).status, 403);

      await request(app).post('/api/propietarios').set('Cookie', recepCookie).send({
        nombre: 'Lucía',
        apellidos: 'Pérez',
        dni: '99887766C',
        telefono: '622333444',
        email: 'lucia@ejemplo.com',
        password: 'cliente123'
      });
      const luciaCookie = await loginCookie(app, 'lucia@ejemplo.com', 'cliente123');
      const emptyPetsRes = await request(app).get('/api/cliente/perfil').set('Cookie', luciaCookie);
      assert.equal(emptyPetsRes.status, 200);
      assert.deepEqual(emptyPetsRes.body.mascotas, []);

      pool.usuarios.push({
        id: 99,
        email: 'huerfano@ejemplo.com',
        password_hash: hashPassword('cliente123'),
        rol: 'cliente',
        propietario_id: 999,
        created_at: new Date().toISOString()
      });
      const orphanCookie = await loginCookie(app, 'huerfano@ejemplo.com', 'cliente123');
      assert.equal((await request(app).get('/api/cliente/perfil').set('Cookie', orphanCookie)).status, 404);
    });
  });

  describe('Errores controlados, Frontend simplificado y Documentación /docs', () => {
    it('fallo de BD devuelve 500 sin filtrar SQL ni stack; JSON roto devuelve 400; ruta desconocida devuelve 404', async () => {
      const failingPool = {
        async execute() {
          throw new Error('ECONNREFUSED root@127.0.0.1 SELECT * FROM propietarios');
        }
      };
      const sessionStore = createSessionStore();
      const token = sessionStore.create({
        id: 1,
        email: 'recepcion@vetcare.local',
        rol: 'recepcion',
        propietario_id: null
      });
      const app = createApp(failingPool, { sessionStore });

      const errRes = await request(app)
        .get('/api/propietarios')
        .set('Cookie', `${SESSION_COOKIE_NAME}=${token}`);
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

    it('RF-ADD-10 / RF-ADD-11 / RF-MOD-02: GET /, /recepcion.html, /cliente.html y scripts JS (sin .innerHTML) devuelven 200', async () => {
      const app = createApp(createMockPool());

      const loginHtmlRes = await request(app).get('/');
      assert.equal(loginHtmlRes.status, 200);
      assert.match(loginHtmlRes.headers['content-type'], /text\/html/);
      assert.ok(loginHtmlRes.text.includes('id="form-login"'));
      assert.ok(loginHtmlRes.text.includes('./login.js'));

      const recepHtmlRes = await request(app).get('/recepcion.html');
      assert.equal(recepHtmlRes.status, 200);
      assert.match(recepHtmlRes.headers['content-type'], /text\/html/);
      assert.ok(recepHtmlRes.text.includes('id="form-propietario"'));
      assert.ok(recepHtmlRes.text.includes('id="propietario-password"'));
      assert.ok(recepHtmlRes.text.includes('id="form-mascota"'));
      assert.ok(recepHtmlRes.text.includes('id="btn-logout"'));

      const clientHtmlRes = await request(app).get('/cliente.html');
      assert.equal(clientHtmlRes.status, 200);
      assert.match(clientHtmlRes.headers['content-type'], /text\/html/);
      assert.ok(clientHtmlRes.text.includes('id="cliente-mascotas-tbody"'));
      assert.ok(clientHtmlRes.text.includes('id="btn-logout"'));
      assert.ok(clientHtmlRes.text.includes('./cliente.js'));

      const cssRes = await request(app).get('/styles.css');
      assert.equal(cssRes.status, 200);
      assert.match(cssRes.headers['content-type'], /text\/css/);

      for (const [scriptPath, expectedNeedle] of [
        ['/login.js', '/api/auth/login'],
        ['/app.js', '/api/propietarios'],
        ['/cliente.js', '/api/cliente/perfil']
      ]) {
        const jsRes = await request(app).get(scriptPath);
        assert.equal(jsRes.status, 200, `${scriptPath} debe devolver 200`);
        assert.match(jsRes.headers['content-type'], /javascript/);
        assert.ok(jsRes.text.includes(expectedNeedle));
        assert.ok(jsRes.text.includes('/api/auth/me'));
        assert.ok(!jsRes.text.includes('.innerHTML'), `${scriptPath} no debe usar .innerHTML`);
      }

      const loginJs = (await request(app).get('/login.js')).text;
      assert.ok(
        loginJs.indexOf("addEventListener('submit'") < loginJs.indexOf("fetch('/api/auth/me')"),
        'login.js debe registrar el listener submit antes de consultar /api/auth/me'
      );
    });

    it('RF-ADD-01 / RF-ADD-12: sql/01_sprint1_schema.sql define usuarios y 01_sprint1_seed.sql incluye hashes scrypt verificables', () => {
      const schemaSql = fs.readFileSync(path.join(__dirname, '..', 'sql', '01_sprint1_schema.sql'), 'utf8');
      assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS usuarios/i);
      assert.match(schemaSql, /ENUM\('recepcion',\s*'cliente'\)/i);
      assert.match(schemaSql, /UNIQUE KEY uq_usuarios_email/i);
      assert.match(schemaSql, /FOREIGN KEY \(propietario_id\) REFERENCES propietarios\(id\)/i);

      const seedSql = fs.readFileSync(path.join(__dirname, '..', 'sql', '01_sprint1_seed.sql'), 'utf8');
      const hashes = seedSql.match(/scrypt\$[0-9a-f]+\$[0-9a-f]+/gi) || [];
      assert.equal(hashes.length, 3, 'El seed debe incluir exactamente 3 hashes scrypt distintos');
      assert.equal(new Set(hashes).size, 3, 'Cada usuario de prueba debe tener su propio salt/hash');

      assert.equal(verifyPassword('recepcion123', hashes[0]), true);
      assert.equal(verifyPassword('cliente123', hashes[1]), true);
      assert.equal(verifyPassword('cliente123', hashes[2]), true);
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
