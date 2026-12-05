import { supabase } from '@/lib/supabase/client';
import {
  buildLoanRepaymentSchedule,
  calculatePayrollRun,
  type EmployeePayrollInput,
} from '@/lib/payroll-engine/calculator';
import { createIdempotencyKey } from '@/lib/utils';
import type {
  Announcement,
  AttendanceRecord,
  AuditLog,
  Branch,
  Company,
  CompanyMembership,
  CompanySettings,
  CompanyTeamMember,
  Department,
  Employee,
  EmployeeBankAccount,
  EmployeeDocument,
  EmployeeLoan,
  EmployeeSalaryAssignment,
  Invoice,
  LeaveBalance,
  LeaveRequest,
  LeaveType,
  NotificationItem,
  PayrollGroup,
  PayrollItem,
  PayrollPeriod,
  PayrollRun,
  Payslip,
  PerformanceGoal,
  PerformanceReview,
  PermissionCode,
  Position,
  Profile,
  ReviewCycle,
  SalaryAdvance,
  SalaryStructure,
  Shift,
  SmsLog,
  StatutoryRule,
  Subscription,
  SubscriptionPackageCode,
  SubscriptionPlan,
  SupportSession,
} from '@/types/database';

// ============================================================================
// AUTH, PROFILE & TENANT MEMBERSHIP
// ============================================================================

export async function fetchCurrentProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (error) throw error;
  return data as Profile | null;
}

export async function fetchUserMemberships(userId: string): Promise<CompanyMembership[]> {
  const { data, error } = await supabase
    .from('company_memberships')
    .select(`
      id, company_id, user_id, is_owner, status, joined_at,
      company:companies(*),
      membership_roles(
        role:roles(
          id, code, name,
          role_permissions(permission:permissions(code))
        )
      )
    `)
    .eq('user_id', userId)
    .eq('status', 'active');

  if (error) throw error;

  return (data ?? []).map((row: Record<string, unknown>) => {
    const rawRoles = (row.membership_roles as Array<{ role?: { id: string; code: string; name: string; role_permissions?: Array<{ permission?: { code: PermissionCode } }> } }>) ?? [];
    const roles: Array<{ id: string; code: string; name: string }> = [];
    const permSet = new Set<PermissionCode>();

    for (const mr of rawRoles) {
      if (mr.role) {
        roles.push({ id: mr.role.id, code: mr.role.code, name: mr.role.name });
        for (const rp of mr.role.role_permissions ?? []) {
          if (rp.permission?.code) permSet.add(rp.permission.code);
        }
      }
    }

    return {
      id: String(row.id),
      company_id: String(row.company_id),
      user_id: String(row.user_id),
      is_owner: Boolean(row.is_owner),
      status: row.status as CompanyMembership['status'],
      joined_at: (row.joined_at as string | null) ?? null,
      company: row.company as Company | undefined,
      roles,
      permissions: Array.from(permSet),
    };
  });
}

export async function registerCompanyWorkspace(input: {
  idempotencyKey: string;
  legalName: string;
  tradingName?: string;
  businessEmail: string;
  phoneNumber: string;
  industry: string;
  companySize: string;
  countryCode: string;
  region: string;
  district?: string;
  physicalAddress?: string;
  planCode: SubscriptionPackageCode;
}): Promise<string> {
  const { data, error } = await supabase.rpc('register_company_workspace', {
    p_idempotency_key: input.idempotencyKey,
    p_legal_name: input.legalName,
    p_trading_name: input.tradingName ?? null,
    p_business_email: input.businessEmail,
    p_phone_number: input.phoneNumber,
    p_industry: input.industry,
    p_company_size: input.companySize,
    p_country_code: input.countryCode,
    p_region: input.region,
    p_district: input.district ?? null,
    p_physical_address: input.physicalAddress ?? null,
    p_plan_code: input.planCode,
  });

  if (error) throw error;
  return data as string;
}

export async function fetchCompanySettings(companyId: string): Promise<CompanySettings | null> {
  const { data, error } = await supabase
    .from('company_settings')
    .select('*')
    .eq('company_id', companyId)
    .maybeSingle();
  if (error) throw error;
  return data as CompanySettings | null;
}

export async function updateCompanySettings(
  companyId: string,
  updates: Partial<CompanySettings>,
): Promise<CompanySettings> {
  const { data, error } = await supabase
    .from('company_settings')
    .update(updates)
    .eq('company_id', companyId)
    .select('*')
    .single();
  if (error) throw error;
  return data as CompanySettings;
}

// ============================================================================
// ORGANIZATION (BRANCHES, DEPARTMENTS, POSITIONS)
// ============================================================================

export async function fetchBranches(companyId: string): Promise<Branch[]> {
  const { data, error } = await supabase.from('branches').select('*').eq('company_id', companyId).order('name');
  if (error) throw error;
  return (data ?? []) as Branch[];
}

export async function createBranch(companyId: string, payload: Omit<Branch, 'id' | 'company_id' | 'is_active'>): Promise<Branch> {
  const { data, error } = await supabase
    .from('branches')
    .insert({ ...payload, company_id: companyId })
    .select('*')
    .single();
  if (error) throw error;
  return data as Branch;
}

export async function fetchDepartments(companyId: string): Promise<Department[]> {
  const { data, error } = await supabase.from('departments').select('*').eq('company_id', companyId).order('name');
  if (error) throw error;
  return (data ?? []) as Department[];
}

export async function createDepartment(
  companyId: string,
  payload: { code: string; name: string; branch_id?: string | null; description?: string | null },
): Promise<Department> {
  const { data, error } = await supabase
    .from('departments')
    .insert({ ...payload, company_id: companyId })
    .select('*')
    .single();
  if (error) throw error;
  return data as Department;
}

export async function fetchPositions(companyId: string): Promise<Position[]> {
  const { data, error } = await supabase.from('positions').select('*').eq('company_id', companyId).order('title');
  if (error) throw error;
  return (data ?? []) as Position[];
}

export async function createPosition(
  companyId: string,
  payload: { code: string; title: string; department_id?: string | null; grade_level?: string | null; description?: string | null },
): Promise<Position> {
  const { data, error } = await supabase
    .from('positions')
    .insert({ ...payload, company_id: companyId })
    .select('*')
    .single();
  if (error) throw error;
  return data as Position;
}

// ============================================================================
// EMPLOYEES & BANK ACCOUNTS & DOCUMENTS
// ============================================================================

export async function fetchEmployees(companyId: string): Promise<Employee[]> {
  const { data, error } = await supabase
    .from('employees')
    .select(`
      *,
      branch:branches(id, name),
      department:departments(id, name),
      position:positions(id, title)
    `)
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Employee[];
}

export async function createEmployee(
  companyId: string,
  payload: {
    employee_number: string;
    first_name: string;
    middle_name?: string | null;
    last_name: string;
    email?: string | null;
    phone_number?: string | null;
    date_of_birth?: string | null;
    national_id?: string | null;
    tin_number?: string | null;
    social_security_scheme?: 'NSSF' | 'PSSSF' | 'NONE';
    social_security_number?: string | null;
    residential_address?: string | null;
    employment_date: string;
    employment_type: Employee['employment_type'];
    branch_id?: string | null;
    department_id?: string | null;
    position_id?: string | null;
    work_location?: string | null;
  },
): Promise<Employee> {
  // Server-side subscription employee limit check
  const { data: limitCheck, error: limitError } = await supabase.rpc('check_company_employee_limit', {
    p_company_id: companyId,
  });
  if (limitError) throw limitError;
  const checkRow = Array.isArray(limitCheck) ? limitCheck[0] : limitCheck;
  if (checkRow && checkRow.allowed === false) {
    throw new Error(
      `Employee limit reached (${checkRow.current_count}/${checkRow.max_limit}) on the ${checkRow.plan_name} plan. Upgrade your subscription to add more employees.`,
    );
  }

  const { data, error } = await supabase
    .from('employees')
    .insert({ ...payload, company_id: companyId })
    .select('*')
    .single();
  if (error) throw error;

  // Initialize default statutory profile for employee
  await supabase.from('employee_statutory_profiles').insert({
    company_id: companyId,
    employee_id: data.id,
    pension_scheme: payload.social_security_scheme === 'NONE' ? 'EXEMPT' : (payload.social_security_scheme ?? 'NSSF'),
  });

  // Record employment history
  await supabase.from('employee_history').insert({
    company_id: companyId,
    employee_id: data.id,
    event_type: 'hired',
    effective_date: payload.employment_date,
    to_branch_id: payload.branch_id ?? null,
    to_department_id: payload.department_id ?? null,
    to_position_id: payload.position_id ?? null,
    notes: 'Initial employee onboarding',
  });

  return data as Employee;
}

export async function updateEmployeeStatus(
  companyId: string,
  employeeId: string,
  status: Employee['employment_status'],
  reason?: string,
): Promise<void> {
  const updates: Record<string, unknown> = { employment_status: status };
  if (status === 'terminated' || status === 'resigned') {
    updates.termination_date = new Date().toISOString().slice(0, 10);
    updates.termination_reason = reason ?? null;
  } else if (status === 'active') {
    updates.termination_date = null;
    updates.termination_reason = null;
  }
  const { error } = await supabase
    .from('employees')
    .update(updates)
    .eq('company_id', companyId)
    .eq('id', employeeId);
  if (error) throw error;

  await supabase.from('employee_history').insert({
    company_id: companyId,
    employee_id: employeeId,
    event_type: status === 'terminated' ? 'terminated' : status === 'active' ? 'reactivated' : 'status_change',
    effective_date: new Date().toISOString().slice(0, 10),
    notes: reason ?? `Status changed to ${status}`,
  });
}

export async function fetchEmployeeBankAccounts(companyId: string, employeeId: string): Promise<EmployeeBankAccount[]> {
  const { data, error } = await supabase
    .from('employee_bank_accounts')
    .select('*')
    .eq('company_id', companyId)
    .eq('employee_id', employeeId);
  if (error) throw error;
  return (data ?? []) as EmployeeBankAccount[];
}

// ============================================================================
// SALARY STRUCTURES & ASSIGNMENTS
// ============================================================================

export async function fetchSalaryStructures(companyId: string): Promise<SalaryStructure[]> {
  const { data, error } = await supabase
    .from('salary_structures')
    .select('*')
    .eq('company_id', companyId)
    .order('name');
  if (error) throw error;
  return (data ?? []) as SalaryStructure[];
}

export async function createSalaryStructure(
  companyId: string,
  payload: { code: string; name: string; description?: string; pay_frequency: SalaryStructure['pay_frequency'] },
): Promise<SalaryStructure> {
  const { data, error } = await supabase
    .from('salary_structures')
    .insert({ ...payload, company_id: companyId })
    .select('*')
    .single();
  if (error) throw error;
  return data as SalaryStructure;
}

export async function fetchSalaryAssignments(companyId: string): Promise<EmployeeSalaryAssignment[]> {
  const { data, error } = await supabase
    .from('employee_salary_assignments')
    .select('*, employee:employees(id, employee_number, full_name)')
    .eq('company_id', companyId)
    .order('effective_from', { ascending: false });
  if (error) throw error;
  return (data ?? []) as EmployeeSalaryAssignment[];
}

export async function createSalaryAssignment(
  companyId: string,
  payload: Omit<EmployeeSalaryAssignment, 'id' | 'company_id' | 'created_at' | 'employee'>,
): Promise<EmployeeSalaryAssignment> {
  const { data, error } = await supabase
    .from('employee_salary_assignments')
    .insert({ ...payload, company_id: companyId })
    .select('*')
    .single();
  if (error) throw error;
  return data as EmployeeSalaryAssignment;
}

// ============================================================================
// CONFIGURABLE TANZANIA STATUTORY RULES
// ============================================================================

export async function fetchStatutoryRules(companyId: string): Promise<StatutoryRule[]> {
  const { data, error } = await supabase
    .from('statutory_rules')
    .select(`
      *,
      brackets:statutory_brackets(*),
      contribution:statutory_contributions(*)
    `)
    .or(`company_id.is.null,company_id.eq.${companyId}`)
    .order('effective_from', { ascending: false });
  if (error) throw error;

  return (data ?? []).map((row: Record<string, unknown>) => ({
    ...(row as unknown as StatutoryRule),
    contribution: Array.isArray(row.contribution) ? (row.contribution[0] ?? null) : (row.contribution ?? null),
  })) as StatutoryRule[];
}

export async function createStatutoryRule(
  companyId: string,
  payload: {
    rule_type: StatutoryRule['rule_type'];
    rule_name: string;
    version_label: string;
    effective_from: string;
    calculation_method: StatutoryRule['calculation_method'];
    taxable_base: StatutoryRule['taxable_base'];
    applies_to_employee: boolean;
    applies_to_employer: boolean;
    regulatory_reference: string;
    notes?: string;
    employee_rate?: number;
    employer_rate?: number;
    brackets?: Array<{ bracket_order: number; min_amount: number; max_amount: number | null; rate: number; fixed_amount: number }>;
  },
): Promise<StatutoryRule> {
  const { data: rule, error } = await supabase
    .from('statutory_rules')
    .insert({
      company_id: companyId,
      country_code: 'TZ',
      rule_type: payload.rule_type,
      rule_name: payload.rule_name,
      version_label: payload.version_label,
      effective_from: payload.effective_from,
      calculation_method: payload.calculation_method,
      taxable_base: payload.taxable_base,
      applies_to_employee: payload.applies_to_employee,
      applies_to_employer: payload.applies_to_employer,
      is_active: true,
      is_verified_for_production: false,
      regulatory_reference: payload.regulatory_reference,
      notes: payload.notes ?? null,
    })
    .select('*')
    .single();
  if (error) throw error;

  if (payload.calculation_method === 'percentage' || payload.calculation_method === 'hybrid') {
    const { error: contribErr } = await supabase.from('statutory_contributions').insert({
      statutory_rule_id: rule.id,
      employee_rate: payload.employee_rate ?? 0,
      employer_rate: payload.employer_rate ?? 0,
    });
    if (contribErr) throw contribErr;
  }

  if (payload.brackets && payload.brackets.length > 0) {
    const { error: bracketErr } = await supabase.from('statutory_brackets').insert(
      payload.brackets.map((b) => ({
        statutory_rule_id: rule.id,
        ...b,
      })),
    );
    if (bracketErr) throw bracketErr;
  }

  return rule as StatutoryRule;
}

export async function verifyStatutoryRuleForProduction(ruleId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('statutory_rules')
    .update({
      is_verified_for_production: true,
      verified_by: userId,
      verified_at: new Date().toISOString(),
    })
    .eq('id', ruleId);
  if (error) throw error;
}

// ============================================================================
// PAYROLL ENGINE & WORKFLOW
// ============================================================================

export async function fetchPayrollGroups(companyId: string): Promise<PayrollGroup[]> {
  const { data, error } = await supabase.from('payroll_groups').select('*').eq('company_id', companyId).order('name');
  if (error) throw error;
  return (data ?? []) as PayrollGroup[];
}

export async function fetchPayrollPeriods(companyId: string): Promise<PayrollPeriod[]> {
  const { data, error } = await supabase
    .from('payroll_periods')
    .select('*')
    .eq('company_id', companyId)
    .order('start_date', { ascending: false });
  if (error) throw error;
  return (data ?? []) as PayrollPeriod[];
}

export async function createPayrollPeriod(
  companyId: string,
  payload: Omit<PayrollPeriod, 'id' | 'company_id' | 'status'>,
): Promise<PayrollPeriod> {
  const { data, error } = await supabase
    .from('payroll_periods')
    .insert({ ...payload, company_id: companyId, status: 'open' })
    .select('*')
    .single();
  if (error) throw error;
  return data as PayrollPeriod;
}

export async function fetchPayrollRuns(companyId: string): Promise<PayrollRun[]> {
  const { data, error } = await supabase
    .from('payroll_runs')
    .select('*, period:payroll_periods(*), group:payroll_groups(*)')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as PayrollRun[];
}

export async function fetchPayrollItems(companyId: string, payrollRunId: string): Promise<PayrollItem[]> {
  const { data, error } = await supabase
    .from('payroll_items')
    .select('*')
    .eq('company_id', companyId)
    .eq('payroll_run_id', payrollRunId)
    .order('created_at');
  if (error) throw error;
  return (data ?? []) as PayrollItem[];
}

export async function createAndCalculatePayrollRun(params: {
  companyId: string;
  payrollGroupId: string;
  payrollPeriodId: string;
}): Promise<PayrollRun> {
  const [employees, salaryAssignments, statutoryRules, loans] = await Promise.all([
    fetchEmployees(params.companyId),
    fetchSalaryAssignments(params.companyId),
    fetchStatutoryRules(params.companyId),
    fetchLoans(params.companyId),
  ]);

  const activeEmployees = employees.filter((e) => e.employment_status === 'active');
  if (activeEmployees.length === 0) {
    throw new Error('No active employees found for this company. Add active employees before running payroll.');
  }

  const latestSalaryByEmployee = new Map<string, EmployeeSalaryAssignment>();
  for (const assignment of salaryAssignments) {
    if (!latestSalaryByEmployee.has(assignment.employee_id)) {
      latestSalaryByEmployee.set(assignment.employee_id, assignment);
    }
  }

  const activeLoanByEmployee = new Map<string, number>();
  for (const loan of loans) {
    if (loan.status === 'active' || loan.status === 'approved') {
      const current = activeLoanByEmployee.get(loan.employee_id) ?? 0;
      const installment = Math.min(loan.monthly_installment, loan.outstanding_balance);
      activeLoanByEmployee.set(loan.employee_id, current + installment);
    }
  }

  const inputs: EmployeePayrollInput[] = activeEmployees
    .map<EmployeePayrollInput | null>((emp) => {
      const salary = latestSalaryByEmployee.get(emp.id);
      if (!salary) return null;
      return {
        employeeId: emp.id,
        employeeNumber: emp.employee_number,
        fullName: emp.full_name,
        department: emp.department?.name,
        position: emp.position?.title,
        basicSalary: salary.basic_salary,
        allowances: salary.allowances ?? [],
        loanDeduction: activeLoanByEmployee.get(emp.id) ?? 0,
        statutoryProfile: {
          payeExempt: false,
          pensionScheme: emp.social_security_scheme === 'NONE' ? 'EXEMPT' : (emp.social_security_scheme ?? 'NSSF'),
          healthInsuranceApplicable: true,
          sdlExempt: false,
          wcfExempt: false,
        },
      };
    })
    .filter((item): item is EmployeePayrollInput => item !== null);

  if (inputs.length === 0) {
    throw new Error('None of the active employees have an effective salary assignment configured.');
  }

  const activeRules = statutoryRules.filter((r) => r.is_active);
  const calculation = calculatePayrollRun(inputs, activeRules, activeEmployees.length);

  const idempotencyKey = createIdempotencyKey(`run-${params.payrollPeriodId.slice(0, 8)}`);
  const { data: run, error: runErr } = await supabase
    .from('payroll_runs')
    .insert({
      company_id: params.companyId,
      payroll_group_id: params.payrollGroupId,
      payroll_period_id: params.payrollPeriodId,
      idempotency_key: idempotencyKey,
      status: 'draft',
      employee_count: calculation.employeeCount,
      total_gross: Number(calculation.totalGross),
      total_taxable: Number(calculation.totalTaxable),
      total_statutory_employee: Number(calculation.totalStatutoryEmployee),
      total_statutory_employer: Number(calculation.totalStatutoryEmployer),
      total_other_deductions: Number(calculation.totalOtherDeductions),
      total_net: Number(calculation.totalNet),
      statutory_rules_snapshot: activeRules.map((r) => ({
        id: r.id,
        rule_type: r.rule_type,
        version_label: r.version_label,
        is_verified_for_production: r.is_verified_for_production,
      })),
    })
    .select('*')
    .single();
  if (runErr) throw runErr;

  const { error: itemsErr } = await supabase.from('payroll_items').insert(
    calculation.items.map((item) => ({
      company_id: params.companyId,
      payroll_run_id: run.id,
      employee_id: item.employeeId,
      employee_snapshot: item.employeeSnapshot,
      basic_salary: Number(item.basicSalary),
      total_allowances: Number(item.totalAllowances),
      overtime_amount: Number(item.overtimeAmount),
      bonus_amount: Number(item.bonusAmount),
      commission_amount: Number(item.commissionAmount),
      arrears_amount: Number(item.arrearsAmount),
      gross_salary: Number(item.grossSalary),
      taxable_income: Number(item.taxableIncome),
      paye_amount: Number(item.payeAmount),
      pension_employee: Number(item.pensionEmployee),
      pension_employer: Number(item.pensionEmployer),
      health_employee: Number(item.healthEmployee),
      health_employer: Number(item.healthEmployer),
      sdl_employer: Number(item.sdlEmployer),
      wcf_employer: Number(item.wcfEmployer),
      other_statutory_employee: Number(item.otherStatutoryEmployee),
      other_statutory_employer: Number(item.otherStatutoryEmployer),
      loan_deduction: Number(item.loanDeduction),
      advance_deduction: Number(item.advanceDeduction),
      unpaid_leave_deduction: Number(item.unpaidLeaveDeduction),
      other_deductions: Number(item.otherDeductions),
      total_deductions: Number(item.totalDeductions),
      net_salary: Number(item.netSalary),
      statutory_breakdown: item.statutoryBreakdown,
    })),
  );
  if (itemsErr) throw itemsErr;

  return run as PayrollRun;
}

export async function transitionPayrollRunStatus(
  payrollRunId: string,
  targetStatus: 'pending_approval' | 'approved' | 'paid' | 'reversed',
  comment?: string,
): Promise<PayrollRun> {
  const { data, error } = await supabase.rpc('transition_payroll_run_status', {
    p_payroll_run_id: payrollRunId,
    p_target_status: targetStatus,
    p_comment: comment ?? null,
  });
  if (error) throw error;
  return data as PayrollRun;
}

export async function fetchPayslips(companyId: string, employeeId?: string): Promise<Payslip[]> {
  let query = supabase
    .from('payslips')
    .select('*')
    .eq('company_id', companyId)
    .order('published_at', { ascending: false });
  if (employeeId) query = query.eq('employee_id', employeeId);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as Payslip[];
}

// ============================================================================
// ATTENDANCE, LEAVE, LOANS & PERFORMANCE
// ============================================================================

export async function fetchShifts(companyId: string): Promise<Shift[]> {
  const { data, error } = await supabase.from('shifts').select('*').eq('company_id', companyId).order('name');
  if (error) throw error;
  return (data ?? []) as Shift[];
}

export async function fetchAttendanceRecords(companyId: string): Promise<AttendanceRecord[]> {
  const { data, error } = await supabase
    .from('attendance_records')
    .select('*, employee:employees(id, employee_number, full_name)')
    .eq('company_id', companyId)
    .order('work_date', { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []) as AttendanceRecord[];
}

export async function recordAttendance(
  companyId: string,
  payload: {
    employee_id: string;
    work_date: string;
    clock_in_at?: string | null;
    clock_out_at?: string | null;
    status: AttendanceRecord['status'];
    notes?: string | null;
  },
): Promise<AttendanceRecord> {
  const { data, error } = await supabase
    .from('attendance_records')
    .upsert({ ...payload, company_id: companyId }, { onConflict: 'company_id,employee_id,work_date' })
    .select('*')
    .single();
  if (error) throw error;
  return data as AttendanceRecord;
}

export async function fetchLeaveTypes(companyId: string): Promise<LeaveType[]> {
  const { data, error } = await supabase.from('leave_types').select('*').eq('company_id', companyId).order('name');
  if (error) throw error;
  return (data ?? []) as LeaveType[];
}

export async function fetchLeaveBalances(companyId: string, employeeId?: string): Promise<LeaveBalance[]> {
  let query = supabase
    .from('leave_balances')
    .select('*, leave_type:leave_types(*)')
    .eq('company_id', companyId);
  if (employeeId) query = query.eq('employee_id', employeeId);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as LeaveBalance[];
}

export async function fetchLeaveRequests(companyId: string): Promise<LeaveRequest[]> {
  const { data, error } = await supabase
    .from('leave_requests')
    .select('*, employee:employees(id, employee_number, full_name), leave_type:leave_types(id, code, name, name_sw, is_paid)')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as LeaveRequest[];
}

export async function createLeaveRequest(
  companyId: string,
  payload: { employee_id: string; leave_type_id: string; start_date: string; end_date: string; total_days: number; reason: string },
): Promise<LeaveRequest> {
  const { data, error } = await supabase
    .from('leave_requests')
    .insert({ ...payload, company_id: companyId, status: 'pending' })
    .select('*')
    .single();
  if (error) throw error;
  return data as LeaveRequest;
}

export async function reviewLeaveRequest(
  companyId: string,
  requestId: string,
  decision: 'approved' | 'rejected' | 'cancelled',
  comment?: string,
): Promise<void> {
  const { error } = await supabase
    .from('leave_requests')
    .update({ status: decision, review_comment: comment ?? null, reviewed_at: new Date().toISOString() })
    .eq('company_id', companyId)
    .eq('id', requestId);
  if (error) throw error;
}

export async function fetchLoans(companyId: string): Promise<EmployeeLoan[]> {
  const { data, error } = await supabase
    .from('employee_loans')
    .select('*, employee:employees(id, employee_number, full_name)')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as EmployeeLoan[];
}

export async function createEmployeeLoan(
  companyId: string,
  payload: {
    employee_id: string;
    loan_type: EmployeeLoan['loan_type'];
    principal_amount: number;
    interest_rate: number;
    installment_count: number;
    start_repayment_date: string;
    notes?: string;
  },
): Promise<EmployeeLoan> {
  const plan = buildLoanRepaymentSchedule({
    principalAmount: payload.principal_amount,
    annualInterestRatePercent: payload.interest_rate,
    installmentCount: payload.installment_count,
    startRepaymentDate: payload.start_repayment_date,
  });

  const loanRef = `LN-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const { data: loan, error } = await supabase
    .from('employee_loans')
    .insert({
      company_id: companyId,
      employee_id: payload.employee_id,
      loan_reference: loanRef,
      loan_type: payload.loan_type,
      principal_amount: payload.principal_amount,
      interest_rate: payload.interest_rate,
      total_repayable: Number(plan.totalRepayable),
      monthly_installment: Number(plan.monthlyInstallment),
      installment_count: payload.installment_count,
      outstanding_balance: Number(plan.totalRepayable),
      start_repayment_date: payload.start_repayment_date,
      status: 'pending',
      notes: payload.notes ?? null,
    })
    .select('*')
    .single();
  if (error) throw error;

  await supabase.from('loan_repayments').insert(
    plan.schedule.map((inst) => ({
      company_id: companyId,
      loan_id: loan.id,
      installment_number: inst.installmentNumber,
      due_date: inst.dueDate,
      scheduled_amount: Number(inst.scheduledAmount),
      status: 'scheduled',
    })),
  );

  return loan as EmployeeLoan;
}

export async function updateLoanStatus(
  companyId: string,
  loanId: string,
  status: EmployeeLoan['status'],
): Promise<void> {
  const { error } = await supabase
    .from('employee_loans')
    .update({ status, approved_at: status === 'approved' || status === 'active' ? new Date().toISOString() : undefined })
    .eq('company_id', companyId)
    .eq('id', loanId);
  if (error) throw error;
}

export async function fetchSalaryAdvances(companyId: string): Promise<SalaryAdvance[]> {
  const { data, error } = await supabase
    .from('salary_advances')
    .select('*, employee:employees(id, employee_number, full_name)')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as SalaryAdvance[];
}

export async function fetchReviewCycles(companyId: string): Promise<ReviewCycle[]> {
  const { data, error } = await supabase
    .from('review_cycles')
    .select('*')
    .eq('company_id', companyId)
    .order('start_date', { ascending: false });
  if (error) throw error;
  return (data ?? []) as ReviewCycle[];
}

export async function fetchPerformanceGoals(companyId: string): Promise<PerformanceGoal[]> {
  const { data, error } = await supabase
    .from('performance_goals')
    .select('*, employee:employees(id, full_name)')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as PerformanceGoal[];
}

export async function fetchPerformanceReviews(companyId: string): Promise<PerformanceReview[]> {
  const { data, error } = await supabase
    .from('performance_reviews')
    .select('*, employee:employees(id, full_name, employee_number), cycle:review_cycles(id, name)')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as PerformanceReview[];
}

// ============================================================================
// NOTIFICATIONS, SMS, SUBSCRIPTIONS & SUPER ADMIN
// ============================================================================

export async function fetchNotifications(): Promise<NotificationItem[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []) as NotificationItem[];
}

export async function fetchAnnouncements(companyId: string): Promise<Announcement[]> {
  const { data, error } = await supabase
    .from('announcements')
    .select('*')
    .eq('company_id', companyId)
    .order('publish_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Announcement[];
}

export async function fetchSubscriptionPlans(): Promise<SubscriptionPlan[]> {
  const { data, error } = await supabase
    .from('subscription_plans')
    .select('*')
    .eq('is_active', true)
    .order('duration_months');
  if (error) throw error;
  return (data ?? []) as SubscriptionPlan[];
}

export async function switchCompanySubscriptionPlan(
  companyId: string,
  plan: SubscriptionPlan,
): Promise<Subscription> {
  const start = new Date();
  const end = new Date(start);
  end.setMonth(end.getMonth() + plan.duration_months);

  const { data, error } = await supabase
    .from('subscriptions')
    .update({
      plan_id: plan.id,
      billing_cycle: plan.code,
      current_period_start: start.toISOString(),
      current_period_end: end.toISOString(),
    })
    .eq('company_id', companyId)
    .select('*, plan:subscription_plans(*)')
    .single();
  if (error) throw error;
  return data as Subscription;
}

export async function fetchCompanySubscription(companyId: string): Promise<Subscription | null> {
  const { data, error } = await supabase
    .from('subscriptions')
    .select('*, plan:subscription_plans(*)')
    .eq('company_id', companyId)
    .maybeSingle();
  if (error) throw error;
  return data as Subscription | null;
}

export async function fetchCompanyInvoices(companyId: string): Promise<Invoice[]> {
  const { data, error } = await supabase
    .from('invoices')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Invoice[];
}

export async function fetchSmsLogs(companyId?: string | null): Promise<SmsLog[]> {
  let query = supabase.from('sms_logs').select('*').order('requested_at', { ascending: false }).limit(100);
  if (companyId) query = query.eq('company_id', companyId);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as SmsLog[];
}

export async function fetchAllCompaniesForSuperAdmin(): Promise<Company[]> {
  const { data, error } = await supabase.from('companies').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Company[];
}

export async function fetchAllSubscriptionsForSuperAdmin(): Promise<
  Array<Subscription & { company?: Pick<Company, 'id' | 'legal_name' | 'business_email' | 'status'> }>
> {
  const { data, error } = await supabase
    .from('subscriptions')
    .select('*, plan:subscription_plans(*), company:companies(id, legal_name, business_email, status)')
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Array<
    Subscription & { company?: Pick<Company, 'id' | 'legal_name' | 'business_email' | 'status'> }
  >;
}

export async function fetchAllProfilesForSuperAdmin(): Promise<Profile[]> {
  const { data, error } = await supabase.from('profiles').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Profile[];
}

export async function superAdminRegisterCompany(input: {
  legalName: string;
  businessEmail: string;
  phoneNumber: string;
  region?: string;
  industry?: string;
  planCode: SubscriptionPackageCode;
}): Promise<string> {
  const { data, error } = await supabase.rpc('super_admin_register_company', {
    p_legal_name: input.legalName,
    p_business_email: input.businessEmail,
    p_phone_number: input.phoneNumber,
    p_region: input.region ?? 'Dar es Salaam',
    p_industry: input.industry ?? 'General',
    p_plan_code: input.planCode,
    p_initial_status: 'active',
  });
  if (error) throw error;
  return data as string;
}

export async function superAdminUpdateSubscription(
  companyId: string,
  planCode: SubscriptionPackageCode,
  status: Subscription['status'],
): Promise<Subscription> {
  const { data, error } = await supabase.rpc('super_admin_update_subscription', {
    p_company_id: companyId,
    p_plan_code: planCode,
    p_status: status,
  });
  if (error) throw error;
  return data as Subscription;
}

export async function superAdminManageUser(
  targetUserId: string,
  updates: { accountStatus?: Profile['account_status']; isSuperAdmin?: boolean },
): Promise<Profile> {
  const { data, error } = await supabase.rpc('super_admin_manage_user', {
    p_target_user_id: targetUserId,
    p_account_status: updates.accountStatus ?? null,
    p_is_super_admin: updates.isSuperAdmin ?? null,
  });
  if (error) throw error;
  return data as Profile;
}

export async function superAdminUpdatePlan(
  planId: string,
  updates: { price?: number; monthly_price?: number; trial_days?: number; included_sms_per_month?: number },
): Promise<SubscriptionPlan> {
  const { data, error } = await supabase
    .from('subscription_plans')
    .update(updates)
    .eq('id', planId)
    .select('*')
    .single();
  if (error) throw error;
  return data as SubscriptionPlan;
}

export async function fetchSupportSessions(companyId?: string): Promise<SupportSession[]> {
  let query = supabase.from('support_sessions').select('*').order('created_at', { ascending: false });
  if (companyId) query = query.eq('company_id', companyId);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as SupportSession[];
}

export async function fetchAuditLogs(companyId?: string): Promise<AuditLog[]> {
  let query = supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(100);
  if (companyId) query = query.eq('company_id', companyId);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as AuditLog[];
}

// ============================================================================
// COMPANY PROFILE, EMPLOYEE DETAILS, DOCUMENTS, TEAM & SELF-SERVICE
// ============================================================================

export async function updateCompanyProfile(
  companyId: string,
  updates: Partial<
    Pick<
      Company,
      'trading_name' | 'business_email' | 'phone_number' | 'industry' | 'region' | 'district' | 'physical_address' | 'tin_number'
    >
  >,
): Promise<Company> {
  const { data, error } = await supabase
    .from('companies')
    .update(updates)
    .eq('id', companyId)
    .select('*')
    .single();
  if (error) throw error;
  return data as Company;
}

export async function updateEmployee(
  companyId: string,
  employeeId: string,
  updates: Partial<
    Pick<
      Employee,
      | 'first_name'
      | 'middle_name'
      | 'last_name'
      | 'email'
      | 'phone_number'
      | 'tin_number'
      | 'national_id'
      | 'social_security_scheme'
      | 'social_security_number'
      | 'residential_address'
      | 'employment_type'
      | 'branch_id'
      | 'department_id'
      | 'position_id'
      | 'work_location'
    >
  >,
): Promise<Employee> {
  const { data, error } = await supabase
    .from('employees')
    .update(updates)
    .eq('company_id', companyId)
    .eq('id', employeeId)
    .select('*')
    .single();
  if (error) throw error;
  return data as Employee;
}

export async function addEmployeeBankAccount(
  companyId: string,
  employeeId: string,
  payload: {
    payment_method: EmployeeBankAccount['payment_method'];
    bank_name?: string | null;
    mobile_money_provider?: string | null;
    account_name: string;
    account_number: string;
    is_primary?: boolean;
  },
): Promise<EmployeeBankAccount> {
  const { data, error } = await supabase
    .from('employee_bank_accounts')
    .insert({
      company_id: companyId,
      employee_id: employeeId,
      payment_method: payload.payment_method,
      bank_name: payload.bank_name ?? null,
      mobile_money_provider: payload.mobile_money_provider ?? null,
      account_name: payload.account_name,
      account_number: payload.account_number,
      is_primary: payload.is_primary ?? true,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as EmployeeBankAccount;
}

export async function deleteEmployeeBankAccount(companyId: string, accountId: string): Promise<void> {
  const { error } = await supabase
    .from('employee_bank_accounts')
    .delete()
    .eq('company_id', companyId)
    .eq('id', accountId);
  if (error) throw error;
}

export async function fetchEmployeeDocuments(companyId: string, employeeId: string): Promise<EmployeeDocument[]> {
  const { data, error } = await supabase
    .from('employee_documents')
    .select('*')
    .eq('company_id', companyId)
    .eq('employee_id', employeeId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as EmployeeDocument[];
}

export async function uploadEmployeeDocument(params: {
  companyId: string;
  employeeId: string;
  file: File;
  title: string;
  category: string;
  visibleToEmployee: boolean;
}): Promise<EmployeeDocument> {
  const safeName = params.file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `${params.companyId}/${params.employeeId}/${Date.now()}_${safeName}`;

  const { error: uploadErr } = await supabase.storage
    .from('employee-documents')
    .upload(storagePath, params.file, { upsert: false });
  if (uploadErr) throw uploadErr;

  const { data, error } = await supabase
    .from('employee_documents')
    .insert({
      company_id: params.companyId,
      employee_id: params.employeeId,
      title: params.title.trim(),
      category: params.category,
      storage_path: storagePath,
      mime_type: params.file.type || null,
      file_size_bytes: params.file.size,
      is_visible_to_employee: params.visibleToEmployee,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as EmployeeDocument;
}

export async function getEmployeeDocumentSignedUrl(storagePath: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from('employee-documents')
    .createSignedUrl(storagePath, 120);
  if (error || !data?.signedUrl) throw error ?? new Error('Unable to generate document link.');
  return data.signedUrl;
}

export async function fetchCompanyTeamMembers(companyId: string): Promise<CompanyTeamMember[]> {
  const { data, error } = await supabase
    .from('company_memberships')
    .select(`
      id, company_id, user_id, is_owner, status, joined_at,
      profile:profiles(id, email, full_name, phone_number),
      membership_roles(role:roles(id, code, name))
    `)
    .eq('company_id', companyId)
    .order('is_owner', { ascending: false });
  if (error) throw error;

  return (data ?? []).map((row: Record<string, unknown>) => {
    const rawRoles = (row.membership_roles as Array<{ role?: { id: string; code: string; name: string } }>) ?? [];
    return {
      id: String(row.id),
      company_id: String(row.company_id),
      user_id: String(row.user_id),
      is_owner: Boolean(row.is_owner),
      status: row.status as CompanyTeamMember['status'],
      joined_at: (row.joined_at as string | null) ?? null,
      profile: (row.profile as CompanyTeamMember['profile']) ?? null,
      roles: rawRoles.map((r) => r.role).filter((r): r is { id: string; code: string; name: string } => Boolean(r)),
    };
  });
}

export async function createCompanyStaffMember(input: {
  companyId: string;
  fullName: string;
  email: string;
  phoneNumber?: string;
  password?: string;
  roleCode: string;
  employeeId?: string | null;
}): Promise<{ created: boolean; userId: string; roleName: string }> {
  const { data, error } = await supabase.functions.invoke('create-staff-member', {
    body: input,
  });
  if (error) {
    let msg = error.message;
    try {
      const ctx = (error as { context?: Response }).context;
      if (ctx) {
        const parsed = (await ctx.json()) as { error?: string };
        if (parsed?.error) msg = parsed.error;
      }
    } catch {
      // Fallback to default message
    }
    throw new Error(msg);
  }
  const payload = data as { created?: boolean; userId?: string; roleName?: string; error?: string } | null;
  if (payload?.error) throw new Error(payload.error);
  return {
    created: Boolean(payload?.created),
    userId: payload?.userId ?? '',
    roleName: payload?.roleName ?? input.roleCode,
  };
}

export async function updateTeamMemberStatus(
  companyId: string,
  membershipId: string,
  status: CompanyTeamMember['status'],
): Promise<void> {
  const { error } = await supabase
    .from('company_memberships')
    .update({ status })
    .eq('company_id', companyId)
    .eq('id', membershipId);
  if (error) throw error;
}

export async function fetchTodayEmployeeAttendance(
  companyId: string,
  employeeId: string,
): Promise<AttendanceRecord | null> {
  const today = new Date().toISOString().slice(0, 10);
  const { data, error } = await supabase
    .from('attendance_records')
    .select('*')
    .eq('company_id', companyId)
    .eq('employee_id', employeeId)
    .eq('work_date', today)
    .maybeSingle();
  if (error) throw error;
  return data as AttendanceRecord | null;
}

export async function clockInSelf(companyId: string, employeeId: string): Promise<AttendanceRecord> {
  const today = new Date().toISOString().slice(0, 10);
  const { data, error } = await supabase
    .from('attendance_records')
    .insert({
      company_id: companyId,
      employee_id: employeeId,
      work_date: today,
      clock_in_at: new Date().toISOString(),
      status: 'present',
      source: 'web',
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as AttendanceRecord;
}

export async function clockOutSelf(companyId: string, recordId: string): Promise<AttendanceRecord> {
  const { data, error } = await supabase
    .from('attendance_records')
    .update({ clock_out_at: new Date().toISOString() })
    .eq('company_id', companyId)
    .eq('id', recordId)
    .select('*')
    .single();
  if (error) throw error;
  return data as AttendanceRecord;
}

export async function fetchEmployeeOwnLeaveRequests(
  companyId: string,
  employeeId: string,
): Promise<LeaveRequest[]> {
  const { data, error } = await supabase
    .from('leave_requests')
    .select('*, leave_type:leave_types(id, code, name, name_sw, is_paid)')
    .eq('company_id', companyId)
    .eq('employee_id', employeeId)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw error;
  return (data ?? []) as LeaveRequest[];
}

export async function cancelOwnLeaveRequest(companyId: string, requestId: string): Promise<void> {
  const { error } = await supabase
    .from('leave_requests')
    .update({ status: 'cancelled' })
    .eq('company_id', companyId)
    .eq('id', requestId);
  if (error) throw error;
}
