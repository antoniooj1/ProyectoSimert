import {
  AfterViewInit, Component, ElementRef, OnDestroy, effect, input, output, viewChild
} from '@angular/core';
import * as L from 'leaflet';
import { Zona } from '../models/simert';

/** Mapa base limpio (CARTO Voyager sobre OpenStreetMap) con las zonas SIMERT y sus espacios libres. */
@Component({
  selector: 'app-mapa-zonas',
  template: `<div class="mapa-marco">
      <div #mapa class="mapa" role="img" aria-label="Mapa de las zonas SIMERT de Loja"></div>
      <div class="mapa-leyenda">
        @for (z of zonas(); track z.id) {
          <button type="button" [class.on]="z.id === seleccionada()" (click)="elegir.emit(z.id)">
            <i [style.background]="z.color"></i> Zona {{ z.id }}
          </button>
        }
      </div>
    </div>
    <p class="mapa-nota">Límites aproximados para la demostración.</p>`
})
export class MapaZonas implements AfterViewInit, OnDestroy {
  readonly zonas = input<Zona[]>([]);
  readonly seleccionada = input<string>('');
  /** Espacios libres por zona, para la etiqueta sobre el mapa. */
  readonly libres = input<Record<string, number>>({});
  readonly elegir = output<string>();

  private readonly contenedor = viewChild.required<ElementRef<HTMLDivElement>>('mapa');
  private mapa?: L.Map;
  private capas: L.Layer[] = [];

  constructor() {
    effect(() => this.dibujar(this.zonas(), this.seleccionada(), this.libres()));
  }

  ngAfterViewInit(): void {
    this.mapa = L.map(this.contenedor().nativeElement, {
      scrollWheelZoom: false,
      zoomControl: false,
      attributionControl: true
    }).setView([-3.995, -79.203], 14);
    this.mapa.attributionControl.setPrefix(false);
    L.control.zoom({ position: 'bottomright' }).addTo(this.mapa);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      subdomains: 'abcd',
      maxZoom: 19,
      attribution: '© OpenStreetMap · © CARTO'
    }).addTo(this.mapa);
    this.dibujar(this.zonas(), this.seleccionada(), this.libres());
  }

  ngOnDestroy(): void {
    this.mapa?.remove();
  }

  private dibujar(zonas: Zona[], sel: string, libres: Record<string, number>): void {
    const mapa = this.mapa;
    if (!mapa) return;
    this.capas.forEach((c) => c.remove());
    this.capas = [];
    for (const z of zonas) {
      const activa = z.id === sel;
      const poligono = L.polygon(z.poligono, {
        color: z.color,
        weight: activa ? 3 : 2,
        opacity: activa ? 0.95 : 0.6,
        dashArray: activa ? undefined : '6 6',
        fillColor: z.color,
        fillOpacity: activa ? 0.16 : 0.07,
        lineJoin: 'round'
      }).addTo(mapa);
      poligono.on('click', () => this.elegir.emit(z.id));

      const n = libres[z.id];
      const etiqueta = L.marker(poligono.getBounds().getCenter(), {
        icon: L.divIcon({
          className: '',
          html:
            `<div class="zona-etiqueta${activa ? ' activa' : ''}" style="--zona:${z.color}">` +
            `<strong>Zona ${z.id}</strong>` +
            (n !== undefined ? `<span>${n} libres</span>` : '') +
            `</div>`,
          iconSize: [0, 0]
        }),
        keyboard: false
      }).addTo(mapa);
      etiqueta.on('click', () => this.elegir.emit(z.id));
      this.capas.push(poligono, etiqueta);
    }
    const capaSel = zonas.find((z) => z.id === sel);
    if (capaSel) mapa.flyToBounds(L.latLngBounds(capaSel.poligono), { padding: [40, 40], maxZoom: 15, duration: 0.6 });
  }
}
