import { useQuery } from '@tanstack/react-query';
import { BarChart3, Download, FileSpreadsheet, FileText } from 'lucide-react';
import { useAuthTenant } from '@/modules/auth/AuthTenantProvider';
import { fetchEmployees, fetchLeaveRequests, fetchLoans, fetchPayrollRuns } from '@/services/macrollService';
import { exportTableToPdf, exportToCsv, exportToExcel } from '@/lib/export/exporters';
import { formatCurrency } from '@/lib/utils';
import { Button, Card, PageHeader } from '@/components/ui/primitives';

export function ReportsPage() {
  const { activeCompany, hasPermission } = useAuthTenant();
  const companyId = activeCompany?.id;
  const currency = activeCompany?.default_currency ?? 'TZS';
  const canFinancial = hasPermission('reports.financial');
  const canExport = hasPermission('reports.export');

  const employeesQ = useQuery({
    queryKey: ['employees', companyId],
    queryFn: () => fetchEmployees(companyId!),
    enabled: Boolean(companyId),
  });
  const payrollQ = useQuery({
    queryKey: ['payrollRuns', companyId],
    queryFn: () => fetchPayrollRuns(companyId!),
    enabled: Boolean(companyId) && canFinancial,
  });
  const leaveQ = useQuery({
    queryKey: ['leaveRequests', companyId],
    queryFn: () => fetchLeaveRequests(companyId!),
    enabled: Boolean(companyId),
  });
  const loansQ = useQuery({
    queryKey: ['loans', companyId],
    queryFn: () => fetchLoans(companyId!),
    enabled: Boolean(companyId) && canFinancial,
  });

  const employees = employeesQ.data ?? [];
  const runs = payrollQ.data ?? [];
  const leaves = leaveQ.data ?? [];
  const loans = loansQ.data ?? [];

  const hrRows = employees.map((e) => ({
    EmployeeNo: e.employee_number,
    FullName: e.full_name,
    Department: e.department?.name ?? 'Unassigned',
    Position: e.position?.title ?? '—',
    Branch: e.branch?.name ?? '—',
    Status: e.employment_status,
    EmploymentDate: e.employment_date,
  }));

  const payrollRows = runs.map((r) => ({
    Period: r.period?.period_label ?? r.id.slice(0, 8),
    Status: r.status,
    Headcount: r.employee_count,
    Gross: r.total_gross,
    StatutoryEmployee: r.total_statutory_employee,
    StatutoryEmployer: r.total_statutory_employer,
    OtherDeductions: r.total_other_deductions,
    Net: r.total_net,
  }));

  const loanRows = loans.map((l) => ({
    Reference: l.loan_reference,
    Employee: l.employee?.full_name ?? l.employee_id,
    Type: l.loan_type,
    Principal: l.principal_amount,
    Outstanding: l.outstanding_balance,
    MonthlyInstallment: l.monthly_installment,
    Status: l.status,
  }));

  return (
    <div>
      <PageHeader
        title="Reports & Analytics"
        description="Generate real-time Payroll, HR, Statutory, and Financial reports with PDF, Excel, and CSV export."
      />

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        <Card className="flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-navy">
              <BarChart3 className="h-5 w-5" />
              <h2 className="text-base font-semibold">HR Employee Directory &amp; Distribution</h2>
            </div>
            <p className="mt-2 text-xs text-mutedInk">
              Active headcount, department breakdown, branch distribution, and contract statuses ({employees.length} records).
            </p>
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="primary"
              disabled={!canExport || hrRows.length === 0}
              onClick={() =>
                exportTableToPdf({
                  filename: 'macroll-hr-directory',
                  companyName: activeCompany?.legal_name,
                  title: 'HR Employee Directory Report',
                  columns: ['Emp No', 'Full Name', 'Department', 'Position', 'Branch', 'Status'],
                  rows: hrRows.map((r) => [r.EmployeeNo, r.FullName, r.Department, r.Position, r.Branch, r.Status]),
                })
              }
            >
              <FileText className="h-3.5 w-3.5" />
              PDF
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!canExport || hrRows.length === 0}
              onClick={() => exportToExcel('macroll-hr-directory', 'HR Directory', hrRows)}
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Excel
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!canExport || hrRows.length === 0}
              onClick={() => exportToCsv('macroll-hr-directory', hrRows)}
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </Button>
          </div>
        </Card>

        {canFinancial && (
          <Card className="flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-navy">
                <BarChart3 className="h-5 w-5 text-emeraldBrand" />
                <h2 className="text-base font-semibold">Payroll &amp; Statutory Cost Summary</h2>
              </div>
              <p className="mt-2 text-xs text-mutedInk">
                Monthly &amp; annual gross, net salary, employee statutory deductions, and employer statutory contributions ({runs.length} runs).
              </p>
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="primary"
                disabled={!canExport || payrollRows.length === 0}
                onClick={() =>
                  exportTableToPdf({
                    filename: 'macroll-payroll-summary',
                    companyName: activeCompany?.legal_name,
                    title: 'Payroll & Statutory Cost Analysis',
                    columns: ['Period', 'Status', 'Staff', 'Gross', 'Emp Statutory', 'Empr Statutory', 'Net'],
                    rows: payrollRows.map((r) => [
                      r.Period,
                      r.Status,
                      r.Headcount,
                      formatCurrency(r.Gross, currency),
                      formatCurrency(r.StatutoryEmployee, currency),
                      formatCurrency(r.StatutoryEmployer, currency),
                      formatCurrency(r.Net, currency),
                    ]),
                  })
                }
              >
                <FileText className="h-3.5 w-3.5" />
                PDF
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!canExport || payrollRows.length === 0}
                onClick={() => exportToExcel('macroll-payroll-summary', 'Payroll Summary', payrollRows)}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Excel
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!canExport || payrollRows.length === 0}
                onClick={() => exportToCsv('macroll-payroll-summary', payrollRows)}
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </Button>
            </div>
          </Card>
        )}

        {canFinancial && (
          <Card className="flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-navy">
                <BarChart3 className="h-5 w-5" />
                <h2 className="text-base font-semibold">Loans &amp; Deductions Exposure</h2>
              </div>
              <p className="mt-2 text-xs text-mutedInk">
                Active employee loan balances, monthly deduction installments, and repayment compliance ({loans.length} loans, {leaves.length} leave requests).
              </p>
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="primary"
                disabled={!canExport || loanRows.length === 0}
                onClick={() =>
                  exportTableToPdf({
                    filename: 'macroll-loans-report',
                    companyName: activeCompany?.legal_name,
                    title: 'Employee Loans & Advances Report',
                    columns: ['Ref', 'Employee', 'Type', 'Principal', 'Outstanding', 'Status'],
                    rows: loanRows.map((r) => [
                      r.Reference,
                      r.Employee,
                      r.Type,
                      formatCurrency(r.Principal, currency),
                      formatCurrency(r.Outstanding, currency),
                      r.Status,
                    ]),
                  })
                }
              >
                <FileText className="h-3.5 w-3.5" />
                PDF
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!canExport || loanRows.length === 0}
                onClick={() => exportToExcel('macroll-loans-report', 'Loans', loanRows)}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Excel
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!canExport || loanRows.length === 0}
                onClick={() => exportToCsv('macroll-loans-report', loanRows)}
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </Button>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
