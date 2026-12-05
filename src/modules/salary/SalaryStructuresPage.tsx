import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Wallet } from 'lucide-react';
import { useAuthTenant } from '@/modules/auth/AuthTenantProvider';
import {
  createSalaryAssignment,
  fetchEmployees,
  fetchSalaryAssignments,
} from '@/services/macrollService';
import { salaryAssignmentSchema } from '@/lib/validation/schemas';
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
} from '@/components/ui/primitives';
import type { SalaryAllowanceItem } from '@/types/database';
import type { z } from 'zod';

type SalaryFormValues = z.infer<typeof salaryAssignmentSchema>;

export function SalaryStructuresPage() {
  const { activeCompany, hasPermission } = useAuthTenant();
  const companyId = activeCompany?.id;
  const currency = activeCompany?.default_currency ?? 'TZS';
  const queryClient = useQueryClient();

  const [modalOpen, setModalOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const assignmentsQ = useQuery({
    queryKey: ['salaryAssignments', companyId],
    queryFn: () => fetchSalaryAssignments(companyId!),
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
    reset,
    formState: { errors },
  } = useForm<SalaryFormValues>({
    resolver: zodResolver(salaryAssignmentSchema),
    defaultValues: {
      payFrequency: 'monthly',
      basicSalary: 0,
      housingAllowance: 0,
      transportAllowance: 0,
      medicalAllowance: 0,
      mealAllowance: 0,
      communicationAllowance: 0,
      effectiveFrom: new Date().toISOString().slice(0, 10),
    },
  });

  const createMut = useMutation({
    mutationFn: (v: SalaryFormValues) => {
      const allowances: SalaryAllowanceItem[] = [
        { code: 'HOUSING', name: 'Housing Allowance', component_type: 'housing', amount: v.housingAllowance, is_taxable: true, is_pensionable: false },
        { code: 'TRANSPORT', name: 'Transport Allowance', component_type: 'transport', amount: v.transportAllowance, is_taxable: true, is_pensionable: false },
        { code: 'MEDICAL', name: 'Medical Allowance', component_type: 'medical', amount: v.medicalAllowance, is_taxable: false, is_pensionable: false },
        { code: 'MEAL', name: 'Meal Allowance', component_type: 'meal', amount: v.mealAllowance, is_taxable: true, is_pensionable: false },
        { code: 'COMM', name: 'Communication Allowance', component_type: 'communication', amount: v.communicationAllowance, is_taxable: true, is_pensionable: false },
      ].filter((a) => a.amount > 0);

      return createSalaryAssignment(companyId!, {
        employee_id: v.employeeId,
        structure_id: null,
        pay_frequency: v.payFrequency,
        currency,
        basic_salary: v.basicSalary,
        allowances,
        effective_from: v.effectiveFrom,
        effective_to: null,
        change_reason: v.changeReason,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['salaryAssignments', companyId] });
      setFeedback({ tone: 'success', text: 'Effective-dated salary assignment saved and audited.' });
      reset();
      setModalOpen(false);
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Failed to save salary' }),
  });

  const assignments = assignmentsQ.data ?? [];

  return (
    <div>
      <PageHeader
        title="Salary Structures & Assignments"
        description="Configure basic salaries, recurring allowances, pay frequencies, and effective-dated compensation history."
        actions={
          hasPermission('salary.manage') && (
            <Button variant="accent" onClick={() => setModalOpen(true)}>
              <Plus className="h-4 w-4" />
              Assign Salary
            </Button>
          )
        }
      />

      {feedback && <AlertBanner tone={feedback.tone} message={feedback.text} className="mb-4" />}

      <Card>
        {assignmentsQ.isLoading ? (
          <LoadingSkeleton />
        ) : assignments.length === 0 ? (
          <EmptyState
            icon={<Wallet className="h-6 w-6" />}
            title="No Salary Assignments Configured"
            description="Assign effective-dated salary packages to employees before processing payroll runs."
            action={
              hasPermission('salary.manage') && (
                <Button variant="accent" onClick={() => setModalOpen(true)}>
                  Assign First Salary
                </Button>
              )
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-mutedInk">
                <tr>
                  <th className="py-2.5 pr-4">Employee</th>
                  <th className="py-2.5 pr-4">Frequency</th>
                  <th className="py-2.5 pr-4 text-right">Basic Salary</th>
                  <th className="py-2.5 pr-4 text-right">Allowances</th>
                  <th className="py-2.5 pr-4">Effective From</th>
                  <th className="py-2.5">Audit Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {assignments.map((row) => {
                  const allowanceSum = (row.allowances ?? []).reduce((s, a) => s + Number(a.amount || 0), 0);
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-4">
                        <p className="font-medium text-ink">{row.employee?.full_name ?? row.employee_id}</p>
                        <p className="font-mono text-xs text-mutedInk">{row.employee?.employee_number}</p>
                      </td>
                      <td className="py-3 pr-4">
                        <Badge tone="navy">{row.pay_frequency}</Badge>
                      </td>
                      <td className="py-3 pr-4 text-right font-mono font-medium">
                        {formatCurrency(row.basic_salary, row.currency)}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono text-mutedInk">
                        {formatCurrency(allowanceSum, row.currency)}
                      </td>
                      <td className="py-3 pr-4 text-xs text-mutedInk">{formatDate(row.effective_from)}</td>
                      <td className="py-3 text-xs text-mutedInk">{row.change_reason ?? '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="New Effective-Dated Salary Assignment"
        description="Historical assignments are preserved; every compensation change is logged automatically."
        maxWidth="max-w-2xl"
      >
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
              <label className="macroll-label">Pay Frequency</label>
              <select className="macroll-input" {...register('payFrequency')}>
                <option value="monthly">Monthly</option>
                <option value="weekly">Weekly</option>
                <option value="daily">Daily</option>
                <option value="hourly">Hourly</option>
                <option value="custom">Custom</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="macroll-label">Basic Salary ({currency}) *</label>
              <input type="number" step="0.01" className="macroll-input font-mono" {...register('basicSalary')} />
            </div>
            <div>
              <label className="macroll-label">Housing Allowance</label>
              <input type="number" step="0.01" className="macroll-input font-mono" {...register('housingAllowance')} />
            </div>
            <div>
              <label className="macroll-label">Transport Allowance</label>
              <input type="number" step="0.01" className="macroll-input font-mono" {...register('transportAllowance')} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="macroll-label">Medical Allowance</label>
              <input type="number" step="0.01" className="macroll-input font-mono" {...register('medicalAllowance')} />
            </div>
            <div>
              <label className="macroll-label">Meal Allowance</label>
              <input type="number" step="0.01" className="macroll-input font-mono" {...register('mealAllowance')} />
            </div>
            <div>
              <label className="macroll-label">Communication Allowance</label>
              <input type="number" step="0.01" className="macroll-input font-mono" {...register('communicationAllowance')} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="macroll-label">Effective From *</label>
              <input type="date" className="macroll-input" {...register('effectiveFrom')} />
            </div>
            <div>
              <label className="macroll-label">Reason for Change *</label>
              <input className="macroll-input" placeholder="Initial contract / Annual review" {...register('changeReason')} />
              {errors.changeReason && <p className="mt-1 text-xs text-rose-600">{errors.changeReason.message}</p>}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="accent" loading={createMut.isPending}>
              Save Compensation
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
