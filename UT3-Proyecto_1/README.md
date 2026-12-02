# VetCare — Clínica Veterinaria

Aplicación web desarrollada de forma progresiva por sprints para simular la operativa de recepción de una clínica veterinaria (**VetCare**), utilizando **Node.js**, **Express**, **MySQL** y una interfaz web con **HTML/CSS/JS**.

> **Estado actual**: Fase inicial del repositorio (documentación base y estructura de gestión en GitHub listas). El desarrollo funcional comienza en el **Sprint 1** sobre la rama `sprint-1`.

---

## Requisitos del Entorno

- **Node.js** `>= 20` (incluye `npm` y runner nativo `node:test`)
- **MySQL** `8.x` (servicio local activo)
- **Git** y cuenta en **GitHub**

---

## Configuración Inicial e Instalación

1. **Clonar el repositorio** (o situarse en la carpeta del proyecto):
   ```bash
   git clone <URL_DEL_REPOSITORIO>
   cd ProyectosPA/UT3-Proyecto_1
   ```

2. **Configurar variables de entorno** (sin exponer credenciales en Git):
   ```bash
   cp .env.example .env
   ```
   Edita `.env` con tus credenciales reales de MySQL (`DB_USER`, `DB_PASSWORD`, `DB_NAME=vetcare_db`).

3. **Instalar dependencias** (a partir del Sprint 1, cuando exista `package.json`):
   ```bash
   npm install
   ```
   > **Nota en Windows PowerShell**: si la política de ejecución bloquea `npm.ps1`, utiliza `npm.cmd install`, `npm.cmd start` y `npm.cmd test`.

4. **Crear la base de datos MySQL** (disponible en el Sprint 1 en `sql/01_sprint1_schema.sql`):
   Ejecuta el script DDL en tu instancia local de MySQL para crear `vetcare_db` con las tablas `propietarios` y `mascotas`.

5. **Arrancar la aplicación y ejecutar pruebas** (a partir del Sprint 1):
   ```bash
   npm start
   npm test
   ```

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
