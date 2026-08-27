import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/home/home').then((m) => m.Home)
  },
  {
    path: 'monitor',
    loadComponent: () => import('./pages/monitor/monitor').then((m) => m.Monitor)
  },
  {
    path: 'receipt/:id',
    loadComponent: () => import('./pages/receipt/receipt-page').then((m) => m.ReceiptPage)
  },
  {
    path: 'pay/return/:ref',
    loadComponent: () => import('./pages/pay-return/pay-return').then((m) => m.PayReturn)
  },
  {
    path: 'admin',
    loadComponent: () => import('./pages/admin/admin').then((m) => m.Admin)
  },
  { path: '**', redirectTo: '' }
];
