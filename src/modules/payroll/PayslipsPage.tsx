import { useQuery } from '@tanstack/react-query';
import { Download, FileSpreadsheet } from 'lucide-react';
import { useAuthTenant } from '@/modules/auth/AuthTenantProvider';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { fetchPayslips } from '@/services/macrollService';
import { generatePayslipPdf } from '@/lib/export/exporters';
import { formatCurrency, formatDate } from '@/lib/utils';
import { Badge, Button, Card, EmptyState, LoadingSkeleton, PageHeader } from '@/components/ui/primitives';

export function PayslipsPage() {
  const { activeCompany } = useAuthTenant();
  const { language } = useI18n();
  const companyId = activeCompany?.id;
  const currency = activeCompany?.default_currency ?? 'TZS';

  const payslipsQ = useQuery({
    queryKey: ['payslips', companyId],
    queryFn: () => fetchPayslips(companyId!),
    enabled: Boolean(companyId),
  });

  const payslips = payslipsQ.data ?? [];

  return (
    <div>
      <PageHeader
        title="Approved Payslips"
        description="Immutable versioned payslip snapshots generated automatically when payroll runs are approved and locked. Download in English or Swahili."
      />

      <Card>
        {payslipsQ.isLoading ? (
          <LoadingSkeleton />
        ) : payslips.length === 0 ? (
          <EmptyState
            icon={<FileSpreadsheet className="h-6 w-6" />}
            title="No Approved Payslips Yet"
            description="Approve a payroll run in the Payroll module to mint immutable employee payslips."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-mutedInk">
                <tr>
                  <th className="py-2.5 pr-4">Payslip No.</th>
                  <th className="py-2.5 pr-4">Employee</th>
                  <th className="py-2.5 pr-4 text-right">Gross</th>
                  <th className="py-2.5 pr-4 text-right">Net Salary</th>
                  <th className="py-2.5 pr-4">Published</th>
                  <th className="py-2.5 text-right">Download</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payslips.map((slip) => (
                  <tr key={slip.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4 font-mono text-xs font-semibold text-navy">
                      {slip.payslip_number} <Badge tone="neutral">v{slip.version}</Badge>
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-ink">{slip.snapshot_payload?.employee_snapshot?.full_name}</p>
                      <p className="font-mono text-xs text-mutedInk">
                        {slip.snapshot_payload?.employee_snapshot?.employee_number}
                      </p>
                    </td>
                    <td className="py-3 pr-4 text-right font-mono">
                      {formatCurrency(slip.snapshot_payload?.gross_salary ?? 0, currency)}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono font-semibold text-emerald-700">
                      {formatCurrency(slip.snapshot_payload?.net_salary ?? 0, currency)}
                    </td>
                    <td className="py-3 pr-4 text-xs text-mutedInk">{formatDate(slip.published_at)}</td>
                    <td className="py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            activeCompany &&
                            generatePayslipPdf({
                              company: activeCompany,
                              item: slip.snapshot_payload,
                              periodLabel: formatDate(slip.published_at),
                              payDate: slip.published_at,
                              paymentStatus: 'approved',
                              payslipNumber: slip.payslip_number,
                              language: 'en',
                            })
                          }
                        >
                          <Download className="h-3.5 w-3.5" />
                          EN
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            activeCompany &&
                            generatePayslipPdf({
                              company: activeCompany,
                              item: slip.snapshot_payload,
                              periodLabel: formatDate(slip.published_at),
                              payDate: slip.published_at,
                              paymentStatus: 'approved',
                              payslipNumber: slip.payslip_number,
                              language: language === 'sw' ? 'sw' : 'sw',
                            })
                          }
                        >
                          SW
                        </Button>
                      </div>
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
