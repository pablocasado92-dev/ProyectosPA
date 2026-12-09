const express = require('express');
const { validatePropietario } = require('../validators/propietarios.validator');

/**
 * Router REST para alta y listado de propietarios.
 */
function createPropietariosRouter(propietariosRepo) {
  const router = express.Router();

  router.get('/', async (_req, res, next) => {
    try {
      const propietarios = await propietariosRepo.findAll();
      return res.status(200).json(propietarios);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    const validation = validatePropietario(req.body);
    if (!validation.valid) {
      return res.status(400).json({
        error: 'Datos de propietario inválidos',
        details: validation.errors
      });
    }

    try {
      const created = await propietariosRepo.create(validation.data);
      return res.status(201).json(created);
    } catch (err) {
      if (err && (err.code === 'ER_DUP_ENTRY' || err.errno === 1062)) {
        return res.status(409).json({
          error: 'Ya existe un propietario registrado con ese DNI'
        });
      }
      return next(err);
    }
  });

  return router;
}

module.exports = {
  createPropietariosRouter
};
