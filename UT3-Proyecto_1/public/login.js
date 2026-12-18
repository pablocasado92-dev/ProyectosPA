// Pantalla de acceso de VetCare: redirige según el rol del usuario autenticado.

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

function redirectByRole(rol) {
  if (rol === 'recepcion') {
    window.location.replace('/recepcion.html');
    return true;
  }
  if (rol === 'cliente') {
    window.location.replace('/cliente.html');
    return true;
  }
  return false;
}

document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('form-login');
  const submitBtn = document.getElementById('btn-login');
  const feedback = document.getElementById('login-feedback');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    feedback.hidden = true;
    submitBtn.disabled = true;

    try {
      const payload = Object.fromEntries(new FormData(form).entries());
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        showFeedback(feedback, 'error', formatError(body, 'No se pudo iniciar sesión.'));
        return;
      }
      if (!body || !redirectByRole(body.rol)) {
        showFeedback(feedback, 'error', 'Rol de usuario no reconocido.');
      }
    } catch (_err) {
      showFeedback(feedback, 'error', 'Error de conexión con el servidor. Inténtalo de nuevo.');
    } finally {
      submitBtn.disabled = false;
    }
  });

  fetch('/api/auth/me')
    .then(async (res) => {
      if (!res.ok) return;
      const user = await res.json().catch(() => null);
      if (user && user.rol) {
        redirectByRole(user.rol);
      }
    })
    .catch(() => {
      // Si falla la comprobación inicial, el formulario queda listo para iniciar sesión
    });
});
