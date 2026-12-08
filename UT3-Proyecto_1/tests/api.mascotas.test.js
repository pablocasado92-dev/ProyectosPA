const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { createApp } = require('../src/app');
const { createMascotasRepository } = require('../src/repositories/mascotas.repository');

function createInMemoryRepos() {
  const owners = [];
  const pets = [];
  let nextOwnerId = 1;
  let nextPetId = 1;

  const propietariosRepo = {
    async create(data) {
      const record = {
        id: nextOwnerId++,
        ...data,
        created_at: new Date().toISOString()
      };
      owners.push(record);
      return { ...record };
    },
    async findAll() {
      return [...owners].sort((a, b) => b.id - a.id);
    },
    async findById(id) {
      return owners.find((o) => o.id === id) || null;
    }
  };

  const mascotasRepo = {
    async create(data) {
      const owner = owners.find((o) => o.id === data.propietario_id);
      if (!owner) {
        const fkErr = new Error('Cannot add or update a child row: a foreign key constraint fails');
        fkErr.code = 'ER_NO_REFERENCED_ROW_2';
        fkErr.errno = 1452;
        throw fkErr;
      }

      const record = {
        id: nextPetId++,
        ...data,
        created_at: new Date().toISOString(),
        propietario_nombre: `${owner.nombre} ${owner.apellidos}`
      };
      pets.push(record);
      return { ...record };
    },
    async findAllWithOwner() {
      return [...pets].sort((a, b) => b.id - a.id);
    }
  };

  return { propietariosRepo, mascotasRepo };
}

describe('T4 — API REST y Repositorio de Mascotas', () => {
  describe('Endpoints /api/mascotas', () => {
    it('RF-06: POST /api/mascotas válido devuelve HTTP 201 con datos normalizados y propietario_nombre', async () => {
      const { propietariosRepo, mascotasRepo } = createInMemoryRepos();
      await propietariosRepo.create({
        nombre: 'Ana',
        apellidos: 'López Ruiz',
        dni: '12345678A',
        telefono: '600111222',
        email: 'ana@ejemplo.com'
      });
      const app = createApp({ propietariosRepo, mascotasRepo });

      const res = await request(app).post('/api/mascotas').send({
        nombre: ' Toby ',
        especie: ' Perro ',
        raza: ' Beagle ',
        fecha_nacimiento: '2022-05-10',
        peso_kg: '11.4',
        propietario_id: '1'
      });

      assert.equal(res.status, 201);
      assert.equal(res.body.id, 1);
      assert.equal(res.body.nombre, 'Toby');
      assert.equal(res.body.especie, 'Perro');
      assert.equal(res.body.raza, 'Beagle');
      assert.equal(res.body.fecha_nacimiento, '2022-05-10');
      assert.equal(res.body.peso_kg, 11.4);
      assert.equal(res.body.propietario_id, 1);
      assert.equal(res.body.propietario_nombre, 'Ana López Ruiz');
    });

    it('RF-07: POST /api/mascotas con datos inválidos devuelve HTTP 400 sin insertar', async () => {
      const { propietariosRepo, mascotasRepo } = createInMemoryRepos();
      await propietariosRepo.create({
        nombre: 'Ana',
        apellidos: 'López Ruiz',
        dni: '12345678A',
        telefono: '600111222',
        email: 'ana@ejemplo.com'
      });
      const app = createApp({ propietariosRepo, mascotasRepo });

      const res = await request(app).post('/api/mascotas').send({
        nombre: '   ',
        especie: '',
        raza: 'Beagle',
        fecha_nacimiento: '2099-01-01',
        peso_kg: 0,
        propietario_id: 1
      });

      assert.equal(res.status, 400);
      assert.equal(res.body.error, 'Datos de mascota inválidos');
      assert.ok(Array.isArray(res.body.details) && res.body.details.length >= 4);
      assert.deepEqual(await mascotasRepo.findAllWithOwner(), []);
    });

    it('RF-07 / RNF-02: POST /api/mascotas con propietario_id inexistente devuelve HTTP 404', async () => {
      const { propietariosRepo, mascotasRepo } = createInMemoryRepos();
      const app = createApp({ propietariosRepo, mascotasRepo });

      const res = await request(app).post('/api/mascotas').send({
        nombre: 'Toby',
        especie: 'Perro',
        raza: 'Beagle',
        fecha_nacimiento: '2022-05-10',
        peso_kg: 11.4,
        propietario_id: 999
      });

      assert.equal(res.status, 404);
      assert.deepEqual(res.body, { error: 'El propietario indicado no existe' });
    });

    it('RF-07 / RNF-02: POST /api/mascotas ante error FK ER_NO_REFERENCED_ROW_2 devuelve HTTP 404', async () => {
      const propietariosRepo = {
        async findAll() {
          return [];
        },
        async findById() {
          return { id: 1, nombre: 'Ana', apellidos: 'López' };
        }
      };
      const mascotasRepo = {
        async findAllWithOwner() {
          return [];
        },
        async create() {
          const fkErr = new Error('FK violation');
          fkErr.code = 'ER_NO_REFERENCED_ROW_2';
          fkErr.errno = 1452;
          throw fkErr;
        }
      };
      const app = createApp({ propietariosRepo, mascotasRepo });

      const res = await request(app).post('/api/mascotas').send({
        nombre: 'Toby',
        especie: 'Perro',
        raza: 'Beagle',
        fecha_nacimiento: '2022-05-10',
        peso_kg: 11.4,
        propietario_id: 1
      });

      assert.equal(res.status, 404);
      assert.deepEqual(res.body, { error: 'El propietario indicado no existe' });
    });

    it('RF-08: GET /api/mascotas sin registros devuelve HTTP 200 con []', async () => {
      const { propietariosRepo, mascotasRepo } = createInMemoryRepos();
      const app = createApp({ propietariosRepo, mascotasRepo });

      const res = await request(app).get('/api/mascotas');

      assert.equal(res.status, 200);
      assert.deepEqual(res.body, []);
    });

    it('RF-08: GET /api/mascotas devuelve registros ordenados del más reciente al más antiguo con propietario_nombre', async () => {
      const { propietariosRepo, mascotasRepo } = createInMemoryRepos();
      await propietariosRepo.create({
        nombre: 'Ana',
        apellidos: 'López Ruiz',
        dni: '12345678A',
        telefono: '600111222',
        email: 'ana@ejemplo.com'
      });
      const app = createApp({ propietariosRepo, mascotasRepo });

      await request(app).post('/api/mascotas').send({
        nombre: 'Toby',
        especie: 'Perro',
        raza: 'Beagle',
        fecha_nacimiento: '2022-05-10',
        peso_kg: 11.4,
        propietario_id: 1
      });

      await request(app).post('/api/mascotas').send({
        nombre: 'Misu',
        especie: 'Gato',
        raza: 'Común Europeo',
        fecha_nacimiento: '2023-09-18',
        peso_kg: 4.2,
        propietario_id: 1
      });

      const res = await request(app).get('/api/mascotas');

      assert.equal(res.status, 200);
      assert.equal(res.body.length, 2);
      assert.equal(res.body[0].nombre, 'Misu');
      assert.equal(res.body[0].propietario_nombre, 'Ana López Ruiz');
      assert.equal(res.body[1].nombre, 'Toby');
      assert.equal(res.body[1].propietario_nombre, 'Ana López Ruiz');
    });

    it('RF-11: fallo de base de datos en GET y POST devuelve HTTP 500 sin exponer detalles ni stack', async () => {
      const propietariosRepo = {
        async findAll() {
          return [];
        },
        async findById() {
          return { id: 1, nombre: 'Ana', apellidos: 'López' };
        }
      };
      const failingMascotasRepo = {
        async findAllWithOwner() {
          throw new Error('ECONNREFUSED 127.0.0.1:3306 SELECT * FROM mascotas');
        },
        async create() {
          throw new Error('ECONNREFUSED 127.0.0.1:3306 SELECT * FROM mascotas');
        }
      };
      const app = createApp({ propietariosRepo, mascotasRepo: failingMascotasRepo });

      const getRes = await request(app).get('/api/mascotas');
      assert.equal(getRes.status, 500);
      assert.deepEqual(getRes.body, { error: 'Error interno al acceder a la base de datos' });
      assert.ok(!getRes.text.includes('ECONNREFUSED'));
      assert.ok(!getRes.text.includes('SELECT'));
      assert.ok(!getRes.text.includes('stack'));

      const postRes = await request(app).post('/api/mascotas').send({
        nombre: 'Toby',
        especie: 'Perro',
        raza: 'Beagle',
        fecha_nacimiento: '2022-05-10',
        peso_kg: 11.4,
        propietario_id: 1
      });
      assert.equal(postRes.status, 500);
      assert.deepEqual(postRes.body, { error: 'Error interno al acceder a la base de datos' });
      assert.ok(!postRes.text.includes('ECONNREFUSED'));
      assert.ok(!postRes.text.includes('SELECT'));
      assert.ok(!postRes.text.includes('stack'));
    });
  });

  describe('RF-01 / RNF-01: Repositorio MySQL de Mascotas con JOIN y consultas parametrizadas', () => {
    it('create() inserta con 6 parámetros ? y consulta por m.id normalizando peso_kg a número', async () => {
      const calls = [];
      const createdRow = {
        id: 4,
        nombre: 'Toby',
        especie: 'Perro',
        raza: 'Beagle',
        fecha_nacimiento: '2022-05-10',
        peso_kg: '11.40',
        propietario_id: 1,
        created_at: '2026-12-08 13:30:00',
        propietario_nombre: 'Ana López Ruiz'
      };
      const mockPool = {
        async execute(sql, params) {
          calls.push({ sql, params });
          if (calls.length === 1) {
            return [{ insertId: 4 }];
          }
          return [[createdRow]];
        }
      };

      const repo = createMascotasRepository(mockPool);
      const result = await repo.create({
        nombre: 'Toby',
        especie: 'Perro',
        raza: 'Beagle',
        fecha_nacimiento: '2022-05-10',
        peso_kg: 11.4,
        propietario_id: 1
      });

      assert.equal(calls.length, 2);
      assert.match(
        calls[0].sql,
        /INSERT\s+INTO\s+mascotas\s*\(\s*nombre,\s*especie,\s*raza,\s*fecha_nacimiento,\s*peso_kg,\s*propietario_id\s*\)\s*VALUES\s*\(\s*\?,\s*\?,\s*\?,\s*\?,\s*\?,\s*\?\s*\)/i
      );
      assert.deepEqual(calls[0].params, ['Toby', 'Perro', 'Beagle', '2022-05-10', 11.4, 1]);
      assert.ok(!calls[0].sql.includes('Toby'));
      assert.match(calls[1].sql, /INNER\s+JOIN\s+propietarios/i);
      assert.match(calls[1].sql, /WHERE\s+m\.id\s*=\s*\?/i);
      assert.deepEqual(calls[1].params, [4]);
      assert.equal(typeof result.peso_kg, 'number');
      assert.equal(result.peso_kg, 11.4);
      assert.equal(result.propietario_nombre, 'Ana López Ruiz');
    });

    it('findAllWithOwner() consulta con INNER JOIN ordenado por m.created_at DESC, m.id DESC y convierte peso_kg a número', async () => {
      const calls = [];
      const mockPool = {
        async execute(sql, params) {
          calls.push({ sql, params });
          return [
            [
              { id: 2, nombre: 'Misu', peso_kg: '4.20', propietario_nombre: 'Ana López' },
              { id: 1, nombre: 'Toby', peso_kg: '11.40', propietario_nombre: 'Ana López' }
            ]
          ];
        }
      };

      const repo = createMascotasRepository(mockPool);
      const rows = await repo.findAllWithOwner();

      assert.equal(calls.length, 1);
      assert.match(calls[0].sql, /CONCAT\(p\.nombre,\s*' ',\s*p\.apellidos\)\s+AS\s+propietario_nombre/i);
      assert.match(calls[0].sql, /FROM\s+mascotas\s+m\s+INNER\s+JOIN\s+propietarios\s+p\s+ON\s+p\.id\s*=\s*m\.propietario_id/i);
      assert.match(calls[0].sql, /ORDER\s+BY\s+m\.created_at\s+DESC,\s*m\.id\s+DESC/i);
      assert.equal(rows[0].peso_kg, 4.2);
      assert.equal(rows[1].peso_kg, 11.4);
    });
  });
});
