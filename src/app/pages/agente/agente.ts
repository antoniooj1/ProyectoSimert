import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Infraccion, Vehiculo } from '../../models/simert';
import { ApiService, mensajeError } from '../../services/api.service';
import { ETIQUETA_ESTADO, dinero, normalizarPlaca, reloj } from '../../util';

@Component({
  selector: 'app-agente',
  imports: [FormsModule, RouterLink, DatePipe],
  templateUrl: './agente.html'
})
export class Agente implements OnInit {
  readonly api = inject(ApiService);
  readonly config = toSignal(this.api.config());

  pin = '';
  readonly errorPin = signal('');
  nombre = leerNombre();
  zona = 'A';
  placa = '';
  calle = '';
  codigo = '';
  observacion = '';

  readonly vehiculo = signal<Vehiculo | null>(null);
  readonly hoy = signal<Infraccion[]>([]);
  readonly buscando = signal(false);
  readonly guardando = signal(false);
  readonly error = signal('');
  readonly ok = signal('');

  readonly puedeMultar = computed(() => {
    const v = this.vehiculo();
    return !!v && (v.estado === 'infraccion' || v.estado === 'sin_pago');
  });
  readonly totalHoy = computed(() => this.hoy().filter((m) => m.estado !== 'anulada').length);

  readonly etiquetas = ETIQUETA_ESTADO;
  readonly dinero = dinero;
  readonly reloj = reloj;

  ngOnInit(): void {
    if (this.api.pinAgente()) this.cargarHoy();
  }

  entrar(): void {
    this.errorPin.set('');
    this.api.entrarAgente(this.pin).subscribe({
      next: () => {
        this.api.recordarAgente(this.pin);
        this.cargarHoy();
      },
      error: (e) => this.errorPin.set(mensajeError(e, 'PIN incorrecto.'))
    });
  }

  salir(): void {
    this.api.recordarAgente('');
    this.vehiculo.set(null);
  }

  verificar(): void {
    this.error.set('');
    this.ok.set('');
    const placa = normalizarPlaca(this.placa);
    if (!placa) {
      this.error.set('Placa no válida.');
      return;
    }
    this.placa = placa;
    this.buscando.set(true);
    this.api.verificar(placa).subscribe({
      next: (v) => {
        this.vehiculo.set(v);
        this.codigo = v.sancion?.codigo ?? '';
        if (v.sesion) this.calle = v.sesion.calle;
        this.buscando.set(false);
      },
      error: (e) => {
        this.buscando.set(false);
        this.error.set(mensajeError(e));
      }
    });
  }

  multar(): void {
    const v = this.vehiculo();
    if (!v) return;
    this.error.set('');
    if (this.nombre.trim().length < 2) {
      this.error.set('Escribe tu nombre o código de agente.');
      return;
    }
    guardarNombre(this.nombre);
    this.guardando.set(true);
    this.api
      .registrarInfraccion({
        placa: v.placa, zona: this.zona, calle: this.calle, codigo: this.codigo,
        observacion: this.observacion, agente: this.nombre
      })
      .subscribe({
        next: (m) => {
          this.guardando.set(false);
          this.ok.set(`Boleta ${m.numero} registrada: ${m.motivo}, ${dinero(m.multa)}.`);
          this.vehiculo.set(null);
          this.placa = '';
          this.observacion = '';
          this.cargarHoy();
        },
        error: (e) => {
          this.guardando.set(false);
          this.error.set(mensajeError(e, 'No se pudo registrar la infracción.'));
        }
      });
  }

  private cargarHoy(): void {
    this.api.infraccionesDelDia().subscribe({
      next: (l) => this.hoy.set(l),
      error: () => this.salir()
    });
  }
}

function leerNombre(): string {
  try {
    return localStorage.getItem('simert.agente') || '';
  } catch {
    return '';
  }
}

function guardarNombre(n: string): void {
  try {
    localStorage.setItem('simert.agente', n.trim());
  } catch {
    /* sin almacenamiento */
  }
}
