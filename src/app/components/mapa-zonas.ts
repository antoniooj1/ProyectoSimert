import {
  AfterViewInit, Component, ElementRef, OnDestroy, effect, input, output, viewChild
} from '@angular/core';
import * as L from 'leaflet';
import { Zona } from '../models/simert';

/** Mapa de OpenStreetMap con los polígonos de las zonas SIMERT. */
@Component({
  selector: 'app-mapa-zonas',
  template: `<div #mapa class="mapa" role="img" aria-label="Mapa de las zonas SIMERT de Loja"></div>
    <p class="mapa-nota">Límites aproximados para la demo.</p>`
})
export class MapaZonas implements AfterViewInit, OnDestroy {
  readonly zonas = input<Zona[]>([]);
  readonly seleccionada = input<string>('');
  readonly elegir = output<string>();

  private readonly contenedor = viewChild.required<ElementRef<HTMLDivElement>>('mapa');
  private mapa?: L.Map;
  private capas = new Map<string, L.Polygon>();

  constructor() {
    effect(() => this.dibujar(this.zonas(), this.seleccionada()));
  }

  ngAfterViewInit(): void {
    this.mapa = L.map(this.contenedor().nativeElement, { scrollWheelZoom: false }).setView([-3.99, -79.203], 14);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; colaboradores de OpenStreetMap'
    }).addTo(this.mapa);
    this.dibujar(this.zonas(), this.seleccionada());
  }

  ngOnDestroy(): void {
    this.mapa?.remove();
  }

  private dibujar(zonas: Zona[], sel: string): void {
    const mapa = this.mapa;
    if (!mapa) return;
    this.capas.forEach((c) => c.remove());
    this.capas.clear();
    for (const z of zonas) {
      const activa = z.id === sel;
      const capa = L.polygon(z.poligono, {
        color: z.color,
        weight: activa ? 4 : 2,
        fillOpacity: activa ? 0.3 : 0.12
      })
        .addTo(mapa)
        .bindTooltip(`${z.nombre}<br>${z.estado.abierta ? 'Cobro activo' : 'Fuera de horario'}`);
      capa.on('click', () => this.elegir.emit(z.id));
      this.capas.set(z.id, capa);
    }
    const capaSel = this.capas.get(sel);
    if (capaSel) mapa.fitBounds(capaSel.getBounds(), { padding: [24, 24], maxZoom: 16 });
  }
}
