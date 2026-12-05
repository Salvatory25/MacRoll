import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { Company, LanguageCode, PayrollItem } from '@/types/database';
import { TRANSLATIONS } from '@/lib/i18n/translations';
import { formatCurrency, formatDate } from '@/lib/utils';

export function exportToCsv(filename: string, rows: Record<string, unknown>[]): void {
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]!);
  const escapeCell = (value: unknown): string => {
    const str = value === null || value === undefined ? '' : String(value);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent = [
    headers.join(','),
    ...rows.map((row) => headers.map((h) => escapeCell(row[h])).join(',')),
  ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

export function exportToExcel(filename: string, sheetName: string, rows: Record<string, unknown>[]): void {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  XLSX.writeFile(workbook, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportTableToPdf(params: {
  filename: string;
  title: string;
  subtitle?: string;
  companyName?: string;
  columns: string[];
  rows: Array<Array<string | number>>;
}): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });

  doc.setFillColor(23, 36, 59); // #17243B
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 64, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text(params.companyName ?? 'MacRoll HRMS & Payroll', 36, 28);
  doc.setFontSize(11);
  doc.text(params.title, 36, 48);

  if (params.subtitle) {
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(9);
    doc.text(params.subtitle, 36, 82);
  }

  autoTable(doc, {
    startY: params.subtitle ? 94 : 80,
    head: [params.columns],
    body: params.rows,
    styles: { fontSize: 8.5, cellPadding: 5 },
    headStyles: { fillColor: [23, 36, 59], textColor: 255 },
    alternateRowStyles: { fillColor: [247, 248, 250] },
  });

  doc.save(params.filename.endsWith('.pdf') ? params.filename : `${params.filename}.pdf`);
}

export function generatePayslipPdf(params: {
  company: Pick<Company, 'legal_name' | 'business_email' | 'phone_number' | 'physical_address' | 'default_currency'>;
  item: PayrollItem;
  periodLabel: string;
  payDate: string;
  paymentStatus: string;
  payslipNumber: string;
  language?: LanguageCode;
}): void {
  const lang = params.language ?? 'en';
  const t = (key: string) => TRANSLATIONS[lang][key] ?? TRANSLATIONS.en[key] ?? key;
  const currency = params.company.default_currency || 'TZS';

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header bar
  doc.setFillColor(23, 36, 59);
  doc.rect(0, 0, pageWidth, 84, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text(params.company.legal_name, 40, 34);
  doc.setFontSize(9);
  doc.text(
    [params.company.business_email, params.company.phone_number, params.company.physical_address]
      .filter(Boolean)
      .join('  |  '),
    40,
    52,
  );
  doc.setFontSize(10);
  doc.setTextColor(22, 163, 106);
  doc.text(`${t('payslip.title')}  •  ${params.payslipNumber}`, 40, 70);

  // Employee metadata box
  doc.setTextColor(31, 41, 55);
  doc.setFontSize(10);
  const snap = params.item.employee_snapshot;
  autoTable(doc, {
    startY: 100,
    theme: 'plain',
    styles: { fontSize: 9.5, cellPadding: 4 },
    body: [
      [`${t('payslip.employee')}:`, `${snap.full_name} (${snap.employee_number})`, `${t('payslip.period')}:`, params.periodLabel],
      ['Department / Position:', `${snap.department ?? '—'} / ${snap.position ?? '—'}`, 'Pay Date / Status:', `${formatDate(params.payDate)} (${params.paymentStatus.toUpperCase()})`],
    ],
  });

  const afterMetaY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 155;

  // Earnings & Deductions table
  autoTable(doc, {
    startY: afterMetaY + 12,
    head: [[t('payslip.earnings'), 'Amount', t('payslip.deductions'), 'Amount']],
    body: [
      [t('payslip.basic'), formatCurrency(params.item.basic_salary, currency), t('payslip.paye'), formatCurrency(params.item.paye_amount, currency)],
      [t('payslip.allowances'), formatCurrency(params.item.total_allowances, currency), t('payslip.pension'), formatCurrency(params.item.pension_employee, currency)],
      [t('payslip.overtime'), formatCurrency(params.item.overtime_amount, currency), t('payslip.health'), formatCurrency(params.item.health_employee, currency)],
      [
        t('payslip.bonuses'),
        formatCurrency(params.item.bonus_amount + params.item.commission_amount + params.item.arrears_amount, currency),
        t('payslip.loans'),
        formatCurrency(params.item.loan_deduction + params.item.advance_deduction, currency),
      ],
      [
        '',
        '',
        t('payslip.otherDeductions'),
        formatCurrency(params.item.other_deductions + params.item.other_statutory_employee, currency),
      ],
      [
        t('payslip.gross'),
        formatCurrency(params.item.gross_salary, currency),
        'Total Deductions',
        formatCurrency(params.item.total_deductions, currency),
      ],
    ],
    headStyles: { fillColor: [23, 36, 59], textColor: 255 },
    styles: { fontSize: 9, cellPadding: 6 },
    columnStyles: { 1: { halign: 'right' }, 3: { halign: 'right' } },
  });

  const afterMainY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 360;

  // Net salary highlight
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(22, 163, 106);
  doc.roundedRect(40, afterMainY + 16, pageWidth - 80, 48, 6, 6, 'FD');
  doc.setTextColor(23, 36, 59);
  doc.setFontSize(10);
  doc.text(`${t('payslip.taxable')}: ${formatCurrency(params.item.taxable_income, currency)}`, 54, afterMainY + 35);
  doc.setFontSize(13);
  doc.setTextColor(14, 109, 70);
  doc.text(`${t('payslip.net')}: ${formatCurrency(params.item.net_salary, currency)}`, 54, afterMainY + 54);

  // Employer contributions table
  autoTable(doc, {
    startY: afterMainY + 80,
    head: [[t('payslip.employerContributions'), 'Amount']],
    body: [
      ['Employer Pension (NSSF/PSSSF)', formatCurrency(params.item.pension_employer, currency)],
      ['Employer Health Insurance', formatCurrency(params.item.health_employer, currency)],
      ['Skills & Development Levy (SDL)', formatCurrency(params.item.sdl_employer, currency)],
      ['Workers Compensation Fund (WCF)', formatCurrency(params.item.wcf_employer, currency)],
    ],
    headStyles: { fillColor: [100, 116, 139], textColor: 255 },
    styles: { fontSize: 8.5, cellPadding: 5 },
    columnStyles: { 1: { halign: 'right' } },
  });

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Generated by MacRoll HRMS & Payroll (MacTech Digital). Approved payroll snapshot — tamper-evident record.',
    40,
    doc.internal.pageSize.getHeight() - 30,
  );

  doc.save(`${params.payslipNumber}_${snap.employee_number}.pdf`);
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
