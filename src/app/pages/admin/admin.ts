import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Infraccion, Resumen, Sesion } from '../../models/simert';
import { ApiService, mensajeError } from '../../services/api.service';
import { METODOS, dinero, duracion } from '../../util';

@Component({
  selector: 'app-admin',
  imports: [FormsModule, RouterLink, DatePipe],
  templateUrl: './admin.html'
})
export class Admin implements OnInit, OnDestroy {
  readonly api = inject(ApiService);

  pin = '';
  readonly errorPin = signal('');
  readonly pestana = signal<'sesiones' | 'infracciones'>('sesiones');
  readonly resumen = signal<Resumen | null>(null);
  readonly sesiones = signal<Sesion[]>([]);
  readonly infracciones = signal<Infraccion[]>([]);
  readonly error = signal('');
  filtroS = { q: '', zona: '', estado: '' };
  filtroI = { q: '', estado: '' };
  private refresco = 0;

  readonly maxHora = computed(() =>
    Math.max(1, ...(this.resumen()?.porHora ?? []).map((h) => h.tiempo + h.multas))
  );
  readonly totalHoy = computed(() => {
    const r = this.resumen();
    return r ? r.recaudadoTiempo + r.recaudadoMultas : 0;
  });

  readonly dinero = dinero;
  readonly duracion = duracion;
  readonly metodos = METODOS;

  ngOnInit(): void {
    if (this.api.pinAdmin()) this.cargar();
    this.refresco = window.setInterval(() => this.api.pinAdmin() && this.cargarResumen(), 30000);
  }

  ngOnDestroy(): void {
    clearInterval(this.refresco);
  }

  entrar(): void {
    this.errorPin.set('');
    this.api.entrarAdmin(this.pin).subscribe({
      next: () => {
        this.api.recordarAdmin(this.pin);
        this.cargar();
      },
      error: (e) => this.errorPin.set(mensajeError(e, 'PIN incorrecto.'))
    });
  }

  salir(): void {
    this.api.recordarAdmin('');
  }

  cargar(): void {
    this.cargarResumen();
    this.buscarSesiones();
    this.buscarInfracciones();
  }

  cargarResumen(): void {
    this.api.resumen().subscribe({
      next: (r) => this.resumen.set(r),
      error: (e) => this.manejar(e)
    });
  }

  buscarSesiones(): void {
    this.api.sesiones(this.filtroS).subscribe({ next: (l) => this.sesiones.set(l), error: (e) => this.manejar(e) });
  }

  buscarInfracciones(): void {
    this.api.infracciones(this.filtroI).subscribe({ next: (l) => this.infracciones.set(l), error: (e) => this.manejar(e) });
  }

  anular(m: Infraccion): void {
    this.api.anular(m.id).subscribe({
      next: () => {
        this.buscarInfracciones();
        this.cargarResumen();
      },
      error: (e) => this.error.set(mensajeError(e))
    });
  }

  /** Descarga CSV de la tabla visible (para la contabilidad municipal). */
  exportar(): void {
    const filas: (string | number | null)[][] =
      this.pestana() === 'sesiones'
        ? [['Comprobante', 'Placa', 'Zona', 'Calle', 'Minutos', 'Monto', 'Método', 'Pagado', 'Vence', 'Situación'],
          ...this.sesiones().map((s) => [s.recibo, s.placa, s.zona, s.calle, s.minutos, s.monto, s.metodo, s.pagado, s.vence, s.situacion ?? ''])]
        : [['Boleta', 'Placa', 'Zona', 'Calle', 'Motivo', 'Multa', 'Medida', 'Agente', 'Estado', 'Fecha'],
          ...this.infracciones().map((m) => [m.numero, m.placa, m.zona, m.calle, m.motivo, m.multa, m.medida, m.agente, m.estado, m.creado])];
    const csv = filas.map((f) => f.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `simert-${this.pestana()}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  private manejar(e: unknown): void {
    const msg = mensajeError(e);
    if (msg === 'PIN incorrecto.') this.salir();
    else this.error.set(msg);
  }
}
