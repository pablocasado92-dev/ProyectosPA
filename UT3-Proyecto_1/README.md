# VetCare — Clínica Veterinaria

Aplicación web desarrollada de forma progresiva por sprints para simular la operativa de recepción de una clínica veterinaria (**VetCare**), utilizando **Node.js**, **Express**, **MySQL** y una interfaz web con **HTML/CSS/JS**.

> **Estado actual**: **Sprint 1 completado** en la rama `sprint-1` (base de datos MySQL, validadores, API REST de propietarios y mascotas, interfaz web HTML en `public/`, suite TDD y documentación técnica listos para Pull Request hacia `main`).

---

## Requisitos del Entorno

- **Node.js** `>= 20` (incluye `npm` y runner nativo `node:test`)
- **MySQL** `8.x` (servicio local activo)
- **Git** y cuenta en **GitHub**

---

## Configuración Inicial e Instalación

1. **Clonar el repositorio** (o situarse en la carpeta del proyecto):
   ```bash
   git clone https://github.com/pablocasado92-dev/ProyectosPA.git
   cd ProyectosPA/UT3-Proyecto_1
   ```

2. **Configurar variables de entorno** (sin exponer credenciales en Git):
   ```bash
   cp .env.example .env
   ```
   Edita `.env` con tus credenciales reales de MySQL (`DB_USER`, `DB_PASSWORD`, `DB_NAME=vetcare_db`).

3. **Instalar dependencias**:
   ```bash
   npm install
   ```
   > **Nota en Windows PowerShell**: si la política de ejecución bloquea `npm.ps1`, utiliza `npm.cmd install`, `npm.cmd start` y `npm.cmd test`.

4. **Crear la base de datos MySQL** (esquema en [sql/01_sprint1_schema.sql](./sql/01_sprint1_schema.sql)):
   ```powershell
   & "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p
   ```
   Dentro del prompt `mysql>`, ejecuta:
   ```sql
   SOURCE sql/01_sprint1_schema.sql;
   -- Opcional: datos de ejemplo idempotentes
   SOURCE sql/01_sprint1_seed.sql;
   EXIT;
   ```

5. **Arrancar la aplicación y ejecutar pruebas**:
   ```bash
   npm start
   npm test
   ```
   > **Inicio rápido en Windows**: también puedes hacer doble clic en [`iniciar-vetcare.bat`](./iniciar-vetcare.bat) para arrancar el servidor y abrir automáticamente el navegador.

---

## Estructura del Proyecto (Simplificada)

- `src/db.js` — Pool de conexión MySQL desde `.env` (con `allowPublicKeyRetrieval` local para MySQL 8).
- `src/app.js` — Rutas `GET` y `POST` (`/api/propietarios`, `/api/mascotas`), validación y consultas SQL parametrizadas (`?`).
- `src/server.js` — Arranque HTTP y cierre limpio del servidor.
- `public/` — Interfaz web HTML/CSS/JS lineal (`fetch` sin recarga).
- `tests/app.test.js` — Suite TDD consolidada (`node:test` + `supertest`).

---

## Web de Documentación (`docs/`)

La documentación completa de montaje, configuración, arquitectura, commits diarios y evolución por sprints se encuentra en [docs/index.html](./docs/index.html):

- **En local**: puede abrirse directamente en el navegador o consultarse en `http://localhost:3000/docs` cuando el servidor Express esté en marcha.
- **En GitHub Pages**: desde la rama `main` en raíz (`/`), accesible en `/UT3-Proyecto_1/docs/` (o mediante GitHub Actions).

---

## Gestión por Sprints en GitHub

El proyecto evoluciona de manera iterativa mediante sprints (sin un número cerrado de antemano; cada nuevo sprint se planifica al concluir el anterior):

- **Rama `main`**: código estable y documentación publicada.
- **Ramas de sprint (`sprint-1`, etc.)**: trabajo diario con **commits atómicos** vinculados a **Issues** mediante la plantilla [`.github/ISSUE_TEMPLATE/sprint_task.md`](../.github/ISSUE_TEMPLATE/sprint_task.md) y agrupados en un **Milestone**.
- **Cierre de sprint**: Pull Request hacia `main` utilizando [`.github/PULL_REQUEST_TEMPLATE.md`](../.github/PULL_REQUEST_TEMPLATE.md) y actualización de `docs/index.html`.
