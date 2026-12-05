import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calculator,
  CheckCircle2,
  Download,
  FileText,
  Lock,
  MessageSquare,
  Plus,
  RotateCcw,
  Send,
} from 'lucide-react';
import { useAuthTenant } from '@/modules/auth/AuthTenantProvider';
import { useI18n } from '@/lib/i18n/I18nProvider';
import {
  createAndCalculatePayrollRun,
  createPayrollPeriod,
  fetchEmployees,
  fetchPayrollGroups,
  fetchPayrollItems,
  fetchPayrollPeriods,
  fetchPayrollRuns,
  fetchStatutoryRules,
  transitionPayrollRunStatus,
} from '@/services/macrollService';
import { sendBulkSmsViaSwala } from '@/lib/sms/mactechSmsService';
import { exportTableToPdf, exportToExcel, generatePayslipPdf } from '@/lib/export/exporters';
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
import type { PayrollRun } from '@/types/database';

const RUN_STAGES = [
  { key: 'draft', label: '1. Draft' },
  { key: 'pending_approval', label: '2. Submitted' },
  { key: 'approved', label: '3. Approved & Locked' },
  { key: 'paid', label: '4. Paid' },
] as const;

export function PayrollPage() {
  const { activeCompany, hasPermission } = useAuthTenant();
  const { language } = useI18n();
  const companyId = activeCompany?.id;
  const currency = activeCompany?.default_currency ?? 'TZS';
  const queryClient = useQueryClient();

  const [selectedRun, setSelectedRun] = useState<PayrollRun | null>(null);
  const [periodModalOpen, setPeriodModalOpen] = useState(false);
  const [runModalOpen, setRunModalOpen] = useState(false);
  const [reversalModalRun, setReversalModalRun] = useState<PayrollRun | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [sendingSms, setSendingSms] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);

  const now = new Date();
  const defaultPeriodCode = now.toISOString().slice(0, 7);
  const defaultPeriodLabel = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(now);
  const defaultEndDate = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);

  const [periodForm, setPeriodForm] = useState({
    payrollGroupId: '',
    periodCode: defaultPeriodCode,
    periodLabel: defaultPeriodLabel,
    startDate: `${defaultPeriodCode}-01`,
    endDate: defaultEndDate,
    payDate: defaultEndDate,
  });
  const [selectedPeriodId, setSelectedPeriodId] = useState('');

  const groupsQ = useQuery({
    queryKey: ['payrollGroups', companyId],
    queryFn: () => fetchPayrollGroups(companyId!),
    enabled: Boolean(companyId),
  });
  const periodsQ = useQuery({
    queryKey: ['payrollPeriods', companyId],
    queryFn: () => fetchPayrollPeriods(companyId!),
    enabled: Boolean(companyId),
  });
  const runsQ = useQuery({
    queryKey: ['payrollRuns', companyId],
    queryFn: () => fetchPayrollRuns(companyId!),
    enabled: Boolean(companyId),
  });
  const rulesQ = useQuery({
    queryKey: ['statutoryRules', companyId],
    queryFn: () => fetchStatutoryRules(companyId!),
    enabled: Boolean(companyId),
  });
  const employeesQ = useQuery({
    queryKey: ['employees', companyId],
    queryFn: () => fetchEmployees(companyId!),
    enabled: Boolean(companyId),
  });
  const itemsQ = useQuery({
    queryKey: ['payrollItems', companyId, selectedRun?.id],
    queryFn: () => fetchPayrollItems(companyId!, selectedRun!.id),
    enabled: Boolean(companyId && selectedRun?.id),
  });

  // Auto-select latest payroll period and latest run for effortless UX
  useEffect(() => {
    if (!selectedPeriodId && periodsQ.data && periodsQ.data.length > 0) {
      setSelectedPeriodId(periodsQ.data[0]!.id);
    }
  }, [periodsQ.data, selectedPeriodId]);

  useEffect(() => {
    if (!selectedRun && runsQ.data && runsQ.data.length > 0) {
      setSelectedRun(runsQ.data[0]!);
    }
  }, [runsQ.data, selectedRun]);

  const createPeriodMut = useMutation({
    mutationFn: () =>
      createPayrollPeriod(companyId!, {
        payroll_group_id: periodForm.payrollGroupId || groupsQ.data?.[0]?.id || '',
        period_code: periodForm.periodCode,
        period_label: periodForm.periodLabel,
        start_date: periodForm.startDate,
        end_date: periodForm.endDate,
        pay_date: periodForm.payDate,
      }),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ['payrollPeriods', companyId] });
      setSelectedPeriodId(created.id);
      setPeriodModalOpen(false);
      setFeedback({ tone: 'success', text: `Payroll period "${created.period_label}" is ready.` });
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Failed to create period' }),
  });

  const calcRunMut = useMutation({
    mutationFn: async () => {
      let period = (periodsQ.data ?? []).find((p) => p.id === selectedPeriodId) ?? periodsQ.data?.[0];

      // 1-click convenience: automatically create the current month's period if none exist yet
      if (!period) {
        const defaultGroupId = groupsQ.data?.[0]?.id;
        if (!defaultGroupId) throw new Error('No payroll group found for this company.');
        period = await createPayrollPeriod(companyId!, {
          payroll_group_id: defaultGroupId,
          period_code: defaultPeriodCode,
          period_label: defaultPeriodLabel,
          start_date: `${defaultPeriodCode}-01`,
          end_date: defaultEndDate,
          pay_date: defaultEndDate,
        });
        void queryClient.invalidateQueries({ queryKey: ['payrollPeriods', companyId] });
        setSelectedPeriodId(period.id);
      }

      return createAndCalculatePayrollRun({
        companyId: companyId!,
        payrollGroupId: period.payroll_group_id,
        payrollPeriodId: period.id,
      });
    },
    onSuccess: (run) => {
      void queryClient.invalidateQueries({ queryKey: ['payrollRuns', companyId] });
      setSelectedRun(run);
      setRunModalOpen(false);
      setFeedback({ tone: 'success', text: 'Draft payroll calculated! Review figures below, then submit for approval.' });
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Payroll calculation failed' }),
  });

  const transitionMut = useMutation({
    mutationFn: ({
      runId,
      targetStatus,
      comment,
    }: {
      runId: string;
      targetStatus: 'pending_approval' | 'approved' | 'paid' | 'reversed';
      comment?: string;
    }) => transitionPayrollRunStatus(runId, targetStatus, comment),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ['payrollRuns', companyId] });
      void queryClient.invalidateQueries({ queryKey: ['payslips', companyId] });
      setSelectedRun(updated);
      setReversalModalRun(null);
      setReversalReason('');
      setFeedback({
        tone: 'success',
        text: `Payroll moved to "${updated.status.replace('_', ' ')}".${updated.status === 'approved' ? ' Payslips have been generated automatically.' : ''}`,
      });
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Status update failed' }),
  });

  const runs = runsQ.data ?? [];
  const items = itemsQ.data ?? [];
  const periods = periodsQ.data ?? [];
  const activeRulesCount = (rulesQ.data ?? []).filter((r) => r.is_active).length;

  const handleExportRegister = () => {
    if (!selectedRun || items.length === 0) return;
    exportTableToPdf({
      filename: `macroll-payroll-${selectedRun.period?.period_code ?? selectedRun.id.slice(0, 8)}`,
      companyName: activeCompany?.legal_name,
      title: `Payroll Register — ${selectedRun.period?.period_label ?? 'Run'} (${selectedRun.status.toUpperCase()})`,
      columns: ['Emp No', 'Employee', 'Gross', 'Taxable', 'PAYE', 'Pension', 'Loans', 'Net Salary'],
      rows: items.map((i) => [
        i.employee_snapshot.employee_number,
        i.employee_snapshot.full_name,
        formatCurrency(i.gross_salary, currency),
        formatCurrency(i.taxable_income, currency),
        formatCurrency(i.paye_amount, currency),
        formatCurrency(i.pension_employee, currency),
        formatCurrency(i.loan_deduction + i.advance_deduction, currency),
        formatCurrency(i.net_salary, currency),
      ]),
    });
  };

  const handleNotifyPayslipsSms = async () => {
    if (!companyId || !selectedRun || items.length === 0) return;
    const phoneByEmpId = new Map((employeesQ.data ?? []).map((e) => [e.id, e.phone_number]));
    const recipients = items
      .map((i) => phoneByEmpId.get(i.employee_id))
      .filter((p): p is string => Boolean(p && p.trim().length >= 9));

    if (recipients.length === 0) {
      setFeedback({ tone: 'info', text: 'None of the employees in this run have a phone number saved yet.' });
      return;
    }

    setSendingSms(true);
    try {
      await sendBulkSmsViaSwala({
        companyId,
        recipients,
        category: 'payslip',
        message: `${activeCompany?.trading_name || activeCompany?.legal_name}: Your payslip for ${selectedRun.period?.period_label ?? 'this period'} is ready on MacRoll.`,
      });
      setFeedback({ tone: 'success', text: `Payslip SMS alerts queued for ${recipients.length} employees.` });
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'SMS gateway is not configured yet.' });
    } finally {
      setSendingSms(false);
    }
  };

  const stageIndex = selectedRun
    ? RUN_STAGES.findIndex((s) => s.key === selectedRun.status)
    : -1;

  return (
    <div>
      <PageHeader
        title="Payroll"
        description="Calculate salaries, approve runs, and generate payslips in a few clicks."
        actions={
          hasPermission('payroll.process') && (
            <>
              <Button variant="outline" size="sm" onClick={() => setPeriodModalOpen(true)}>
                <Plus className="h-4 w-4" />
                New Period
              </Button>
              <Button variant="accent" size="sm" onClick={() => setRunModalOpen(true)}>
                <Calculator className="h-4 w-4" />
                Run Payroll
              </Button>
            </>
          )
        }
      />

      {feedback && <AlertBanner tone={feedback.tone} message={feedback.text} className="mb-4" />}

      {!rulesQ.isLoading && activeRulesCount === 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900">
          <span>
            <strong>Heads up:</strong> No tax or pension rules (PAYE, NSSF, SDL, WCF) are configured yet, so statutory deductions will calculate as 0 until you add them.
          </span>
          <Link to="/app/statutory" className="font-semibold underline">
            Configure Statutory Rules →
          </Link>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <h2 className="text-sm font-semibold text-navy mb-3">Payroll Runs</h2>
          {runsQ.isLoading ? (
            <LoadingSkeleton rows={4} />
          ) : runs.length === 0 ? (
            <EmptyState
              icon={<Calculator className="h-6 w-6" />}
              title="No Payroll Runs Yet"
              description="Click Run Payroll above to calculate salaries for this month."
              action={
                hasPermission('payroll.process') && (
                  <Button size="sm" variant="accent" onClick={() => setRunModalOpen(true)}>
                    Run First Payroll
                  </Button>
                )
              }
            />
          ) : (
            <div className="space-y-2.5">
              {runs.map((run) => {
                const active = selectedRun?.id === run.id;
                return (
                  <button
                    key={run.id}
                    type="button"
                    onClick={() => setSelectedRun(run)}
                    className={`w-full rounded-xl border p-3.5 text-left transition-all ${
                      active ? 'border-navy bg-navy-50/40 ring-1 ring-navy/20' : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-navy">
                        {run.period?.period_label ?? `Run #${run.run_number}`}
                      </span>
                      <Badge tone={statusToBadgeTone(run.status)}>{run.status.replace('_', ' ')}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-mutedInk">
                      {run.employee_count} staff • Net {formatCurrency(run.total_net, currency)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">{formatDate(run.created_at)}</p>
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="lg:col-span-2">
          {!selectedRun ? (
            <EmptyState
              icon={<FileText className="h-6 w-6" />}
              title="Select a Payroll Run"
              description="Pick a payroll run on the left to review staff pay, approve, mark as paid, or download PDF payslips."
            />
          ) : (
            <div>
              {/* Simple visual 4-stage progress bar */}
              {selectedRun.status !== 'reversed' && (
                <div className="mb-4 grid grid-cols-4 gap-1.5">
                  {RUN_STAGES.map((st, idx) => {
                    const reached = idx <= stageIndex;
                    return (
                      <div
                        key={st.key}
                        className={`rounded-lg px-2 py-1.5 text-center text-[11px] font-semibold ${
                          reached ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-slate-50 text-slate-400 border border-slate-100'
                        }`}
                      >
                        {st.label}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-semibold text-navy">
                      {selectedRun.period?.period_label ?? 'Payroll Run Details'}
                    </h2>
                    <Badge tone={statusToBadgeTone(selectedRun.status)}>
                      {selectedRun.status.replace('_', ' ')}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-mutedInk">
                    Gross {formatCurrency(selectedRun.total_gross, currency)} • Deductions{' '}
                    {formatCurrency(selectedRun.total_statutory_employee + selectedRun.total_other_deductions, currency)} • Net{' '}
                    <strong className="text-navy">{formatCurrency(selectedRun.total_net, currency)}</strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {selectedRun.status === 'draft' && hasPermission('payroll.process') && (
                    <Button
                      size="sm"
                      variant="primary"
                      loading={transitionMut.isPending}
                      onClick={() =>
                        transitionMut.mutate({ runId: selectedRun.id, targetStatus: 'pending_approval' })
                      }
                    >
                      <Send className="h-3.5 w-3.5" />
                      Submit for Approval
                    </Button>
                  )}
                  {selectedRun.status === 'pending_approval' && hasPermission('payroll.approve') && (
                    <Button
                      size="sm"
                      variant="accent"
                      loading={transitionMut.isPending}
                      onClick={() => transitionMut.mutate({ runId: selectedRun.id, targetStatus: 'approved' })}
                    >
                      <Lock className="h-3.5 w-3.5" />
                      Approve &amp; Lock
                    </Button>
                  )}
                  {selectedRun.status === 'approved' && hasPermission('payroll.approve') && (
                    <Button
                      size="sm"
                      variant="accent"
                      loading={transitionMut.isPending}
                      onClick={() => transitionMut.mutate({ runId: selectedRun.id, targetStatus: 'paid' })}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Mark Paid
                    </Button>
                  )}
                  {(selectedRun.status === 'approved' || selectedRun.status === 'paid') && (
                    <Button
                      size="sm"
                      variant="outline"
                      loading={sendingSms}
                      onClick={() => void handleNotifyPayslipsSms()}
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      SMS Staff
                    </Button>
                  )}
                  {(selectedRun.status === 'approved' || selectedRun.status === 'paid') &&
                    hasPermission('payroll.approve') && (
                      <Button size="sm" variant="danger" onClick={() => setReversalModalRun(selectedRun)}>
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reverse
                      </Button>
                    )}
                  <Button size="sm" variant="outline" onClick={handleExportRegister} disabled={items.length === 0}>
                    <Download className="h-3.5 w-3.5" />
                    PDF
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={items.length === 0}
                    onClick={() =>
                      exportToExcel(
                        `macroll-payroll-${selectedRun.period?.period_code ?? 'run'}`,
                        'Payroll',
                        items.map((i) => ({
                          EmployeeNo: i.employee_snapshot.employee_number,
                          Name: i.employee_snapshot.full_name,
                          Basic: i.basic_salary,
                          Allowances: i.total_allowances,
                          Gross: i.gross_salary,
                          PAYE: i.paye_amount,
                          PensionEmp: i.pension_employee,
                          Loans: i.loan_deduction,
                          Net: i.net_salary,
                        })),
                      )
                    }
                  >
                    Excel
                  </Button>
                </div>
              </div>

              {selectedRun.status === 'reversed' && selectedRun.reversal_reason && (
                <AlertBanner
                  tone="warning"
                  title="Reversed Payroll Run"
                  message={`Reason: ${selectedRun.reversal_reason}`}
                  className="mt-4"
                />
              )}

              <div className="mt-4 overflow-x-auto">
                {itemsQ.isLoading ? (
                  <LoadingSkeleton rows={4} />
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 uppercase text-mutedInk">
                      <tr>
                        <th className="py-2 pr-3">Employee</th>
                        <th className="py-2 pr-3 text-right">Gross</th>
                        <th className="py-2 pr-3 text-right">PAYE</th>
                        <th className="py-2 pr-3 text-right">Pension</th>
                        <th className="py-2 pr-3 text-right">Other Ded.</th>
                        <th className="py-2 pr-3 text-right">Net Pay</th>
                        <th className="py-2 text-right">Payslip</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {items.map((item) => (
                        <tr key={item.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 pr-3">
                            <p className="font-medium text-ink">{item.employee_snapshot.full_name}</p>
                            <p className="font-mono text-[11px] text-mutedInk">
                              {item.employee_snapshot.employee_number}
                            </p>
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono">
                            {formatCurrency(item.gross_salary, currency)}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono">
                            {formatCurrency(item.paye_amount, currency)}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono">
                            {formatCurrency(item.pension_employee, currency)}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono">
                            {formatCurrency(item.loan_deduction + item.advance_deduction + item.other_deductions, currency)}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono font-semibold text-navy">
                            {formatCurrency(item.net_salary, currency)}
                          </td>
                          <td className="py-2.5 text-right">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                activeCompany &&
                                generatePayslipPdf({
                                  company: activeCompany,
                                  item,
                                  periodLabel: selectedRun.period?.period_label ?? 'Payroll Period',
                                  payDate: selectedRun.period?.pay_date ?? selectedRun.created_at,
                                  paymentStatus: selectedRun.status,
                                  payslipNumber: `PS-${selectedRun.period?.period_code ?? 'RUN'}-${item.employee_snapshot.employee_number}`,
                                  language,
                                })
                              }
                            >
                              PDF
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Create Period Modal */}
      <Modal open={periodModalOpen} onClose={() => setPeriodModalOpen(false)} title="New Payroll Period">
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="macroll-label">Period Code</label>
              <input
                className="macroll-input font-mono"
                value={periodForm.periodCode}
                onChange={(e) => setPeriodForm((p) => ({ ...p, periodCode: e.target.value }))}
              />
            </div>
            <div>
              <label className="macroll-label">Period Name</label>
              <input
                className="macroll-input"
                value={periodForm.periodLabel}
                onChange={(e) => setPeriodForm((p) => ({ ...p, periodLabel: e.target.value }))}
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="macroll-label">Start Date</label>
              <input
                type="date"
                className="macroll-input"
                value={periodForm.startDate}
                onChange={(e) => setPeriodForm((p) => ({ ...p, startDate: e.target.value }))}
              />
            </div>
            <div>
              <label className="macroll-label">End Date</label>
              <input
                type="date"
                className="macroll-input"
                value={periodForm.endDate}
                onChange={(e) => setPeriodForm((p) => ({ ...p, endDate: e.target.value }))}
              />
            </div>
            <div>
              <label className="macroll-label">Pay Date</label>
              <input
                type="date"
                className="macroll-input"
                value={periodForm.payDate}
                onChange={(e) => setPeriodForm((p) => ({ ...p, payDate: e.target.value }))}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setPeriodModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="accent" loading={createPeriodMut.isPending} onClick={() => createPeriodMut.mutate()}>
              Create Period
            </Button>
          </div>
        </div>
      </Modal>

      {/* Run Payroll Modal */}
      <Modal
        open={runModalOpen}
        onClose={() => setRunModalOpen(false)}
        title="Run Payroll"
        description="Calculates basic pay, allowances, active statutory deductions, and loan installments."
      >
        <div className="space-y-4">
          {periods.length === 0 ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 text-xs text-navy">
              We&apos;ll automatically create the period <strong>{defaultPeriodLabel}</strong> ({defaultPeriodCode}) and calculate your draft payroll in one click.
            </div>
          ) : (
            <div>
              <label className="macroll-label">Payroll Period</label>
              <select
                className="macroll-input"
                value={selectedPeriodId}
                onChange={(e) => setSelectedPeriodId(e.target.value)}
              >
                {periods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.period_label} ({p.period_code})
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setRunModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="accent" loading={calcRunMut.isPending} onClick={() => calcRunMut.mutate()}>
              {periods.length === 0 ? `Create ${defaultPeriodLabel} & Calculate` : 'Calculate Draft Payroll'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Controlled Reversal Modal */}
      <Modal
        open={Boolean(reversalModalRun)}
        onClose={() => setReversalModalRun(null)}
        title="Reverse Approved Payroll"
        description="Approved payroll is locked for audit safety. Enter a short reason to reverse this run."
      >
        <div className="space-y-4">
          <div>
            <label className="macroll-label">Reason for Reversal *</label>
            <textarea
              rows={3}
              className="macroll-input"
              placeholder="e.g. Overtime correction needed for two employees..."
              value={reversalReason}
              onChange={(e) => setReversalReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setReversalModalRun(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={transitionMut.isPending}
              disabled={reversalReason.trim().length < 5}
              onClick={() =>
                reversalModalRun &&
                transitionMut.mutate({
                  runId: reversalModalRun.id,
                  targetStatus: 'reversed',
                  comment: reversalReason.trim(),
                })
              }
            >
              Confirm Reversal
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
