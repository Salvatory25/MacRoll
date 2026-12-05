import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Banknote, CheckCircle2, Plus } from 'lucide-react';
import { useAuthTenant } from '@/modules/auth/AuthTenantProvider';
import {
  createEmployeeLoan,
  fetchEmployees,
  fetchLoans,
  updateLoanStatus,
} from '@/services/macrollService';
import { buildLoanRepaymentSchedule } from '@/lib/payroll-engine/calculator';
import { loanSchema } from '@/lib/validation/schemas';
import { formatCurrency, formatDate } from '@/lib/utils';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingSkeleton,
  Modal,
  PageHeader,
  statusToBadgeTone,
} from '@/components/ui/primitives';
import type { z } from 'zod';

type LoanValues = z.infer<typeof loanSchema>;

export function LoansPage() {
  const { activeCompany, hasPermission } = useAuthTenant();
  const companyId = activeCompany?.id;
  const currency = activeCompany?.default_currency ?? 'TZS';
  const queryClient = useQueryClient();

  const [modalOpen, setModalOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const loansQ = useQuery({
    queryKey: ['loans', companyId],
    queryFn: () => fetchLoans(companyId!),
    enabled: Boolean(companyId),
  });
  const employeesQ = useQuery({
    queryKey: ['employees', companyId],
    queryFn: () => fetchEmployees(companyId!),
    enabled: Boolean(companyId),
  });

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors },
  } = useForm<LoanValues>({
    resolver: zodResolver(loanSchema),
    defaultValues: {
      loanType: 'personal',
      principalAmount: 500000,
      interestRate: 0,
      installmentCount: 6,
      startRepaymentDate: new Date().toISOString().slice(0, 10),
    },
  });

  const principal = watch('principalAmount');
  const rate = watch('interestRate');
  const installments = watch('installmentCount');
  const startDate = watch('startRepaymentDate');

  const preview =
    principal > 0 && installments >= 1 && startDate
      ? buildLoanRepaymentSchedule({
          principalAmount: principal,
          annualInterestRatePercent: rate || 0,
          installmentCount: installments,
          startRepaymentDate: startDate,
        })
      : null;

  const createMut = useMutation({
    mutationFn: (v: LoanValues) =>
      createEmployeeLoan(companyId!, {
        employee_id: v.employeeId,
        loan_type: v.loanType,
        principal_amount: v.principalAmount,
        interest_rate: v.interestRate,
        installment_count: v.installmentCount,
        start_repayment_date: v.startRepaymentDate,
        notes: v.notes,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['loans', companyId] });
      reset();
      setModalOpen(false);
      setFeedback({ tone: 'success', text: 'Employee loan registered with Decimal-safe repayment schedule.' });
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Failed to create loan' }),
  });

  const approveMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'active' | 'settled' | 'rejected' }) =>
      updateLoanStatus(companyId!, id, status),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['loans', companyId] });
      setFeedback({ tone: 'success', text: 'Loan status updated.' });
    },
  });

  const loans = loansQ.data ?? [];

  return (
    <div>
      <PageHeader
        title="Loans & Salary Advances"
        description="Manage employee loans, Decimal.js repayment schedules, payroll deductions, and settlement tracking."
        actions={
          <Button variant="accent" onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Register Loan
          </Button>
        }
      />

      {feedback && <AlertBanner tone={feedback.tone} message={feedback.text} className="mb-4" />}

      <Card>
        {loansQ.isLoading ? (
          <LoadingSkeleton />
        ) : loans.length === 0 ? (
          <EmptyState
            icon={<Banknote className="h-6 w-6" />}
            title="No Employee Loans"
            description="Register an employee loan or advance to generate automated payroll deduction schedules."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-mutedInk">
                <tr>
                  <th className="py-2.5 pr-4">Reference</th>
                  <th className="py-2.5 pr-4">Employee</th>
                  <th className="py-2.5 pr-4 text-right">Principal</th>
                  <th className="py-2.5 pr-4 text-right">Monthly Inst.</th>
                  <th className="py-2.5 pr-4 text-right">Outstanding</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loans.map((loan) => (
                  <tr key={loan.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4 font-mono text-xs font-semibold text-navy">
                      {loan.loan_reference}
                      <p className="font-sans font-normal text-[11px] text-mutedInk capitalize">{loan.loan_type}</p>
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-ink">{loan.employee?.full_name ?? loan.employee_id}</p>
                      <p className="text-xs text-mutedInk">Starts {formatDate(loan.start_repayment_date)}</p>
                    </td>
                    <td className="py-3 pr-4 text-right font-mono">{formatCurrency(loan.principal_amount, currency)}</td>
                    <td className="py-3 pr-4 text-right font-mono">{formatCurrency(loan.monthly_installment, currency)}</td>
                    <td className="py-3 pr-4 text-right font-mono font-semibold text-navy">
                      {formatCurrency(loan.outstanding_balance, currency)}
                    </td>
                    <td className="py-3 pr-4">
                      <Badge tone={statusToBadgeTone(loan.status)}>{loan.status}</Badge>
                    </td>
                    <td className="py-3 text-right">
                      {loan.status === 'pending' && hasPermission('loans.approve') && (
                        <Button
                          size="sm"
                          variant="accent"
                          onClick={() => approveMut.mutate({ id: loan.id, status: 'active' })}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Register Employee Loan" maxWidth="max-w-xl">
        <form onSubmit={handleSubmit((v) => createMut.mutate(v))} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="macroll-label">Employee *</label>
              <select className="macroll-input" {...register('employeeId')}>
                <option value="">Select employee</option>
                {(employeesQ.data ?? []).map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.employee_number} — {e.full_name}
                  </option>
                ))}
              </select>
              {errors.employeeId && <p className="mt-1 text-xs text-rose-600">{errors.employeeId.message}</p>}
            </div>
            <div>
              <label className="macroll-label">Loan Type</label>
              <select className="macroll-input" {...register('loanType')}>
                <option value="personal">Personal Loan</option>
                <option value="emergency">Emergency Loan</option>
                <option value="education">Education Loan</option>
                <option value="housing">Housing Loan</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="macroll-label">Principal ({currency})</label>
              <input type="number" className="macroll-input font-mono" {...register('principalAmount')} />
            </div>
            <div>
              <label className="macroll-label">Interest (%)</label>
              <input type="number" step="0.1" className="macroll-input font-mono" {...register('interestRate')} />
            </div>
            <div>
              <label className="macroll-label">Installments (Months)</label>
              <input type="number" className="macroll-input font-mono" {...register('installmentCount')} />
            </div>
          </div>

          <div>
            <label className="macroll-label">Start Repayment Date</label>
            <input type="date" className="macroll-input" {...register('startRepaymentDate')} />
          </div>

          {preview && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950">
              <p className="font-semibold">Repayment Summary (Decimal-Exact)</p>
              <p className="mt-1">
                Total Repayable: <strong>{formatCurrency(preview.totalRepayable, currency)}</strong> • Est. Monthly
                Installment: <strong>{formatCurrency(preview.monthlyInstallment, currency)}</strong>
              </p>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="accent" loading={createMut.isPending}>
              Save Loan &amp; Schedule
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
