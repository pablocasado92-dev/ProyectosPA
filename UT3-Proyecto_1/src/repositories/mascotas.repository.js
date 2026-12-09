const BASE_MASCOTAS_SELECT = `
  SELECT m.id, m.nombre, m.especie, m.raza, m.fecha_nacimiento, m.peso_kg, m.propietario_id, m.created_at,
         CONCAT(p.nombre, ' ', p.apellidos) AS propietario_nombre
  FROM mascotas m
  INNER JOIN propietarios p ON p.id = m.propietario_id
`;

function mapMascotaRow(row) {
  return {
    ...row,
    peso_kg: Number(row.peso_kg)
  };
}

/**
 * Repositorio MySQL para mascotas usando consultas parametrizadas y JOIN con propietarios.
 * @param {import('mysql2/promise').Pool} pool
 */
function createMascotasRepository(pool) {
  async function findAllWithOwner() {
    const [rows] = await pool.execute(
      `${BASE_MASCOTAS_SELECT} ORDER BY m.created_at DESC, m.id DESC`
    );
    return rows.map(mapMascotaRow);
  }

  async function findByIdWithOwner(id) {
    const [rows] = await pool.execute(
      `${BASE_MASCOTAS_SELECT} WHERE m.id = ?`,
      [id]
    );
    return rows[0] ? mapMascotaRow(rows[0]) : null;
  }

  async function create({ nombre, especie, raza, fecha_nacimiento, peso_kg, propietario_id }) {
    const [result] = await pool.execute(
      'INSERT INTO mascotas (nombre, especie, raza, fecha_nacimiento, peso_kg, propietario_id) VALUES (?, ?, ?, ?, ?, ?)',
      [nombre, especie, raza, fecha_nacimiento, peso_kg, propietario_id]
    );
    return findByIdWithOwner(result.insertId);
  }

  return {
    create,
    findAllWithOwner,
    findByIdWithOwner
  };
}

module.exports = {
  createMascotasRepository
};
