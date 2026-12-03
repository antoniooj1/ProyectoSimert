import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Icono } from '../../components/icono';
import { Sesion, VentasPunto } from '../../models/simert';
import { ApiService, mensajeError } from '../../services/api.service';
import { cotizar, dinero, duracion, normalizarPlaca, opcionesTiempo } from '../../util';

/**
 * Punto SIMERT: tiendas y vendedores autorizados cobran en efectivo y registran el pago por placa.
 * Los vendedores de tarjetas no pierden su trabajo y quien no tiene banco también puede pagar.
 */
@Component({
  selector: 'app-punto',
  imports: [FormsModule, RouterLink, DatePipe, Icono],
  templateUrl: './punto.html'
})
export class Punto implements OnInit {
  readonly api = inject(ApiService);
  readonly config = toSignal(this.api.config());

  pin = '';
  readonly errorPin = signal('');
  readonly vendedor = signal(leer('simert.punto.nombre'));
  readonly placa = signal('');
  readonly zona = signal('A');
  readonly calle = signal('');
  readonly minutos = signal(60);
  readonly cobrando = signal(false);
  readonly error = signal('');
  readonly ultima = signal<Sesion | null>(null);
  readonly resumen = signal<VentasPunto | null>(null);

  readonly zonaActual = computed(() => this.config()?.zonas.find((z) => z.id === this.zona()));
  readonly opciones = computed(() => opcionesTiempo(this.zonaActual()?.maxMin ?? 0));
  readonly total = computed(() => {
    const z = this.zonaActual();
    return z ? cotizar(this.minutos(), z.tarifaHora) : 0;
  });
  readonly listo = computed(() => normalizarPlaca(this.placa()) !== null && !!this.calle() && this.vendedor().trim().length >= 2);

  readonly dinero = dinero;
  readonly duracion = duracion;

  ngOnInit(): void {
    if (this.api.pinPunto() && this.vendedor()) this.cargarVentas();
  }

  entrar(): void {
    this.errorPin.set('');
    if (this.vendedor().trim().length < 2) {
      this.errorPin.set('Escribe el nombre del punto o del vendedor.');
      return;
    }
    this.api.entrarPunto(this.pin).subscribe({
      next: () => {
        this.api.recordarPunto(this.pin);
        guardar('simert.punto.nombre', this.vendedor().trim());
        this.cargarVentas();
      },
      error: (e) => this.errorPin.set(mensajeError(e, 'PIN incorrecto.'))
    });
  }

  salir(): void {
    this.api.recordarPunto('');
    this.resumen.set(null);
  }

  precio(min: number): number {
    const z = this.zonaActual();
    return z ? cotizar(min, z.tarifaHora) : 0;
  }

  elegirZona(id: string): void {
    this.zona.set(id);
    this.calle.set('');
    const max = this.config()?.zonas.find((z) => z.id === id)?.maxMin ?? 0;
    if (this.minutos() > max) this.minutos.set(max);
  }

  cobrar(): void {
    this.error.set('');
    const placa = normalizarPlaca(this.placa());
    if (!placa) {
      this.error.set('Placa no válida. Ejemplo: LBC-1234 o moto AB-123C.');
      return;
    }
    this.cobrando.set(true);
    this.api
      .venderPunto({ placa, zona: this.zona(), calle: this.calle(), minutos: this.minutos(), vendedor: this.vendedor() })
      .subscribe({
        next: (r) => {
          this.cobrando.set(false);
          if (r.tipo === 'sesion') this.ultima.set(r.datos);
          this.placa.set('');
          this.cargarVentas();
        },
        error: (e) => {
          this.cobrando.set(false);
          this.error.set(mensajeError(e, 'No se pudo registrar el cobro.'));
        }
      });
  }

  nueva(): void {
    this.ultima.set(null);
  }

  private cargarVentas(): void {
    this.api.ventasPunto(this.vendedor()).subscribe({
      next: (v) => this.resumen.set(v),
      error: (e) => {
        if (mensajeError(e) === 'PIN incorrecto.') this.salir();
      }
    });
  }
}

function leer(clave: string): string {
  try {
    return localStorage.getItem(clave) || '';
  } catch {
    return '';
  }
}

function guardar(clave: string, valor: string): void {
  try {
    localStorage.setItem(clave, valor);
  } catch {
    /* sin almacenamiento */
  }
}
