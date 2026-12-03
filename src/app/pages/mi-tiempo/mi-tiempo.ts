import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Icono } from '../../components/icono';
import { Vehiculo } from '../../models/simert';
import { ApiService, mensajeError } from '../../services/api.service';
import { AvisoService } from '../../services/aviso.service';
import { ETIQUETA_ESTADO, comoLlegar, cotizar, dinero, duracion, normalizarPlaca, opcionesTiempo, reloj } from '../../util';

@Component({
  selector: 'app-mi-tiempo',
  imports: [FormsModule, RouterLink, DatePipe, Icono],
  templateUrl: './mi-tiempo.html'
})
export class MiTiempo implements OnInit, OnDestroy {
  readonly api = inject(ApiService);
  readonly aviso = inject(AvisoService);
  private readonly router = inject(Router);

  readonly config = toSignal(this.api.config());
  placa = this.api.ultimaPlaca();
  readonly vehiculo = signal<Vehiculo | null>(null);
  readonly cargando = signal(false);
  readonly ampliando = signal(false);
  readonly error = signal('');
  readonly ahora = signal(Date.now());
  private readonly tic = window.setInterval(() => this.ahora.set(Date.now()), 1000);

  readonly restanteMs = computed(() => {
    const v = this.vehiculo();
    return v?.sesion?.vence ? Date.parse(v.sesion.vence) - this.ahora() : 0;
  });
  readonly enGracia = computed(() => {
    const g = this.config()?.graciaMin ?? 15;
    const r = this.restanteMs();
    return r <= 0 && r > -g * 60000;
  });
  readonly progreso = computed(() => {
    const s = this.vehiculo()?.sesion;
    if (!s?.inicio || !s.vence) return 0;
    const total = Date.parse(s.vence) - Date.parse(s.inicio);
    return Math.max(0, Math.min(100, (this.restanteMs() / total) * 100));
  });
  readonly ampliaciones = computed(() => {
    const v = this.vehiculo();
    const c = this.config();
    if (!v || !c || !(this.restanteMs() > 0 || this.enGracia())) return [];
    return opcionesTiempo(v.minutosDisponibles);
  });
  readonly tarifaHora = computed(() => {
    const zona = this.vehiculo()?.sesion?.zona;
    return this.config()?.zonas.find((z) => z.id === zona)?.tarifaHora ?? 0;
  });

  readonly reloj = reloj;
  readonly cotizar = cotizar;
  readonly dinero = dinero;
  readonly duracion = duracion;
  readonly etiquetas = ETIQUETA_ESTADO;
  readonly comoLlegar = comoLlegar;

  ngOnInit(): void {
    if (normalizarPlaca(this.placa)) this.buscar();
  }

  ngOnDestroy(): void {
    clearInterval(this.tic);
  }

  buscar(): void {
    this.error.set('');
    const placa = normalizarPlaca(this.placa);
    if (!placa) {
      this.error.set('Escribe una placa válida, por ejemplo LBC-1234.');
      return;
    }
    this.placa = placa;
    this.cargando.set(true);
    this.api.vehiculo(placa).subscribe({
      next: (v) => {
        this.vehiculo.set(v);
        this.cargando.set(false);
        if ((v.estado === 'vigente' || v.estado === 'gracia') && v.sesion) this.aviso.seguir(v.sesion);
      },
      error: (e) => {
        this.cargando.set(false);
        this.error.set(mensajeError(e));
      }
    });
  }

  elegir(placa: string): void {
    this.placa = placa;
    this.buscar();
  }

  ampliar(minutos: number): void {
    const s = this.vehiculo()?.sesion;
    if (!s) return;
    this.ampliando.set(true);
    this.error.set('');
    this.api.estacionar({ placa: s.placa, zona: s.zona, calle: s.calle, minutos }).subscribe({
      next: (r) => this.router.navigateByUrl(r.checkoutUrl),
      error: (e) => {
        this.ampliando.set(false);
        this.error.set(mensajeError(e, 'No se pudo ampliar el tiempo.'));
      }
    });
  }
}
