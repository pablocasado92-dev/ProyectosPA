const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { validatePropietario } = require('../src/validators/propietarios.validator');
const { validateMascota, getLocalTodayIso } = require('../src/validators/mascotas.validator');

describe('T2 — Validadores de Propietarios y Mascotas', () => {
  describe('validatePropietario (RF-03, Edge Cases 1 y 2)', () => {
    it('acepta y normaliza propietario válido con espacios, DNI minúscula y email mayúsculas', () => {
      const result = validatePropietario({
        nombre: '  Ana  ',
        apellidos: '  López Ruiz ',
        dni: ' 12345678a ',
        telefono: ' 600 111 222 ',
        email: ' Ana@Ejemplo.COM '
      });

      assert.equal(result.valid, true);
      assert.deepEqual(result.errors, []);
      assert.deepEqual(result.data, {
        nombre: 'Ana',
        apellidos: 'López Ruiz',
        dni: '12345678A',
        telefono: '600 111 222',
        email: 'ana@ejemplo.com'
      });
    });

    it('acepta y normaliza NIE válido en minúsculas', () => {
      const result = validatePropietario({
        nombre: 'Carlos',
        apellidos: 'Martín',
        dni: 'x1234567l',
        telefono: '+34 611-222-333',
        email: 'carlos@vetcare.es'
      });

      assert.equal(result.valid, true);
      assert.equal(result.data.dni, 'X1234567L');
    });

    it('rechaza campos obligatorios omitidos o solo espacios en blanco (Edge Case 1)', () => {
      const result = validatePropietario({
        nombre: '   ',
        apellidos: '',
        dni: '   ',
        telefono: null,
        email: '   '
      });

      assert.equal(result.valid, false);
      assert.equal(result.data, null);
      assert.ok(result.errors.length >= 5);
      assert.ok(result.errors.some((e) => /nombre/i.test(e)));
      assert.ok(result.errors.some((e) => /apellidos/i.test(e)));
      assert.ok(result.errors.some((e) => /dni/i.test(e)));
      assert.ok(result.errors.some((e) => /teléfono|telefono/i.test(e)));
      assert.ok(result.errors.some((e) => /email/i.test(e)));
    });

    it('rechaza DNI con formato inválido', () => {
      for (const badDni of ['1234', 'INVALIDO', '12345678']) {
        const result = validatePropietario({
          nombre: 'Ana',
          apellidos: 'López',
          dni: badDni,
          telefono: '600111222',
          email: 'ana@ejemplo.com'
        });

        assert.equal(result.valid, false);
        assert.equal(result.data, null);
        assert.ok(result.errors.some((e) => /dni/i.test(e)));
      }
    });

    it('rechaza email con formato inválido', () => {
      for (const badEmail of ['ana@', 'sin-arroba.com', 'a b@c.com']) {
        const result = validatePropietario({
          nombre: 'Ana',
          apellidos: 'López',
          dni: '12345678A',
          telefono: '600111222',
          email: badEmail
        });

        assert.equal(result.valid, false);
        assert.equal(result.data, null);
        assert.ok(result.errors.some((e) => /email/i.test(e)));
      }
    });

    it('rechaza teléfono con formato inválido', () => {
      for (const badTel of ['abc', '123']) {
        const result = validatePropietario({
          nombre: 'Ana',
          apellidos: 'López',
          dni: '12345678A',
          telefono: badTel,
          email: 'ana@ejemplo.com'
        });

        assert.equal(result.valid, false);
        assert.equal(result.data, null);
        assert.ok(result.errors.some((e) => /teléfono|telefono/i.test(e)));
      }
    });

    it('maneja null, undefined o tipos no objeto sin lanzar excepciones', () => {
      for (const badInput of [null, undefined, 'texto', 123, ['array']]) {
        const result = validatePropietario(badInput);
        assert.equal(result.valid, false);
        assert.equal(result.data, null);
        assert.ok(Array.isArray(result.errors) && result.errors.length > 0);
      }
    });

    it('rechaza campos que superan la longitud máxima de columna', () => {
      const result = validatePropietario({
        nombre: 'A'.repeat(101),
        apellidos: 'López',
        dni: '12345678A',
        telefono: '600111222',
        email: 'ana@ejemplo.com'
      });

      assert.equal(result.valid, false);
      assert.equal(result.data, null);
      assert.ok(result.errors.some((e) => /nombre/i.test(e)));
    });
  });

  describe('validateMascota (RF-07, Edge Cases 1, 4 y 5)', () => {
    it('acepta y normaliza mascota válida con valores numéricos', () => {
      const result = validateMascota(
        {
          nombre: '  Toby ',
          especie: ' Perro ',
          raza: ' Beagle ',
          fecha_nacimiento: '2022-05-10',
          peso_kg: 11.4,
          propietario_id: 1
        },
        { today: '2026-12-08' }
      );

      assert.equal(result.valid, true);
      assert.deepEqual(result.errors, []);
      assert.deepEqual(result.data, {
        nombre: 'Toby',
        especie: 'Perro',
        raza: 'Beagle',
        fecha_nacimiento: '2022-05-10',
        peso_kg: 11.4,
        propietario_id: 1
      });
    });

    it('acepta peso_kg como string numérico y propietario_id como string entero', () => {
      const result = validateMascota(
        {
          nombre: 'Misu',
          especie: 'Gato',
          raza: 'Común Europeo',
          fecha_nacimiento: '2023-09-18',
          peso_kg: ' 4.25 ',
          propietario_id: ' 2 '
        },
        { today: '2026-12-08' }
      );

      assert.equal(result.valid, true);
      assert.equal(result.data.peso_kg, 4.25);
      assert.equal(result.data.propietario_id, 2);
    });

    it('rechaza campos obligatorios vacíos o solo espacios (Edge Case 1)', () => {
      const result = validateMascota(
        {
          nombre: '   ',
          especie: '',
          raza: '  ',
          fecha_nacimiento: '',
          peso_kg: '  ',
          propietario_id: ''
        },
        { today: '2026-12-08' }
      );

      assert.equal(result.valid, false);
      assert.equal(result.data, null);
      assert.ok(result.errors.length >= 6);
    });

    it('rechaza peso_kg inválido: 0, negativo, texto, vacío, booleano, null o > 9999.99 (Edge Case 4)', () => {
      for (const badWeight of [0, -2.5, 'abc', '', '   ', true, null, 10000, Number.NaN, Number.POSITIVE_INFINITY]) {
        const result = validateMascota(
          {
            nombre: 'Toby',
            especie: 'Perro',
            raza: 'Beagle',
            fecha_nacimiento: '2022-05-10',
            peso_kg: badWeight,
            propietario_id: 1
          },
          { today: '2026-12-08' }
        );

        assert.equal(result.valid, false);
        assert.equal(result.data, null);
        assert.ok(result.errors.some((e) => /peso/i.test(e)));
      }
    });

    it('rechaza fecha_nacimiento con formato incorrecto, inexistente o futura y acepta hoy (Edge Case 5)', () => {
      for (const badDate of ['10/05/2022', '2024-02-30', '2023-02-29', '2026-12-09']) {
        const result = validateMascota(
          {
            nombre: 'Toby',
            especie: 'Perro',
            raza: 'Beagle',
            fecha_nacimiento: badDate,
            peso_kg: 11.4,
            propietario_id: 1
          },
          { today: '2026-12-08' }
        );

        assert.equal(result.valid, false);
        assert.equal(result.data, null);
        assert.ok(result.errors.some((e) => /fecha/i.test(e)));
      }

      const todayValid = validateMascota(
        {
          nombre: 'Toby',
          especie: 'Perro',
          raza: 'Beagle',
          fecha_nacimiento: '2026-12-08',
          peso_kg: 11.4,
          propietario_id: 1
        },
        { today: '2026-12-08' }
      );
      assert.equal(todayValid.valid, true);
    });

    it('rechaza propietario_id inválido', () => {
      for (const badOwnerId of [0, -1, 1.5, 'abc', '', true, null]) {
        const result = validateMascota(
          {
            nombre: 'Toby',
            especie: 'Perro',
            raza: 'Beagle',
            fecha_nacimiento: '2022-05-10',
            peso_kg: 11.4,
            propietario_id: badOwnerId
          },
          { today: '2026-12-08' }
        );

        assert.equal(result.valid, false);
        assert.equal(result.data, null);
        assert.ok(result.errors.some((e) => /propietario/i.test(e)));
      }
    });

    it('maneja null, undefined o array sin lanzar excepciones', () => {
      for (const badInput of [null, undefined, []]) {
        const result = validateMascota(badInput, { today: '2026-12-08' });
        assert.equal(result.valid, false);
        assert.equal(result.data, null);
        assert.ok(Array.isArray(result.errors) && result.errors.length > 0);
      }
    });

    it('getLocalTodayIso devuelve fecha en formato YYYY-MM-DD', () => {
      const iso = getLocalTodayIso(new Date(2026, 11, 8));
      assert.equal(iso, '2026-12-08');
    });
  });
});
