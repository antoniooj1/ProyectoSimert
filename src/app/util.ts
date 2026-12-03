import { EstadoVehiculo } from './models/simert';

export const dinero = (n: number | null | undefined): string => `$${(n ?? 0).toFixed(2)}`;

export function reloj(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
}

export function duracion(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Igual que el servidor: autos ABC-1234 / ABC-123, motos AB-123C. */
export function normalizarPlaca(valor: string): string | null {
  const c = (valor || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^[A-Z]{3}\d{3,4}$/.test(c)) return `${c.slice(0, 3)}-${c.slice(3)}`;
  if (/^[A-Z]{2}\d{3}[A-Z]$/.test(c)) return `${c.slice(0, 2)}-${c.slice(2)}`;
  return null;
}

export const ETIQUETA_ESTADO: Record<EstadoVehiculo, string> = {
  vigente: 'Tiempo vigente',
  gracia: 'En tiempo de gracia',
  infraccion: 'Tiempo vencido',
  sin_pago: 'Sin pago registrado'
};

export const METODOS: Record<string, string> = {
  tarjeta: 'Tarjeta de débito/crédito',
  deuna: 'DeUna (QR)',
  transferencia: 'Transferencia bancaria'
};
