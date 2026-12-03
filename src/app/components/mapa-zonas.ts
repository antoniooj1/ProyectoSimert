import {
  AfterViewInit, Component, ElementRef, OnDestroy, effect, input, output, viewChild
} from '@angular/core';
import * as L from 'leaflet';
import { Zona } from '../models/simert';
import { nivelLibres } from '../util';

export interface InfoCalle {
  libres: number;
  espacios: number;
}

const COLOR_NIVEL = { alto: '#12a150', medio: '#f0a100', bajo: '#d92d35' } as const;

/**
 * Mapa de las zonas SIMERT: cada calle tarifada se dibuja con su trazado real
 * y se pinta según sus espacios libres. Tocar una calle la elige.
 */
@Component({
  selector: 'app-mapa-zonas',
  template: `<div class="mapa-marco">
      <div #mapa class="mapa" role="img" aria-label="Mapa de las calles SIMERT de Loja con sus espacios libres"></div>
      <div class="mapa-leyenda">
        @for (z of zonas(); track z.id) {
          <button type="button" [class.on]="z.id === seleccionada()" (click)="elegir.emit(z.id)">
            Zona {{ z.id }}
            @if (libres()[z.id] !== undefined) { <small>{{ libres()[z.id] }} libres</small> }
          </button>
        }
      </div>
      <div class="mapa-semaforo" aria-hidden="true">
        <span><i class="alto"></i>Hay espacio</span>
        <span><i class="medio"></i>Pocos</span>
        <span><i class="bajo"></i>Lleno</span>
      </div>
    </div>`
})
export class MapaZonas implements AfterViewInit, OnDestroy {
  readonly zonas = input<Zona[]>([]);
  readonly seleccionada = input<string>('');
  /** Espacios libres por zona (etiqueta) y por calle (color de cada calle). */
  readonly libres = input<Record<string, number>>({});
  readonly callesLibres = input<Record<string, InfoCalle>>({});
  readonly calle = input<string>('');
  readonly elegir = output<string>();
  readonly elegirCalle = output<{ zona: string; calle: string }>();

  private readonly contenedor = viewChild.required<ElementRef<HTMLDivElement>>('mapa');
  private mapa?: L.Map;
  private capas: L.Layer[] = [];
  private zonaEnfocada = '';

  constructor() {
    effect(() => this.dibujar());
  }

  ngAfterViewInit(): void {
    this.mapa = L.map(this.contenedor().nativeElement, {
      scrollWheelZoom: false,
      zoomControl: false,
      attributionControl: true,
      zoomSnap: 0.25,
      zoomDelta: 0.5
    }).setView([-3.998, -79.2026], 16);
    this.mapa.attributionControl.setPrefix(false);
    L.control.zoom({ position: 'bottomright' }).addTo(this.mapa);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      className: 'mapa-base',
      attribution: '© colaboradores de OpenStreetMap'
    }).addTo(this.mapa);
    this.dibujar();
  }

  ngOnDestroy(): void {
    this.mapa?.remove();
  }

  private dibujar(): void {
    const zonas = this.zonas();
    const sel = this.seleccionada();
    const info = this.callesLibres();
    const calleSel = this.calle();
    const mapa = this.mapa;
    if (!mapa) return;
    this.capas.forEach((c) => c.remove());
    this.capas = [];

    for (const z of zonas) {
      const activa = z.id === sel;
      // Contorno discreto de la zona
      const contorno = L.polygon(z.poligono, {
        color: '#0b2a5b',
        weight: 1.5,
        opacity: activa ? 0.55 : 0.3,
        dashArray: '4 6',
        fillColor: '#0b2a5b',
        fillOpacity: activa ? 0.04 : 0.02,
        interactive: false
      }).addTo(mapa);
      this.capas.push(contorno);

      // Calles pintadas según disponibilidad
      for (const [nombre, tramos] of Object.entries(z.trazos ?? {})) {
        const d = info[nombre];
        const color = d ? COLOR_NIVEL[nivelLibres(d.libres, d.espacios)] : z.color;
        const elegida = activa && nombre === calleSel;
        const borde = L.polyline(tramos, {
          color: elegida ? '#0b2a5b' : '#ffffff',
          weight: elegida ? 13 : 9,
          opacity: 0.95,
          lineCap: 'round',
          lineJoin: 'round',
          interactive: false
        }).addTo(mapa);
        const linea = L.polyline(tramos, {
          color,
          weight: elegida ? 8 : 6,
          opacity: activa ? 1 : 0.75,
          lineCap: 'round',
          lineJoin: 'round'
        })
          .addTo(mapa)
          .bindTooltip(d ? `<strong>${nombre}</strong><br>${d.libres} de ${d.espacios} libres` : `<strong>${nombre}</strong>`, {
            sticky: true,
            direction: 'top',
            className: 'mapa-tooltip'
          });
        linea.on('click', () => this.elegirCalle.emit({ zona: z.id, calle: nombre }));
        this.capas.push(borde, linea);
      }

    }

    const zonaSel = zonas.find((z) => z.id === sel);
    if (zonaSel && this.zonaEnfocada !== sel) {
      this.zonaEnfocada = sel;
      mapa.flyToBounds(L.latLngBounds(zonaSel.poligono), {
        paddingTopLeft: [12, 54],
        paddingBottomRight: [44, 40],
        maxZoom: 17,
        duration: 0.6
      });
    }
  }
}
