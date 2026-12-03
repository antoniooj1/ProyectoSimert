import { Component, OnInit, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Icono } from './components/icono';
import { ApiService } from './services/api.service';
import { AvisoService } from './services/aviso.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icono],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App implements OnInit {
  private readonly api = inject(ApiService);
  readonly aviso = inject(AvisoService);
  readonly config = toSignal(this.api.config());
  readonly anio = new Date().getFullYear();

  readonly pestanas = [
    { ruta: '/', texto: 'Pagar', icono: 'pagar', exacta: true },
    { ruta: '/mi-tiempo', texto: 'Mi tiempo', icono: 'reloj', exacta: false },
    { ruta: '/espacios', texto: 'Espacios', icono: 'mapa', exacta: false },
    { ruta: '/multas', texto: 'Multas', icono: 'multa', exacta: false }
  ];

  ngOnInit(): void {
    this.aviso.cargar();
  }
}
