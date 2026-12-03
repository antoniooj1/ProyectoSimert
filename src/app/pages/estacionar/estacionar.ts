import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Icono } from '../../components/icono';
import { MapaZonas } from '../../components/mapa-zonas';
import { Disponibilidad } from '../../models/simert';
import { ApiService, mensajeError } from '../../services/api.service';
import { AvisoService } from '../../services/aviso.service';
import { comoLlegar, cotizar, dinero, duracion, normalizarPlaca, opcionesTiempo, reloj } from '../../util';

@Component({
  selector: 'app-estacionar',
  imports: [FormsModule, RouterLink, DatePipe, MapaZonas, Icono],
  templateUrl: './estacionar.html'
})
export class Estacionar implements OnInit, OnDestroy {
  readonly api = inject(ApiService);
  readonly aviso = inject(AvisoService);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  /** Llegó escaneando el QR del letrero de la cuadra: zona y calle ya vienen puestas. */
  readonly desdeQr = signal(false);
  readonly otroVehiculo = signal(false);

  readonly config = toSignal(this.api.config());
  readonly disponibilidad = signal<Disponibilidad | null>(null);

  readonly placa = signal(this.api.ultimaPlaca());
  recordar = true;
  readonly zona = signal('A');
  readonly calle = signal('');
  referencia = '';
  readonly minutos = signal(60);
  readonly enviando = signal(false);
  readonly error = signal('');
  private refresco = 0;

  readonly zonaActual = computed(() => this.config()?.zonas.find((z) => z.id === this.zona()));
  readonly zonaDisp = computed(() => this.disponibilidad()?.zonas.find((z) => z.id === this.zona()));
  readonly libresPorCalle = computed(() => {
    const mapa = new Map<string, number>();
    for (const c of this.zonaDisp()?.calles ?? []) mapa.set(c.calle, c.libres);
    return mapa;
  });
  readonly infoCalles = computed(() => {
    const r: Record<string, { libres: number; espacios: number }> = {};
    for (const z of this.disponibilidad()?.zonas ?? []) for (const c of z.calles) r[c.calle] = { libres: c.libres, espacios: c.espacios };
    return r;
  });
  readonly libresPorZona = computed(() => {
    const r: Record<string, number> = {};
    for (const z of this.disponibilidad()?.zonas ?? []) r[z.id] = z.libres;
    return r;
  });
  readonly sugeridas = computed(() =>
    [...(this.zonaDisp()?.calles ?? [])].sort((a, b) => b.libres - a.libres).slice(0, 4)
  );
  readonly opciones = computed(() => opcionesTiempo(this.zonaActual()?.maxMin ?? 0));
  readonly total = computed(() => {
    const z = this.zonaActual();
    return z ? cotizar(this.minutos(), z.tarifaHora, this.config()?.fraccionMin) : 0;
  });
  readonly placaValida = computed(() => normalizarPlaca(this.placa()) !== null);
  readonly activa = computed(() => {
    const s = this.aviso.activa();
    const g = (this.config()?.graciaMin ?? 15) * 60000;
    return s && this.aviso.restanteMs() > -g ? s : null;
  });
  readonly progreso = computed(() => {
    const s = this.activa();
    if (!s?.inicio || !s.vence) return 0;
    const total = Date.parse(s.vence) - Date.parse(s.inicio);
    return Math.max(0, Math.min(100, (this.aviso.restanteMs() / total) * 100));
  });

  readonly dinero = dinero;
  readonly duracion = duracion;
  readonly reloj = reloj;
  readonly comoLlegar = comoLlegar;

  ngOnInit(): void {
    const q = this.ruta.snapshot.queryParamMap;
    const zona = (q.get('zona') || '').toUpperCase();
    const calle = q.get('calle') || '';
    if (zona === 'A' || zona === 'B') {
      this.zona.set(zona);
      if (calle) {
        this.calle.set(calle);
        this.desdeQr.set(true);
      }
      if (this.minutos() > (zona === 'A' ? 120 : 180)) this.minutos.set(60);
    }
    this.cargarDisponibilidad();
    this.refresco = window.setInterval(() => this.cargarDisponibilidad(), 60000);
  }

  ngOnDestroy(): void {
    clearInterval(this.refresco);
  }

  hasta(min: number): Date {
    return new Date(this.aviso.ahora() + min * 60000);
  }

  elegirZona(id: string): void {
    this.zona.set(id);
    this.calle.set('');
    const max = this.config()?.zonas.find((z) => z.id === id)?.maxMin ?? 0;
    if (this.minutos() > max) this.minutos.set(max);
  }

  /** Tocar una calle en el mapa la elige en el formulario. */
  tocarCalle(e: { zona: string; calle: string }): void {
    if (e.zona !== this.zona()) this.elegirZona(e.zona);
    this.calle.set(e.calle);
  }

  pagar(): void {
    this.error.set('');
    const placa = normalizarPlaca(this.placa());
    if (!placa) {
      this.error.set('Escribe una placa válida, por ejemplo LBC-1234 (moto: AB-123C).');
      return;
    }
    if (!this.calle()) {
      this.error.set('Elige la calle donde dejaste el vehículo.');
      return;
    }
    const ref = this.referencia.trim();
    const calle = ref ? `${this.calle()} ${ref}` : this.calle();
    this.placa.set(placa);
    if (this.recordar) this.api.guardarVehiculo(placa);
    this.enviando.set(true);
    this.api.estacionar({ placa, zona: this.zona(), calle, minutos: this.minutos() }).subscribe({
      next: (r) => this.router.navigateByUrl(r.checkoutUrl),
      error: (e) => {
        this.enviando.set(false);
        this.error.set(mensajeError(e, 'No se pudo iniciar el pago.'));
      }
    });
  }

  private cargarDisponibilidad(): void {
    this.api.disponibilidad().subscribe({ next: (d) => this.disponibilidad.set(d), error: () => undefined });
  }
}
