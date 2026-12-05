import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  Building2,
  CreditCard,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuthTenant } from '@/modules/auth/AuthTenantProvider';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { Badge, Button } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';

const SUPER_ADMIN_NAV = [
  { to: '/super-admin', label: 'Companies & Overview', icon: Building2, end: true },
  { to: '/super-admin/subscriptions', label: 'Packages & Billing', icon: CreditCard, end: false },
  { to: '/super-admin/users', label: 'Platform Users', icon: Users, end: false },
  { to: '/super-admin/sms', label: 'MacTech SMS Gateway', icon: MessageSquare, end: false },
  { to: '/super-admin/audit', label: 'Audit & Support Logs', icon: Activity, end: false },
];

export function SuperAdminLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { profile, memberships, signOut } = useAuthTenant();
  const { language, setLanguage } = useI18n();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await signOut();
    navigate('/login');
  };

  const sidebar = (
    <div className="flex h-full flex-col border-r border-slate-200/80 bg-white text-ink">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <Link to="/super-admin" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-white shadow-sm">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="font-display text-base font-bold tracking-tight text-navy leading-none">MacRoll</p>
            <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-brand">Super Admin</p>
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

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        <p className="px-3 mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Platform Control
        </p>
        {SUPER_ADMIN_NAV.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-all',
                  isActive
                    ? 'bg-brand-50 text-brand font-semibold shadow-[inset_0_0_0_1px_rgba(99,91,255,0.14)]'
                    : 'text-mutedInk hover:bg-slate-50 hover:text-navy',
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}

        {memberships.length > 0 && (
          <div className="pt-4 mt-4 border-t border-slate-100">
            <NavLink
              to="/app/dashboard"
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-mutedInk hover:bg-slate-50 hover:text-navy"
            >
              <LayoutDashboard className="h-4 w-4 shrink-0" />
              <span>Switch to Company Workspace</span>
            </NavLink>
          </div>
        )}
      </nav>

      <div className="border-t border-slate-100 p-3.5">
        <div className="flex items-center justify-between gap-2 rounded-xl bg-canvas p-2.5">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-navy">{profile?.full_name ?? 'Super Admin'}</p>
            <p className="truncate text-[11px] text-brand font-medium">{profile?.email ?? 'Platform Owner'}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign Out"
            className="rounded-lg p-1.5 text-mutedInk hover:bg-white hover:text-rose-600"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-canvas">
      <aside className="hidden w-64 shrink-0 lg:block">{sidebar}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 shrink-0">{sidebar}</div>
          <div className="flex-1 bg-navy/35 backdrop-blur-[1px]" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200/75 bg-white/90 px-4 backdrop-blur sm:px-6">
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
              <span className="font-display text-sm font-bold text-navy">Platform Control Center</span>
              <Badge tone="navy">Super Admin</Badge>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => setLanguage(language === 'en' ? 'sw' : 'en')}>
              <Globe className="h-3.5 w-3.5" />
              <span>{language === 'sw' ? 'SW → EN' : 'EN → SW'}</span>
            </Button>
          </div>
        </header>

        <main className="flex-1 w-full p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
