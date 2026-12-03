// Pruebas de las reglas del SIMERT: npm run test:server
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ROTACION_MIN, SANCIONES, SBU, ZONAS } from './config.mjs';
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

test('tarifa por zona en fracciones de 15 min', () => {
  assert.equal(cotizar(15, 0.5), 0.13);
  assert.equal(cotizar(60, 0.5), 0.5);
  assert.equal(cotizar(120, 0.5), 1);
  assert.equal(cotizar(60, 0.25), 0.25);
  assert.equal(cotizar(180, 0.25), 0.75);
});

test('multas en porcentaje del SBU', () => {
  const porCodigo = Object.fromEntries(SANCIONES.map((x) => [x.codigo, x.multa]));
  assert.equal(porCodigo.RETRASO_16_30, Math.round(SBU) / 100);
  assert.equal(porCodigo.SIN_TARJETA, Math.round(SBU * 3) / 100);
  assert.equal(porCodigo.RETRASO_181, Math.round(SBU * 12) / 100);
});

test('horarios de las zonas', () => {
  const [A, B] = ZONAS;
  assert.equal(estadoZona(A, MARTES_10H).abierta, true);
  assert.equal(estadoZona(A, new Date('2026-12-06T15:00:00Z')).abierta, false); // domingo
  assert.equal(estadoZona(A, new Date('2026-12-05T17:30:00Z')).abierta, true); // sábado 12:30
  assert.equal(estadoZona(A, new Date('2026-12-02T00:30:00Z')).abierta, false); // martes 19:30
  assert.equal(estadoZona(B, new Date('2026-12-02T04:30:00Z')).abierta, true); // 23:30
});

test('Zona A: compra, ampliación y máximo de 2 horas', () => {
  const { s } = nuevo(MARTES_10H);
  const o = s.estacionar({ placa: 'LXX-1111', zona: 'A', calle: 'Bolívar', minutos: 60 });
  assert.equal(o.sesion.monto, 0.5);
  s.confirmarPago(o.sesion.id, 'ahorita');
  assert.equal(s.vehiculo('LXX-1111').estado, 'vigente');
  assert.equal(s.vehiculo('LXX-1111').minutosDisponibles, 60);
  const a = s.estacionar({ placa: 'LXX-1111', zona: 'A', calle: 'Bolívar', minutos: 45 });
  assert.equal(a.ampliacion, true);
  s.confirmarPago(a.sesion.id);
  assert.equal(s.vehiculo('LXX-1111').minutosDisponibles, 15);
  assert.throws(() => s.estacionar({ placa: 'LXX-1111', zona: 'A', calle: 'x', minutos: 30 }), /15 min/);
  assert.throws(() => s.estacionar({ placa: 'LXX-1111', zona: 'B', calle: 'x', minutos: 30 }), /Zona A/);
  assert.throws(() => s.estacionar({ placa: 'LXX-9999', zona: 'A', calle: 'x', minutos: 150 }), /15 a 120/);
});

test('Zona B permite hasta 3 horas', () => {
  const { s } = nuevo(MARTES_10H);
  const o = s.estacionar({ placa: 'LXX-1212', zona: 'B', calle: 'Velasco Ibarra', minutos: 180 });
  assert.equal(o.sesion.monto, 0.75);
});

test('rotación: no se puede ocupar el espacio indefinidamente', () => {
  const { s, reloj } = nuevo(MARTES_10H);
  const o = s.estacionar({ placa: 'LRT-5555', zona: 'A', calle: 'Sucre', minutos: 120 });
  s.confirmarPago(o.sesion.id);
  // Se le acaba el tiempo e intenta pagar otra vez en la misma zona sin moverse
  reloj.t = new Date(MARTES_10H.getTime() + 125 * 60000);
  assert.throws(() => s.estacionar({ placa: 'LRT-5555', zona: 'A', calle: 'Sucre', minutos: 30 }), /mover el vehículo/);
  // También si deja pasar la gracia y vuelve a intentar dentro de la ventana de rotación
  reloj.t = new Date(MARTES_10H.getTime() + (120 + ROTACION_MIN - 5) * 60000);
  assert.throws(() => s.estacionar({ placa: 'LRT-5555', zona: 'A', calle: 'Sucre', minutos: 30 }), /podrá volver/);
  assert.ok(s.vehiculo('LRT-5555').vuelveDesde);
  // Pasado el tiempo de rotación ya puede volver
  reloj.t = new Date(MARTES_10H.getTime() + (120 + ROTACION_MIN + 1) * 60000);
  assert.ok(s.estacionar({ placa: 'LRT-5555', zona: 'A', calle: 'Sucre', minutos: 30 }));
});

test('pagar de nuevo tras vencer cuenta como el mismo estacionamiento', () => {
  const { s, reloj } = nuevo(MARTES_10H);
  const o = s.estacionar({ placa: 'LRT-6666', zona: 'A', calle: 'Colón', minutos: 60 });
  s.confirmarPago(o.sesion.id);
  reloj.t = new Date(MARTES_10H.getTime() + 90 * 60000); // vencido hace 30 min, sin moverse
  assert.throws(() => s.estacionar({ placa: 'LRT-6666', zona: 'A', calle: 'Colón', minutos: 60 }), /30 min más/);
  const n = s.estacionar({ placa: 'LRT-6666', zona: 'A', calle: 'Colón', minutos: 30 });
  s.confirmarPago(n.sesion.id);
  assert.equal(s.vehiculo('LRT-6666').minutosEnZona, 120);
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
  assert.equal(m.multa, Math.round(SBU * 1.5) / 100);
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
  assert.equal(o.sesion.monto, 0.5);
  s.confirmarPago(o.sesion.id);
  const r = s.resumen();
  assert.equal(r.recaudadoTiempo, 0.5);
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

test('punto SIMERT: venta en efectivo con comisión', () => {
  const { s } = nuevo(MARTES_10H);
  const r = s.ventaPunto({ placa: 'LPU-1000', zona: 'A', calle: 'Sucre', minutos: 60, vendedor: 'Tienda Don Lucho' });
  assert.equal(r.datos.metodo, 'efectivo');
  assert.equal(r.datos.vendedor, 'Tienda Don Lucho');
  assert.equal(s.vehiculo('LPU-1000').estado, 'vigente');
  s.ventaPunto({ placa: 'LPU-2000', zona: 'B', calle: 'Velasco Ibarra', minutos: 120, vendedor: 'Tienda Don Lucho' });
  const v = s.ventasPunto('Tienda Don Lucho');
  assert.equal(v.ventas.length, 2);
  assert.equal(v.total, 1);
  assert.equal(v.comision, Math.round(1 * v.porcentaje * 100) / 100);
  assert.equal(s.resumen().porMetodo.efectivo, 1);
});
