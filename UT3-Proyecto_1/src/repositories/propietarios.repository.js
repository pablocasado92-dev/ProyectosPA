const PROPIETARIOS_COLUMNS = 'id, nombre, apellidos, dni, telefono, email, created_at';

/**
 * Repositorio MySQL para propietarios usando consultas parametrizadas.
 * @param {import('mysql2/promise').Pool} pool
 */
function createPropietariosRepository(pool) {
  async function findAll() {
    const [rows] = await pool.execute(
      `SELECT ${PROPIETARIOS_COLUMNS} FROM propietarios ORDER BY created_at DESC, id DESC`
    );
    return rows;
  }

  async function findById(id) {
    const [rows] = await pool.execute(
      `SELECT ${PROPIETARIOS_COLUMNS} FROM propietarios WHERE id = ?`,
      [id]
    );
    return rows[0] || null;
  }

  async function create({ nombre, apellidos, dni, telefono, email }) {
    const [result] = await pool.execute(
      'INSERT INTO propietarios (nombre, apellidos, dni, telefono, email) VALUES (?, ?, ?, ?, ?)',
      [nombre, apellidos, dni, telefono, email]
    );
    return findById(result.insertId);
  }

  return {
    create,
    findAll,
    findById
  };
}

module.exports = {
  createPropietariosRepository
};
