// Reglas del SIMERT de Loja.
// Fuente: https://www.loja.gob.ec/contenido/simert (horarios, límites de zonas,
// tiempo máximo, gracia y sanciones). La tarifa por fracción NO está publicada:
// por defecto se usa $0.50 por cada 30 min (así 90 min = $1.50 y 3 h = $3.00,
// los mismos valores de las tarjetas prepago actuales). Confirmar con la UMTT-L.

export const TZ = 'America/Guayaquil';
export const OFFSET_HORAS = -5; // Ecuador no usa horario de verano

export const TARIFA_30_MIN = Number(process.env.SIMERT_TARIFA_30MIN || 0.5);
export const BLOQUE_MIN = 30;
export const MAX_MIN = 180; // 3 horas de estacionamiento continuo
export const GRACIA_MIN = 15;
export const SIN_PAGO_DESPUES_MIN = 240; // más de 4 h vencido = se trata como "sin pago"

export const ZONAS = [
  {
    id: 'A',
    nombre: 'Zona A · Centro y Terminal Terrestre',
    limites: 'Catacocha (sur), Juan José Peña (este), José Félix de Valdivieso (norte), Ramón Pinto (oeste)',
    horarioTexto: 'Lun a vie 08:00–19:00 · Sáb 09:00–13:00',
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
    // Polígono APROXIMADO para la demo: reemplazar por el GeoJSON oficial del Municipio.
    poligono: [
      [-3.9905, -79.2075], [-3.9905, -79.1985], [-4.0040, -79.1985], [-4.0040, -79.2075]
    ]
  },
  {
    id: 'B',
    nombre: 'Zona B · Complejo Ferial (temporal)',
    limites: 'Av. Isidro Ayora (sur), Av. Salvador Bustamante Celi (este), Miguel Cano Madrid (norte), Velasco Ibarra (oeste)',
    horarioTexto: 'Todos los días 09:00–24:00',
    horario: [{ dias: [0, 1, 2, 3, 4, 5, 6], desde: '09:00', hasta: '24:00' }],
    calles: ['Av. Salvador Bustamante Celi', 'Av. Isidro Ayora', 'Miguel Cano Madrid', 'Velasco Ibarra'],
    color: '#d97706',
    poligono: [
      [-3.9725, -79.2050], [-3.9725, -79.1985], [-3.9790, -79.1985], [-3.9790, -79.2050]
    ]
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

export const SANCIONES = [
  { codigo: 'SIN_TARJETA', motivo: 'Ausencia de tarjeta o pago', multa: 10, medida: null },
  { codigo: 'ALTERACION', motivo: 'Alteración de tarjeta', multa: 10, medida: null },
  { codigo: 'RETRASO_16_30', motivo: 'Retraso de 16 a 30 min', desde: 16, hasta: 30, multa: 3, medida: null },
  { codigo: 'RETRASO_31_60', motivo: 'Retraso de 31 a 60 min', desde: 31, hasta: 60, multa: 5, medida: 'Inmovilización' },
  { codigo: 'RETRASO_61_120', motivo: 'Retraso de 61 a 120 min', desde: 61, hasta: 120, multa: 10, medida: 'Inmovilización' },
  { codigo: 'RETRASO_121', motivo: 'Retraso de 121 min o más', desde: 121, hasta: Infinity, multa: 40, medida: 'Remolque con grúa' }
];

export const PIN_AGENTE = process.env.SIMERT_PIN_AGENTE || 'agente2026';
export const PIN_ADMIN = process.env.SIMERT_PIN_ADMIN || 'simert2026';
// Modo demo: ignora los horarios para poder presentar la app a cualquier hora.
export const DEMO_HORARIO = process.env.SIMERT_DEMO_HORARIO === '1';
export const MODO_PAGO = process.env.SIMERT_MODO_PAGO || 'simulado';
