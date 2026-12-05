import { describe, expect, it } from 'vitest';
import Decimal from 'decimal.js';
import {
  buildLoanRepaymentSchedule,
  calculateContributionRule,
  calculateEmployeePayroll,
  calculatePayrollRun,
  calculateProgressiveTax,
  type EmployeePayrollInput,
} from '@/lib/payroll-engine/calculator';
import type { StatutoryBracket, StatutoryRule } from '@/types/database';

// Test-only fixture rules (explicitly injected into tests; NEVER hardcoded in production logic)
const TEST_PAYE_BRACKETS: StatutoryBracket[] = [
  { id: 'b1', statutory_rule_id: 'r-paye', bracket_order: 1, min_amount: 0, max_amount: 270000, rate: 0, fixed_amount: 0 },
  { id: 'b2', statutory_rule_id: 'r-paye', bracket_order: 2, min_amount: 270000, max_amount: 520000, rate: 0.08, fixed_amount: 0 },
  { id: 'b3', statutory_rule_id: 'r-paye', bracket_order: 3, min_amount: 520000, max_amount: 760000, rate: 0.2, fixed_amount: 20000 },
  { id: 'b4', statutory_rule_id: 'r-paye', bracket_order: 4, min_amount: 760000, max_amount: 1000000, rate: 0.25, fixed_amount: 68000 },
  { id: 'b5', statutory_rule_id: 'r-paye', bracket_order: 5, min_amount: 1000000, max_amount: null, rate: 0.3, fixed_amount: 128000 },
];

const TEST_STATUTORY_RULES: StatutoryRule[] = [
  {
    id: 'r-paye',
    company_id: 'co-a',
    country_code: 'TZ',
    rule_type: 'paye',
    rule_name: 'Test PAYE Rule',
    version_label: 'TEST-PAYE-1',
    effective_from: '2025-07-01',
    effective_to: null,
    currency: 'TZS',
    calculation_method: 'progressive_brackets',
    taxable_base: 'taxable_income',
    applies_to_employer: false,
    applies_to_employee: true,
    is_active: true,
    is_verified_for_production: true,
    regulatory_reference: 'TEST-FIXTURE',
    notes: null,
    brackets: TEST_PAYE_BRACKETS,
  },
  {
    id: 'r-nssf',
    company_id: 'co-a',
    country_code: 'TZ',
    rule_type: 'nssf',
    rule_name: 'Test NSSF Rule',
    version_label: 'TEST-NSSF-1',
    effective_from: '2025-07-01',
    effective_to: null,
    currency: 'TZS',
    calculation_method: 'percentage',
    taxable_base: 'gross_salary',
    applies_to_employer: true,
    applies_to_employee: true,
    is_active: true,
    is_verified_for_production: true,
    regulatory_reference: 'TEST-FIXTURE',
    notes: null,
    contribution: {
      id: 'c-nssf',
      statutory_rule_id: 'r-nssf',
      employee_rate: 0.1,
      employer_rate: 0.1,
      floor_amount: null,
      cap_amount: null,
      minimum_headcount_threshold: null,
    },
  },
  {
    id: 'r-sdl',
    company_id: 'co-a',
    country_code: 'TZ',
    rule_type: 'sdl',
    rule_name: 'Test SDL Rule',
    version_label: 'TEST-SDL-1',
    effective_from: '2025-07-01',
    effective_to: null,
    currency: 'TZS',
    calculation_method: 'percentage',
    taxable_base: 'gross_salary',
    applies_to_employer: true,
    applies_to_employee: false,
    is_active: true,
    is_verified_for_production: true,
    regulatory_reference: 'TEST-FIXTURE',
    notes: null,
    contribution: {
      id: 'c-sdl',
      statutory_rule_id: 'r-sdl',
      employee_rate: 0,
      employer_rate: 0.035,
      floor_amount: null,
      cap_amount: null,
      minimum_headcount_threshold: 10,
    },
  },
  {
    id: 'r-wcf',
    company_id: 'co-a',
    country_code: 'TZ',
    rule_type: 'wcf',
    rule_name: 'Test WCF Rule',
    version_label: 'TEST-WCF-1',
    effective_from: '2025-07-01',
    effective_to: null,
    currency: 'TZS',
    calculation_method: 'percentage',
    taxable_base: 'gross_salary',
    applies_to_employer: true,
    applies_to_employee: false,
    is_active: true,
    is_verified_for_production: true,
    regulatory_reference: 'TEST-FIXTURE',
    notes: null,
    contribution: {
      id: 'c-wcf',
      statutory_rule_id: 'r-wcf',
      employee_rate: 0,
      employer_rate: 0.005,
      floor_amount: null,
      cap_amount: null,
      minimum_headcount_threshold: null,
    },
  },
];

describe('Payroll & Configurable Tanzania Statutory Engine (Decimal.js)', () => {
  it('evaluates progressive PAYE boundary conditions accurately', () => {
    // At exact zero and exemption ceiling
    expect(calculateProgressiveTax(new Decimal(0), TEST_PAYE_BRACKETS).toFixed(2)).toBe('0.00');
    expect(calculateProgressiveTax(new Decimal(270000), TEST_PAYE_BRACKETS).toFixed(2)).toBe('0.00');
    // 1 TZS above threshold
    expect(calculateProgressiveTax(new Decimal(270001), TEST_PAYE_BRACKETS).toFixed(2)).toBe('0.08');
    // Exact boundary at 520,000 -> (520000 - 270000) * 0.08 = 20,000
    expect(calculateProgressiveTax(new Decimal(520000), TEST_PAYE_BRACKETS).toFixed(2)).toBe('20000.00');
    // Exact boundary at 760,000 -> 20000 + (760000 - 520000) * 0.20 = 68,000
    expect(calculateProgressiveTax(new Decimal(760000), TEST_PAYE_BRACKETS).toFixed(2)).toBe('68000.00');
    // Exact boundary at 1,000,000 -> 68000 + (1000000 - 760000) * 0.25 = 128,000
    expect(calculateProgressiveTax(new Decimal(1000000), TEST_PAYE_BRACKETS).toFixed(2)).toBe('128000.00');
    // Upper unbounded bracket: 1,500,000 -> 128000 + 500000 * 0.30 = 278,000
    expect(calculateProgressiveTax(new Decimal(1500000), TEST_PAYE_BRACKETS).toFixed(2)).toBe('278000.00');
  });

  it('respects headcount thresholds (e.g. SDL) and employer/employee splits', () => {
    const sdlRule = TEST_STATUTORY_RULES.find((r) => r.rule_type === 'sdl')!;
    // Below threshold (9 employees) -> 0
    const under = calculateContributionRule(new Decimal(1000000), sdlRule, 9);
    expect(under.employer.toFixed(2)).toBe('0.00');
    // At threshold (10 employees) -> 35,000
    const atThreshold = calculateContributionRule(new Decimal(1000000), sdlRule, 10);
    expect(atThreshold.employee.toFixed(2)).toBe('0.00');
    expect(atThreshold.employer.toFixed(2)).toBe('35000.00');
  });

  it('calculates gross, taxable income, PAYE, NSSF, loans, and net salary with zero floating-point drift', () => {
    const emp: EmployeePayrollInput = {
      employeeId: 'emp-1',
      employeeNumber: 'EMP-001',
      fullName: 'Juma Mwakyusa',
      basicSalary: '1000000.10',
      allowances: [
        { code: 'HOUSING', name: 'Housing', component_type: 'housing', amount: 200000.2, is_taxable: true, is_pensionable: false },
        { code: 'MEDICAL', name: 'Medical', component_type: 'medical', amount: 50000.0, is_taxable: false, is_pensionable: false },
      ],
      overtimeAmount: '50000.00',
      loanDeduction: '100000.00',
      statutoryProfile: {
        payeExempt: false,
        pensionScheme: 'NSSF',
        healthInsuranceApplicable: false,
        sdlExempt: false,
        wcfExempt: false,
      },
    };

    const res = calculateEmployeePayroll(emp, TEST_STATUTORY_RULES, 12);
    // Gross = 1,000,000.10 + 200,000.20 + 50,000 + 50,000 = 1,300,000.30 (avoiding JS 0.1+0.2=0.30000000000000004!)
    expect(res.grossSalary).toBe('1300000.30');
    // NSSF 10% of Gross = 130,000.03
    expect(res.pensionEmployee).toBe('130000.03');
    expect(res.pensionEmployer).toBe('130000.03');
    // Taxable = (Gross - non-taxable medical 50,000) - NSSF emp 130,000.03 = 1,250,000.30 - 130,000.03 = 1,120,000.27
    expect(res.taxableIncome).toBe('1120000.27');
    // PAYE = 128,000 + (120,000.27 * 0.30) = 128,000 + 36,000.08 = 164,000.08
    expect(res.payeAmount).toBe('164000.08');
    // SDL = 3.5% of 1,300,000.30 = 45,500.01
    expect(res.sdlEmployer).toBe('45500.01');
    // Total Deductions = 164,000.08 + 130,000.03 + 100,000 = 394,000.11
    expect(res.totalDeductions).toBe('394000.11');
    // Net = 1,300,000.30 - 394,000.11 = 906,000.19
    expect(res.netSalary).toBe('906000.19');
    expect(res.hasNegativeNetWarning).toBe(false);
  });

  it('aggregates multi-employee payroll run totals consistently', () => {
    const employees: EmployeePayrollInput[] = [
      {
        employeeId: 'e1',
        employeeNumber: 'EMP-001',
        fullName: 'Alice',
        basicSalary: 500000,
        allowances: [],
        statutoryProfile: { payeExempt: false, pensionScheme: 'NSSF', healthInsuranceApplicable: false, sdlExempt: false, wcfExempt: false },
      },
      {
        employeeId: 'e2',
        employeeNumber: 'EMP-002',
        fullName: 'Baraka',
        basicSalary: 800000,
        allowances: [],
        statutoryProfile: { payeExempt: true, pensionScheme: 'EXEMPT', healthInsuranceApplicable: false, sdlExempt: true, wcfExempt: true },
      },
    ];

    const summary = calculatePayrollRun(employees, TEST_STATUTORY_RULES, 5);
    expect(summary.employeeCount).toBe(2);
    expect(summary.totalGross).toBe('1300000.00');
    // Employee 2 is exempt from PAYE & pension -> Net equals 800,000
    expect(summary.items[1]!.netSalary).toBe('800000.00');
    expect(summary.items[1]!.payeAmount).toBe('0.00');
  });

  it('reconciles loan repayment schedules to exact zero balance without rounding drift', () => {
    const plan = buildLoanRepaymentSchedule({
      principalAmount: 1000000,
      annualInterestRatePercent: 0,
      installmentCount: 3,
      startRepaymentDate: '2026-01-25',
    });

    expect(plan.totalRepayable).toBe('1000000.00');
    expect(plan.schedule).toHaveLength(3);
    expect(plan.schedule[0]!.scheduledAmount).toBe('333333.33');
    expect(plan.schedule[1]!.scheduledAmount).toBe('333333.33');
    // Final installment absorbs the 0.01 rounding remainder
    expect(plan.schedule[2]!.scheduledAmount).toBe('333333.34');
    expect(plan.schedule[2]!.remainingBalance).toBe('0.00');

    const totalScheduled = plan.schedule.reduce((acc, s) => acc.plus(s.scheduledAmount), new Decimal(0));
    expect(totalScheduled.toFixed(2)).toBe('1000000.00');
  });
});
