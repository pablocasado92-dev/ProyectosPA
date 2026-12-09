/**
 * Formatea respuestas de error de la API REST para mostrarlas al usuario en un aviso legible.
 * @param {unknown} body
 * @param {string} [fallbackMessage]
 * @returns {string}
 */
function formatApiError(body, fallbackMessage = 'Ha ocurrido un error inesperado.') {
  if (!body || typeof body !== 'object') {
    return fallbackMessage;
  }

  const baseMessage = typeof body.error === 'string' && body.error.trim()
    ? body.error.trim()
    : fallbackMessage;

  if (Array.isArray(body.details) && body.details.length > 0) {
    const cleanDetails = body.details
      .filter((item) => typeof item === 'string' && item.trim())
      .map((item) => item.trim());
    if (cleanDetails.length > 0) {
      return `${baseMessage}: ${cleanDetails.join(' · ')}`;
    }
  }

  return baseMessage;
}

/**
 * Determina el estado del selector de propietarios según existan o no registros (Edge Case 3).
 * @param {unknown} propietarios
 * @returns {{ disabled: boolean, placeholder: string }}
 */
function getOwnerSelectState(propietarios) {
  if (!Array.isArray(propietarios) || propietarios.length === 0) {
    return {
      disabled: true,
      placeholder: 'Primero debes registrar un propietario'
    };
  }

  return {
    disabled: false,
    placeholder: 'Selecciona un propietario...'
  };
}

/**
 * Devuelve la fecha local actual en formato YYYY-MM-DD.
 * @param {Date} [date]
 * @returns {string}
 */
function getTodayIso(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function showFeedback(element, type, message) {
  element.textContent = message;
  element.className = `feedback ${type}`;
  element.hidden = false;
}

function clearFeedback(element) {
  element.textContent = '';
  element.className = 'feedback';
  element.hidden = true;
}

function createEmptyRow(colspan, message) {
  const tr = document.createElement('tr');
  const td = document.createElement('td');
  td.colSpan = colspan;
  td.className = 'empty-cell';
  td.textContent = message;
  tr.appendChild(td);
  return tr;
}

function createCell(text) {
  const td = document.createElement('td');
  td.textContent = text;
  return td;
}

function renderPropietariosTable(tbody, countEl, propietarios) {
  countEl.textContent = String(propietarios.length);

  if (propietarios.length === 0) {
    tbody.replaceChildren(createEmptyRow(4, 'No hay propietarios registrados todavía.'));
    return;
  }

  const rows = propietarios.map((owner) => {
    const tr = document.createElement('tr');
    tr.appendChild(createCell(`${owner.nombre} ${owner.apellidos}`));
    tr.appendChild(createCell(owner.dni));
    tr.appendChild(createCell(owner.telefono));
    tr.appendChild(createCell(owner.email));
    return tr;
  });

  tbody.replaceChildren(...rows);
}

function renderOwnerSelect(selectEl, submitBtn, hintEl, propietarios) {
  const previousValue = selectEl.value;
  const state = getOwnerSelectState(propietarios);

  const placeholderOption = document.createElement('option');
  placeholderOption.value = '';
  placeholderOption.textContent = state.placeholder;

  const options = [placeholderOption];
  for (const owner of propietarios) {
    const option = document.createElement('option');
    option.value = String(owner.id);
    option.textContent = `${owner.nombre} ${owner.apellidos} (${owner.dni})`;
    options.push(option);
  }

  selectEl.replaceChildren(...options);
  selectEl.disabled = state.disabled;
  submitBtn.disabled = state.disabled;
  hintEl.hidden = !state.disabled;

  if (!state.disabled && previousValue && propietarios.some((o) => String(o.id) === previousValue)) {
    selectEl.value = previousValue;
  }
}

function renderMascotasTable(tbody, countEl, mascotas) {
  countEl.textContent = String(mascotas.length);

  if (mascotas.length === 0) {
    tbody.replaceChildren(createEmptyRow(6, 'No hay mascotas registradas todavía.'));
    return;
  }

  const rows = mascotas.map((pet) => {
    const tr = document.createElement('tr');
    tr.appendChild(createCell(pet.nombre));
    tr.appendChild(createCell(pet.especie));
    tr.appendChild(createCell(pet.raza));
    tr.appendChild(createCell(pet.fecha_nacimiento));
    tr.appendChild(createCell(Number(pet.peso_kg).toFixed(2)));
    tr.appendChild(createCell(pet.propietario_nombre || ''));
    return tr;
  });

  tbody.replaceChildren(...rows);
}

async function fetchJson(url, options) {
  const response = await fetch(url, options);
  let body = null;
  try {
    body = await response.json();
  } catch (_err) {
    body = null;
  }
  return { ok: response.ok, status: response.status, body };
}

function initApp() {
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
  const birthDateInput = document.getElementById('mascota-fecha-nacimiento');

  if (birthDateInput) {
    birthDateInput.max = getTodayIso();
  }

  async function loadPropietarios() {
    try {
      const { ok, body } = await fetchJson('/api/propietarios');
      if (!ok || !Array.isArray(body)) {
        showFeedback(
          ownerFeedback,
          'error',
          formatApiError(body, 'No se pudo cargar la lista de propietarios.')
        );
        renderOwnerSelect(ownerSelect, petBtn, ownerHint, []);
        return;
      }

      renderPropietariosTable(ownersTbody, ownersCount, body);
      renderOwnerSelect(ownerSelect, petBtn, ownerHint, body);
    } catch (_err) {
      showFeedback(ownerFeedback, 'error', 'No se pudo conectar con el servidor para cargar propietarios.');
      renderOwnerSelect(ownerSelect, petBtn, ownerHint, []);
    }
  }

  async function loadMascotas() {
    try {
      const { ok, body } = await fetchJson('/api/mascotas');
      if (!ok || !Array.isArray(body)) {
        showFeedback(
          petFeedback,
          'error',
          formatApiError(body, 'No se pudo cargar la lista de mascotas.')
        );
        return;
      }

      renderMascotasTable(petsTbody, petsCount, body);
    } catch (_err) {
      showFeedback(petFeedback, 'error', 'No se pudo conectar con el servidor para cargar mascotas.');
    }
  }

  async function handleEntitySubmit({ form, button, feedbackEl, endpoint, buildPayload, successMessage, onSuccess }) {
    clearFeedback(feedbackEl);
    const wasDisabled = button.disabled;
    button.disabled = true;

    try {
      const formData = new FormData(form);
      const payload = buildPayload(formData);
      const { ok, body } = await fetchJson(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!ok) {
        showFeedback(
          feedbackEl,
          'error',
          formatApiError(body, 'No se pudo completar el registro. Revisa los datos.')
        );
        return;
      }

      form.reset();
      showFeedback(feedbackEl, 'success', successMessage(body));
      await onSuccess();
    } catch (_err) {
      showFeedback(feedbackEl, 'error', 'Error de conexión con el servidor. Inténtalo de nuevo.');
    } finally {
      button.disabled = wasDisabled;
    }
  }

  ownerForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    await handleEntitySubmit({
      form: ownerForm,
      button: ownerBtn,
      feedbackEl: ownerFeedback,
      endpoint: '/api/propietarios',
      buildPayload: (fd) => ({
        nombre: fd.get('nombre') || '',
        apellidos: fd.get('apellidos') || '',
        dni: fd.get('dni') || '',
        telefono: fd.get('telefono') || '',
        email: fd.get('email') || ''
      }),
      successMessage: (created) => `Propietario ${created.nombre} ${created.apellidos} registrado correctamente.`,
      onSuccess: loadPropietarios
    });
  });

  petForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    await handleEntitySubmit({
      form: petForm,
      button: petBtn,
      feedbackEl: petFeedback,
      endpoint: '/api/mascotas',
      buildPayload: (fd) => ({
        nombre: fd.get('nombre') || '',
        especie: fd.get('especie') || '',
        raza: fd.get('raza') || '',
        fecha_nacimiento: fd.get('fecha_nacimiento') || '',
        peso_kg: fd.get('peso_kg') || '',
        propietario_id: fd.get('propietario_id') || ''
      }),
      successMessage: (created) => `Mascota ${created.nombre} registrada correctamente.`,
      onSuccess: loadMascotas
    });
  });

  loadPropietarios();
  loadMascotas();
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', initApp);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    formatApiError,
    getOwnerSelectState,
    getTodayIso
  };
}
