import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Íconos de línea propios (24×24, trazo 2). */
const ICONOS: Record<string, string> = {
  pagar: 'M3 7h18v10H3zM3 11h18M7 15h3',
  reloj: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  multa: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h4',
  mapa: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14',
  pin: 'M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21zM12 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  carro: 'M5 16V11l2-5h10l2 5v5M3 16h18v3H3zM7 19v1M17 19v1M5 11h14M7.5 13.5h.01M16.5 13.5h.01',
  campana: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4',
  escudo: 'M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6zM9 12l2 2 4-4',
  edificio: 'M4 21V8l8-5 8 5v13M4 21h16M9 21v-5h6v5M8 11h.01M12 11h.01M16 11h.01',
  mas: 'M12 5v14M5 12h14',
  cerrar: 'M6 6l12 12M18 6 6 18',
  check: 'M5 12.5 10 17 19 7',
  compartir: 'M12 4v11M8 8l4-4 4 4M5 13v6h14v-6',
  ruta: 'M5 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM7 17h7a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h7',
  grafico: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  alerta: 'M12 3 2 20h20zM12 10v4M12 17h.01',
  celular: 'M7 2h10v20H7zM11 18h2',
  tiempo: 'M12 6v6l4 2M4 12a8 8 0 1 0 16 0 8 8 0 0 0-16 0z',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2M14 18h2M18 18h2v2',
  flecha: 'M5 12h14M13 6l6 6-6 6',
  dinero: 'M12 3v18M16 7.5c0-1.9-1.8-3-4-3s-4 1.1-4 3 1.8 2.6 4 3 4 1.2 4 3.2-1.8 3.3-4 3.3-4-1.3-4-3.3'
};

@Component({
  selector: 'app-icono',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<svg [attr.width]="tam()" [attr.height]="tam()" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path [attr.d]="d()" /></svg>`,
  host: { class: 'icono' }
})
export class Icono {
  readonly nombre = input.required<string>();
  readonly tam = input(22);
  readonly d = computed(() => ICONOS[this.nombre()] ?? '');
}
