import { Injectable, computed, inject, signal } from '@angular/core';
import { Sesion } from '../models/simert';
import { ApiService } from './api.service';

const ANTICIPO_MIN = 10;

/**
 * Sigue el estacionamiento activo del conductor en este celular:
 * reloj compartido, aviso 10 minutos antes de que venza y al vencer.
 */
@Injectable({ providedIn: 'root' })
export class AvisoService {
  private readonly api = inject(ApiService);

  readonly ahora = signal(Date.now());
  readonly activa = signal<Sesion | null>(null);
  readonly alerta = signal('');
  readonly permiso = signal<NotificationPermission | 'no-disponible'>(
    typeof Notification === 'undefined' ? 'no-disponible' : Notification.permission
  );

  readonly restanteMs = computed(() => {
    const s = this.activa();
    return s?.vence ? Date.parse(s.vence) - this.ahora() : 0;
  });

  private timers: number[] = [];

  constructor() {
    window.setInterval(() => this.ahora.set(Date.now()), 1000);
  }

  /** Busca si la última placa usada tiene tiempo vigente y empieza a seguirla. */
  cargar(): void {
    const placa = this.api.ultimaPlaca();
    if (!placa) return;
    this.api.vehiculo(placa).subscribe({
      next: (v) => (v.estado === 'vigente' || v.estado === 'gracia') && v.sesion ? this.seguir(v.sesion) : this.soltar(),
      error: () => this.soltar()
    });
  }

  seguir(sesion: Sesion): void {
    this.soltar();
    this.activa.set(sesion);
    if (!sesion.vence) return;
    const vence = Date.parse(sesion.vence);
    const programar = (cuando: number, texto: string) => {
      const espera = cuando - Date.now();
      if (espera > 0) this.timers.push(window.setTimeout(() => this.avisar(texto), espera));
    };
    programar(vence - ANTICIPO_MIN * 60000, `Tu tiempo en ${sesion.calle} vence en ${ANTICIPO_MIN} minutos.`);
    programar(vence, `Tu tiempo venció. Tienes 15 minutos de gracia para ampliarlo.`);
  }

  soltar(): void {
    this.timers.forEach((t) => clearTimeout(t));
    this.timers = [];
    this.activa.set(null);
  }

  async pedirPermiso(): Promise<void> {
    if (typeof Notification === 'undefined') return;
    try {
      this.permiso.set(await Notification.requestPermission());
    } catch {
      this.permiso.set('denied');
    }
  }

  cerrarAlerta(): void {
    this.alerta.set('');
  }

  private avisar(texto: string): void {
    this.alerta.set(texto);
    try {
      navigator.vibrate?.([200, 100, 200]);
      if (this.permiso() === 'granted') {
        new Notification('SIMERT Loja', { body: texto, icon: '/icono-192.png', tag: 'simert-tiempo' });
      }
    } catch {
      /* el aviso dentro de la app es suficiente */
    }
  }
}
