export type LanguageCode = 'en' | 'sw';

export type RoleCode =
  | 'platform_super_admin'
  | 'company_owner'
  | 'hr_manager'
  | 'payroll_manager'
  | 'accountant'
  | 'department_manager'
  | 'supervisor'
  | 'employee';

export type PermissionCode =
  | 'company.view'
  | 'company.manage'
  | 'users.view'
  | 'users.manage'
  | 'organization.view'
  | 'organization.manage'
  | 'employees.view'
  | 'employees.create'
  | 'employees.edit'
  | 'employees.delete'
  | 'employees.bank.view'
  | 'employees.bank.manage'
  | 'salary.view'
  | 'salary.manage'
  | 'payroll.view'
  | 'payroll.process'
  | 'payroll.approve'
  | 'statutory.manage'
  | 'attendance.view'
  | 'attendance.manage'
  | 'leave.view'
  | 'leave.approve'
  | 'leave.manage'
  | 'loans.view'
  | 'loans.approve'
  | 'performance.view'
  | 'performance.manage'
  | 'reports.view'
  | 'reports.financial'
  | 'reports.export'
  | 'notifications.manage'
  | 'subscription.view'
  | 'subscription.manage'
  | 'audit.view'
  | 'self_service.access';

export interface Profile {
  id: string;
  full_name: string;
  email: string | null;
  phone_number: string | null;
  phone_verified: boolean;
  avatar_path: string | null;
  preferred_language: LanguageCode;
  is_platform_super_admin: boolean;
  mfa_enabled: boolean;
  account_status: 'pending' | 'active' | 'suspended';
  created_at: string;
}

export interface Company {
  id: string;
  legal_name: string;
  trading_name: string | null;
  business_email: string;
  phone_number: string;
  industry: string | null;
  company_size: '1-10' | '11-50' | '51-200' | '201-500' | '501+' | null;
  country_code: string;
  region: string | null;
  district: string | null;
  physical_address: string | null;
  tin_number: string | null;
  logo_path: string | null;
  default_currency: string;
  default_language: LanguageCode;
  status: 'pending' | 'active' | 'suspended' | 'archived';
  onboarding_completed: boolean;
  created_at: string;
}

export interface CompanySettings {
  id: string;
  company_id: string;
  employee_number_prefix: string;
  employee_number_next_seq: number;
  payroll_approval_levels: number;
  auto_deduct_unpaid_leave: boolean;
  auto_deduct_lateness: boolean;
  working_days_per_month: number;
  working_hours_per_day: number;
  sms_notifications_enabled: boolean;
  email_notifications_enabled: boolean;
  whatsapp_notifications_enabled: boolean;
  notification_preferences: Record<string, boolean>;
}

export interface CompanyMembership {
  id: string;
  company_id: string;
  user_id: string;
  is_owner: boolean;
  status: 'invited' | 'active' | 'suspended' | 'revoked';
  joined_at: string | null;
  company?: Company;
  roles?: Array<{ id: string; code: string; name: string }>;
  permissions?: PermissionCode[];
}

export interface Branch {
  id: string;
  company_id: string;
  code: string;
  name: string;
  region: string | null;
  district: string | null;
  address: string | null;
  phone: string | null;
  is_headquarters: boolean;
  is_active: boolean;
}

export interface Department {
  id: string;
  company_id: string;
  branch_id: string | null;
  parent_department_id: string | null;
  code: string;
  name: string;
  description: string | null;
  is_active: boolean;
}

export interface Position {
  id: string;
  company_id: string;
  department_id: string | null;
  code: string;
  title: string;
  grade_level: string | null;
  description: string | null;
  is_active: boolean;
}

export type EmploymentType = 'full_time' | 'part_time' | 'contract' | 'intern' | 'casual';
export type EmploymentStatus = 'active' | 'on_leave' | 'suspended' | 'terminated' | 'resigned';

export interface Employee {
  id: string;
  company_id: string;
  user_id: string | null;
  employee_number: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  full_name: string;
  photo_path: string | null;
  date_of_birth: string | null;
  gender: string | null;
  national_id: string | null;
  tin_number: string | null;
  social_security_scheme: 'NSSF' | 'PSSSF' | 'NONE' | null;
  social_security_number: string | null;
  email: string | null;
  phone_number: string | null;
  residential_address: string | null;
  employment_date: string;
  employment_type: EmploymentType;
  employment_status: EmploymentStatus;
  termination_date: string | null;
  termination_reason: string | null;
  branch_id: string | null;
  department_id: string | null;
  position_id: string | null;
  supervisor_id: string | null;
  work_location: string | null;
  created_at: string;
  branch?: Pick<Branch, 'id' | 'name'> | null;
  department?: Pick<Department, 'id' | 'name'> | null;
  position?: Pick<Position, 'id' | 'title'> | null;
}

export interface EmployeeBankAccount {
  id: string;
  company_id: string;
  employee_id: string;
  payment_method: 'bank_transfer' | 'mobile_money' | 'cash' | 'cheque';
  bank_name: string | null;
  branch_name: string | null;
  account_name: string;
  account_number: string;
  swift_code: string | null;
  mobile_money_provider: string | null;
  is_primary: boolean;
}

export interface EmployeeDocument {
  id: string;
  company_id: string;
  employee_id: string;
  category: string;
  title: string;
  storage_path: string;
  mime_type: string | null;
  file_size_bytes: number | null;
  is_visible_to_employee: boolean;
  created_at: string;
}

export interface CompanyTeamMember {
  id: string;
  company_id: string;
  user_id: string;
  is_owner: boolean;
  status: 'active' | 'invited' | 'suspended' | 'revoked';
  joined_at: string | null;
  profile?: Pick<Profile, 'id' | 'email' | 'full_name' | 'phone_number'> | null;
  roles: Array<{ id: string; code: string; name: string }>;
}

export interface SalaryAllowanceItem {
  code: string;
  name: string;
  component_type: string;
  amount: number;
  is_taxable: boolean;
  is_pensionable: boolean;
}

export interface SalaryStructure {
  id: string;
  company_id: string;
  code: string;
  name: string;
  description: string | null;
  pay_frequency: 'monthly' | 'weekly' | 'daily' | 'hourly' | 'custom';
  currency: string;
  is_active: boolean;
}

export interface EmployeeSalaryAssignment {
  id: string;
  company_id: string;
  employee_id: string;
  structure_id: string | null;
  pay_frequency: 'monthly' | 'weekly' | 'daily' | 'hourly' | 'custom';
  currency: string;
  basic_salary: number;
  allowances: SalaryAllowanceItem[];
  effective_from: string;
  effective_to: string | null;
  change_reason: string | null;
  created_at: string;
  employee?: Pick<Employee, 'id' | 'employee_number' | 'full_name'>;
}

export type StatutoryRuleType = 'paye' | 'nssf' | 'psssf' | 'health_insurance' | 'sdl' | 'wcf' | 'other';

export interface StatutoryBracket {
  id: string;
  statutory_rule_id: string;
  bracket_order: number;
  min_amount: number;
  max_amount: number | null;
  rate: number;
  fixed_amount: number;
}

export interface StatutoryContribution {
  id: string;
  statutory_rule_id: string;
  employee_rate: number;
  employer_rate: number;
  floor_amount: number | null;
  cap_amount: number | null;
  minimum_headcount_threshold: number | null;
}

export interface StatutoryRule {
  id: string;
  company_id: string | null;
  country_code: string;
  rule_type: StatutoryRuleType;
  rule_name: string;
  version_label: string;
  effective_from: string;
  effective_to: string | null;
  currency: string;
  calculation_method: 'progressive_brackets' | 'percentage' | 'fixed' | 'hybrid';
  taxable_base: 'basic_salary' | 'gross_salary' | 'taxable_income' | 'pensionable_salary';
  applies_to_employer: boolean;
  applies_to_employee: boolean;
  is_active: boolean;
  is_verified_for_production: boolean;
  regulatory_reference: string | null;
  notes: string | null;
  brackets?: StatutoryBracket[];
  contribution?: StatutoryContribution | null;
}

export type PayrollRunStatus = 'draft' | 'calculating' | 'pending_approval' | 'approved' | 'paid' | 'reversed';

export interface PayrollGroup {
  id: string;
  company_id: string;
  code: string;
  name: string;
  pay_frequency: 'monthly' | 'weekly' | 'custom';
  currency: string;
  is_default: boolean;
}

export interface PayrollPeriod {
  id: string;
  company_id: string;
  payroll_group_id: string;
  period_code: string;
  period_label: string;
  start_date: string;
  end_date: string;
  pay_date: string;
  status: 'open' | 'processing' | 'closed';
}

export interface PayrollRun {
  id: string;
  company_id: string;
  payroll_group_id: string;
  payroll_period_id: string;
  run_number: number;
  idempotency_key: string;
  status: PayrollRunStatus;
  currency: string;
  employee_count: number;
  total_gross: number;
  total_taxable: number;
  total_statutory_employee: number;
  total_statutory_employer: number;
  total_other_deductions: number;
  total_net: number;
  statutory_rules_snapshot: unknown[];
  approved_at: string | null;
  locked_at: string | null;
  paid_at: string | null;
  reversed_at: string | null;
  reversal_reason: string | null;
  created_at: string;
  period?: PayrollPeriod;
  group?: PayrollGroup;
}

export interface PayrollItem {
  id: string;
  company_id: string;
  payroll_run_id: string;
  employee_id: string;
  employee_snapshot: {
    employee_number: string;
    full_name: string;
    department?: string;
    position?: string;
    bank_summary?: string;
  };
  basic_salary: number;
  total_allowances: number;
  overtime_amount: number;
  bonus_amount: number;
  commission_amount: number;
  arrears_amount: number;
  gross_salary: number;
  taxable_income: number;
  paye_amount: number;
  pension_employee: number;
  pension_employer: number;
  health_employee: number;
  health_employer: number;
  sdl_employer: number;
  wcf_employer: number;
  other_statutory_employee: number;
  other_statutory_employer: number;
  loan_deduction: number;
  advance_deduction: number;
  unpaid_leave_deduction: number;
  other_deductions: number;
  total_deductions: number;
  net_salary: number;
  statutory_breakdown: Array<{
    rule_type: StatutoryRuleType;
    rule_name: string;
    version_label: string;
    employee_amount: number;
    employer_amount: number;
  }>;
}

export interface Payslip {
  id: string;
  company_id: string;
  payroll_run_id: string;
  payroll_item_id: string;
  employee_id: string;
  payslip_number: string;
  version: number;
  language: LanguageCode;
  snapshot_payload: PayrollItem;
  published_at: string;
}

export interface Shift {
  id: string;
  company_id: string;
  code: string;
  name: string;
  start_time: string;
  end_time: string;
  break_minutes: number;
  grace_late_minutes: number;
  working_days: number[];
  is_active: boolean;
}

export interface AttendanceRecord {
  id: string;
  company_id: string;
  employee_id: string;
  work_date: string;
  clock_in_at: string | null;
  clock_out_at: string | null;
  worked_minutes: number;
  late_minutes: number;
  early_departure_minutes: number;
  status: 'present' | 'absent' | 'late' | 'half_day' | 'on_leave' | 'holiday';
  approval_status: 'pending' | 'approved' | 'rejected';
  notes: string | null;
  employee?: Pick<Employee, 'id' | 'employee_number' | 'full_name'>;
}

export interface LeaveType {
  id: string;
  company_id: string;
  code: string;
  name: string;
  name_sw: string | null;
  is_paid: boolean;
  annual_entitlement_days: number;
  accrual_frequency: 'annual' | 'monthly' | 'none';
  carry_over_max_days: number;
  requires_document: boolean;
  is_active: boolean;
}

export interface LeaveBalance {
  id: string;
  company_id: string;
  employee_id: string;
  leave_type_id: string;
  leave_year: number;
  entitled_days: number;
  carried_over_days: number;
  accrued_days: number;
  used_days: number;
  pending_days: number;
  adjusted_days: number;
  available_days: number;
  leave_type?: LeaveType;
}

export interface LeaveRequest {
  id: string;
  company_id: string;
  employee_id: string;
  leave_type_id: string;
  start_date: string;
  end_date: string;
  total_days: number;
  reason: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  review_comment: string | null;
  created_at: string;
  employee?: Pick<Employee, 'id' | 'employee_number' | 'full_name'>;
  leave_type?: Pick<LeaveType, 'id' | 'code' | 'name' | 'name_sw' | 'is_paid'>;
}

export interface EmployeeLoan {
  id: string;
  company_id: string;
  employee_id: string;
  loan_reference: string;
  loan_type: 'personal' | 'emergency' | 'education' | 'housing' | 'other';
  principal_amount: number;
  interest_rate: number;
  total_repayable: number;
  monthly_installment: number;
  installment_count: number;
  outstanding_balance: number;
  start_repayment_date: string;
  status: 'pending' | 'approved' | 'active' | 'settled' | 'rejected' | 'cancelled';
  notes: string | null;
  employee?: Pick<Employee, 'id' | 'employee_number' | 'full_name'>;
}

export interface SalaryAdvance {
  id: string;
  company_id: string;
  employee_id: string;
  advance_reference: string;
  amount: number;
  reason: string | null;
  requested_date: string;
  status: 'pending' | 'approved' | 'disbursed' | 'deducted' | 'rejected';
  employee?: Pick<Employee, 'id' | 'employee_number' | 'full_name'>;
}

export interface ReviewCycle {
  id: string;
  company_id: string;
  name: string;
  cycle_type: 'quarterly' | 'semi_annual' | 'annual' | 'probation' | 'custom';
  start_date: string;
  end_date: string;
  status: 'draft' | 'active' | 'closed';
}

export interface PerformanceGoal {
  id: string;
  company_id: string;
  review_cycle_id: string | null;
  employee_id: string;
  title: string;
  kpi_metric: string | null;
  weight_percentage: number;
  progress_percentage: number;
  due_date: string | null;
  status: 'not_started' | 'in_progress' | 'completed' | 'cancelled';
  employee?: Pick<Employee, 'id' | 'full_name'>;
}

export interface PerformanceReview {
  id: string;
  company_id: string;
  review_cycle_id: string;
  employee_id: string;
  self_rating: number | null;
  self_assessment: string | null;
  manager_rating: number | null;
  manager_feedback: string | null;
  development_plan: string | null;
  status: 'draft' | 'self_submitted' | 'manager_reviewed' | 'completed';
  employee?: Pick<Employee, 'id' | 'full_name' | 'employee_number'>;
  cycle?: Pick<ReviewCycle, 'id' | 'name'>;
}

export interface SmsLog {
  id: string;
  company_id: string | null;
  idempotency_key: string;
  category: string;
  recipient_masked: string;
  sender_id: string;
  language: LanguageCode;
  message_preview: string;
  is_security_critical: boolean;
  provider_name: string;
  provider_message_ref: string | null;
  provider_response_code: string | null;
  processing_status: 'pending' | 'processing' | 'submitted' | 'delivered' | 'failed';
  delivery_status: string | null;
  failure_reason: string | null;
  retry_count: number;
  estimated_cost_tzs: number | null;
  requested_at: string;
}

export type SubscriptionPackageCode = 'monthly' | 'quarterly' | 'semi_annual' | 'annual';

export interface SubscriptionPlan {
  id: string;
  code: SubscriptionPackageCode;
  name: string;
  description: string | null;
  currency: string;
  duration_months: number;
  price: number;
  monthly_price: number;
  annual_price: number;
  trial_days: number;
  max_employees: number | null;
  max_branches: number | null;
  included_sms_per_month: number;
  enabled_modules: string[];
  is_active: boolean;
}

export interface Subscription {
  id: string;
  company_id: string;
  plan_id: string;
  billing_cycle: SubscriptionPackageCode;
  status: 'trialing' | 'active' | 'past_due' | 'suspended' | 'cancelled' | 'expired';
  trial_ends_at: string | null;
  current_period_start: string;
  current_period_end: string;
  plan?: SubscriptionPlan;
}

export interface Invoice {
  id: string;
  company_id: string;
  invoice_number: string;
  currency: string;
  subtotal: number;
  tax_amount: number;
  total_amount: number;
  status: 'draft' | 'issued' | 'paid' | 'overdue' | 'void';
  due_at: string;
  paid_at: string | null;
}

export interface NotificationItem {
  id: string;
  company_id: string | null;
  user_id: string;
  event_key: string;
  channel: 'in_app' | 'sms' | 'email' | 'whatsapp';
  title: string;
  body: string;
  action_url: string | null;
  read_at: string | null;
  created_at: string;
}

export interface Announcement {
  id: string;
  company_id: string;
  title: string;
  body: string;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  publish_at: string;
}

export interface SupportSession {
  id: string;
  company_id: string;
  super_admin_user_id: string;
  authorized_by_user_id: string | null;
  reason: string;
  scope: 'read_non_salary' | 'support_diagnostics' | 'full_with_salary';
  status: 'requested' | 'active' | 'expired' | 'revoked' | 'denied';
  expires_at: string;
  created_at: string;
}

export interface AuditLog {
  id: string;
  company_id: string | null;
  actor_user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}
