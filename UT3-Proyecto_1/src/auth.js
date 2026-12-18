const crypto = require('node:crypto');

const SESSION_COOKIE_NAME = 'vetcare_session';
const DEFAULT_SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 horas
const SCRYPT_KEY_LENGTH = 64;

function hashPassword(password) {
  if (typeof password !== 'string' || password.length === 0) {
    throw new Error('La contraseña debe ser una cadena no vacía');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEY_LENGTH).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || password.length === 0 || typeof storedHash !== 'string') {
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex || !/^[0-9a-f]+$/i.test(expectedHex) || expectedHex.length % 2 !== 0) {
    return false;
  }

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (expectedBuf.length !== SCRYPT_KEY_LENGTH) {
    return false;
  }

  const derivedBuf = crypto.scryptSync(password, salt, SCRYPT_KEY_LENGTH);
  return crypto.timingSafeEqual(derivedBuf, expectedBuf);
}

function createSessionStore(ttlMs = DEFAULT_SESSION_TTL_MS, nowFn = () => Date.now()) {
  const sessions = new Map();

  function purgeExpired(now) {
    for (const [token, entry] of sessions.entries()) {
      if (now >= entry.expiresAt) {
        sessions.delete(token);
      }
    }
  }

  function create(user) {
    const now = nowFn();
    if (sessions.size >= 100) {
      purgeExpired(now);
    }
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, {
      user: {
        id: user.id,
        email: user.email,
        rol: user.rol,
        propietario_id: user.propietario_id ?? null
      },
      expiresAt: now + ttlMs
    });
    return token;
  }

  function get(token) {
    if (typeof token !== 'string' || token.length === 0) {
      return null;
    }
    const entry = sessions.get(token);
    if (!entry) {
      return null;
    }
    if (nowFn() >= entry.expiresAt) {
      sessions.delete(token);
      return null;
    }
    return { ...entry.user };
  }

  function destroy(token) {
    if (typeof token === 'string' && token.length > 0) {
      sessions.delete(token);
    }
  }

  return { create, get, destroy, ttlMs };
}

function parseCookies(cookieHeader) {
  const cookies = Object.create(null);
  if (typeof cookieHeader !== 'string' || cookieHeader.trim() === '') {
    return cookies;
  }
  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const rawValue = part.slice(eqIndex + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(rawValue);
    } catch (_err) {
      cookies[key] = rawValue;
    }
  }
  return cookies;
}

function buildSessionCookie(token, maxAgeSeconds = Math.floor(DEFAULT_SESSION_TTL_MS / 1000)) {
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSeconds}`;
}

function buildClearSessionCookie() {
  return `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
}

module.exports = {
  SESSION_COOKIE_NAME,
  DEFAULT_SESSION_TTL_MS,
  hashPassword,
  verifyPassword,
  createSessionStore,
  parseCookies,
  buildSessionCookie,
  buildClearSessionCookie
};
