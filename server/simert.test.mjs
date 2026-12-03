// Pruebas de las reglas del SIMERT: npm run test:server
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ZONAS } from './config.mjs';
import { cotizar, estadoZona, normalizarPlaca } from './reglas.mjs';
import { Simert } from './simert.mjs';

// Martes 1 de diciembre de 2026, 10:00 en Loja (15:00 UTC)
const MARTES_10H = new Date('2026-12-01T15:00:00Z');
const nuevo = (t) => {
  const reloj = { t };
  return { s: new Simert(':memory:', { ahora: () => reloj.t, semilla: false }), reloj };
};

test('placas de Ecuador', () => {
  assert.equal(normalizarPlaca('lbc1234'), 'LBC-1234');
  assert.equal(normalizarPlaca('ab123c'), 'AB-123C');
  assert.equal(normalizarPlaca('12345'), null);
});

test('tarifa por fracción de 30 min', () => {
  assert.equal(cotizar(30), 0.5);
  assert.equal(cotizar(90), 1.5);
  assert.equal(cotizar(180), 3);
});

test('horarios de las zonas', () => {
  const [A, B] = ZONAS;
  assert.equal(estadoZona(A, MARTES_10H).abierta, true);
  assert.equal(estadoZona(A, new Date('2026-12-06T15:00:00Z')).abierta, false); // domingo
  assert.equal(estadoZona(A, new Date('2026-12-05T17:30:00Z')).abierta, true); // sábado 12:30
  assert.equal(estadoZona(A, new Date('2026-12-02T00:30:00Z')).abierta, false); // martes 19:30
  assert.equal(estadoZona(B, new Date('2026-12-02T04:30:00Z')).abierta, true); // 23:30
});

test('compra, ampliación y máximo de 3 horas', () => {
  const { s } = nuevo(MARTES_10H);
  const o = s.estacionar({ placa: 'LXX-1111', zona: 'A', calle: 'Bolívar', minutos: 60 });
  assert.equal(o.sesion.monto, 1);
  s.confirmarPago(o.sesion.id, 'tarjeta');
  assert.equal(s.vehiculo('LXX-1111').estado, 'vigente');
  const a = s.estacionar({ placa: 'LXX-1111', zona: 'A', calle: 'Bolívar', minutos: 90 });
  assert.equal(a.ampliacion, true);
  s.confirmarPago(a.sesion.id);
  assert.equal(s.vehiculo('LXX-1111').minutosDisponibles, 30);
  assert.throws(() => s.estacionar({ placa: 'LXX-1111', zona: 'A', calle: 'x', minutos: 60 }), /30 min/);
  assert.throws(() => s.estacionar({ placa: 'LXX-1111', zona: 'B', calle: 'x', minutos: 30 }), /Zona A/);
});

test('gracia de 15 min y multa según el retraso', () => {
  const { s, reloj } = nuevo(MARTES_10H);
  const o = s.estacionar({ placa: 'LXX-2222', zona: 'A', calle: 'Sucre', minutos: 30 });
  s.confirmarPago(o.sesion.id);
  assert.throws(() => s.registrarInfraccion({ placa: 'LXX-2222', zona: 'A', calle: 'Sucre', codigo: 'SIN_TARJETA', agente: 'A1' }), /vigente/);
  reloj.t = new Date(MARTES_10H.getTime() + 40 * 60000); // vencido hace 10 min
  assert.equal(s.vehiculo('LXX-2222').estado, 'gracia');
  reloj.t = new Date(MARTES_10H.getTime() + 65 * 60000); // vencido hace 35 min
  const v = s.vehiculo('LXX-2222');
  assert.equal(v.estado, 'infraccion');
  assert.equal(v.sancion.codigo, 'RETRASO_31_60');
  const m = s.registrarInfraccion({ placa: 'LXX-2222', zona: 'A', calle: 'Sucre', codigo: v.sancion.codigo, agente: 'A1' });
  assert.equal(m.multa, 5);
  assert.equal(m.medida, 'Inmovilización');
  s.confirmarPago(m.id, 'deuna');
  assert.equal(s.recibo(m.numero).datos.estado, 'pagada');
});

test('no se cobra más allá del cierre del horario', () => {
  const { s } = nuevo(new Date('2026-12-01T23:30:00Z')); // 18:30
  assert.throws(() => s.estacionar({ placa: 'LQQ-1000', zona: 'A', calle: 'x', minutos: 90 }), /19:00/);
  assert.ok(s.estacionar({ placa: 'LQQ-1000', zona: 'A', calle: 'x', minutos: 30 }));
});

test('resumen del Municipio', () => {
  const { s } = nuevo(MARTES_10H);
  const o = s.estacionar({ placa: 'LXX-3333', zona: 'B', calle: 'Velasco Ibarra', minutos: 120 });
  s.confirmarPago(o.sesion.id);
  const r = s.resumen();
  assert.equal(r.recaudadoTiempo, 2);
  assert.equal(r.activos, 1);
  assert.equal(r.zonas.find((z) => z.id === 'B').activos, 1);
});

test('espacios libres por calle', () => {
  const { s } = nuevo(MARTES_10H);
  const o = s.estacionar({ placa: 'LXX-4444', zona: 'A', calle: 'Bolívar entre Rocafuerte y 10 de Agosto', minutos: 60 });
  s.confirmarPago(o.sesion.id);
  const d = s.disponibilidad();
  const bolivar = d.zonas[0].calles.find((c) => c.calle === 'Bolívar');
  assert.equal(bolivar.ocupados, 1);
  assert.equal(bolivar.libres, bolivar.espacios - 1);
  assert.equal(d.zonas[0].libres, d.zonas[0].espacios - 1);
});
