import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Infraccion } from '../../models/simert';
import { ApiService, mensajeError } from '../../services/api.service';
import { dinero, normalizarPlaca } from '../../util';

@Component({
  selector: 'app-multas',
  imports: [FormsModule, RouterLink, DatePipe],
  template: `
    <section class="angosto">
      <h1>Consultar y pagar multas</h1>
      <p class="sub">Paga desde aquí sin acudir a las ventanillas de recaudación.</p>
      <form class="buscador" (ngSubmit)="buscar()">
        <label class="campo">
          <span>Placa</span>
          <input name="placa" [(ngModel)]="placa" class="placa-input" placeholder="LBC-1234" autocomplete="off" />
        </label>
        <button class="btn-principal" type="submit" [disabled]="cargando()">Consultar</button>
      </form>
      @if (error()) {
        <p class="err" role="alert">{{ error() }}</p>
      }
      @if (multas(); as lista) {
        @if (lista.length) {
          <div class="tarjeta">
            <p class="total-multas">Pendiente: <strong>{{ dinero(pendiente()) }}</strong></p>
            <ul class="lista">
              @for (m of lista; track m.id) {
                <li>
                  <span>
                    <strong>{{ m.numero }}</strong><br />
                    {{ m.motivo }} · Zona {{ m.zona }}, {{ m.calle }} · {{ m.creado | date: 'dd/MM/yyyy HH:mm' }}
                    @if (m.medida) { <em class="medida">{{ m.medida }}</em> }
                  </span>
                  <span class="num">{{ dinero(m.multa) }}</span>
                  @if (m.estado === 'pendiente') {
                    <a class="btn-mini" [routerLink]="['/pago', m.id]">Pagar</a>
                  } @else {
                    <span class="pastilla" [attr.data-estado]="m.estado">{{ m.estado }}</span>
                  }
                </li>
              }
            </ul>
          </div>
        } @else {
          <div class="tarjeta"><p>La placa <strong class="placa">{{ placa }}</strong> no tiene multas registradas.</p></div>
        }
      }
    </section>
  `
})
export class Multas {
  private readonly api = inject(ApiService);
  placa = this.api.ultimaPlaca();
  readonly multas = signal<Infraccion[] | null>(null);
  readonly cargando = signal(false);
  readonly error = signal('');
  readonly pendiente = computed(() =>
    (this.multas() ?? []).filter((m) => m.estado === 'pendiente').reduce((a, m) => a + m.multa, 0)
  );
  readonly dinero = dinero;

  buscar(): void {
    this.error.set('');
    const placa = normalizarPlaca(this.placa);
    if (!placa) {
      this.error.set('Escribe una placa válida, por ejemplo LBC-1234.');
      return;
    }
    this.placa = placa;
    this.cargando.set(true);
    this.api.vehiculo(placa).subscribe({
      next: (v) => {
        this.multas.set(v.multas);
        this.cargando.set(false);
      },
      error: (e) => {
        this.cargando.set(false);
        this.error.set(mensajeError(e));
      }
    });
  }
}
