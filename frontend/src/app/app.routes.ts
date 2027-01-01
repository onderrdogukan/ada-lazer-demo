import { Routes } from '@angular/router';
import { Landing } from './pages/landing/landing';
import { Login } from './pages/login/login';
import { ChangePassword } from './pages/change-password/change-password';
import { MainLayout } from './layout/main-layout/main-layout';
import { Dashboard } from './pages/dashboard/dashboard';
import { Companies } from './pages/companies/companies';
import { Profiles } from './pages/profiles/profiles';
import { Parts } from './pages/parts/parts';
import { Products } from './pages/products/products';
import { Orders } from './pages/orders/orders';
import { Shipments } from './pages/shipments/shipments';
import { Ledger } from './pages/ledger/ledger';
import { Files } from './pages/files/files';
import { MaterialPriceRules } from './pages/material-price-rules/material-price-rules';
import { Quote } from './pages/quote/quote';
import { authGuard } from './guards/auth.guard';
import { forcePasswordChangeGuard } from './core/force-password-change-guard';

export const routes: Routes = [
  { path: '', component: Landing, pathMatch: 'full' },
  { path: 'login', component: Login },
  { path: 'change-password', component: ChangePassword, canActivate: [authGuard] },
  {
    path: '',
    component: MainLayout,
    canActivate: [authGuard, forcePasswordChangeGuard],
    children: [
      { path: 'dashboard', component: Dashboard },
      { path: 'companies', component: Companies },
      { path: 'profiles', component: Profiles },
      { path: 'parts', component: Parts },
      { path: 'products', component: Products },
      { path: 'orders', component: Orders },
      { path: 'shipments', component: Shipments },
      { path: 'ledger', component: Ledger },
      { path: 'files', component: Files },
      { path: 'material-price-rules', component: MaterialPriceRules },
      { path: 'quote', component: Quote }
    ]
  },
  { path: '**', redirectTo: '' }
];