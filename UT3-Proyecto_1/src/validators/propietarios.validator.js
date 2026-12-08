const DNI_NIE_REGEX = /^(\d{8}[A-Z]|[XYZ]\d{7}[A-Z])$/;
const PHONE_CHARS_REGEX = /^[+\d\s()-]{6,25}$/;
const PHONE_MIN_DIGITS_REGEX = /^(?:.*\d){6,}.*$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const REQUIRED_TEXT_FIELDS = [
  { key: 'nombre', label: 'nombre', maxLength: 100 },
  { key: 'apellidos', label: 'apellidos', maxLength: 150 },
  { key: 'dni', label: 'DNI', maxLength: 20 },
  { key: 'telefono', label: 'teléfono', maxLength: 25 },
  { key: 'email', label: 'email', maxLength: 150 }
];

function asPlainObject(input) {
  return input && typeof input === 'object' && !Array.isArray(input) ? input : {};
}

/**
 * Valida y normaliza los datos de entrada para el alta de un propietario.
 * @param {unknown} input
 * @returns {{ valid: boolean, errors: string[], data: object | null }}
 */
function validatePropietario(input) {
  const payload = asPlainObject(input);
  const errors = [];
  const normalized = {};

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

  if (normalized.dni) {
    normalized.dni = normalized.dni.toUpperCase();
    if (!DNI_NIE_REGEX.test(normalized.dni)) {
      errors.push('El campo DNI debe tener un formato válido de DNI o NIE (ej. 12345678A o X1234567L).');
    }
  }

  if (normalized.telefono) {
    if (!PHONE_CHARS_REGEX.test(normalized.telefono) || !PHONE_MIN_DIGITS_REGEX.test(normalized.telefono)) {
      errors.push('El campo teléfono debe contener entre 6 y 25 caracteres y al menos 6 dígitos.');
    }
  }

  if (normalized.email) {
    normalized.email = normalized.email.toLowerCase();
    if (!EMAIL_REGEX.test(normalized.email)) {
      errors.push('El campo email no tiene un formato válido.');
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors, data: null };
  }

  return { valid: true, errors: [], data: normalized };
}

module.exports = {
  validatePropietario
};
