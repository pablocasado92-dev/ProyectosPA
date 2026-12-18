const path = require('node:path');
const express = require('express');
const {
  SESSION_COOKIE_NAME,
  DEFAULT_SESSION_TTL_MS,
  hashPassword,
  verifyPassword,
  createSessionStore,
  parseCookies,
  buildSessionCookie,
  buildClearSessionCookie
} = require('./auth');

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

function validateLogin(body) {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const errors = [];

  const rawEmail = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  if (!rawEmail) {
    errors.push('El campo email es obligatorio.');
  } else if (rawEmail.length > 150 || !EMAIL_REGEX.test(rawEmail)) {
    errors.push('El campo email no tiene un formato válido.');
  }

  const password = typeof input.password === 'string' ? input.password : '';
  if (!password) {
    errors.push('El campo contraseña es obligatorio.');
  } else if (password.length > 100) {
    errors.push('El campo contraseña no puede superar 100 caracteres.');
  }

  return errors.length
    ? { valid: false, errors, data: null }
    : { valid: true, errors: [], data: { email: rawEmail, password } };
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

  if (input.password !== undefined && input.password !== null && input.password !== '') {
    if (typeof input.password !== 'string' || input.password.length < 6 || input.password.length > 100) {
      errors.push('La contraseña opcional debe tener entre 6 y 100 caracteres.');
    } else {
      data.password = input.password;
    }
  } else {
    data.password = null;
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

function createApp(pool, { sessionStore = createSessionStore() } = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json()); // Permite leer cuerpos JSON en peticiones POST

  // Carga la sesión actual (si existe cookie válida)
  app.use((req, _res, next) => {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[SESSION_COOKIE_NAME];
    req.sessionToken = token || null;
    req.user = token ? sessionStore.get(token) : null;
    next();
  });

  // Archivos estáticos: documentación (/docs) e interfaz web (/)
  app.use('/docs', express.static(path.join(__dirname, '..', 'docs')));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  // =========================================================================
  // PETICIONES HTTP DE AUTENTICACIÓN (/api/auth/*)
  // =========================================================================

  // POST /api/auth/login -> Iniciar sesión y emitir cookie HttpOnly
  app.post('/api/auth/login', async (req, res, next) => {
    const { valid, errors, data } = validateLogin(req.body);
    if (!valid) {
      return res.status(400).json({ error: 'Datos de acceso inválidos', details: errors });
    }

    try {
      const [rows] = await pool.execute(
        'SELECT id, email, password_hash, rol, propietario_id FROM usuarios WHERE email = ?',
        [data.email]
      );
      const userRow = rows[0];
      if (!userRow || !verifyPassword(data.password, userRow.password_hash)) {
        return res.status(401).json({ error: 'Credenciales inválidas' });
      }

      const sessionUser = {
        id: userRow.id,
        email: userRow.email,
        rol: userRow.rol,
        propietario_id: userRow.propietario_id ?? null
      };
      if (req.sessionToken) {
        sessionStore.destroy(req.sessionToken);
      }
      const token = sessionStore.create(sessionUser);
      const maxAgeSec = Math.floor((sessionStore.ttlMs ?? DEFAULT_SESSION_TTL_MS) / 1000);
      res.setHeader('Set-Cookie', buildSessionCookie(token, maxAgeSec));
      return res.status(200).json(sessionUser);
    } catch (err) {
      return next(err);
    }
  });

  // GET /api/auth/me -> Consultar la sesión activa
  app.get('/api/auth/me', (req, res) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Sesión no iniciada' });
    }
    return res.status(200).json(req.user);
  });

  // POST /api/auth/logout -> Cerrar sesión e invalidar cookie
  app.post('/api/auth/logout', (req, res) => {
    if (req.sessionToken) {
      sessionStore.destroy(req.sessionToken);
    }
    res.setHeader('Set-Cookie', buildClearSessionCookie());
    return res.status(200).json({ ok: true });
  });

  function requireRole(rol) {
    return (req, res, next) => {
      if (!req.user) {
        return res.status(401).json({ error: 'Sesión no iniciada' });
      }
      if (req.user.rol !== rol) {
        return res.status(403).json({ error: 'Acceso denegado para este rol' });
      }
      return next();
    };
  }

  // =========================================================================
  // PETICIONES HTTP DE PROPIETARIOS (/api/propietarios) — Solo recepción
  // =========================================================================

  // GET /api/propietarios -> Consultar el listado de propietarios (HTTP 200)
  app.get('/api/propietarios', requireRole('recepcion'), async (_req, res, next) => {
    try {
      const [rows] = await pool.execute(
        'SELECT id, nombre, apellidos, dni, telefono, email, created_at FROM propietarios ORDER BY created_at DESC, id DESC'
      );
      return res.status(200).json(rows);
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/propietarios -> Dar de alta un nuevo propietario y opcionalmente su cuenta cliente (HTTP 201 / 400 / 409)
  app.post('/api/propietarios', requireRole('recepcion'), async (req, res, next) => {
    const { valid, errors, data } = validatePropietario(req.body);
    if (!valid) {
      return res.status(400).json({ error: 'Datos de propietario inválidos', details: errors });
    }

    let conn = null;
    let insertedOwnerId = null;
    try {
      const useTx = Boolean(data.password) && typeof pool.getConnection === 'function';
      const executor = useTx ? (conn = await pool.getConnection()) : pool;
      if (useTx) {
        await conn.beginTransaction();
      }

      if (data.password) {
        const [existingUsers] = await executor.execute('SELECT id FROM usuarios WHERE email = ?', [data.email]);
        if (existingUsers.length > 0) {
          if (useTx) await conn.rollback();
          return res.status(409).json({ error: 'Ya existe una cuenta de usuario registrada con ese email' });
        }
      }

      const [result] = await executor.execute(
        'INSERT INTO propietarios (nombre, apellidos, dni, telefono, email) VALUES (?, ?, ?, ?, ?)',
        [data.nombre, data.apellidos, data.dni, data.telefono, data.email]
      );
      insertedOwnerId = result.insertId;

      if (data.password) {
        const passwordHash = hashPassword(data.password);
        await executor.execute(
          'INSERT INTO usuarios (email, password_hash, rol, propietario_id) VALUES (?, ?, ?, ?)',
          [data.email, passwordHash, 'cliente', insertedOwnerId]
        );
      }

      const [rows] = await executor.execute(
        'SELECT id, nombre, apellidos, dni, telefono, email, created_at FROM propietarios WHERE id = ?',
        [insertedOwnerId]
      );

      if (useTx) {
        await conn.commit();
      }
      return res.status(201).json(rows[0]);
    } catch (err) {
      if (conn) {
        try {
          await conn.rollback();
        } catch (_rollbackErr) {
          // El error original tiene prioridad
        }
      } else if (insertedOwnerId && data.password) {
        try {
          await pool.execute('DELETE FROM propietarios WHERE id = ?', [insertedOwnerId]);
        } catch (_cleanupErr) {
          // El error original tiene prioridad
        }
      }

      if (err && (err.code === 'ER_DUP_ENTRY' || err.errno === 1062)) {
        const message = insertedOwnerId
          ? 'Ya existe una cuenta de usuario registrada con ese email'
          : 'Ya existe un propietario registrado con ese DNI';
        return res.status(409).json({ error: message });
      }
      return next(err);
    } finally {
      if (conn) {
        conn.release();
      }
    }
  });

  // =========================================================================
  // PETICIONES HTTP DE MASCOTAS (/api/mascotas) — Solo recepción
  // =========================================================================

  // GET /api/mascotas -> Consultar mascotas junto al nombre de su propietario (HTTP 200)
  app.get('/api/mascotas', requireRole('recepcion'), async (_req, res, next) => {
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
  app.post('/api/mascotas', requireRole('recepcion'), async (req, res, next) => {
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

  // =========================================================================
  // PORTAL DE CLIENTE (/api/cliente/perfil) — Solo cliente (solo lectura)
  // =========================================================================

  app.get('/api/cliente/perfil', requireRole('cliente'), async (req, res, next) => {
    const ownerId = req.user.propietario_id;
    if (!ownerId) {
      return res.status(404).json({ error: 'No se encontró el perfil de propietario asociado' });
    }

    try {
      const [owners] = await pool.execute(
        'SELECT id, nombre, apellidos, dni, telefono, email, created_at FROM propietarios WHERE id = ?',
        [ownerId]
      );
      if (owners.length === 0) {
        return res.status(404).json({ error: 'No se encontró el perfil de propietario asociado' });
      }

      const [pets] = await pool.execute(
        'SELECT id, nombre, especie, raza, fecha_nacimiento, peso_kg, propietario_id, created_at FROM mascotas WHERE propietario_id = ? ORDER BY created_at DESC, id DESC',
        [ownerId]
      );

      return res.status(200).json({
        propietario: owners[0],
        mascotas: pets.map(mapMascota)
      });
    } catch (err) {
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
