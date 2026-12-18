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

-- Cuentas de prueba (contraseñas locales de demostración: recepción = recepcion123, clientes = cliente123)
INSERT IGNORE INTO usuarios (email, password_hash, rol, propietario_id)
VALUES (
  'recepcion@vetcare.local',
  'scrypt$3a2187681ed700d231a364e957a1f15b$fafe4117330aa0d67a4c31f549e45408139167e3191193abb327298a13c6dc9c6e6b287b8b1095e049d29447eb288e7d0aeb51da027fe29628970616bd3c55db',
  'recepcion',
  NULL
);

INSERT IGNORE INTO usuarios (email, password_hash, rol, propietario_id)
SELECT
  'ana.lopez@ejemplo.com',
  'scrypt$56ff82e52ef90e52a5b1ad8cd33f773a$cebb74f18c8be13b679c22fe2caac05b6f364a8918a2000c0ad75d5ed3ac44b1394ad0d1ef8d71ab88c5999f7d3f4be95385f3d77954d58890c9fd36451bd3e2',
  'cliente',
  p.id
FROM propietarios p
WHERE p.dni = '12345678A';

INSERT IGNORE INTO usuarios (email, password_hash, rol, propietario_id)
SELECT
  'carlos.martin@ejemplo.com',
  'scrypt$f4b718422c401f383284dfe00984f0e8$8e6047de1d4bf8b237c76554c7c73ef2c0dcd47723fa06e0eb53444bdc71282ea1fc0db1808c9c217eda8eb909969f95a53233a42e08aab2f4ca0a30745257f8',
  'cliente',
  p.id
FROM propietarios p
WHERE p.dni = '87654321B';
