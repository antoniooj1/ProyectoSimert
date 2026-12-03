import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', title: 'SIMERT Loja · Pagar', loadComponent: () => import('./pages/estacionar/estacionar').then((m) => m.Estacionar) },
  { path: 'mi-tiempo', title: 'SIMERT Loja · Mi tiempo', loadComponent: () => import('./pages/mi-tiempo/mi-tiempo').then((m) => m.MiTiempo) },
  { path: 'espacios', title: 'SIMERT Loja · Espacios libres', loadComponent: () => import('./pages/espacios/espacios').then((m) => m.Espacios) },
  { path: 'proyecto', title: 'SIMERT Loja · El proyecto', loadComponent: () => import('./pages/proyecto/proyecto').then((m) => m.Proyecto) },
  { path: 'multas', title: 'SIMERT Loja · Multas', loadComponent: () => import('./pages/multas/multas').then((m) => m.Multas) },
  { path: 'pago/:ref', title: 'SIMERT Loja · Pago', loadComponent: () => import('./pages/pago/pago').then((m) => m.Pago) },
  { path: 'recibo/:id', title: 'SIMERT Loja · Comprobante', loadComponent: () => import('./pages/recibo/recibo').then((m) => m.Recibo) },
  { path: 'punto', title: 'SIMERT Loja · Punto SIMERT', loadComponent: () => import('./pages/punto/punto').then((m) => m.Punto) },
  { path: 'letreros', title: 'SIMERT Loja · Letreros con QR', loadComponent: () => import('./pages/letreros/letreros').then((m) => m.Letreros) },
  { path: 'agente', title: 'SIMERT Loja · Agente', loadComponent: () => import('./pages/agente/agente').then((m) => m.Agente) },
  { path: 'municipio', title: 'SIMERT Loja · Municipio', loadComponent: () => import('./pages/admin/admin').then((m) => m.Admin) },
  { path: 'admin', redirectTo: 'municipio' },
  { path: '**', redirectTo: '' }
];
