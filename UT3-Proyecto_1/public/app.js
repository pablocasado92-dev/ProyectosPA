// Interfaz de Recepción de VetCare: peticiones HTTP con fetch y control de sesión.

function formatError(body, fallback) {
  if (!body || typeof body !== 'object') return fallback;
  const base = typeof body.error === 'string' && body.error.trim() ? body.error.trim() : fallback;
  return Array.isArray(body.details) && body.details.length > 0 ? `${base}: ${body.details.join(' · ')}` : base;
}

function showFeedback(el, type, message) {
  el.textContent = message;
  el.className = `feedback ${type}`;
  el.hidden = false;
}

function createRow(values) {
  const tr = document.createElement('tr');
  for (const value of values) {
    const td = document.createElement('td');
    td.textContent = value;
    tr.appendChild(td);
  }
  return tr;
}

function renderTable(tbody, countEl, items, colspan, emptyText, mapValues) {
  countEl.textContent = String(items.length);
  if (items.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = colspan;
    td.className = 'empty-cell';
    td.textContent = emptyText;
    tr.appendChild(td);
    tbody.replaceChildren(tr);
    return;
  }
  tbody.replaceChildren(...items.map((item) => createRow(mapValues(item))));
}

async function fetchJson(url, options) {
  const res = await fetch(url, options);
  const body = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, body };
}

document.addEventListener('DOMContentLoaded', async () => {
  const userEmailEl = document.getElementById('usuario-email');
  const logoutBtn = document.getElementById('btn-logout');

  try {
    const auth = await fetchJson('/api/auth/me');
    if (!auth.ok || !auth.body) {
      window.location.replace('/');
      return;
    }
    if (auth.body.rol === 'cliente') {
      window.location.replace('/cliente.html');
      return;
    }
    if (auth.body.rol !== 'recepcion') {
      window.location.replace('/');
      return;
    }
    if (userEmailEl) userEmailEl.textContent = auth.body.email;
  } catch (_err) {
    window.location.replace('/');
    return;
  }

  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      logoutBtn.disabled = true;
      try {
        await fetch('/api/auth/logout', { method: 'POST' });
      } finally {
        window.location.replace('/');
      }
    });
  }

  const ownerForm = document.getElementById('form-propietario');
  const ownerBtn = document.getElementById('btn-guardar-propietario');
  const ownerFeedback = document.getElementById('propietario-feedback');
  const ownersTbody = document.getElementById('propietarios-tbody');
  const ownersCount = document.getElementById('propietarios-count');

  const petForm = document.getElementById('form-mascota');
  const petBtn = document.getElementById('btn-guardar-mascota');
  const petFeedback = document.getElementById('mascota-feedback');
  const petsTbody = document.getElementById('mascotas-tbody');
  const petsCount = document.getElementById('mascotas-count');
  const ownerSelect = document.getElementById('mascota-propietario-id');
  const ownerHint = document.getElementById('mascota-owner-hint');
  const birthInput = document.getElementById('mascota-fecha-nacimiento');

  if (birthInput) {
    const now = new Date();
    birthInput.max = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }

  function updateOwnerSelect(propietarios) {
    const prev = ownerSelect.value;
    const isEmpty = propietarios.length === 0;
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = isEmpty ? 'Primero debes registrar un propietario' : 'Selecciona un propietario...';

    const options = [placeholder, ...propietarios.map((p) => {
      const opt = document.createElement('option');
      opt.value = String(p.id);
      opt.textContent = `${p.nombre} ${p.apellidos} (${p.dni})`;
      return opt;
    })];

    ownerSelect.replaceChildren(...options);
    ownerSelect.disabled = isEmpty;
    petBtn.disabled = isEmpty;
    ownerHint.hidden = !isEmpty;
    if (!isEmpty && propietarios.some((p) => String(p.id) === prev)) ownerSelect.value = prev;
  }

  async function loadPropietarios() {
    try {
      const { ok, status, body } = await fetchJson('/api/propietarios');
      if (status === 401 || status === 403) return window.location.replace('/');
      if (!ok || !Array.isArray(body)) {
        showFeedback(ownerFeedback, 'error', formatError(body, 'No se pudo cargar el listado de propietarios.'));
        updateOwnerSelect([]);
        return;
      }
      renderTable(ownersTbody, ownersCount, body, 4, 'No hay propietarios registrados todavía.', (p) => [
        `${p.nombre} ${p.apellidos}`, p.dni, p.telefono, p.email
      ]);
      updateOwnerSelect(body);
    } catch (_err) {
      showFeedback(ownerFeedback, 'error', 'No se pudo conectar con el servidor para cargar propietarios.');
      updateOwnerSelect([]);
    }
  }

  async function loadMascotas() {
    try {
      const { ok, status, body } = await fetchJson('/api/mascotas');
      if (status === 401 || status === 403) return window.location.replace('/');
      if (!ok || !Array.isArray(body)) {
        showFeedback(petFeedback, 'error', formatError(body, 'No se pudo cargar el listado de mascotas.'));
        return;
      }
      renderTable(petsTbody, petsCount, body, 6, 'No hay mascotas registradas todavía.', (m) => [
        m.nombre, m.especie, m.raza, m.fecha_nacimiento, Number(m.peso_kg).toFixed(2), m.propietario_nombre || ''
      ]);
    } catch (_err) {
      showFeedback(petFeedback, 'error', 'No se pudo conectar con el servidor para cargar mascotas.');
    }
  }

  ownerForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    ownerFeedback.hidden = true;
    ownerBtn.disabled = true;
    try {
      const payload = Object.fromEntries(new FormData(ownerForm).entries());
      if (!payload.password) delete payload.password;
      const { ok, status, body } = await fetchJson('/api/propietarios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (status === 401 || status === 403) return window.location.replace('/');
      if (!ok) return showFeedback(ownerFeedback, 'error', formatError(body, 'No se pudo registrar el propietario.'));
      ownerForm.reset();
      showFeedback(ownerFeedback, 'success', `Propietario ${body.nombre} ${body.apellidos} registrado correctamente.`);
      await loadPropietarios();
    } catch (_err) {
      showFeedback(ownerFeedback, 'error', 'Error de conexión con el servidor. Inténtalo de nuevo.');
    } finally {
      ownerBtn.disabled = false;
    }
  });

  petForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    petFeedback.hidden = true;
    petBtn.disabled = true;
    try {
      const { ok, status, body } = await fetchJson('/api/mascotas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(new FormData(petForm).entries()))
      });
      if (status === 401 || status === 403) return window.location.replace('/');
      if (!ok) return showFeedback(petFeedback, 'error', formatError(body, 'No se pudo registrar la mascota.'));
      petForm.reset();
      showFeedback(petFeedback, 'success', `Mascota ${body.nombre} registrada correctamente.`);
      await loadMascotas();
    } catch (_err) {
      showFeedback(petFeedback, 'error', 'Error de conexión con el servidor. Inténtalo de nuevo.');
    } finally {
      petBtn.disabled = ownerSelect.disabled;
    }
  });

  loadPropietarios();
  loadMascotas();
});
