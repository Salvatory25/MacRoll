import React, { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Award,
  Banknote,
  BarChart3,
  Bell,
  Building2,
  Calculator,
  CalendarDays,
  Clock,
  CreditCard,
  FileSpreadsheet,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Scale,
  Settings,
  ShieldCheck,
  UserCircle2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuthTenant } from '@/modules/auth/AuthTenantProvider';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { Badge, Button } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';
import type { PermissionCode } from '@/types/database';

interface NavItem {
  to: string;
  labelKey: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: PermissionCode;
}

interface NavGroup {
  titleKey: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    titleKey: 'nav.group.menu',
    items: [
      { to: '/app/dashboard', labelKey: 'nav.dashboard', icon: LayoutDashboard, permission: 'company.view' },
    ],
  },
  {
    titleKey: 'nav.group.people',
    items: [
      { to: '/app/employees', labelKey: 'nav.employees', icon: Users, permission: 'employees.view' },
      { to: '/app/organization', labelKey: 'nav.organization', icon: Building2, permission: 'organization.view' },
      { to: '/app/attendance', labelKey: 'nav.attendance', icon: Clock, permission: 'attendance.view' },
      { to: '/app/leave', labelKey: 'nav.leave', icon: CalendarDays, permission: 'leave.view' },
      { to: '/app/performance', labelKey: 'nav.performance', icon: Award, permission: 'performance.view' },
    ],
  },
  {
    titleKey: 'nav.group.payroll',
    items: [
      { to: '/app/salary', labelKey: 'nav.salary', icon: Wallet, permission: 'salary.view' },
      { to: '/app/payroll', labelKey: 'nav.payroll', icon: Calculator, permission: 'payroll.view' },
      { to: '/app/payslips', labelKey: 'nav.payslips', icon: FileSpreadsheet, permission: 'payroll.view' },
      { to: '/app/statutory', labelKey: 'nav.statutory', icon: Scale, permission: 'payroll.view' },
      { to: '/app/loans', labelKey: 'nav.loans', icon: Banknote, permission: 'loans.view' },
    ],
  },
  {
    titleKey: 'nav.group.workspace',
    items: [
      { to: '/app/reports', labelKey: 'nav.reports', icon: BarChart3, permission: 'reports.view' },
      { to: '/app/notifications', labelKey: 'nav.notifications', icon: Bell },
      { to: '/app/subscription', labelKey: 'nav.subscription', icon: CreditCard, permission: 'subscription.view' },
      { to: '/app/settings', labelKey: 'nav.settings', icon: Settings, permission: 'company.manage' },
    ],
  },
];

export function WorkspaceLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const {
    profile,
    memberships,
    activeMembership,
    activeCompany,
    isSuperAdmin,
    selectCompany,
    hasPermission,
    signOut,
  } = useAuthTenant();
  const { language, setLanguage, t } = useI18n();
  const navigate = useNavigate();

  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.permission || hasPermission(item.permission)),
  })).filter((group) => group.items.length > 0);

  const handleLogout = async () => {
    await signOut();
    navigate('/login');
  };

  const initials = (profile?.full_name ?? 'MR')
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

  const sidebarContent = (
    <div className="flex h-full flex-col border-r border-slate-200/80 bg-white text-ink">
      {/* Clean Light Brand Header */}
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <Link to="/app/dashboard" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand font-display text-sm font-extrabold text-white shadow-sm">
            M
          </div>
          <div>
            <p className="font-display text-base font-bold tracking-tight text-navy leading-none">MacRoll</p>
            <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-brand">HR &amp; Payroll</p>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1 text-mutedInk hover:bg-slate-100 lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Company Badge / Switcher */}
      <div className="px-4 pt-3.5 pb-2">
        {memberships.length > 1 ? (
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1 px-1">
              Workspace
            </label>
            <select
              value={activeCompany?.id ?? ''}
              onChange={(e) => selectCompany(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-canvas px-3 py-2 text-xs font-semibold text-navy focus:border-brand focus:outline-none"
            >
              {memberships.map((m) => (
                <option key={m.company_id} value={m.company_id}>
                  {m.company?.trading_name || m.company?.legal_name || m.company_id}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="rounded-xl border border-brand-100 bg-brand-50/50 px-3 py-2.5">
            <p className="truncate text-xs font-bold text-navy">
              {activeCompany?.trading_name || activeCompany?.legal_name || 'MacRoll Workspace'}
            </p>
            <p className="truncate text-[11px] text-mutedInk">
              {activeCompany?.region ? `${activeCompany.region}, ${activeCompany.country_code}` : 'Active workspace'}
            </p>
          </div>
        )}
      </div>

      {/* Crisp Grouped Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
        {visibleGroups.map((group) => (
          <div key={group.titleKey}>
            <p className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {t(group.titleKey)}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium transition-all',
                        isActive
                          ? 'bg-brand-50 text-brand font-semibold shadow-[inset_0_0_0_1px_rgba(99,91,255,0.14)]'
                          : 'text-mutedInk hover:bg-slate-50 hover:text-navy',
                      )
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{t(item.labelKey)}</span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}

        <div className="pt-3 border-t border-slate-100 space-y-0.5">
          <NavLink
            to="/portal"
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium transition-colors',
                isActive ? 'bg-brand-50 text-brand font-semibold' : 'text-mutedInk hover:bg-slate-50 hover:text-navy',
              )
            }
          >
            <UserCircle2 className="h-4 w-4 shrink-0" />
            <span>{t('nav.portal')}</span>
          </NavLink>

          {isSuperAdmin && (
            <>
              <NavLink
                to="/super-admin"
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-semibold transition-colors',
                    isActive ? 'bg-brand text-white' : 'text-brand hover:bg-brand-50',
                  )
                }
              >
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>{t('nav.superAdmin')}</span>
              </NavLink>
              <NavLink
                to="/super-admin/sms"
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-semibold transition-colors',
                    isActive ? 'bg-brand text-white' : 'text-brand hover:bg-brand-50',
                  )
                }
              >
                <MessageSquare className="h-4 w-4 shrink-0" />
                <span>{t('nav.sms')}</span>
              </NavLink>
            </>
          )}
        </div>
      </nav>

      {/* Signed-in User Footer */}
      <div className="border-t border-slate-100 p-3.5">
        <div className="flex items-center justify-between gap-2 rounded-xl bg-canvas p-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-bold text-white">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-navy">{profile?.full_name ?? 'Workspace User'}</p>
              <p className="truncate text-[11px] text-mutedInk">
                {activeMembership?.is_owner
                  ? 'Company Owner'
                  : activeMembership?.roles?.[0]?.name ?? 'Team Member'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title={t('auth.logout')}
            className="rounded-lg p-1.5 text-mutedInk hover:bg-white hover:text-rose-600 transition-colors"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-canvas">
      <aside className="hidden w-64 shrink-0 lg:block">{sidebarContent}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 shrink-0">{sidebarContent}</div>
          <div className="flex-1 bg-navy/35 backdrop-blur-[1px]" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-15 items-center justify-between border-b border-slate-200/75 bg-white/90 px-4 py-3 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-xl p-1.5 text-mutedInk hover:bg-slate-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2">
              <span className="font-display text-sm font-bold text-navy truncate max-w-[200px] sm:max-w-none">
                {activeCompany?.trading_name || activeCompany?.legal_name || 'MacRoll'}
              </span>
              {activeCompany && <Badge tone="navy">{activeCompany.default_currency}</Badge>}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setLanguage(language === 'en' ? 'sw' : 'en')}
              title="Switch Language (English / Kiswahili)"
            >
              <Globe className="h-3.5 w-3.5" />
              <span>{language === 'sw' ? 'SW → EN' : 'EN → SW'}</span>
            </Button>
            {activeMembership?.is_owner && (
              <Link to="/onboarding" className="hidden sm:inline-flex">
                <Button variant="outline" size="sm">
                  {t('nav.addCompany')}
                </Button>
              </Link>
            )}
          </div>
        </header>

        <main className="flex-1 w-full p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
