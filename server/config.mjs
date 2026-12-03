// Reglas del SIMERT de Loja.
// Fuentes:
//  - loja.gob.ec/contenido/simert (zonas, horarios, gracia).
//  - Reforma a la Ordenanza 001-2014, Art. 7 (tarifa por hora por zona) y Art. 33 (sanciones en % del SBU).
//  - Ordenanza 050-2022 según la coordinación del SIMERT (2023): fracciones de 15 min, Zona A máximo 2 h.
//  - Reforma 2026 en trámite: Zona B hasta 3 h.
// La ordenanza 050-2022 publicada está escaneada: CONFIRMAR estos valores con la UMTT-L.

import { readFileSync } from 'node:fs';

/** Trazado real de las calles de cada zona (© colaboradores de OpenStreetMap, licencia ODbL). */
const TRAZOS = JSON.parse(readFileSync(new URL('./calles-geo.json', import.meta.url), 'utf8'));

export const TZ = 'America/Guayaquil';
export const OFFSET_HORAS = -5; // Ecuador no usa horario de verano

export const FRACCION_MIN = 15; // se paga por fracciones de 15 minutos
export const GRACIA_MIN = 15;
export const SIN_PAGO_DESPUES_MIN = 240; // más de 4 h vencido = se trata como "sin pago"
/**
 * Rotación: después de usar el tiempo máximo en una zona, el vehículo debe retirarse.
 * La misma placa no puede volver a pagar en esa zona hasta que pasen estos minutos
 * desde que terminó su tiempo. Evita que alguien ocupe un espacio todo el día pagando una y otra vez.
 */
export const ROTACION_MIN = Number(process.env.SIMERT_ROTACION_MIN || 60);
/** Salario básico unificado vigente: las multas se calculan como % del SBU. */
export const SBU = Number(process.env.SIMERT_SBU || 482);

export const ZONAS = [
  {
    id: 'A',
    nombre: 'Zona A · Centro y Terminal Terrestre',
    limites: 'Catacocha (sur), Juan José Peña (este), José Félix de Valdivieso (norte), Ramón Pinto (oeste)',
    horarioTexto: 'Lun a vie 08:00–19:00 · Sáb 09:00–13:00',
    tarifaHora: Number(process.env.SIMERT_TARIFA_A || 0.5),
    maxMin: 120, // zona de alta rotación
    horario: [
      { dias: [1, 2, 3, 4, 5], desde: '08:00', hasta: '19:00' },
      { dias: [6], desde: '09:00', hasta: '13:00' }
    ],
    calles: [
      'Bolívar', 'Sucre', '18 de Noviembre', 'Bernardo Valdivieso', 'Olmedo', 'Juan José Peña',
      'Ramón Pinto', '10 de Agosto', 'Rocafuerte', 'Miguel Riofrío', 'Azuay', 'José Antonio Eguiguren',
      'Colón', 'Imbabura', 'Quito', 'Mercadillo', 'Lourdes', 'Catacocha', 'José Félix de Valdivieso'
    ],
    color: '#1d4ed8',
    // Límites según las calles que la delimitan (Valdivieso, Juan José Peña, Catacocha, Ramón Pinto).
    poligono: [
      [-3.9920, -79.2068], [-3.9920, -79.1984], [-4.0040, -79.1984], [-4.0040, -79.2068]
    ],
    trazos: TRAZOS.A
  },
  {
    id: 'B',
    nombre: 'Zona B · Complejo Ferial (temporal)',
    limites: 'Av. Isidro Ayora (sur), Av. Salvador Bustamante Celi (este), Miguel Cano Madrid (norte), Velasco Ibarra (oeste)',
    horarioTexto: 'Todos los días 09:00–24:00',
    tarifaHora: Number(process.env.SIMERT_TARIFA_B || 0.25),
    maxMin: 180,
    horario: [{ dias: [0, 1, 2, 3, 4, 5, 6], desde: '09:00', hasta: '24:00' }],
    calles: ['Av. Salvador Bustamante Celi', 'Av. Isidro Ayora', 'Miguel Cano Madrid', 'Velasco Ibarra'],
    color: '#d97706',
    poligono: [
      [-3.9682, -79.2066], [-3.9682, -79.2008], [-3.9790, -79.2008], [-3.9790, -79.2066]
    ],
    trazos: TRAZOS.B
  }
];

// Espacios tarifados por calle (ESTIMADOS para la demo; reemplazar con el inventario de la UMTT-L).
export const ESPACIOS_POR_CALLE = {
  'Bolívar': 48, 'Sucre': 46, '18 de Noviembre': 44, 'Bernardo Valdivieso': 42, 'Olmedo': 36,
  'Juan José Peña': 30, 'Ramón Pinto': 28, '10 de Agosto': 40, 'Rocafuerte': 38, 'Miguel Riofrío': 38,
  'Azuay': 34, 'José Antonio Eguiguren': 36, 'Colón': 34, 'Imbabura': 30, 'Quito': 30, 'Mercadillo': 32,
  'Lourdes': 26, 'Catacocha': 24, 'José Félix de Valdivieso': 22,
  'Av. Salvador Bustamante Celi': 60, 'Av. Isidro Ayora': 45, 'Miguel Cano Madrid': 30, 'Velasco Ibarra': 30
};

const pct = (p) => Math.round(SBU * p) / 100;

/** Sanciones (Art. 33 de la reforma 2014): porcentaje del SBU. */
export const SANCIONES = [
  { codigo: 'SIN_TARJETA', motivo: 'No registrar el pago', porcentaje: 3, multa: pct(3), medida: null },
  { codigo: 'ALTERACION', motivo: 'Alterar o falsificar el comprobante', porcentaje: 3, multa: pct(3), medida: null },
  { codigo: 'RETRASO_16_30', motivo: 'Exceso de 16 a 30 min', desde: 16, hasta: 30, porcentaje: 1, multa: pct(1), medida: null },
  { codigo: 'RETRASO_31_60', motivo: 'Exceso de 31 a 60 min', desde: 31, hasta: 60, porcentaje: 1.5, multa: pct(1.5), medida: null },
  { codigo: 'RETRASO_61_120', motivo: 'Exceso de 61 a 120 min', desde: 61, hasta: 120, porcentaje: 3, multa: pct(3), medida: null },
  { codigo: 'RETRASO_121_180', motivo: 'Exceso de 121 a 180 min', desde: 121, hasta: 180, porcentaje: 6, multa: pct(6), medida: null },
  {
    codigo: 'RETRASO_181', motivo: 'Exceso de más de 180 min', desde: 181, hasta: Infinity, porcentaje: 12, multa: pct(12),
    medida: `Inmovilización o grúa (+$${pct(12).toFixed(2)})`
  }
];

export const PIN_AGENTE = process.env.SIMERT_PIN_AGENTE || 'agente2026';
export const PIN_ADMIN = process.env.SIMERT_PIN_ADMIN || 'simert2026';
// Modo demo: ignora los horarios para poder presentar la app a cualquier hora.
export const DEMO_HORARIO = process.env.SIMERT_DEMO_HORARIO === '1';
export const METODOS_PAGO = ['ahorita', 'deuna', 'tarjeta', 'transferencia'];
/** Puntos SIMERT: tiendas y vendedores que cobran en efectivo y registran el pago por placa. */
export const PIN_PUNTO = process.env.SIMERT_PIN_PUNTO || 'punto2026';
export const COMISION_PUNTO = Number(process.env.SIMERT_COMISION_PUNTO || 0.08); // 8% de cada venta
export const MODO_PAGO = process.env.SIMERT_MODO_PAGO || 'simulado';
