import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, shareReplay } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  Config, Disponibilidad, Infraccion, VentasPunto, MetodoPago, Orden, Recibo, RespuestaEstacionar, Resumen, Sesion, Vehiculo
} from '../models/simert';

const PIN_AGENTE = 'simert.pin.agente';
const PIN_ADMIN = 'simert.pin.admin';
const PIN_PUNTO = 'simert.pin.punto';
const ULTIMA_PLACA = 'simert.placa';
const MIS_VEHICULOS = 'simert.vehiculos';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;
  private config$?: Observable<Config>;

  readonly pinAgente = signal(leer(PIN_AGENTE, sessionStorage));
  readonly pinAdmin = signal(leer(PIN_ADMIN, sessionStorage));
  readonly pinPunto = signal(leer(PIN_PUNTO, sessionStorage));
  /** Placas que el conductor guardó en este celular. */
  readonly misVehiculos = signal<string[]>(leerLista(MIS_VEHICULOS));

  // ---------- Público ----------
  config(): Observable<Config> {
    this.config$ ??= this.http.get<Config>(`${this.api}/config`).pipe(shareReplay(1));
    return this.config$;
  }

  estacionar(datos: { placa: string; zona: string; calle: string; minutos: number }) {
    guardar(ULTIMA_PLACA, datos.placa, localStorage);
    return this.http.post<RespuestaEstacionar>(`${this.api}/estacionar`, datos);
  }

  vehiculo(placa: string) {
    guardar(ULTIMA_PLACA, placa, localStorage);
    return this.http.get<Vehiculo>(`${this.api}/vehiculos/${encodeURIComponent(placa)}`);
  }

  recibo(id: string) {
    return this.http.get<Recibo>(`${this.api}/recibos/${encodeURIComponent(id)}`);
  }

  orden(ref: string) {
    return this.http.get<Orden>(`${this.api}/pagos/${encodeURIComponent(ref)}`);
  }

  confirmarPago(ref: string, metodo: MetodoPago) {
    return this.http.post<Recibo>(`${this.api}/pagos/${encodeURIComponent(ref)}/confirmar`, { metodo });
  }

  cancelarPago(ref: string) {
    return this.http.post<Orden>(`${this.api}/pagos/${encodeURIComponent(ref)}/cancelar`, {});
  }

  ultimaPlaca(): string {
    return leer(ULTIMA_PLACA, localStorage) || this.misVehiculos()[0] || '';
  }

  disponibilidad() {
    return this.http.get<Disponibilidad>(`${this.api}/disponibilidad`);
  }

  guardarVehiculo(placa: string): void {
    const lista = [placa, ...this.misVehiculos().filter((p) => p !== placa)].slice(0, 6);
    this.misVehiculos.set(lista);
    guardar(MIS_VEHICULOS, JSON.stringify(lista), localStorage);
  }

  quitarVehiculo(placa: string): void {
    const lista = this.misVehiculos().filter((p) => p !== placa);
    this.misVehiculos.set(lista);
    guardar(MIS_VEHICULOS, JSON.stringify(lista), localStorage);
  }

  // ---------- Punto SIMERT ----------
  entrarPunto(pin: string) {
    return this.http.post(`${this.api}/punto/login`, {}, { headers: cabecera(pin) });
  }

  recordarPunto(pin: string) {
    guardar(PIN_PUNTO, pin, sessionStorage);
    this.pinPunto.set(pin);
  }

  venderPunto(datos: { placa: string; zona: string; calle: string; minutos: number; vendedor: string }) {
    return this.http.post<Recibo>(`${this.api}/punto/ventas`, datos, { headers: cabecera(this.pinPunto()) });
  }

  ventasPunto(vendedor: string) {
    return this.http.get<VentasPunto>(`${this.api}/punto/ventas`, {
      headers: cabecera(this.pinPunto()),
      params: new HttpParams({ fromObject: { vendedor } })
    });
  }

  // ---------- Agente ----------
  entrarAgente(pin: string) {
    return this.http.post(`${this.api}/agente/login`, {}, { headers: cabecera(pin) });
  }

  recordarAgente(pin: string) {
    guardar(PIN_AGENTE, pin, sessionStorage);
    this.pinAgente.set(pin);
  }

  verificar(placa: string) {
    return this.http.get<Vehiculo>(`${this.api}/agente/verificar/${encodeURIComponent(placa)}`, {
      headers: cabecera(this.pinAgente())
    });
  }

  registrarInfraccion(datos: {
    placa: string; zona: string; calle: string; codigo: string; observacion: string; agente: string;
  }) {
    return this.http.post<Infraccion>(`${this.api}/agente/infracciones`, datos, {
      headers: cabecera(this.pinAgente())
    });
  }

  infraccionesDelDia() {
    return this.http.get<Infraccion[]>(`${this.api}/agente/infracciones`, { headers: cabecera(this.pinAgente()) });
  }

  // ---------- Municipio ----------
  entrarAdmin(pin: string) {
    return this.http.post(`${this.api}/admin/login`, {}, { headers: cabecera(pin) });
  }

  recordarAdmin(pin: string) {
    guardar(PIN_ADMIN, pin, sessionStorage);
    this.pinAdmin.set(pin);
  }

  resumen() {
    return this.http.get<Resumen>(`${this.api}/admin/resumen`, { headers: cabecera(this.pinAdmin()) });
  }

  sesiones(filtros: { q: string; zona: string; estado: string }) {
    return this.http.get<Sesion[]>(`${this.api}/admin/sesiones`, {
      headers: cabecera(this.pinAdmin()),
      params: new HttpParams({ fromObject: filtros })
    });
  }

  infracciones(filtros: { q: string; estado: string }) {
    return this.http.get<Infraccion[]>(`${this.api}/admin/infracciones`, {
      headers: cabecera(this.pinAdmin()),
      params: new HttpParams({ fromObject: filtros })
    });
  }

  anular(id: string) {
    return this.http.post<Infraccion>(`${this.api}/admin/infracciones/${encodeURIComponent(id)}/anular`, {}, {
      headers: cabecera(this.pinAdmin())
    });
  }
}

/** Mensaje legible de un error del API. */
export function mensajeError(err: unknown, porDefecto = 'No se pudo completar la operación.'): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) return 'Sin conexión con el servidor del SIMERT.';
    const e = err.error as { error?: string } | null;
    return e?.error || porDefecto;
  }
  return porDefecto;
}

function cabecera(pin: string): HttpHeaders {
  return new HttpHeaders({ 'x-simert-pin': pin });
}

function leer(clave: string, almacen: Storage): string {
  try {
    return almacen.getItem(clave) || '';
  } catch {
    return '';
  }
}

function leerLista(clave: string): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(clave) || '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function guardar(clave: string, valor: string, almacen: Storage): void {
  try {
    almacen.setItem(clave, valor);
  } catch {
    /* almacenamiento no disponible */
  }
}
