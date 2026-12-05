import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CreditCard } from 'lucide-react';
import { useAuthTenant } from '@/modules/auth/AuthTenantProvider';
import {
  fetchCompanyInvoices,
  fetchCompanySubscription,
  fetchSubscriptionPlans,
  switchCompanySubscriptionPlan,
} from '@/services/macrollService';
import { formatCurrency, formatDate } from '@/lib/utils';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingSkeleton,
  PageHeader,
  statusToBadgeTone,
} from '@/components/ui/primitives';
import type { SubscriptionPlan } from '@/types/database';

function formatDurationLabel(months: number): string {
  if (months === 1) return '1 month';
  return `${months} months`;
}

export function SubscriptionPage() {
  const { activeCompany, hasPermission } = useAuthTenant();
  const companyId = activeCompany?.id;
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const plansQ = useQuery({ queryKey: ['subscriptionPlans'], queryFn: fetchSubscriptionPlans });
  const subQ = useQuery({
    queryKey: ['subscription', companyId],
    queryFn: () => fetchCompanySubscription(companyId!),
    enabled: Boolean(companyId),
  });
  const invoicesQ = useQuery({
    queryKey: ['invoices', companyId],
    queryFn: () => fetchCompanyInvoices(companyId!),
    enabled: Boolean(companyId),
  });

  const switchMut = useMutation({
    mutationFn: (plan: SubscriptionPlan) => switchCompanySubscriptionPlan(companyId!, plan),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ['subscription', companyId] });
      setFeedback({
        tone: 'success',
        text: `Billing package updated to ${updated.plan?.name ?? updated.billing_cycle} (Unlimited features).`,
      });
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Unable to switch package' }),
  });

  const subscription = subQ.data;
  const plans = plansQ.data ?? [];
  const invoices = invoicesQ.data ?? [];
  const canManage = hasPermission('subscription.manage');

  return (
    <div>
      <PageHeader
        title="Subscription & Billing"
        description="All MacRoll packages unlock 100% unlimited HRMS & Payroll features. Choose Monthly, 3 Months, 6 Months, or 12 Months billing."
      />

      {feedback && <AlertBanner tone={feedback.tone} message={feedback.text} className="mb-4" />}

      {subQ.isLoading ? (
        <LoadingSkeleton rows={2} />
      ) : subscription ? (
        <Card className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-navy">
                {subscription.plan?.name ?? '3 Months'} Package
              </h2>
              <Badge tone={statusToBadgeTone(subscription.status)}>{subscription.status}</Badge>
              <Badge tone="success">Unlimited Features</Badge>
            </div>
            <p className="mt-1 text-xs text-mutedInk">
              Package Price:{' '}
              <strong className="text-navy">
                {formatCurrency(subscription.plan?.price ?? 165000, subscription.plan?.currency ?? 'TZS')}
              </strong>{' '}
              • Current period ends {formatDate(subscription.current_period_end)}
            </p>
          </div>
          <div className="text-right text-xs text-mutedInk">
            <p>
              Employees &amp; Branches: <strong className="text-navy">Unlimited</strong>
            </p>
            <p>
              Included SMS credits:{' '}
              <strong className="text-navy">{subscription.plan?.included_sms_per_month ?? 0}</strong>
            </p>
          </div>
        </Card>
      ) : null}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5 mb-6">
        {plans.map((plan) => {
          const isCurrent = subscription?.plan_id === plan.id;
          return (
            <Card
              key={plan.id}
              className={`flex flex-col justify-between ${isCurrent ? 'ring-2 ring-emeraldBrand border-emeraldBrand' : ''}`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-navy">{plan.name}</h3>
                  {isCurrent && <Badge tone="success">Current</Badge>}
                </div>
                <p className="mt-1 text-xs text-mutedInk">{plan.description}</p>
                <p className="mt-4 text-2xl font-bold text-navy">
                  {formatCurrency(plan.price, plan.currency)}
                  <span className="block text-xs font-normal text-mutedInk mt-0.5">
                    per {formatDurationLabel(plan.duration_months)} ({formatCurrency(plan.monthly_price, plan.currency)}/mo)
                  </span>
                </p>
                <ul className="mt-4 space-y-1.5 text-xs text-ink">
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emeraldBrand" />
                    All HRMS &amp; Payroll modules unlocked
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emeraldBrand" />
                    Unlimited active employees
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emeraldBrand" />
                    Unlimited branches &amp; departments
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emeraldBrand" />
                    {plan.included_sms_per_month} included MacTech SMS
                  </li>
                </ul>
              </div>

              {canManage && !isCurrent && (
                <Button
                  size="sm"
                  variant="primary"
                  className="mt-5 w-full"
                  loading={switchMut.isPending}
                  onClick={() => switchMut.mutate(plan)}
                >
                  Select {plan.name}
                </Button>
              )}
            </Card>
          );
        })}
      </div>

      <Card>
        <div className="flex items-center gap-2 mb-4">
          <CreditCard className="h-4 w-4 text-navy" />
          <h2 className="text-sm font-semibold text-navy">Invoices &amp; Payment Records</h2>
        </div>
        {invoicesQ.isLoading ? (
          <LoadingSkeleton rows={3} />
        ) : invoices.length === 0 ? (
          <EmptyState
            title="No Invoices Issued Yet"
            description="Your Monthly, 3-Month, 6-Month, or 12-Month MacRoll SaaS invoices will appear here once your trial transitions to active billing."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 uppercase text-mutedInk">
                <tr>
                  <th className="py-2 pr-4">Invoice No.</th>
                  <th className="py-2 pr-4 text-right">Total</th>
                  <th className="py-2 pr-4">Due Date</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="py-2.5 pr-4 font-mono font-semibold text-navy">{inv.invoice_number}</td>
                    <td className="py-2.5 pr-4 text-right font-mono">{formatCurrency(inv.total_amount, inv.currency)}</td>
                    <td className="py-2.5 pr-4 text-mutedInk">{formatDate(inv.due_at)}</td>
                    <td className="py-2.5">
                      <Badge tone={statusToBadgeTone(inv.status)}>{inv.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
