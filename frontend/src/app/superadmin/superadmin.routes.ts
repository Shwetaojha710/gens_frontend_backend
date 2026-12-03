import { Routes } from '@angular/router';
import { SuperadminLayoutComponent } from './layout/superadmin-layout.component';

export const superadminRoutes: Routes = [
  {
    path: '',
    component: SuperadminLayoutComponent,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./dashboard/superadmin-dashboard.component').then((m) => m.SuperadminDashboardComponent),
      },
      {
        path: 'companies/:companyId/dashboard',
        loadComponent: () =>
          import('./company-dashboard/superadmin-company-dashboard.component').then(
            (m) => m.SuperadminCompanyDashboardComponent,
          ),
      },
      {
        path: 'companies',
        loadComponent: () =>
          import('./companies/superadmin-companies.component').then((m) => m.SuperadminCompaniesComponent),
      },
      {
        path: 'plans',
        loadComponent: () => import('./plans/superadmin-plans.component').then((m) => m.SuperadminPlansComponent),
      },
      {
        path: 'landing',
        loadComponent: () =>
          import('./landing/superadmin-landing.component').then((m) => m.SuperadminLandingComponent),
      },
      {
        path: 'contact-inquiries',
        loadComponent: () =>
          import('./contact-inquiries/superadmin-contact-inquiries.component').then(
            (m) => m.SuperadminContactInquiriesComponent,
          ),
      },
      {
        path: 'users',
        loadComponent: () => import('./users/superadmin-users.component').then((m) => m.SuperadminUsersComponent),
      },
      // ── WhatsApp AI Customer Relationship Agent (SuperAdmin only) ───────────
      {
        path: 'ai-agent',
        pathMatch: 'full',
        redirectTo: 'ai-agent/dashboard',
      },
      {
        path: 'ai-agent/dashboard',
        loadComponent: () =>
          import('../ai-agent/dashboard/aa-dashboard.component').then((m) => m.AaDashboardComponent),
      },
      {
        path: 'ai-agent/crm',
        loadComponent: () =>
          import('../ai-agent/crm/aa-crm.component').then((m) => m.AaCrmComponent),
      },
      {
        path: 'ai-agent/config',
        loadComponent: () =>
          import('../ai-agent/config/aa-config.component').then((m) => m.AaConfigComponent),
      },
      {
        path: 'ai-agent/knowledge',
        loadComponent: () =>
          import('../ai-agent/knowledge/aa-knowledge.component').then((m) => m.AaKnowledgeComponent),
      },
      {
        path: 'ai-agent/leads',
        loadComponent: () =>
          import('../ai-agent/leads/aa-leads.component').then((m) => m.AaLeadsComponent),
      },
      {
        path: 'ai-agent/demos',
        loadComponent: () =>
          import('../ai-agent/demos/aa-demos.component').then((m) => m.AaDemosComponent),
      },
      {
        path: 'ai-agent/handoffs',
        loadComponent: () =>
          import('../ai-agent/handoffs/aa-handoffs.component').then((m) => m.AaHandoffsComponent),
      },
      {
        path: 'ai-agent/conversations',
        loadComponent: () =>
          import('../ai-agent/conversations/aa-conversations.component').then(
            (m) => m.AaConversationsComponent,
          ),
      },
      {
        path: 'ai-agent/analytics',
        loadComponent: () =>
          import('../ai-agent/analytics/aa-analytics.component').then((m) => m.AaAnalyticsComponent),
      },
    ],
  },
];
