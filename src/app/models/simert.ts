export type EstadoVehiculo = 'vigente' | 'gracia' | 'infraccion' | 'sin_pago';
export type MetodoPago = 'ahorita' | 'deuna' | 'tarjeta' | 'transferencia' | 'efectivo';

export interface Tramo {
  dias: number[];
  desde: string;
  hasta: string;
}

export interface EstadoZona {
  abierta: boolean;
  minutosParaCierre: number;
  cierra: string | null;
}

export interface Zona {
  id: string;
  nombre: string;
  limites: string;
  horarioTexto: string;
  horario: Tramo[];
  tarifaHora: number;
  maxMin: number;
  calles: string[];
  color: string;
  poligono: [number, number][];
  /** Trazado de cada calle tarifada: tramos de puntos [lat, lng]. */
  trazos: Record<string, [number, number][][]>;
  estado: EstadoZona;
}

export interface Sancion {
  codigo: string;
  motivo: string;
  multa: number;
  porcentaje: number;
  medida: string | null;
  desde?: number;
  hasta?: number | null;
}

export interface Config {
  fraccionMin: number;
  maxMin: number;
  graciaMin: number;
  rotacionMin: number;
  sbu: number;
  metodosPago: MetodoPago[];
  comisionPunto: number;
  modoPago: string;
  demo: boolean;
  sanciones: Sancion[];
  zonas: Zona[];
}

export interface Sesion {
  id: string;
  recibo: string;
  placa: string;
  zona: string;
  calle: string;
  minutos: number;
  monto: number;
  estado: 'pendiente' | 'pagado' | 'fallido';
  metodo: MetodoPago | null;
  extension_de: string | null;
  inicio: string | null;
  vence: string | null;
  creado: string;
  pagado: string | null;
  vendedor?: string | null;
  situacion?: 'vigente' | 'gracia' | 'vencido' | 'fallido';
}

export interface Infraccion {
  id: string;
  numero: string;
  placa: string;
  zona: string;
  calle: string;
  codigo: string;
  motivo: string;
  multa: number;
  medida: string | null;
  minutos_retraso: number | null;
  agente: string;
  observacion: string | null;
  estado: 'pendiente' | 'pagada' | 'anulada';
  metodo: MetodoPago | null;
  creado: string;
  pagado: string | null;
}

export interface Vehiculo {
  placa: string;
  estado: EstadoVehiculo;
  minutosRetraso: number | null;
  restanteMs: number;
  sancion: Sancion | null;
  sesion: Sesion | null;
  maxMinZona: number;
  minutosEnZona: number;
  minutosDisponibles: number;
  vuelveDesde: string | null;
  historial: Sesion[];
  multas: Infraccion[];
}

export interface RespuestaEstacionar {
  sesion: Sesion;
  ampliacion: boolean;
  checkoutUrl: string;
}

export interface Orden {
  ref: string;
  tipo: 'sesion' | 'multa';
  placa: string;
  monto: number;
  concepto: string;
  estado: string;
  pagado: boolean;
}

export type Recibo = { tipo: 'sesion'; datos: Sesion } | { tipo: 'multa'; datos: Infraccion };

export interface Resumen {
  porMetodo: Record<string, number>;
  recaudadoTiempo: number;
  recaudadoMultas: number;
  transacciones: number;
  activos: number;
  porVencer: number;
  enGracia: number;
  infraccionesHoy: number;
  multasPendientes: number;
  montoPendiente: number;
  zonas: { id: string; nombre: string; estado: EstadoZona; activos: number; recaudado: number }[];
  porHora: { hora: number; tiempo: number; multas: number }[];
}

export interface CalleDisponible {
  calle: string;
  espacios: number;
  ocupados: number;
  libres: number;
}

export interface ZonaDisponible {
  id: string;
  nombre: string;
  estado: EstadoZona;
  espacios: number;
  libres: number;
  calles: CalleDisponible[];
}

export interface Disponibilidad {
  actualizado: string;
  simulado: boolean;
  zonas: ZonaDisponible[];
}

export interface VentasPunto {
  vendedor: string;
  ventas: Sesion[];
  total: number;
  comision: number;
  porcentaje: number;
}
