// Portal de Cliente de VetCare (solo lectura): carga los datos y mascotas del cliente autenticado.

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

function renderMascotas(tbody, countEl, mascotas) {
  countEl.textContent = String(mascotas.length);
  if (mascotas.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 5;
    td.className = 'empty-cell';
    td.textContent = 'No tienes mascotas registradas todavía.';
    tr.appendChild(td);
    tbody.replaceChildren(tr);
    return;
  }

  tbody.replaceChildren(
    ...mascotas.map((m) =>
      createRow([m.nombre, m.especie, m.raza, m.fecha_nacimiento, Number(m.peso_kg).toFixed(2)])
    )
  );
}

document.addEventListener('DOMContentLoaded', async () => {
  const userEmailEl = document.getElementById('usuario-email');
  const logoutBtn = document.getElementById('btn-logout');
  const feedbackEl = document.getElementById('cliente-feedback');
  const nombreEl = document.getElementById('cliente-nombre');
  const dniEl = document.getElementById('cliente-dni');
  const telefonoEl = document.getElementById('cliente-telefono');
  const emailEl = document.getElementById('cliente-email');
  const petsTbody = document.getElementById('cliente-mascotas-tbody');
  const petsCount = document.getElementById('cliente-mascotas-count');

  try {
    const meRes = await fetch('/api/auth/me');
    if (!meRes.ok) {
      window.location.replace('/');
      return;
    }
    const user = await meRes.json().catch(() => null);
    if (!user) {
      window.location.replace('/');
      return;
    }
    if (user.rol === 'recepcion') {
      window.location.replace('/recepcion.html');
      return;
    }
    if (user.rol !== 'cliente') {
      window.location.replace('/');
      return;
    }
    if (userEmailEl) userEmailEl.textContent = user.email;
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

  try {
    const res = await fetch('/api/cliente/perfil');
    if (res.status === 401 || res.status === 403) {
      window.location.replace('/');
      return;
    }
    const body = await res.json().catch(() => null);
    if (!res.ok || !body || !body.propietario) {
      const msg = body && typeof body.error === 'string' ? body.error : 'No se pudo cargar tu información.';
      showFeedback(feedbackEl, 'error', msg);
      return;
    }

    const p = body.propietario;
    nombreEl.textContent = `${p.nombre} ${p.apellidos}`;
    dniEl.textContent = p.dni;
    telefonoEl.textContent = p.telefono;
    emailEl.textContent = p.email;
    renderMascotas(petsTbody, petsCount, Array.isArray(body.mascotas) ? body.mascotas : []);
  } catch (_err) {
    showFeedback(feedbackEl, 'error', 'Error de conexión con el servidor al cargar tus datos.');
  }
});
