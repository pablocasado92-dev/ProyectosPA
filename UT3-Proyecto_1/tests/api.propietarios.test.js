const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { createApp } = require('../src/app');
const { createPropietariosRepository } = require('../src/repositories/propietarios.repository');

function createInMemoryPropietariosRepo() {
  const items = [];
  let nextId = 1;

  return {
    async create(data) {
      if (items.some((item) => item.dni === data.dni)) {
        const dupError = new Error('Duplicate entry');
        dupError.code = 'ER_DUP_ENTRY';
        dupError.errno = 1062;
        throw dupError;
      }

      const record = {
        id: nextId++,
        ...data,
        created_at: new Date().toISOString()
      };
      items.push(record);
      return { ...record };
    },
    async findAll() {
      return [...items].sort((a, b) => b.id - a.id);
    },
    async findById(id) {
      return items.find((item) => item.id === id) || null;
    }
  };
}

describe('T3 — API REST y Repositorio de Propietarios', () => {
  describe('Endpoints /api/propietarios', () => {
    it('RF-02: POST /api/propietarios válido devuelve HTTP 201 con DNI normalizado e id', async () => {
      const repo = createInMemoryPropietariosRepo();
      const app = createApp({ propietariosRepo: repo });

      const res = await request(app).post('/api/propietarios').send({
        nombre: '  Ana  ',
        apellidos: ' López Ruiz ',
        dni: ' 12345678a ',
        telefono: '600111222',
        email: ' Ana@Ejemplo.COM '
      });

      assert.equal(res.status, 201);
      assert.equal(res.body.id, 1);
      assert.equal(res.body.nombre, 'Ana');
      assert.equal(res.body.apellidos, 'López Ruiz');
      assert.equal(res.body.dni, '12345678A');
      assert.equal(res.body.email, 'ana@ejemplo.com');
      assert.ok(res.body.created_at);
    });

    it('RF-03: POST /api/propietarios con datos inválidos devuelve HTTP 400 sin guardar registros', async () => {
      const repo = createInMemoryPropietariosRepo();
      const app = createApp({ propietariosRepo: repo });

      const res = await request(app).post('/api/propietarios').send({
        nombre: '   ',
        apellidos: 'López',
        dni: 'MAL',
        telefono: '123',
        email: 'invalido'
      });

      assert.equal(res.status, 400);
      assert.equal(res.body.error, 'Datos de propietario inválidos');
      assert.ok(Array.isArray(res.body.details) && res.body.details.length >= 4);
      assert.deepEqual(await repo.findAll(), []);
    });

    it('RF-04 / Edge Case 2: POST /api/propietarios con DNI duplicado en distinta capitalización devuelve HTTP 409', async () => {
      const repo = createInMemoryPropietariosRepo();
      const app = createApp({ propietariosRepo: repo });

      const first = await request(app).post('/api/propietarios').send({
        nombre: 'Ana',
        apellidos: 'López',
        dni: '12345678A',
        telefono: '600111222',
        email: 'ana@ejemplo.com'
      });
      assert.equal(first.status, 201);

      const duplicate = await request(app).post('/api/propietarios').send({
        nombre: 'Otra',
        apellidos: 'Persona',
        dni: '12345678a',
        telefono: '611222333',
        email: 'otra@ejemplo.com'
      });

      assert.equal(duplicate.status, 409);
      assert.deepEqual(duplicate.body, {
        error: 'Ya existe un propietario registrado con ese DNI'
      });
    });

    it('RF-05: GET /api/propietarios sin registros devuelve HTTP 200 con []', async () => {
      const repo = createInMemoryPropietariosRepo();
      const app = createApp({ propietariosRepo: repo });

      const res = await request(app).get('/api/propietarios');

      assert.equal(res.status, 200);
      assert.deepEqual(res.body, []);
    });

    it('RF-05: GET /api/propietarios devuelve registros ordenados del más reciente al más antiguo', async () => {
      const repo = createInMemoryPropietariosRepo();
      const app = createApp({ propietariosRepo: repo });

      await request(app).post('/api/propietarios').send({
        nombre: 'Ana',
        apellidos: 'López',
        dni: '12345678A',
        telefono: '600111222',
        email: 'ana@ejemplo.com'
      });

      await request(app).post('/api/propietarios').send({
        nombre: 'Carlos',
        apellidos: 'Martín',
        dni: '87654321B',
        telefono: '611222333',
        email: 'carlos@ejemplo.com'
      });

      const res = await request(app).get('/api/propietarios');

      assert.equal(res.status, 200);
      assert.equal(res.body.length, 2);
      assert.equal(res.body[0].dni, '87654321B');
      assert.equal(res.body[1].dni, '12345678A');
    });

    it('RF-11: fallo de base de datos en GET y POST devuelve HTTP 500 sin exponer detalles ni stack', async () => {
      const failingRepo = {
        async findAll() {
          throw new Error('ECONNREFUSED 127.0.0.1:3306 SELECT * FROM propietarios');
        },
        async create() {
          throw new Error('ECONNREFUSED 127.0.0.1:3306 SELECT * FROM propietarios');
        },
        async findById() {
          return null;
        }
      };
      const app = createApp({ propietariosRepo: failingRepo });

      const getRes = await request(app).get('/api/propietarios');
      assert.equal(getRes.status, 500);
      assert.deepEqual(getRes.body, { error: 'Error interno al acceder a la base de datos' });
      assert.ok(!getRes.text.includes('ECONNREFUSED'));
      assert.ok(!getRes.text.includes('SELECT'));
      assert.ok(!getRes.text.includes('stack'));

      const postRes = await request(app).post('/api/propietarios').send({
        nombre: 'Ana',
        apellidos: 'López',
        dni: '12345678A',
        telefono: '600111222',
        email: 'ana@ejemplo.com'
      });
      assert.equal(postRes.status, 500);
      assert.deepEqual(postRes.body, { error: 'Error interno al acceder a la base de datos' });
      assert.ok(!postRes.text.includes('ECONNREFUSED'));
      assert.ok(!postRes.text.includes('SELECT'));
      assert.ok(!postRes.text.includes('stack'));
    });
  });

  describe('RF-01 / RNF-01: Repositorio MySQL con consultas parametrizadas', () => {
    it('create() inserta con ? y recupera el registro creado por id', async () => {
      const calls = [];
      const createdRow = {
        id: 7,
        nombre: 'Ana',
        apellidos: 'López',
        dni: '12345678A',
        telefono: '600111222',
        email: 'ana@ejemplo.com',
        created_at: '2026-12-08 13:00:00'
      };
      const mockPool = {
        async execute(sql, params) {
          calls.push({ sql, params });
          if (calls.length === 1) {
            return [{ insertId: 7 }];
          }
          return [[createdRow]];
        }
      };

      const repo = createPropietariosRepository(mockPool);
      const result = await repo.create({
        nombre: 'Ana',
        apellidos: 'López',
        dni: '12345678A',
        telefono: '600111222',
        email: 'ana@ejemplo.com'
      });

      assert.equal(calls.length, 2);
      assert.match(calls[0].sql, /INSERT\s+INTO\s+propietarios\s*\(\s*nombre,\s*apellidos,\s*dni,\s*telefono,\s*email\s*\)\s*VALUES\s*\(\s*\?,\s*\?,\s*\?,\s*\?,\s*\?\s*\)/i);
      assert.deepEqual(calls[0].params, ['Ana', 'López', '12345678A', '600111222', 'ana@ejemplo.com']);
      assert.ok(!calls[0].sql.includes('12345678A'));
      assert.match(calls[1].sql, /WHERE\s+id\s*=\s*\?/i);
      assert.deepEqual(calls[1].params, [7]);
      assert.deepEqual(result, createdRow);
    });

    it('findAll() consulta ordenando por created_at DESC, id DESC', async () => {
      const calls = [];
      const mockRows = [{ id: 2 }, { id: 1 }];
      const mockPool = {
        async execute(sql, params) {
          calls.push({ sql, params });
          return [mockRows];
        }
      };

      const repo = createPropietariosRepository(mockPool);
      const rows = await repo.findAll();

      assert.equal(calls.length, 1);
      assert.match(
        calls[0].sql,
        /SELECT\s+id,\s*nombre,\s*apellidos,\s*dni,\s*telefono,\s*email,\s*created_at\s+FROM\s+propietarios\s+ORDER\s+BY\s+created_at\s+DESC,\s*id\s+DESC/i
      );
      assert.deepEqual(rows, mockRows);
    });

    it('findById(999) consulta con parámetro [999] y devuelve null si no existe', async () => {
      const calls = [];
      const mockPool = {
        async execute(sql, params) {
          calls.push({ sql, params });
          return [[]];
        }
      };

      const repo = createPropietariosRepository(mockPool);
      const found = await repo.findById(999);

      assert.equal(calls.length, 1);
      assert.match(calls[0].sql, /WHERE\s+id\s*=\s*\?/i);
      assert.deepEqual(calls[0].params, [999]);
      assert.equal(found, null);
    });
  });
});
