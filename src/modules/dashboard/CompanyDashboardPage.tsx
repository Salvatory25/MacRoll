import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Banknote,
  Calculator,
  CalendarDays,
  CheckCircle2,
  Circle,
  Users,
  Wallet,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuthTenant } from '@/modules/auth/AuthTenantProvider';
import { useI18n } from '@/lib/i18n/I18nProvider';
import {
  fetchCompanySubscription,
  fetchEmployees,
  fetchLeaveRequests,
  fetchLoans,
  fetchPayrollRuns,
  fetchSalaryAssignments,
} from '@/services/macrollService';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingSkeleton,
  PageHeader,
  StatCard,
  statusToBadgeTone,
} from '@/components/ui/primitives';
import { formatCurrency, formatDate } from '@/lib/utils';

export function CompanyDashboardPage() {
  const { activeCompany, hasPermission } = useAuthTenant();
  const { t } = useI18n();
  const companyId = activeCompany?.id;
  const currency = activeCompany?.default_currency ?? 'TZS';

  const employeesQuery = useQuery({
    queryKey: ['employees', companyId],
    queryFn: () => fetchEmployees(companyId!),
    enabled: Boolean(companyId),
  });

  const salariesQuery = useQuery({
    queryKey: ['salaryAssignments', companyId],
    queryFn: () => fetchSalaryAssignments(companyId!),
    enabled: Boolean(companyId) && hasPermission('salary.view'),
  });

  const payrollQuery = useQuery({
    queryKey: ['payrollRuns', companyId],
    queryFn: () => fetchPayrollRuns(companyId!),
    enabled: Boolean(companyId) && hasPermission('payroll.view'),
  });

  const leaveQuery = useQuery({
    queryKey: ['leaveRequests', companyId],
    queryFn: () => fetchLeaveRequests(companyId!),
    enabled: Boolean(companyId) && hasPermission('leave.view'),
  });

  const loansQuery = useQuery({
    queryKey: ['loans', companyId],
    queryFn: () => fetchLoans(companyId!),
    enabled: Boolean(companyId) && hasPermission('loans.view'),
  });

  const subscriptionQuery = useQuery({
    queryKey: ['subscription', companyId],
    queryFn: () => fetchCompanySubscription(companyId!),
    enabled: Boolean(companyId),
  });

  if (!companyId) {
    return (
      <EmptyState
        title="No Company Selected"
        description="Set up your company workspace in under a minute to start managing staff and payroll."
        action={
          <Link to="/onboarding">
            <Button variant="accent">Set Up Company</Button>
          </Link>
        }
      />
    );
  }

  const employees = employeesQuery.data ?? [];
  const activeEmployees = employees.filter((e) => e.employment_status === 'active').length;
  const salaryAssignments = salariesQuery.data ?? [];
  const runs = payrollQuery.data ?? [];
  const latestRun = runs[0];
  const pendingLeaves = (leaveQuery.data ?? []).filter((l) => l.status === 'pending').length;
  const activeLoansTotal = (loansQuery.data ?? [])
    .filter((l) => l.status === 'active' || l.status === 'approved')
    .reduce((sum, l) => sum + Number(l.outstanding_balance), 0);

  const setupSteps = [
    {
      label: t('dash.step1'),
      done: true,
      to: '/app/settings',
      cta: t('nav.settings'),
    },
    {
      label: t('dash.step2'),
      done: employees.length > 0,
      to: '/app/employees',
      cta: t('nav.employees'),
    },
    {
      label: t('dash.step3'),
      done: salaryAssignments.length > 0,
      to: '/app/salary',
      cta: t('nav.salary'),
    },
    {
      label: t('dash.step4'),
      done: runs.length > 0,
      to: '/app/payroll',
      cta: t('nav.payroll'),
    },
  ];
  const completedSteps = setupSteps.filter((s) => s.done).length;
  const showSetupChecklist = !employeesQuery.isLoading && !payrollQuery.isLoading && completedSteps < setupSteps.length;

  const chartData = runs
    .slice(0, 6)
    .reverse()
    .map((run) => ({
      period: run.period?.period_code ?? formatDate(run.created_at),
      Gross: Number(run.total_gross),
      Net: Number(run.total_net),
    }));

  const hasError = employeesQuery.isError || payrollQuery.isError;

  return (
    <div>
      <PageHeader
        title={`${t('dash.hello')}, ${activeCompany.trading_name || activeCompany.legal_name}`}
        description={t('dash.subtitle')}
        actions={
          <>
            {hasPermission('employees.create') && (
              <Link to="/app/employees">
                <Button variant="outline" size="sm">
                  <Users className="h-4 w-4" />
                  {t('nav.employees')}
                </Button>
              </Link>
            )}
            {hasPermission('payroll.process') && (
              <Link to="/app/payroll">
                <Button variant="accent" size="sm">
                  <Calculator className="h-4 w-4" />
                  {t('nav.payroll')}
                </Button>
              </Link>
            )}
          </>
        }
      />

      {hasError && (
        <AlertBanner
          tone="error"
          title="Unable to load some workspace data"
          message="Please refresh the page or check your internet connection."
          className="mb-6"
        />
      )}

      {/* Guided Quick-Start Checklist for new companies (2x2 on mobile!) */}
      {showSetupChecklist && (
        <Card className="mb-5 border-brand-200 bg-brand-50/40 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
            <div>
              <h2 className="text-sm font-bold text-navy">
                {t('dash.quickStart')} ({completedSteps}/{setupSteps.length})
              </h2>
              <p className="text-xs text-mutedInk">{t('dash.quickStartSub')}</p>
            </div>
            <div className="h-2 w-28 sm:w-32 overflow-hidden rounded-full bg-brand-100">
              <div
                className="h-full bg-brand transition-all"
                style={{ width: `${(completedSteps / setupSteps.length) * 100}%` }}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5">
            {setupSteps.map((step) => (
              <Link
                key={step.label}
                to={step.to}
                className={`flex items-center justify-between gap-1.5 rounded-xl border px-2.5 py-2.5 sm:px-3.5 sm:py-3 text-[11px] sm:text-xs transition-all ${
                  step.done
                    ? 'border-brand-100 bg-white/80 text-mutedInk'
                    : 'border-slate-200 bg-white text-navy hover:border-brand shadow-sm'
                }`}
              >
                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                  {step.done ? (
                    <CheckCircle2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-emerald-500" />
                  ) : (
                    <Circle className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-brand-200" />
                  )}
                  <span className={step.done ? 'line-through truncate' : 'font-semibold truncate'}>
                    {step.label}
                  </span>
                </div>
                {!step.done && <ArrowRight className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0 text-brand" />}
              </Link>
            ))}
          </div>
        </Card>
      )}

      {/* Compact package bar */}
      {subscriptionQuery.data && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 text-xs shadow-card">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-navy">
              {subscriptionQuery.data.plan?.name ?? '3 Months'}
            </span>
            <Badge tone={statusToBadgeTone(subscriptionQuery.data.status)}>
              {subscriptionQuery.data.status}
            </Badge>
            <span className="text-mutedInk">
              {t('dash.unlimited')} • {t('dash.renews')} {formatDate(subscriptionQuery.data.current_period_end)}
            </span>
          </div>
          <Link to="/app/subscription" className="font-semibold text-brand hover:underline">
            {t('dash.billingPlan')}
          </Link>
        </div>
      )}

      {/* Focused 2x2 mobile / 4-col desktop KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          label={t('dash.activeStaff')}
          value={employeesQuery.isLoading ? '…' : activeEmployees}
          subtext={`${employees.length} ${t('dash.totalRecords')}`}
          icon={<Users className="h-4 w-4 sm:h-5 sm:w-5" />}
          iconTone="brand"
        />
        <StatCard
          label={t('dash.lastNetPayroll')}
          value={payrollQuery.isLoading ? '…' : formatCurrency(latestRun?.total_net ?? 0, currency)}
          subtext={latestRun ? latestRun.status.replace('_', ' ') : t('dash.notRunYet')}
          icon={<Calculator className="h-4 w-4 sm:h-5 sm:w-5" />}
          iconTone="emerald"
        />
        <StatCard
          label={t('dash.pendingLeave')}
          value={leaveQuery.isLoading ? '…' : pendingLeaves}
          subtext={t('dash.waitingReview')}
          icon={<CalendarDays className="h-4 w-4 sm:h-5 sm:w-5" />}
          iconTone="amber"
        />
        <StatCard
          label={t('dash.activeLoans')}
          value={loansQuery.isLoading ? '…' : formatCurrency(activeLoansTotal, currency)}
          subtext={t('dash.outstanding')}
          icon={<Banknote className="h-4 w-4 sm:h-5 sm:w-5" />}
          iconTone="sky"
        />
      </div>

      {/* Main content row */}
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-navy">Payroll Trend (Gross vs Net)</h2>
              <p className="text-xs text-mutedInk">Recent payroll runs in {currency}</p>
            </div>
          </div>

          {payrollQuery.isLoading ? (
            <LoadingSkeleton rows={4} />
          ) : chartData.length === 0 ? (
            <EmptyState
              icon={<Wallet className="h-6 w-6" />}
              title="Ready for Your First Payroll"
              description="Once you add employees and assign their salaries, calculate your first payroll run to see trends here."
              action={
                <Link to="/app/payroll">
                  <Button size="sm" variant="primary">
                    Go to Payroll
                  </Button>
                </Link>
              }
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="period" tick={{ fontSize: 12, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip formatter={(val: number) => formatCurrency(val, currency)} />
                  <Bar dataKey="Gross" fill="#635BFF" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="Net" fill="#16A36A" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-navy">Recent Payroll Runs</h2>
            <Link to="/app/payroll" className="text-xs font-medium text-emeraldBrand hover:underline">
              View all
            </Link>
          </div>
          {payrollQuery.isLoading ? (
            <LoadingSkeleton rows={3} />
          ) : runs.length === 0 ? (
            <p className="text-xs text-mutedInk">No payroll runs yet.</p>
          ) : (
            <div className="space-y-2.5">
              {runs.slice(0, 5).map((run) => (
                <Link
                  key={run.id}
                  to="/app/payroll"
                  className="flex items-center justify-between rounded-lg border border-slate-100 p-3 hover:bg-slate-50 transition-colors"
                >
                  <div>
                    <p className="text-xs font-semibold text-navy">{run.period?.period_label ?? 'Payroll Run'}</p>
                    <p className="text-[11px] text-mutedInk">
                      {run.employee_count} staff • {formatCurrency(run.total_net, currency)}
                    </p>
                  </div>
                  <Badge tone={statusToBadgeTone(run.status)}>{run.status.replace('_', ' ')}</Badge>
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
