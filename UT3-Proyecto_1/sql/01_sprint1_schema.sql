CREATE DATABASE IF NOT EXISTS vetcare_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE vetcare_db;

CREATE TABLE IF NOT EXISTS propietarios (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nombre VARCHAR(100) NOT NULL,
  apellidos VARCHAR(150) NOT NULL,
  dni VARCHAR(20) NOT NULL,
  telefono VARCHAR(25) NOT NULL,
  email VARCHAR(150) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_propietarios_dni (dni)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS mascotas (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nombre VARCHAR(100) NOT NULL,
  especie VARCHAR(50) NOT NULL,
  raza VARCHAR(100) NOT NULL,
  fecha_nacimiento DATE NOT NULL,
  peso_kg DECIMAL(6,2) NOT NULL,
  propietario_id INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_mascotas_propietario_id (propietario_id),
  CONSTRAINT fk_mascotas_propietario
    FOREIGN KEY (propietario_id) REFERENCES propietarios(id)
    ON DELETE RESTRICT
    ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS usuarios (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  email VARCHAR(150) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  rol ENUM('recepcion', 'cliente') NOT NULL,
  propietario_id INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_usuarios_email (email),
  UNIQUE KEY uq_usuarios_propietario_id (propietario_id),
  CONSTRAINT fk_usuarios_propietario
    FOREIGN KEY (propietario_id) REFERENCES propietarios(id)
    ON DELETE RESTRICT
    ON UPDATE CASCADE
) ENGINE=InnoDB;
