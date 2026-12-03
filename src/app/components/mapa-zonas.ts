import {
  AfterViewInit, Component, ElementRef, OnDestroy, effect, input, output, viewChild
} from '@angular/core';
import * as L from 'leaflet';
import { Zona } from '../models/simert';
import { nivelLibres } from '../util';
import BASE from './mapa-base.json';

/** Decodifica una polilínea codificada (algoritmo de Google, precisión 5). */
function decodificar(cadena: string): L.LatLngTuple[] {
  const puntos: L.LatLngTuple[] = [];
  let i = 0, lat = 0, lng = 0;
  const leer = () => {
    let r = 0, s = 0, b: number;
    do { b = cadena.charCodeAt(i++) - 63; r |= (b & 0x1f) << s; s += 5; } while (b >= 0x20);
    return r & 1 ? ~(r >> 1) : r >> 1;
  };
  while (i < cadena.length) {
    lat += leer();
    lng += leer();
    puntos.push([lat / 1e5, lng / 1e5]);
  }
  return puntos;
}

/** Mapa base propio (OpenStreetMap simplificado): calles, río y parques de Loja. */
/** Factor de grosor de las líneas según el zoom (más finas al alejarse). */
function grosor(zoom: number): number {
  return Math.min(1.35, Math.max(0.4, Math.pow(2, (zoom - 16.5) * 0.75)));
}

const CAPA_BASE = {
  mayores: (BASE.mayores as string[]).map(decodificar),
  calles: (BASE.calles as string[]).map(decodificar),
  rio: (BASE.rio as string[]).map(decodificar),
  parques: (BASE.parques as string[]).map(decodificar)
};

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
      zoomDelta: 0.5,
      minZoom: 14,
      maxZoom: 18.5,
      maxBounds: L.latLngBounds([-4.016, -79.222], [-3.956, -79.184]),
      maxBoundsViscosity: 0.8,
      preferCanvas: false
    }).setView([-3.998, -79.2026], 16);
    this.mapa.attributionControl.setPrefix(false);
    L.control.zoom({ position: 'bottomright' }).addTo(this.mapa);
    this.mapa.attributionControl.addAttribution('© colaboradores de OpenStreetMap');
    this.dibujarBase(this.mapa);
    this.dibujar();
  }

  /** Fondo limpio estilo app de mapas, dibujado en canvas para que sea liviano. */
  private dibujarBase(mapa: L.Map): void {
    const lienzo = L.canvas({ padding: 0.5 });
    const base: [L.Polyline, number][] = [];
    const capa = (lineas: L.LatLngTuple[][], o: L.PolylineOptions) =>
      base.push([L.polyline(lineas, { renderer: lienzo, interactive: false, lineCap: 'round', lineJoin: 'round', ...o }).addTo(mapa), o.weight ?? 3]);
    L.polygon(CAPA_BASE.parques, {
      renderer: lienzo, interactive: false, stroke: false, fillColor: '#cfe9d2', fillOpacity: 1
    }).addTo(mapa);
    capa(CAPA_BASE.rio, { color: '#a7d0f0', weight: 6 });
    capa(CAPA_BASE.calles, { color: '#dde3eb', weight: 7 });
    capa(CAPA_BASE.mayores, { color: '#d3dae4', weight: 11 });
    capa(CAPA_BASE.calles, { color: '#ffffff', weight: 5 });
    capa(CAPA_BASE.mayores, { color: '#ffffff', weight: 8.5 });
    const ajustar = () => {
      const k = grosor(mapa.getZoom());
      for (const [linea, peso] of base) linea.setStyle({ weight: peso * k });
    };
    ajustar();
    mapa.on('zoomend', () => {
      ajustar();
      this.dibujar();
    });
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
    const k = grosor(mapa.getZoom());
    const bordes: L.Layer[] = [];
    const lineas: L.Layer[] = [];
    const arriba: L.Layer[] = [];

    for (const z of zonas) {
      const activa = z.id === sel;
      // Contorno discreto de la zona
      const contorno = L.polygon(z.poligono, {
        color: '#0b2a5b',
        weight: activa ? 2 : 1.5,
        opacity: activa ? 0.35 : 0.18,
        fillColor: '#1d4ed8',
        fillOpacity: activa ? 0.06 : 0.03,
        interactive: false
      }).addTo(mapa);
      this.capas.push(contorno);

      // Calles pintadas según disponibilidad (se agregan al mapa al final, en orden)
      for (const [nombre, tramos] of Object.entries(z.trazos ?? {})) {
        const d = info[nombre];
        const color = d ? COLOR_NIVEL[nivelLibres(d.libres, d.espacios)] : z.color;
        const elegida = activa && nombre === calleSel;
        const borde = L.polyline(tramos, {
          color: elegida ? '#0b2a5b' : '#ffffff',
          weight: (elegida ? 12 : 8.5) * k,
          opacity: 1,
          lineCap: 'round',
          lineJoin: 'round',
          interactive: false
        });
        const linea = L.polyline(tramos, {
          color,
          weight: (elegida ? 7 : 5) * k,
          opacity: activa ? 1 : 0.7,
          lineCap: 'round',
          lineJoin: 'round'
        }).bindTooltip(d ? `<strong>${nombre}</strong><br>${d.libres} de ${d.espacios} libres` : `<strong>${nombre}</strong>`, {
          sticky: true,
          direction: 'top',
          className: 'mapa-tooltip'
        });
        linea.on('click', () => this.elegirCalle.emit({ zona: z.id, calle: nombre }));
        (elegida ? arriba : bordes).push(borde);
        (elegida ? arriba : lineas).push(linea);
      }
    }

    // Primero todos los bordes blancos, luego los colores: así las calles no se cortan entre sí
    for (const capa of [...bordes, ...lineas, ...arriba]) {
      capa.addTo(mapa);
      this.capas.push(capa);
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
