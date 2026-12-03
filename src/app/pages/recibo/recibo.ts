import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, input, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Icono } from '../../components/icono';
import * as QRCode from 'qrcode';
import { Recibo as DatosRecibo } from '../../models/simert';
import { ApiService, mensajeError } from '../../services/api.service';
import { METODOS, dinero, duracion } from '../../util';

@Component({
  selector: 'app-recibo',
  imports: [DatePipe, RouterLink, Icono],
  templateUrl: './recibo.html'
})
export class Recibo implements OnInit {
  private readonly api = inject(ApiService);
  readonly nuevo = inject(ActivatedRoute).snapshot.queryParamMap.has('nuevo');

  readonly id = input.required<string>();
  readonly recibo = signal<DatosRecibo | null>(null);
  readonly qr = signal('');
  readonly error = signal('');
  readonly aviso = signal('');
  readonly dinero = dinero;
  readonly duracion = duracion;
  readonly metodos = METODOS;

  ngOnInit(): void {
    this.api.recibo(this.id()).subscribe({
      next: (r) => {
        this.recibo.set(r);
        QRCode.toDataURL(this.enlace(), { margin: 1, width: 220, color: { dark: '#0b2a5b', light: '#ffffff' } })
          .then((url) => this.qr.set(url))
          .catch(() => this.qr.set(''));
      },
      error: (e) => this.error.set(mensajeError(e, 'Recibo no encontrado.'))
    });
  }

  enlace(): string {
    return `${window.location.origin}/recibo/${encodeURIComponent(this.id())}`;
  }

  imprimir(): void {
    window.print();
  }

  async compartir(): Promise<void> {
    const r = this.recibo();
    if (!r) return;
    const texto =
      r.tipo === 'sesion'
        ? `SIMERT Loja · ${r.datos.recibo} · ${r.datos.placa} · válido hasta ${new Date(r.datos.vence ?? '').toLocaleTimeString('es-EC')}`
        : `SIMERT Loja · Multa ${r.datos.numero} · ${r.datos.placa}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Comprobante SIMERT', text: texto, url: this.enlace() });
        return;
      }
      await navigator.clipboard.writeText(`${texto}\n${this.enlace()}`);
      this.aviso.set('Enlace copiado.');
    } catch {
      this.aviso.set('No se pudo compartir.');
    }
  }
}
