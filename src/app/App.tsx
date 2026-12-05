import React from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ShieldAlert } from 'lucide-react';
import { I18nProvider } from '@/lib/i18n/I18nProvider';
import { AuthTenantProvider, useAuthTenant } from '@/modules/auth/AuthTenantProvider';
import { WorkspaceLayout } from '@/layouts/WorkspaceLayout';
import { SuperAdminLayout } from '@/layouts/SuperAdminLayout';
import { LandingPage } from '@/modules/public/LandingPage';
import { LoginPage, PasswordRecoveryPage, RegisterPage } from '@/modules/auth/AuthPages';
import { OnboardingPage } from '@/modules/onboarding/OnboardingPage';
import { CompanyDashboardPage } from '@/modules/dashboard/CompanyDashboardPage';
import { EmployeesPage } from '@/modules/employees/EmployeesPage';
import { OrganizationPage } from '@/modules/organization/OrganizationPage';
import { SalaryStructuresPage } from '@/modules/salary/SalaryStructuresPage';
import { PayrollPage } from '@/modules/payroll/PayrollPage';
import { StatutoryRulesPage } from '@/modules/payroll/StatutoryRulesPage';
import { PayslipsPage } from '@/modules/payroll/PayslipsPage';
import { AttendancePage } from '@/modules/attendance/AttendancePage';
import { LeavePage } from '@/modules/leave/LeavePage';
import { LoansPage } from '@/modules/loans/LoansPage';
import { PerformancePage } from '@/modules/performance/PerformancePage';
import { EmployeePortalPage } from '@/modules/self-service/EmployeePortalPage';
import { ReportsPage } from '@/modules/reports/ReportsPage';
import { NotificationsPage } from '@/modules/notifications/NotificationsPage';
import { SubscriptionPage } from '@/modules/subscriptions/SubscriptionPage';
import { SettingsPage } from '@/modules/settings/SettingsPage';
import {
  SmsManagementDashboardPage,
  SuperAdminAuditPage,
  SuperAdminDashboardPage,
  SuperAdminSubscriptionsPage,
  SuperAdminUsersPage,
} from '@/modules/super-admin/SuperAdminPages';
import { Button, Card, LoadingSkeleton } from '@/components/ui/primitives';
import type { PermissionCode } from '@/types/database';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { loading, user } = useAuthTenant();
  if (loading) {
    return (
      <div className="mx-auto max-w-4xl p-8">
        <LoadingSkeleton rows={6} />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function RequireSuperAdmin({ children }: { children: React.ReactNode }) {
  const { loading, user, isSuperAdmin } = useAuthTenant();
  if (loading) {
    return (
      <div className="mx-auto max-w-4xl p-8">
        <LoadingSkeleton rows={4} />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (!isSuperAdmin) return <Navigate to="/auth/redirect" replace />;
  return <>{children}</>;
}

function RequirePermission({
  permission,
  children,
}: {
  permission: PermissionCode;
  children: React.ReactNode;
}) {
  const { loading, hasPermission } = useAuthTenant();
  if (loading) return <LoadingSkeleton rows={4} />;
  if (!hasPermission(permission)) {
    return (
      <Card className="mx-auto my-8 max-w-lg text-center p-8">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h2 className="text-base font-semibold text-navy">Access Restricted by Role Policy</h2>
        <p className="mt-1.5 text-xs text-mutedInk">
          Your current company role does not include the <code className="font-mono text-navy">{permission}</code>{' '}
          permission required to open this module.
        </p>
        <div className="mt-5 flex justify-center gap-2">
          <Link to="/auth/redirect">
            <Button size="sm" variant="primary">
              Return to My Workspace
            </Button>
          </Link>
        </div>
      </Card>
    );
  }
  return <>{children}</>;
}

function RequireCompanyOnboarding() {
  const { loading, isSuperAdmin } = useAuthTenant();
  if (loading) {
    return (
      <div className="mx-auto max-w-4xl p-8">
        <LoadingSkeleton rows={4} />
      </div>
    );
  }
  // Platform Super Admins are provisioned manually in Supabase and manage tenants from /super-admin
  if (isSuperAdmin) return <Navigate to="/super-admin" replace />;
  return <OnboardingPage />;
}

/**
 * Unified single-login RBAC router:
 * Every user signs in at /login and is automatically routed by their database role:
 *  - Platform Super Admin -> /super-admin
 *  - Company Owner / HR / Payroll / Accountant / Managers / Supervisors -> /app/dashboard
 *  - Employee (self_service.access only) -> /portal
 *  - Newly registered Company Admin with 0 companies -> /onboarding
 */
function SmartHomeRedirect() {
  const { loading, user, isSuperAdmin, memberships, hasPermission } = useAuthTenant();
  if (loading) {
    return (
      <div className="mx-auto max-w-4xl p-8">
        <LoadingSkeleton rows={4} />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (isSuperAdmin) return <Navigate to="/super-admin" replace />;
  if (memberships.length === 0) return <Navigate to="/onboarding" replace />;
  if (hasPermission('company.view')) return <Navigate to="/app/dashboard" replace />;
  return <Navigate to="/portal" replace />;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <AuthTenantProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/forgot-password" element={<PasswordRecoveryPage />} />
              <Route path="/auth/redirect" element={<SmartHomeRedirect />} />

              <Route
                path="/onboarding"
                element={
                  <RequireAuth>
                    <RequireCompanyOnboarding />
                  </RequireAuth>
                }
              />

              <Route
                path="/portal"
                element={
                  <RequireAuth>
                    <EmployeePortalPage />
                  </RequireAuth>
                }
              />

              <Route
                path="/app"
                element={
                  <RequireAuth>
                    <WorkspaceLayout />
                  </RequireAuth>
                }
              >
                <Route index element={<SmartHomeRedirect />} />
                <Route
                  path="dashboard"
                  element={
                    <RequirePermission permission="company.view">
                      <CompanyDashboardPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="employees"
                  element={
                    <RequirePermission permission="employees.view">
                      <EmployeesPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="organization"
                  element={
                    <RequirePermission permission="organization.view">
                      <OrganizationPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="salary"
                  element={
                    <RequirePermission permission="salary.view">
                      <SalaryStructuresPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="payroll"
                  element={
                    <RequirePermission permission="payroll.view">
                      <PayrollPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="statutory"
                  element={
                    <RequirePermission permission="payroll.view">
                      <StatutoryRulesPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="payslips"
                  element={
                    <RequirePermission permission="payroll.view">
                      <PayslipsPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="attendance"
                  element={
                    <RequirePermission permission="attendance.view">
                      <AttendancePage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="leave"
                  element={
                    <RequirePermission permission="leave.view">
                      <LeavePage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="loans"
                  element={
                    <RequirePermission permission="loans.view">
                      <LoansPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="performance"
                  element={
                    <RequirePermission permission="performance.view">
                      <PerformancePage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="reports"
                  element={
                    <RequirePermission permission="reports.view">
                      <ReportsPage />
                    </RequirePermission>
                  }
                />
                <Route path="notifications" element={<NotificationsPage />} />
                <Route
                  path="subscription"
                  element={
                    <RequirePermission permission="subscription.view">
                      <SubscriptionPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="settings"
                  element={
                    <RequirePermission permission="company.manage">
                      <SettingsPage />
                    </RequirePermission>
                  }
                />
              </Route>

              <Route
                path="/super-admin"
                element={
                  <RequireSuperAdmin>
                    <SuperAdminLayout />
                  </RequireSuperAdmin>
                }
              >
                <Route index element={<SuperAdminDashboardPage />} />
                <Route path="subscriptions" element={<SuperAdminSubscriptionsPage />} />
                <Route path="users" element={<SuperAdminUsersPage />} />
                <Route path="sms" element={<SmsManagementDashboardPage />} />
                <Route path="audit" element={<SuperAdminAuditPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthTenantProvider>
      </I18nProvider>
    </QueryClientProvider>
  );
}
