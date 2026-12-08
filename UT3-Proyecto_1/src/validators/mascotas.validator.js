const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const POSITIVE_INT_STRING_REGEX = /^\d+$/;

const REQUIRED_TEXT_FIELDS = [
  { key: 'nombre', label: 'nombre', maxLength: 100 },
  { key: 'especie', label: 'especie', maxLength: 50 },
  { key: 'raza', label: 'raza', maxLength: 100 }
];

function asPlainObject(input) {
  return input && typeof input === 'object' && !Array.isArray(input) ? input : {};
}

/**
 * Devuelve la fecha local en formato YYYY-MM-DD.
 * @param {Date} [date]
 * @returns {string}
 */
function getLocalTodayIso(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isValidIsoCalendarDate(value) {
  const match = ISO_DATE_REGEX.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcDate = new Date(Date.UTC(year, month - 1, day));

  return (
    utcDate.getUTCFullYear() === year &&
    utcDate.getUTCMonth() === month - 1 &&
    utcDate.getUTCDate() === day
  );
}

function parsePositiveWeight(raw) {
  if (typeof raw === 'boolean' || raw === null || raw === undefined) return null;

  let numericValue;
  if (typeof raw === 'number') {
    numericValue = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    numericValue = Number(trimmed);
  } else {
    return null;
  }

  if (!Number.isFinite(numericValue) || numericValue <= 0 || numericValue > 9999.99) {
    return null;
  }

  return Number(numericValue.toFixed(2));
}

function parsePositiveInt(raw) {
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && raw >= 1 ? raw : null;
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!POSITIVE_INT_STRING_REGEX.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : null;
  }

  return null;
}

/**
 * Valida y normaliza los datos de entrada para el alta de una mascota.
 * @param {unknown} input
 * @param {{ today?: string }} [options]
 * @returns {{ valid: boolean, errors: string[], data: object | null }}
 */
function validateMascota(input, options = {}) {
  const payload = asPlainObject(input);
  const errors = [];
  const normalized = {};
  const today = options.today || getLocalTodayIso(new Date());

  for (const field of REQUIRED_TEXT_FIELDS) {
    const raw = payload[field.key];
    const trimmed = typeof raw === 'string' ? raw.trim() : '';

    if (!trimmed) {
      errors.push(`El campo ${field.label} es obligatorio.`);
      continue;
    }

    if (trimmed.length > field.maxLength) {
      errors.push(`El campo ${field.label} no puede superar ${field.maxLength} caracteres.`);
      continue;
    }

    normalized[field.key] = trimmed;
  }

  const rawDate = typeof payload.fecha_nacimiento === 'string' ? payload.fecha_nacimiento.trim() : '';
  if (!rawDate) {
    errors.push('El campo fecha_nacimiento es obligatorio.');
  } else if (!isValidIsoCalendarDate(rawDate)) {
    errors.push('El campo fecha_nacimiento debe tener formato YYYY-MM-DD y ser una fecha válida.');
  } else if (rawDate > today) {
    errors.push('El campo fecha_nacimiento no puede ser posterior a la fecha actual.');
  } else {
    normalized.fecha_nacimiento = rawDate;
  }

  const parsedWeight = parsePositiveWeight(payload.peso_kg);
  if (parsedWeight === null) {
    errors.push('El campo peso_kg debe ser un número mayor que 0 y hasta 9999.99.');
  } else {
    normalized.peso_kg = parsedWeight;
  }

  const parsedOwnerId = parsePositiveInt(payload.propietario_id);
  if (parsedOwnerId === null) {
    errors.push('El campo propietario_id debe ser un entero positivo válido.');
  } else {
    normalized.propietario_id = parsedOwnerId;
  }

  if (errors.length > 0) {
    return { valid: false, errors, data: null };
  }

  return { valid: true, errors: [], data: normalized };
}

module.exports = {
  validateMascota,
  getLocalTodayIso
};
