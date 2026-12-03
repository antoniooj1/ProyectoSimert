import { Component, OnInit, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { MetodoPago, Orden } from '../../models/simert';
import { Icono } from '../../components/icono';
import { ApiService, mensajeError } from '../../services/api.service';
import { AvisoService } from '../../services/aviso.service';
import { METODOS, dinero } from '../../util';

/**
 * Pasarela de pago SIMULADA para la demo.
 * En producción esta pantalla se reemplaza por la redirección a la pasarela real
 * (por ejemplo Payphone, Kushki o DeUna) y su confirmación por webhook.
 */
@Component({
  selector: 'app-pago',
  imports: [RouterLink, Icono],
  templateUrl: './pago.html'
})
export class Pago implements OnInit {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly aviso = inject(AvisoService);

  readonly ref = input.required<string>();
  readonly orden = signal<Orden | null>(null);
  readonly metodo = signal<MetodoPago>('ahorita');
  readonly procesando = signal(false);
  readonly error = signal('');
  readonly metodos = (Object.entries(METODOS) as [MetodoPago, string][]).filter(([k]) => k !== 'efectivo');
  readonly iconos: Record<MetodoPago, string> = { ahorita: 'celular', deuna: 'qr', tarjeta: 'pagar', transferencia: 'dinero', efectivo: 'dinero' };
  readonly dinero = dinero;

  ngOnInit(): void {
    this.api.orden(this.ref()).subscribe({
      next: (o) => {
        if (o.pagado) {
          this.router.navigate(['/recibo', o.ref]);
          return;
        }
        this.orden.set(o);
      },
      error: (e) => this.error.set(mensajeError(e, 'No encontramos esta orden de pago.'))
    });
  }

  confirmar(): void {
    this.procesando.set(true);
    this.error.set('');
    this.api.confirmarPago(this.ref(), this.metodo()).subscribe({
      next: (r) => {
        if (r.tipo === 'sesion') this.aviso.cargar();
        this.router.navigate(['/recibo', r.datos.id], { queryParams: { nuevo: 1 } });
      },
      error: (e) => {
        this.procesando.set(false);
        this.error.set(mensajeError(e, 'El pago no se completó. Intenta de nuevo.'));
      }
    });
  }

  cancelar(): void {
    const o = this.orden();
    this.api.cancelarPago(this.ref()).subscribe({
      next: () => this.router.navigateByUrl(o?.tipo === 'multa' ? '/multas' : '/'),
      error: () => this.router.navigateByUrl('/')
    });
  }
}
