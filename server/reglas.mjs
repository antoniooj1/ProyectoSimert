import {
  DEMO_HORARIO, FRACCION_MIN, GRACIA_MIN, OFFSET_HORAS, SANCIONES, SIN_PAGO_DESPUES_MIN, TZ
} from './config.mjs';

const DIAS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const fmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

export const round2 = (n) => Math.round(n * 100) / 100;
const aMin = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** Día de la semana (0 = domingo) y minuto del día en hora de Ecuador. */
export function partesLocales(date) {
  const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, x.value]));
  return { dia: DIAS[p.weekday], minutos: Number(p.hour) * 60 + Number(p.minute) };
}

/** Inicio del día de hoy (hora de Ecuador) como Date en UTC. */
export function inicioDelDia(now) {
  const ms = OFFSET_HORAS * 3600 * 1000;
  const local = new Date(now.getTime() + ms);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() - ms);
}

export function horaLocal(date) {
  return new Date(date.getTime() + OFFSET_HORAS * 3600 * 1000).getUTCHours();
}

export function estadoZona(zona, now = new Date()) {
  if (DEMO_HORARIO) return { abierta: true, minutosParaCierre: 24 * 60, cierra: null };
  const { dia, minutos } = partesLocales(now);
  const tramo = zona.horario.find(
    (t) => t.dias.includes(dia) && minutos >= aMin(t.desde) && minutos < aMin(t.hasta)
  );
  if (!tramo) return { abierta: false, minutosParaCierre: 0, cierra: null };
  return { abierta: true, minutosParaCierre: aMin(tramo.hasta) - minutos, cierra: tramo.hasta };
}

/** Precio de un tiempo en una zona: tarifa por hora, cobrada por fracciones de 15 min y redondeada al centavo hacia arriba. */
export function cotizar(minutos, tarifaHora) {
  const fracciones = Math.ceil(minutos / FRACCION_MIN);
  return Math.ceil(((fracciones * FRACCION_MIN) / 60) * tarifaHora * 100 - 1e-9) / 100;
}

export function sancion(codigo) {
  return SANCIONES.find((s) => s.codigo === codigo) || null;
}

export function sancionPorRetraso(minutos) {
  return SANCIONES.find((s) => s.desde != null && minutos >= s.desde && minutos <= s.hasta) || null;
}

/**
 * Estado de un vehículo para el agente de control.
 * @param {{vence: string} | null} sesion  última sesión pagada de la placa
 */
export function evaluarVehiculo(sesion, now = new Date()) {
  if (!sesion) {
    return { estado: 'sin_pago', minutosRetraso: null, restanteMs: 0, sancion: sancion('SIN_TARJETA') };
  }
  const diff = now.getTime() - Date.parse(sesion.vence);
  if (diff < 0) return { estado: 'vigente', minutosRetraso: 0, restanteMs: -diff, sancion: null };
  const retraso = Math.floor(diff / 60000);
  if (retraso <= GRACIA_MIN) {
    return { estado: 'gracia', minutosRetraso: retraso, restanteMs: 0, sancion: null };
  }
  if (retraso > SIN_PAGO_DESPUES_MIN) {
    return { estado: 'sin_pago', minutosRetraso: retraso, restanteMs: 0, sancion: sancion('SIN_TARJETA') };
  }
  return { estado: 'infraccion', minutosRetraso: retraso, restanteMs: 0, sancion: sancionPorRetraso(retraso) };
}

/** Placas de Ecuador: autos ABC-1234 / ABC-123, motos AB-123C. */
export function normalizarPlaca(valor) {
  const c = String(valor || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^[A-Z]{3}\d{3,4}$/.test(c)) return `${c.slice(0, 3)}-${c.slice(3)}`;
  if (/^[A-Z]{2}\d{3}[A-Z]$/.test(c)) return `${c.slice(0, 2)}-${c.slice(2)}`;
  return null;
}
