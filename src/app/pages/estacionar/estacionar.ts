import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MapaZonas } from '../../components/mapa-zonas';
import { ApiService, mensajeError } from '../../services/api.service';
import { dinero, duracion, normalizarPlaca } from '../../util';

@Component({
  selector: 'app-estacionar',
  imports: [FormsModule, RouterLink, MapaZonas],
  templateUrl: './estacionar.html'
})
export class Estacionar {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);

  readonly config = toSignal(this.api.config());
  placa = this.api.ultimaPlaca();
  calle = '';
  readonly zona = signal('A');
  readonly minutos = signal(60);
  readonly enviando = signal(false);
  readonly error = signal('');

  readonly zonaActual = computed(() => this.config()?.zonas.find((z) => z.id === this.zona()));
  readonly opciones = computed(() => {
    const c = this.config();
    if (!c) return [];
    return Array.from({ length: c.maxMin / c.bloqueMin }, (_, i) => (i + 1) * c.bloqueMin);
  });
  readonly total = computed(() => {
    const c = this.config();
    return c ? Math.ceil(this.minutos() / c.bloqueMin) * c.tarifa30 : 0;
  });

  readonly dinero = dinero;
  readonly duracion = duracion;

  pagar(): void {
    this.error.set('');
    const placa = normalizarPlaca(this.placa);
    if (!placa) {
      this.error.set('Escribe una placa válida, por ejemplo LBC-1234 (moto: AB-123C).');
      return;
    }
    if (this.calle.trim().length < 2) {
      this.error.set('Indica la calle donde estacionaste.');
      return;
    }
    this.placa = placa;
    this.enviando.set(true);
    this.api.estacionar({ placa, zona: this.zona(), calle: this.calle, minutos: this.minutos() }).subscribe({
      next: (r) => this.router.navigateByUrl(r.checkoutUrl),
      error: (e) => {
        this.enviando.set(false);
        this.error.set(mensajeError(e, 'No se pudo iniciar el pago.'));
      }
    });
  }
}
