import { Routes } from '@angular/router';
import { authGuard, permissionGuard, platformAdminGuard } from './core/permission.guard';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  { path: 'login', loadComponent: () => import('./features/auth/login.component').then(m => m.LoginComponent) },
  { path: 'register', loadComponent: () => import('./features/auth/register.component').then(m => m.RegisterComponent) },
  {
    path: 'platform',
    canActivate: [authGuard, platformAdminGuard],
    loadComponent: () => import('./platform/platform-shell.component').then(m => m.PlatformShellComponent),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'tenants' },
      { path: 'tenants', loadComponent: () => import('./platform/tenants.component').then(m => m.PlatformTenantsComponent) },
      { path: 'users', loadComponent: () => import('./platform/users.component').then(m => m.PlatformUsersComponent) },
      { path: 'permissions', loadComponent: () => import('./platform/permissions.component').then(m => m.PlatformPermissionsComponent) },
      { path: 'settings', loadComponent: () => import('./platform/settings.component').then(m => m.PlatformSettingsComponent) }
    ]
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./shell/shell.component').then(m => m.ShellComponent),
    children: [
      { path: 'dashboard', loadComponent: () => import('./features/dashboard/dashboard.component').then(m => m.DashboardComponent) },
      {
        path: 'sales/orders',
        canActivate: [permissionGuard],
        data: { permission: 'sales.orders.view' },
        loadComponent: () => import('./features/sales/orders.component').then(m => m.OrdersComponent)
      },
      {
        path: 'sales/customers',
        canActivate: [permissionGuard],
        data: { permission: 'sales.customers.view' },
        loadComponent: () => import('./features/sales/customers.component').then(m => m.CustomersComponent)
      },
      {
        path: 'sales/invoices',
        canActivate: [permissionGuard],
        data: { permission: 'billing.invoices.view' },
        loadComponent: () => import('./features/sales/invoices.component').then(m => m.InvoicesComponent)
      },
      {
        path: 'catalog/products',
        canActivate: [permissionGuard],
        data: { permission: 'catalog.products.view' },
        loadComponent: () => import('./features/catalog/products.component').then(m => m.ProductsComponent)
      },
      {
        path: 'inventory/stock',
        canActivate: [permissionGuard],
        data: { permission: 'inventory.stock.view' },
        loadComponent: () => import('./features/inventory/stock.component').then(m => m.StockComponent)
      },
      {
        path: 'inventory/warehouses',
        canActivate: [permissionGuard],
        data: { permission: 'inventory.stock.view' },
        loadComponent: () => import('./features/inventory/warehouses.component').then(m => m.WarehousesComponent)
      },
      {
        path: 'inventory/transfers',
        canActivate: [permissionGuard],
        data: { permission: 'inventory.transfers.create' },
        loadComponent: () => import('./features/inventory/transfers.component').then(m => m.TransfersComponent)
      },
      {
        path: 'inventory/movements',
        canActivate: [permissionGuard],
        data: { permission: 'inventory.stock.view' },
        loadComponent: () => import('./features/inventory/movements.component').then(m => m.MovementsComponent)
      },
      {
        path: 'admin/roles',
        canActivate: [permissionGuard],
        data: { permission: 'admin.roles.view' },
        loadComponent: () => import('./features/admin/roles.component').then(m => m.RolesComponent)
      },
      {
        path: 'admin/users',
        canActivate: [permissionGuard],
        data: { permission: 'admin.users.view' },
        loadComponent: () => import('./features/admin/users.component').then(m => m.UsersComponent)
      },
      {
        path: 'admin/settings',
        canActivate: [permissionGuard],
        data: { permission: 'admin.settings.view' },
        loadComponent: () => import('./features/admin/settings.component').then(m => m.SettingsComponent)
      },
      {
        path: 'admin/units',
        canActivate: [permissionGuard],
        data: { permission: 'catalog.products.view' },
        loadComponent: () => import('./features/admin/units.component').then(m => m.UnitsComponent)
      }
    ]
  },
  { path: 'forbidden', loadComponent: () => import('./features/shared/forbidden.component').then(m => m.ForbiddenComponent) },
  { path: '**', redirectTo: 'dashboard' }
];
