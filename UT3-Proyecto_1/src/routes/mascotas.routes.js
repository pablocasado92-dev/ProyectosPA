const express = require('express');
const { validateMascota } = require('../validators/mascotas.validator');

/**
 * Router REST para alta y listado de mascotas asociadas a un propietario.
 */
function createMascotasRouter(mascotasRepo, propietariosRepo) {
  const router = express.Router();

  router.get('/', async (_req, res, next) => {
    try {
      const mascotas = await mascotasRepo.findAllWithOwner();
      return res.status(200).json(mascotas);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    const validation = validateMascota(req.body);
    if (!validation.valid) {
      return res.status(400).json({
        error: 'Datos de mascota inválidos',
        details: validation.errors
      });
    }

    try {
      if (propietariosRepo) {
        const owner = await propietariosRepo.findById(validation.data.propietario_id);
        if (!owner) {
          return res.status(404).json({
            error: 'El propietario indicado no existe'
          });
        }
      }

      const created = await mascotasRepo.create(validation.data);
      return res.status(201).json(created);
    } catch (err) {
      if (err && (err.code === 'ER_NO_REFERENCED_ROW_2' || err.errno === 1452)) {
        return res.status(404).json({
          error: 'El propietario indicado no existe'
        });
      }
      return next(err);
    }
  });

  return router;
}

module.exports = {
  createMascotasRouter
};
