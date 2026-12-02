USE vetcare_db;

INSERT IGNORE INTO propietarios (nombre, apellidos, dni, telefono, email)
VALUES
  ('Ana', 'López Ruiz', '12345678A', '600111222', 'ana.lopez@ejemplo.com'),
  ('Carlos', 'Martín Gómez', '87654321B', '611222333', 'carlos.martin@ejemplo.com');

INSERT INTO mascotas (nombre, especie, raza, fecha_nacimiento, peso_kg, propietario_id)
SELECT 'Toby', 'Perro', 'Beagle', '2022-05-10', 11.40, p.id
FROM propietarios p
WHERE p.dni = '12345678A'
  AND NOT EXISTS (
    SELECT 1 FROM mascotas m
    WHERE m.nombre = 'Toby' AND m.propietario_id = p.id
  );

INSERT INTO mascotas (nombre, especie, raza, fecha_nacimiento, peso_kg, propietario_id)
SELECT 'Misu', 'Gato', 'Común Europeo', '2023-09-18', 4.20, p.id
FROM propietarios p
WHERE p.dni = '87654321B'
  AND NOT EXISTS (
    SELECT 1 FROM mascotas m
    WHERE m.nombre = 'Misu' AND m.propietario_id = p.id
  );
