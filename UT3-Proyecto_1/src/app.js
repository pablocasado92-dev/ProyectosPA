const path = require('node:path');
const express = require('express');

// --- Expresiones regulares y helpers de validación ---

const DNI_NIE_REGEX = /^(\d{8}[A-Z]|[XYZ]\d{7}[A-Z])$/;
const PHONE_REGEX = /^[+\d\s()-]{6,25}$/;
const PHONE_MIN_DIGITS_REGEX = /^(?:.*\d){6,}.*$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function getLocalTodayIso(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isValidIsoDate(value) {
  const match = ISO_DATE_REGEX.exec(value);
  if (!match) return false;
  const [, y, m, d] = match.map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  return utc.getUTCFullYear() === y && utc.getUTCMonth() === m - 1 && utc.getUTCDate() === d;
}

function readRequiredText(obj, fields, errors) {
  const result = {};
  for (const { key, label, max } of fields) {
    const value = typeof obj[key] === 'string' ? obj[key].trim() : '';
    if (!value) {
      errors.push(`El campo ${label} es obligatorio.`);
    } else if (value.length > max) {
      errors.push(`El campo ${label} no puede superar ${max} caracteres.`);
    } else {
      result[key] = value;
    }
  }
  return result;
}

function validatePropietario(body) {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const errors = [];
  const data = readRequiredText(
    input,
    [
      { key: 'nombre', label: 'nombre', max: 100 },
      { key: 'apellidos', label: 'apellidos', max: 150 },
      { key: 'dni', label: 'DNI', max: 20 },
      { key: 'telefono', label: 'teléfono', max: 25 },
      { key: 'email', label: 'email', max: 150 }
    ],
    errors
  );

  if (data.dni) {
    data.dni = data.dni.toUpperCase();
    if (!DNI_NIE_REGEX.test(data.dni)) {
      errors.push('El campo DNI debe tener formato válido de DNI o NIE (ej. 12345678A).');
    }
  }

  if (data.telefono && (!PHONE_REGEX.test(data.telefono) || !PHONE_MIN_DIGITS_REGEX.test(data.telefono))) {
    errors.push('El campo teléfono debe tener entre 6 y 25 caracteres y al menos 6 dígitos.');
  }

  if (data.email) {
    data.email = data.email.toLowerCase();
    if (!EMAIL_REGEX.test(data.email)) {
      errors.push('El campo email no tiene un formato válido.');
    }
  }

  return errors.length ? { valid: false, errors, data: null } : { valid: true, errors: [], data };
}

function validateMascota(body) {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const errors = [];
  const data = readRequiredText(
    input,
    [
      { key: 'nombre', label: 'nombre', max: 100 },
      { key: 'especie', label: 'especie', max: 50 },
      { key: 'raza', label: 'raza', max: 100 }
    ],
    errors
  );

  const fecha = typeof input.fecha_nacimiento === 'string' ? input.fecha_nacimiento.trim() : '';
  if (!fecha) {
    errors.push('El campo fecha_nacimiento es obligatorio.');
  } else if (!isValidIsoDate(fecha)) {
    errors.push('El campo fecha_nacimiento debe tener formato YYYY-MM-DD válido.');
  } else if (fecha > getLocalTodayIso()) {
    errors.push('El campo fecha_nacimiento no puede ser posterior a hoy.');
  } else {
    data.fecha_nacimiento = fecha;
  }

  const rawPeso = input.peso_kg;
  const peso =
    typeof rawPeso === 'number'
      ? rawPeso
      : typeof rawPeso === 'string' && rawPeso.trim() !== ''
        ? Number(rawPeso.trim())
        : Number.NaN;
  if (!Number.isFinite(peso) || peso <= 0 || peso > 9999.99) {
    errors.push('El campo peso_kg debe ser un número mayor que 0 y hasta 9999.99.');
  } else {
    data.peso_kg = Number(peso.toFixed(2));
  }

  const rawOwnerId = input.propietario_id;
  const ownerId =
    typeof rawOwnerId === 'number' && Number.isInteger(rawOwnerId)
      ? rawOwnerId
      : typeof rawOwnerId === 'string' && /^\d+$/.test(rawOwnerId.trim())
        ? Number(rawOwnerId.trim())
        : 0;
  if (ownerId < 1) {
    errors.push('El campo propietario_id debe ser un entero positivo válido.');
  } else {
    data.propietario_id = ownerId;
  }

  return errors.length ? { valid: false, errors, data: null } : { valid: true, errors: [], data };
}

// --- Consultas SQL reutilizadas ---

const SELECT_MASCOTAS_WITH_OWNER = `
  SELECT m.id, m.nombre, m.especie, m.raza, m.fecha_nacimiento, m.peso_kg, m.propietario_id, m.created_at,
         CONCAT(p.nombre, ' ', p.apellidos) AS propietario_nombre
  FROM mascotas m
  INNER JOIN propietarios p ON p.id = m.propietario_id
`;

function mapMascota(row) {
  return { ...row, peso_kg: Number(row.peso_kg) };
}

// --- Middleware global de errores ---

function errorHandler(err, _req, res, _next) {
  if (err && (err.type === 'entity.parse.failed' || (err.status === 400 && err instanceof SyntaxError))) {
    return res.status(400).json({ error: 'JSON mal formado en la petición' });
  }
  return res.status(500).json({ error: 'Error interno al acceder a la base de datos' });
}

// --- Factoría principal de la aplicación Express ---

function createApp(pool) {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json()); // Permite leer cuerpos JSON en peticiones POST

  // Archivos estáticos: documentación (/docs) e interfaz web (/)
  app.use('/docs', express.static(path.join(__dirname, '..', 'docs')));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  // =========================================================================
  // PETICIONES HTTP DE PROPIETARIOS (/api/propietarios)
  // =========================================================================

  // GET /api/propietarios -> Consultar el listado de propietarios (HTTP 200)
  app.get('/api/propietarios', async (_req, res, next) => {
    try {
      const [rows] = await pool.execute(
        'SELECT id, nombre, apellidos, dni, telefono, email, created_at FROM propietarios ORDER BY created_at DESC, id DESC'
      );
      return res.status(200).json(rows);
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/propietarios -> Dar de alta un nuevo propietario (HTTP 201 / 400 / 409)
  app.post('/api/propietarios', async (req, res, next) => {
    const { valid, errors, data } = validatePropietario(req.body);
    if (!valid) {
      return res.status(400).json({ error: 'Datos de propietario inválidos', details: errors });
    }

    try {
      const [result] = await pool.execute(
        'INSERT INTO propietarios (nombre, apellidos, dni, telefono, email) VALUES (?, ?, ?, ?, ?)',
        [data.nombre, data.apellidos, data.dni, data.telefono, data.email]
      );
      const [rows] = await pool.execute(
        'SELECT id, nombre, apellidos, dni, telefono, email, created_at FROM propietarios WHERE id = ?',
        [result.insertId]
      );
      return res.status(201).json(rows[0]);
    } catch (err) {
      if (err && (err.code === 'ER_DUP_ENTRY' || err.errno === 1062)) {
        return res.status(409).json({ error: 'Ya existe un propietario registrado con ese DNI' });
      }
      return next(err);
    }
  });

  // =========================================================================
  // PETICIONES HTTP DE MASCOTAS (/api/mascotas)
  // =========================================================================

  // GET /api/mascotas -> Consultar mascotas junto al nombre de su propietario (HTTP 200)
  app.get('/api/mascotas', async (_req, res, next) => {
    try {
      const [rows] = await pool.execute(
        `${SELECT_MASCOTAS_WITH_OWNER} ORDER BY m.created_at DESC, m.id DESC`
      );
      return res.status(200).json(rows.map(mapMascota));
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/mascotas -> Dar de alta una mascota asociada a un propietario (HTTP 201 / 400 / 404)
  app.post('/api/mascotas', async (req, res, next) => {
    const { valid, errors, data } = validateMascota(req.body);
    if (!valid) {
      return res.status(400).json({ error: 'Datos de mascota inválidos', details: errors });
    }

    try {
      const [owners] = await pool.execute('SELECT id FROM propietarios WHERE id = ?', [data.propietario_id]);
      if (owners.length === 0) {
        return res.status(404).json({ error: 'El propietario indicado no existe' });
      }

      const [result] = await pool.execute(
        'INSERT INTO mascotas (nombre, especie, raza, fecha_nacimiento, peso_kg, propietario_id) VALUES (?, ?, ?, ?, ?, ?)',
        [data.nombre, data.especie, data.raza, data.fecha_nacimiento, data.peso_kg, data.propietario_id]
      );
      const [rows] = await pool.execute(`${SELECT_MASCOTAS_WITH_OWNER} WHERE m.id = ?`, [result.insertId]);
      return res.status(201).json(mapMascota(rows[0]));
    } catch (err) {
      if (err && (err.code === 'ER_NO_REFERENCED_ROW_2' || err.errno === 1452)) {
        return res.status(404).json({ error: 'El propietario indicado no existe' });
      }
      return next(err);
    }
  });

  // Fallback 404 para cualquier ruta desconocida bajo /api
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
