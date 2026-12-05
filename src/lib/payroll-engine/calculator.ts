import Decimal from 'decimal.js';
import type {
  SalaryAllowanceItem,
  StatutoryBracket,
  StatutoryRule,
  StatutoryRuleType,
} from '@/types/database';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export interface EmployeePayrollInput {
  employeeId: string;
  employeeNumber: string;
  fullName: string;
  department?: string;
  position?: string;
  bankSummary?: string;
  basicSalary: number | string;
  allowances: SalaryAllowanceItem[];
  overtimeAmount?: number | string;
  bonusAmount?: number | string;
  commissionAmount?: number | string;
  arrearsAmount?: number | string;
  unpaidLeaveDeduction?: number | string;
  loanDeduction?: number | string;
  advanceDeduction?: number | string;
  otherDeductions?: Array<{ code: string; label: string; amount: number | string; isPreTax?: boolean }>;
  statutoryProfile: {
    payeExempt: boolean;
    pensionScheme: 'NSSF' | 'PSSSF' | 'EXEMPT';
    healthInsuranceApplicable: boolean;
    sdlExempt: boolean;
    wcfExempt: boolean;
  };
}

export interface StatutoryLineResult {
  ruleId: string;
  ruleType: StatutoryRuleType;
  ruleName: string;
  versionLabel: string;
  employeeAmount: Decimal;
  employerAmount: Decimal;
}

export interface CalculatedPayrollItem {
  employeeId: string;
  employeeSnapshot: {
    employee_number: string;
    full_name: string;
    department?: string;
    position?: string;
    bank_summary?: string;
  };
  basicSalary: string;
  totalAllowances: string;
  overtimeAmount: string;
  bonusAmount: string;
  commissionAmount: string;
  arrearsAmount: string;
  grossSalary: string;
  taxableIncome: string;
  payeAmount: string;
  pensionEmployee: string;
  pensionEmployer: string;
  healthEmployee: string;
  healthEmployer: string;
  sdlEmployer: string;
  wcfEmployer: string;
  otherStatutoryEmployee: string;
  otherStatutoryEmployer: string;
  loanDeduction: string;
  advanceDeduction: string;
  unpaidLeaveDeduction: string;
  otherDeductions: string;
  totalDeductions: string;
  netSalary: string;
  hasNegativeNetWarning: boolean;
  statutoryBreakdown: Array<{
    rule_id: string;
    rule_type: StatutoryRuleType;
    rule_name: string;
    version_label: string;
    employee_amount: number;
    employer_amount: number;
  }>;
}

export interface CalculatedPayrollRunSummary {
  employeeCount: number;
  totalGross: string;
  totalTaxable: string;
  totalStatutoryEmployee: string;
  totalStatutoryEmployer: string;
  totalOtherDeductions: string;
  totalNet: string;
  items: CalculatedPayrollItem[];
}

function toMoney(value: Decimal): Decimal {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

/**
 * Evaluates progressive tax brackets using Decimal.js with zero hardcoded rates.
 * Each bracket defines [min_amount, max_amount], marginal rate (0..1), and optional fixed base tax.
 */
export function calculateProgressiveTax(
  taxableAmount: Decimal,
  brackets: readonly StatutoryBracket[],
): Decimal {
  if (taxableAmount.lte(0) || brackets.length === 0) {
    return new Decimal(0);
  }

  const ordered = [...brackets].sort((a, b) => a.bracket_order - b.bracket_order);

  // Determine the applicable bracket where min_amount <= taxableAmount <= max_amount (or max_amount is null)
  // Supports both cumulative fixed_amount tables (standard TRA format) and piecewise marginal brackets.
  const hasFixedBase = ordered.some((b) => new Decimal(b.fixed_amount).gt(0));

  if (hasFixedBase) {
    let matched: StatutoryBracket | undefined;
    for (const bracket of ordered) {
      const min = new Decimal(bracket.min_amount);
      const max = bracket.max_amount === null ? null : new Decimal(bracket.max_amount);
      if (taxableAmount.gt(min) && (max === null || taxableAmount.lte(max))) {
        matched = bracket;
        break;
      }
      if (taxableAmount.eq(min) && bracket.bracket_order === 1) {
        matched = bracket;
        break;
      }
    }
    if (!matched) {
      // Fallback to highest bracket if above all upper bounds
      const last = ordered[ordered.length - 1];
      if (last && taxableAmount.gt(new Decimal(last.min_amount))) {
        matched = last;
      } else {
        return new Decimal(0);
      }
    }

    const excess = Decimal.max(0, taxableAmount.minus(matched.min_amount));
    const tax = new Decimal(matched.fixed_amount).plus(excess.times(matched.rate));
    return toMoney(tax);
  }

  // Piecewise marginal accumulation
  let totalTax = new Decimal(0);
  for (const bracket of ordered) {
    const min = new Decimal(bracket.min_amount);
    const max = bracket.max_amount === null ? null : new Decimal(bracket.max_amount);
    if (taxableAmount.lte(min)) break;
    const upper = max ? Decimal.min(taxableAmount, max) : taxableAmount;
    const slice = Decimal.max(0, upper.minus(min));
    totalTax = totalTax.plus(slice.times(bracket.rate));
  }

  return toMoney(totalTax);
}

/**
 * Evaluates a percentage-based statutory contribution rule (NSSF, PSSSF, Health, SDL, WCF, etc.)
 * using only administrator-configured database parameters.
 */
export function calculateContributionRule(
  baseAmount: Decimal,
  rule: StatutoryRule,
  companyActiveHeadcount: number,
): { employee: Decimal; employer: Decimal } {
  const contrib = rule.contribution;
  if (!contrib || baseAmount.lte(0)) {
    return { employee: new Decimal(0), employer: new Decimal(0) };
  }

  if (
    contrib.minimum_headcount_threshold !== null &&
    companyActiveHeadcount < contrib.minimum_headcount_threshold
  ) {
    return { employee: new Decimal(0), employer: new Decimal(0) };
  }

  let effectiveBase = baseAmount;
  if (contrib.floor_amount !== null) {
    effectiveBase = Decimal.max(effectiveBase, new Decimal(contrib.floor_amount));
  }
  if (contrib.cap_amount !== null) {
    effectiveBase = Decimal.min(effectiveBase, new Decimal(contrib.cap_amount));
  }

  const employee = rule.applies_to_employee
    ? toMoney(effectiveBase.times(contrib.employee_rate))
    : new Decimal(0);
  const employer = rule.applies_to_employer
    ? toMoney(effectiveBase.times(contrib.employer_rate))
    : new Decimal(0);

  return { employee, employer };
}

function resolveBase(
  rule: StatutoryRule,
  bases: {
    basic: Decimal;
    gross: Decimal;
    taxable: Decimal;
    pensionable: Decimal;
  },
): Decimal {
  switch (rule.taxable_base) {
    case 'basic_salary':
      return bases.basic;
    case 'gross_salary':
      return bases.gross;
    case 'pensionable_salary':
      return bases.pensionable;
    case 'taxable_income':
    default:
      return bases.taxable;
  }
}

export function calculateEmployeePayroll(
  input: EmployeePayrollInput,
  activeStatutoryRules: readonly StatutoryRule[],
  companyActiveHeadcount: number,
): CalculatedPayrollItem {
  const basic = toMoney(new Decimal(input.basicSalary || 0));

  let totalAllowances = new Decimal(0);
  let taxableAllowances = new Decimal(0);
  let pensionableAllowances = new Decimal(0);

  for (const allowance of input.allowances) {
    const amt = toMoney(new Decimal(allowance.amount || 0));
    totalAllowances = totalAllowances.plus(amt);
    if (allowance.is_taxable) taxableAllowances = taxableAllowances.plus(amt);
    if (allowance.is_pensionable) pensionableAllowances = pensionableAllowances.plus(amt);
  }

  const overtime = toMoney(new Decimal(input.overtimeAmount || 0));
  const bonus = toMoney(new Decimal(input.bonusAmount || 0));
  const commission = toMoney(new Decimal(input.commissionAmount || 0));
  const arrears = toMoney(new Decimal(input.arrearsAmount || 0));
  const unpaidLeave = toMoney(new Decimal(input.unpaidLeaveDeduction || 0));

  const gross = toMoney(
    basic.plus(totalAllowances).plus(overtime).plus(bonus).plus(commission).plus(arrears).minus(unpaidLeave),
  );
  const safeGross = Decimal.max(0, gross);
  const pensionableBase = toMoney(basic.plus(pensionableAllowances));

  // Pre-tax voluntary deductions
  let preTaxDeductions = new Decimal(0);
  let postTaxOtherDeductions = new Decimal(0);
  for (const d of input.otherDeductions ?? []) {
    const amt = toMoney(new Decimal(d.amount || 0));
    if (d.isPreTax) preTaxDeductions = preTaxDeductions.plus(amt);
    else postTaxOtherDeductions = postTaxOtherDeductions.plus(amt);
  }

  const breakdown: StatutoryLineResult[] = [];

  let pensionEmployee = new Decimal(0);
  let pensionEmployer = new Decimal(0);
  let healthEmployee = new Decimal(0);
  let healthEmployer = new Decimal(0);
  let sdlEmployer = new Decimal(0);
  let wcfEmployer = new Decimal(0);
  let otherStatutoryEmployee = new Decimal(0);
  let otherStatutoryEmployer = new Decimal(0);

  // Step 1: Evaluate non-PAYE statutory contributions first (so employee pension reduces taxable income)
  const nonPayeRules = activeStatutoryRules.filter((r) => r.is_active && r.rule_type !== 'paye');

  for (const rule of nonPayeRules) {
    if (rule.rule_type === 'nssf' && input.statutoryProfile.pensionScheme !== 'NSSF') continue;
    if (rule.rule_type === 'psssf' && input.statutoryProfile.pensionScheme !== 'PSSSF') continue;
    if (rule.rule_type === 'health_insurance' && !input.statutoryProfile.healthInsuranceApplicable) continue;
    if (rule.rule_type === 'sdl' && input.statutoryProfile.sdlExempt) continue;
    if (rule.rule_type === 'wcf' && input.statutoryProfile.wcfExempt) continue;

    const base = resolveBase(rule, {
      basic,
      gross: safeGross,
      taxable: safeGross,
      pensionable: pensionableBase,
    });

    const { employee, employer } = calculateContributionRule(base, rule, companyActiveHeadcount);

    if (rule.rule_type === 'nssf' || rule.rule_type === 'psssf') {
      pensionEmployee = pensionEmployee.plus(employee);
      pensionEmployer = pensionEmployer.plus(employer);
    } else if (rule.rule_type === 'health_insurance') {
      healthEmployee = healthEmployee.plus(employee);
      healthEmployer = healthEmployer.plus(employer);
    } else if (rule.rule_type === 'sdl') {
      sdlEmployer = sdlEmployer.plus(employer);
    } else if (rule.rule_type === 'wcf') {
      wcfEmployer = wcfEmployer.plus(employer);
    } else {
      otherStatutoryEmployee = otherStatutoryEmployee.plus(employee);
      otherStatutoryEmployer = otherStatutoryEmployer.plus(employer);
    }

    breakdown.push({
      ruleId: rule.id,
      ruleType: rule.rule_type,
      ruleName: rule.rule_name,
      versionLabel: rule.version_label,
      employeeAmount: employee,
      employerAmount: employer,
    });
  }

  // Step 2: Taxable income = taxable earnings - employee pension contribution - pre-tax deductions
  const taxableEarnings = basic
    .plus(taxableAllowances)
    .plus(overtime)
    .plus(bonus)
    .plus(commission)
    .plus(arrears)
    .minus(unpaidLeave);

  const taxableIncome = toMoney(Decimal.max(0, taxableEarnings.minus(pensionEmployee).minus(preTaxDeductions)));

  // Step 3: Evaluate PAYE from configured brackets
  let payeAmount = new Decimal(0);
  const payeRule = activeStatutoryRules.find((r) => r.is_active && r.rule_type === 'paye');
  if (payeRule && !input.statutoryProfile.payeExempt) {
    payeAmount = calculateProgressiveTax(taxableIncome, payeRule.brackets ?? []);
    breakdown.push({
      ruleId: payeRule.id,
      ruleType: 'paye',
      ruleName: payeRule.rule_name,
      versionLabel: payeRule.version_label,
      employeeAmount: payeAmount,
      employerAmount: new Decimal(0),
    });
  }

  const loanDeduction = toMoney(new Decimal(input.loanDeduction || 0));
  const advanceDeduction = toMoney(new Decimal(input.advanceDeduction || 0));
  const allOtherDeductions = toMoney(preTaxDeductions.plus(postTaxOtherDeductions));

  const totalDeductions = toMoney(
    payeAmount
      .plus(pensionEmployee)
      .plus(healthEmployee)
      .plus(otherStatutoryEmployee)
      .plus(loanDeduction)
      .plus(advanceDeduction)
      .plus(allOtherDeductions),
  );

  const rawNet = toMoney(safeGross.minus(totalDeductions));
  const hasNegativeNetWarning = rawNet.lt(0);

  return {
    employeeId: input.employeeId,
    employeeSnapshot: {
      employee_number: input.employeeNumber,
      full_name: input.fullName,
      department: input.department,
      position: input.position,
      bank_summary: input.bankSummary,
    },
    basicSalary: basic.toFixed(2),
    totalAllowances: totalAllowances.toFixed(2),
    overtimeAmount: overtime.toFixed(2),
    bonusAmount: bonus.toFixed(2),
    commissionAmount: commission.toFixed(2),
    arrearsAmount: arrears.toFixed(2),
    grossSalary: safeGross.toFixed(2),
    taxableIncome: taxableIncome.toFixed(2),
    payeAmount: payeAmount.toFixed(2),
    pensionEmployee: pensionEmployee.toFixed(2),
    pensionEmployer: pensionEmployer.toFixed(2),
    healthEmployee: healthEmployee.toFixed(2),
    healthEmployer: healthEmployer.toFixed(2),
    sdlEmployer: sdlEmployer.toFixed(2),
    wcfEmployer: wcfEmployer.toFixed(2),
    otherStatutoryEmployee: otherStatutoryEmployee.toFixed(2),
    otherStatutoryEmployer: otherStatutoryEmployer.toFixed(2),
    loanDeduction: loanDeduction.toFixed(2),
    advanceDeduction: advanceDeduction.toFixed(2),
    unpaidLeaveDeduction: unpaidLeave.toFixed(2),
    otherDeductions: allOtherDeductions.toFixed(2),
    totalDeductions: totalDeductions.toFixed(2),
    netSalary: rawNet.toFixed(2),
    hasNegativeNetWarning,
    statutoryBreakdown: breakdown.map((b) => ({
      rule_id: b.ruleId,
      rule_type: b.ruleType,
      rule_name: b.ruleName,
      version_label: b.versionLabel,
      employee_amount: b.employeeAmount.toNumber(),
      employer_amount: b.employerAmount.toNumber(),
    })),
  };
}

export function calculatePayrollRun(
  employees: readonly EmployeePayrollInput[],
  activeStatutoryRules: readonly StatutoryRule[],
  companyActiveHeadcount = employees.length,
): CalculatedPayrollRunSummary {
  const items = employees.map((emp) =>
    calculateEmployeePayroll(emp, activeStatutoryRules, companyActiveHeadcount),
  );

  let totalGross = new Decimal(0);
  let totalTaxable = new Decimal(0);
  let totalStatutoryEmployee = new Decimal(0);
  let totalStatutoryEmployer = new Decimal(0);
  let totalOtherDeductions = new Decimal(0);
  let totalNet = new Decimal(0);

  for (const item of items) {
    totalGross = totalGross.plus(item.grossSalary);
    totalTaxable = totalTaxable.plus(item.taxableIncome);
    totalStatutoryEmployee = totalStatutoryEmployee
      .plus(item.payeAmount)
      .plus(item.pensionEmployee)
      .plus(item.healthEmployee)
      .plus(item.otherStatutoryEmployee);
    totalStatutoryEmployer = totalStatutoryEmployer
      .plus(item.pensionEmployer)
      .plus(item.healthEmployer)
      .plus(item.sdlEmployer)
      .plus(item.wcfEmployer)
      .plus(item.otherStatutoryEmployer);
    totalOtherDeductions = totalOtherDeductions
      .plus(item.loanDeduction)
      .plus(item.advanceDeduction)
      .plus(item.otherDeductions);
    totalNet = totalNet.plus(item.netSalary);
  }

  return {
    employeeCount: items.length,
    totalGross: toMoney(totalGross).toFixed(2),
    totalTaxable: toMoney(totalTaxable).toFixed(2),
    totalStatutoryEmployee: toMoney(totalStatutoryEmployee).toFixed(2),
    totalStatutoryEmployer: toMoney(totalStatutoryEmployer).toFixed(2),
    totalOtherDeductions: toMoney(totalOtherDeductions).toFixed(2),
    totalNet: toMoney(totalNet).toFixed(2),
    items,
  };
}

export interface LoanInstallmentPlan {
  installmentNumber: number;
  dueDate: string;
  scheduledAmount: string;
  remainingBalance: string;
}

/**
 * Generates an exact Decimal.js loan repayment schedule where the final installment
 * reconciles any rounding remainder to zero balance.
 */
export function buildLoanRepaymentSchedule(params: {
  principalAmount: number | string;
  annualInterestRatePercent: number | string;
  installmentCount: number;
  startRepaymentDate: string;
}): {
  totalRepayable: string;
  monthlyInstallment: string;
  schedule: LoanInstallmentPlan[];
} {
  const principal = toMoney(new Decimal(params.principalAmount));
  const rate = new Decimal(params.annualInterestRatePercent || 0).div(100);
  const count = Math.max(1, Math.floor(params.installmentCount));

  const interest = toMoney(principal.times(rate));
  const totalRepayable = toMoney(principal.plus(interest));
  const standardInstallment = toMoney(totalRepayable.div(count));

  const schedule: LoanInstallmentPlan[] = [];
  let remaining = totalRepayable;
  const baseDate = new Date(params.startRepaymentDate);

  for (let i = 1; i <= count; i++) {
    const due = new Date(baseDate);
    due.setMonth(due.getMonth() + (i - 1));
    const amount = i === count ? remaining : Decimal.min(standardInstallment, remaining);
    remaining = toMoney(remaining.minus(amount));

    schedule.push({
      installmentNumber: i,
      dueDate: due.toISOString().slice(0, 10),
      scheduledAmount: amount.toFixed(2),
      remainingBalance: remaining.toFixed(2),
    });
  }

  return {
    totalRepayable: totalRepayable.toFixed(2),
    monthlyInstallment: standardInstallment.toFixed(2),
    schedule,
  };
}
