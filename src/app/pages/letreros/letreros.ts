import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import * as QRCode from 'qrcode';
import { Icono } from '../../components/icono';
import { ApiService } from '../../services/api.service';
import { dinero, duracion } from '../../util';

interface Letrero {
  zona: string;
  calle: string;
  url: string;
  qr: string;
}

/**
 * Letreros con QR para cada cuadra. El conductor lo escanea con la cámara del celular
 * y paga en la web, con la zona y la calle ya puestas: no necesita descargar ninguna app.
 */
@Component({
  selector: 'app-letreros',
  imports: [FormsModule, Icono],
  template: `
    <section class="no-imprimir cabecera-letreros">
      <div>
        <h1>Letreros con QR por cuadra</h1>
        <p class="sub">Se imprimen y se colocan en cada cuadra. El conductor escanea con la cámara y paga sin descargar ninguna app.</p>
      </div>
      <div class="fila-campos">
        <label class="campo">
          <span>Zona</span>
          <select name="zona" [ngModel]="zona()" (ngModelChange)="zona.set($event)">
            <option value="">Todas</option>
            @for (z of config()?.zonas ?? []; track z.id) {
              <option [value]="z.id">Zona {{ z.id }}</option>
            }
          </select>
        </label>
        <label class="campo">
          <span>Dirección pública de la app</span>
          <input name="base" [ngModel]="base()" (ngModelChange)="base.set($event)" />
        </label>
      </div>
      <button type="button" class="btn-principal" (click)="imprimir()"><app-icono nombre="multa" [tam]="18" /> Imprimir letreros</button>
    </section>

    <section class="letreros">
      @for (l of letreros(); track l.zona + l.calle) {
        <article class="letrero">
          <header>
            <img src="/logo.svg" alt="" width="40" height="40" />
            <div><strong>SIMERT</strong><small>Municipio de Loja</small></div>
            <span class="letrero-zona">Zona {{ l.zona }}</span>
          </header>
          <p class="letrero-calle">{{ l.calle }}</p>
          <p class="letrero-cta">Paga aquí con tu celular</p>
          @if (l.qr) {
            <img class="letrero-qr" [src]="l.qr" [alt]="'Código QR para pagar en ' + l.calle" width="220" height="220" />
          }
          <p class="letrero-pasos">1. Escanea con la cámara · 2. Escribe tu placa · 3. Paga</p>
          <p class="letrero-sin">Sin descargar nada · Ahorita · DeUna · Tarjeta · o en efectivo en un Punto SIMERT</p>
          @if (zonaDe(l.zona); as z) {
            <p class="letrero-reglas">{{ dinero(z.tarifaHora) }} la hora · máximo {{ duracion(z.maxMin) }} · {{ z.horarioTexto }}</p>
          }
          <p class="letrero-url">{{ l.url }}</p>
        </article>
      }
    </section>
  `
})
export class Letreros {
  private readonly api = inject(ApiService);
  readonly config = toSignal(this.api.config());
  readonly zona = signal('A');
  readonly base = signal(window.location.origin);
  readonly letreros = signal<Letrero[]>([]);

  private readonly lista = computed(() =>
    (this.config()?.zonas ?? [])
      .filter((z) => !this.zona() || z.id === this.zona())
      .flatMap((z) =>
        z.calles.map((calle) => ({
          zona: z.id,
          calle,
          url: `${this.base().replace(/\/$/, '')}/?zona=${z.id}&calle=${encodeURIComponent(calle)}`
        }))
      )
  );

  readonly dinero = dinero;
  readonly duracion = duracion;

  constructor() {
    effect(() => {
      const lista = this.lista();
      Promise.all(
        lista.map((l) =>
          QRCode.toDataURL(l.url, { margin: 1, width: 440, color: { dark: '#0b2a5b', light: '#ffffff' } }).catch(() => '')
        )
      ).then((qrs) => this.letreros.set(lista.map((l, i) => ({ ...l, qr: qrs[i] ?? '' }))));
    });
  }

  zonaDe(id: string) {
    return this.config()?.zonas.find((z) => z.id === id);
  }

  imprimir(): void {
    window.print();
  }
}
