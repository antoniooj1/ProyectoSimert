import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Icono } from '../../components/icono';
import { MapaZonas } from '../../components/mapa-zonas';
import { Disponibilidad } from '../../models/simert';
import { ApiService } from '../../services/api.service';
import { comoLlegar, nivelLibres } from '../../util';

@Component({
  selector: 'app-espacios',
  imports: [DatePipe, RouterLink, MapaZonas, Icono],
  template: `
    <section class="espacios">
      <header class="cabecera-pagina">
        <div>
          <h1>¿Dónde hay espacio?</h1>
          <p class="sub">Espacios libres estimados por calle. Se actualiza cada minuto.</p>
        </div>
        @if (datos(); as d) {
          <p class="actualizado"><app-icono nombre="reloj" [tam]="16" /> {{ d.actualizado | date: 'HH:mm' }}</p>
        }
      </header>

      @if (config(); as c) {
        <div class="segmentos zonas-tabs">
          @for (z of datos()?.zonas ?? []; track z.id) {
            <button type="button" [class.on]="zona() === z.id" (click)="zona.set(z.id)">
              <strong>Zona {{ z.id }}</strong>
              <small [class.cerrada]="!z.estado.abierta">{{ z.estado.abierta ? z.libres + ' de ' + z.espacios + ' libres' : 'Fuera de horario · gratis' }}</small>
            </button>
          }
        </div>

        <div class="espacios-grid">
          <div class="lista-calles tarjeta">
            @for (cl of calles(); track cl.calle) {
              <div class="calle" [attr.data-nivel]="nivel(cl.libres, cl.espacios)">
                <div class="calle-texto">
                  <strong>{{ cl.calle }}</strong>
                  <span>{{ cl.libres }} libres de {{ cl.espacios }}</span>
                </div>
                <div class="medidor" [attr.aria-label]="cl.libres + ' libres de ' + cl.espacios">
                  <span [style.width.%]="(cl.libres / cl.espacios) * 100"></span>
                </div>
                <a class="btn-mini" [href]="comoLlegar(cl.calle)" target="_blank" rel="noopener">
                  <app-icono nombre="ruta" [tam]="16" /> Ir
                </a>
              </div>
            } @empty {
              <p class="sub">Cargando calles…</p>
            }
          </div>
          <div class="lado">
            <app-mapa-zonas [zonas]="c.zonas" [seleccionada]="zona()" [libres]="libresPorZona()" [callesLibres]="infoCalles()"
              (elegir)="zona.set($event)" (elegirCalle)="zona.set($event.zona)" />
            <div class="tarjeta leyenda-niveles">
              <p><i data-nivel="alto"></i> Hay espacio</p>
              <p><i data-nivel="medio"></i> Pocos lugares</p>
              <p><i data-nivel="bajo"></i> Casi lleno</p>
              @if (datos()?.simulado) {
                <p class="fino">En la demostración la ocupación es simulada. En producción se calcula con los pagos activos y, si el Municipio lo decide, con sensores en cada espacio.</p>
              } @else {
                <p class="fino">Estimado con los pagos activos registrados en la app.</p>
              }
              <a class="btn-principal" routerLink="/">Pagar estacionamiento</a>
            </div>
          </div>
        </div>
      }
    </section>
  `
})
export class Espacios implements OnInit, OnDestroy {
  private readonly api = inject(ApiService);
  readonly config = toSignal(this.api.config());
  readonly datos = signal<Disponibilidad | null>(null);
  readonly zona = signal('A');
  private refresco = 0;

  readonly infoCalles = computed(() => {
    const r: Record<string, { libres: number; espacios: number }> = {};
    for (const z of this.datos()?.zonas ?? []) for (const c of z.calles) r[c.calle] = { libres: c.libres, espacios: c.espacios };
    return r;
  });
  readonly libresPorZona = computed(() => {
    const r: Record<string, number> = {};
    for (const z of this.datos()?.zonas ?? []) r[z.id] = z.libres;
    return r;
  });
  readonly calles = computed(() =>
    [...(this.datos()?.zonas.find((z) => z.id === this.zona())?.calles ?? [])].sort((a, b) => b.libres - a.libres)
  );

  readonly comoLlegar = comoLlegar;
  readonly nivel = nivelLibres;

  ngOnInit(): void {
    this.cargar();
    this.refresco = window.setInterval(() => this.cargar(), 60000);
  }

  ngOnDestroy(): void {
    clearInterval(this.refresco);
  }

  private cargar(): void {
    this.api.disponibilidad().subscribe({ next: (d) => this.datos.set(d), error: () => undefined });
  }
}
