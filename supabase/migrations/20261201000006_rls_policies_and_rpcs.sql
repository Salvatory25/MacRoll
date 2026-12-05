-- ============================================================================
-- MacRoll Migration 006: Strict Multi-Tenant RLS Policies, Audit Triggers & RPCs
-- ============================================================================

-- Enable RLS across ALL tables
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.membership_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.otp_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.approval_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employment_contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_bank_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_structures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_components ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_salary_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.statutory_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.statutory_brackets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.statutory_contributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_statutory_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_statutory_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deduction_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_deductions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_item_components ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payslips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.work_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.overtime_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_repayments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_advances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.review_cycles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.performance_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.performance_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sms_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sms_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 1. IDENTITY & TENANCY POLICIES
-- ============================================================================

CREATE POLICY profiles_select ON public.profiles FOR SELECT USING (
  id = auth.uid() OR public.auth_is_platform_super_admin()
);
CREATE POLICY profiles_update_self ON public.profiles FOR UPDATE USING (
  id = auth.uid()
) WITH CHECK (
  id = auth.uid() AND is_platform_super_admin = (SELECT p.is_platform_super_admin FROM public.profiles p WHERE p.id = auth.uid())
);

CREATE POLICY companies_select ON public.companies FOR SELECT USING (
  public.auth_is_company_member(id) OR public.auth_is_platform_super_admin()
);
CREATE POLICY companies_update ON public.companies FOR UPDATE USING (
  public.auth_has_permission(id, 'company.manage') OR public.auth_is_platform_super_admin()
);

CREATE POLICY company_settings_select ON public.company_settings FOR SELECT USING (
  public.auth_is_company_member(company_id) OR public.auth_has_active_support_session(company_id)
);
CREATE POLICY company_settings_manage ON public.company_settings FOR ALL USING (
  public.auth_has_permission(company_id, 'company.manage')
) WITH CHECK (
  public.auth_has_permission(company_id, 'company.manage')
);

CREATE POLICY memberships_select ON public.company_memberships FOR SELECT USING (
  user_id = auth.uid()
  OR public.auth_has_permission(company_id, 'users.view')
  OR public.auth_has_active_support_session(company_id)
);
CREATE POLICY memberships_manage ON public.company_memberships FOR ALL USING (
  public.auth_has_permission(company_id, 'users.manage')
) WITH CHECK (
  public.auth_has_permission(company_id, 'users.manage')
);

CREATE POLICY roles_select ON public.roles FOR SELECT USING (
  company_id IS NULL OR public.auth_is_company_member(company_id) OR public.auth_is_platform_super_admin()
);
CREATE POLICY roles_manage ON public.roles FOR ALL USING (
  company_id IS NOT NULL AND public.auth_has_permission(company_id, 'users.manage')
) WITH CHECK (
  company_id IS NOT NULL AND public.auth_has_permission(company_id, 'users.manage') AND is_system = FALSE
);

CREATE POLICY permissions_select ON public.permissions FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY role_permissions_select ON public.role_permissions FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY membership_roles_select ON public.membership_roles FOR SELECT USING (
  public.auth_is_company_member(company_id)
);
CREATE POLICY membership_roles_manage ON public.membership_roles FOR ALL USING (
  public.auth_has_permission(company_id, 'users.manage')
) WITH CHECK (
  public.auth_has_permission(company_id, 'users.manage')
);

-- OTP table is strictly server-side (Edge Functions via service_role only; zero client reads)
CREATE POLICY otp_deny_all ON public.otp_verifications FOR ALL USING (FALSE) WITH CHECK (FALSE);

-- Support Sessions: Super Admin can request; Company Owner approves/revokes; audited
CREATE POLICY support_sessions_select ON public.support_sessions FOR SELECT USING (
  public.auth_is_platform_super_admin()
  OR public.auth_has_permission(company_id, 'company.manage')
  OR public.auth_has_permission(company_id, 'audit.view')
);
CREATE POLICY support_sessions_insert ON public.support_sessions FOR INSERT WITH CHECK (
  public.auth_is_platform_super_admin() AND super_admin_user_id = auth.uid() AND status = 'requested'
);
CREATE POLICY support_sessions_update ON public.support_sessions FOR UPDATE USING (
  public.auth_has_permission(company_id, 'company.manage') OR (public.auth_is_platform_super_admin() AND super_admin_user_id = auth.uid())
);

-- Audit Logs: Read by authorized company users or super admin; append-only
CREATE POLICY audit_logs_select ON public.audit_logs FOR SELECT USING (
  (company_id IS NOT NULL AND public.auth_has_permission(company_id, 'audit.view'))
  OR public.auth_is_platform_super_admin()
);
CREATE POLICY audit_logs_insert ON public.audit_logs FOR INSERT WITH CHECK (
  auth.uid() IS NOT NULL AND (company_id IS NULL OR public.auth_is_company_member(company_id) OR public.auth_is_platform_super_admin())
);

-- ============================================================================
-- 2. ORGANIZATION & EMPLOYEE POLICIES
-- ============================================================================

CREATE POLICY branches_select ON public.branches FOR SELECT USING (public.auth_is_company_member(company_id));
CREATE POLICY branches_manage ON public.branches FOR ALL USING (public.auth_has_permission(company_id, 'organization.manage')) WITH CHECK (public.auth_has_permission(company_id, 'organization.manage'));

CREATE POLICY departments_select ON public.departments FOR SELECT USING (public.auth_is_company_member(company_id));
CREATE POLICY departments_manage ON public.departments FOR ALL USING (public.auth_has_permission(company_id, 'organization.manage')) WITH CHECK (public.auth_has_permission(company_id, 'organization.manage'));

CREATE POLICY positions_select ON public.positions FOR SELECT USING (public.auth_is_company_member(company_id));
CREATE POLICY positions_manage ON public.positions FOR ALL USING (public.auth_has_permission(company_id, 'organization.manage')) WITH CHECK (public.auth_has_permission(company_id, 'organization.manage'));

CREATE POLICY employees_select ON public.employees FOR SELECT USING (
  user_id = auth.uid()
  OR public.auth_has_permission(company_id, 'employees.view')
  OR public.auth_has_active_support_session(company_id)
);
CREATE POLICY employees_insert ON public.employees FOR INSERT WITH CHECK (public.auth_has_permission(company_id, 'employees.create'));
CREATE POLICY employees_update ON public.employees FOR UPDATE USING (public.auth_has_permission(company_id, 'employees.edit')) WITH CHECK (public.auth_has_permission(company_id, 'employees.edit'));
CREATE POLICY employees_delete ON public.employees FOR DELETE USING (public.auth_has_permission(company_id, 'employees.delete'));

CREATE POLICY employee_contacts_select ON public.employee_contacts FOR SELECT USING (
  employee_id = public.auth_employee_id_for_company(company_id)
  OR public.auth_has_permission(company_id, 'employees.view')
);
CREATE POLICY employee_contacts_manage ON public.employee_contacts FOR ALL USING (
  public.auth_has_permission(company_id, 'employees.edit')
) WITH CHECK (
  public.auth_has_permission(company_id, 'employees.edit')
);

CREATE POLICY employee_documents_select ON public.employee_documents FOR SELECT USING (
  (employee_id = public.auth_employee_id_for_company(company_id) AND is_visible_to_employee = TRUE)
  OR public.auth_has_permission(company_id, 'employees.view')
);
CREATE POLICY employee_documents_manage ON public.employee_documents FOR ALL USING (
  public.auth_has_permission(company_id, 'employees.edit')
) WITH CHECK (
  public.auth_has_permission(company_id, 'employees.edit')
);

CREATE POLICY employment_contracts_select ON public.employment_contracts FOR SELECT USING (
  employee_id = public.auth_employee_id_for_company(company_id)
  OR public.auth_has_permission(company_id, 'employees.view')
);
CREATE POLICY employment_contracts_manage ON public.employment_contracts FOR ALL USING (
  public.auth_has_permission(company_id, 'employees.edit')
) WITH CHECK (
  public.auth_has_permission(company_id, 'employees.edit')
);

-- Sensitive Bank Accounts: strictly protected (no unrestricted Super Admin access)
CREATE POLICY bank_accounts_select ON public.employee_bank_accounts FOR SELECT USING (
  employee_id = public.auth_employee_id_for_company(company_id)
  OR public.auth_has_permission(company_id, 'employees.bank.view')
  OR public.auth_has_active_support_session(company_id, TRUE)
);
CREATE POLICY bank_accounts_manage ON public.employee_bank_accounts FOR ALL USING (
  public.auth_has_permission(company_id, 'employees.bank.manage')
) WITH CHECK (
  public.auth_has_permission(company_id, 'employees.bank.manage')
);

CREATE POLICY employee_history_select ON public.employee_history FOR SELECT USING (
  employee_id = public.auth_employee_id_for_company(company_id)
  OR public.auth_has_permission(company_id, 'employees.view')
);
CREATE POLICY employee_history_insert ON public.employee_history FOR INSERT WITH CHECK (
  public.auth_has_permission(company_id, 'employees.edit')
);

-- ============================================================================
-- 3. SALARY, STATUTORY & PAYROLL POLICIES (NO SILENT SUPER ADMIN SALARY ACCESS)
-- ============================================================================

CREATE POLICY salary_structures_select ON public.salary_structures FOR SELECT USING (
  public.auth_has_permission(company_id, 'salary.view') OR public.auth_has_active_support_session(company_id, TRUE)
);
CREATE POLICY salary_structures_manage ON public.salary_structures FOR ALL USING (
  public.auth_has_permission(company_id, 'salary.manage')
) WITH CHECK (
  public.auth_has_permission(company_id, 'salary.manage')
);

CREATE POLICY salary_components_select ON public.salary_components FOR SELECT USING (
  public.auth_has_permission(company_id, 'salary.view')
);
CREATE POLICY salary_components_manage ON public.salary_components FOR ALL USING (
  public.auth_has_permission(company_id, 'salary.manage')
) WITH CHECK (
  public.auth_has_permission(company_id, 'salary.manage')
);

CREATE POLICY salary_assignments_select ON public.employee_salary_assignments FOR SELECT USING (
  employee_id = public.auth_employee_id_for_company(company_id)
  OR public.auth_has_permission(company_id, 'salary.view')
  OR public.auth_has_active_support_session(company_id, TRUE)
);
CREATE POLICY salary_assignments_manage ON public.employee_salary_assignments FOR ALL USING (
  public.auth_has_permission(company_id, 'salary.manage')
) WITH CHECK (
  public.auth_has_permission(company_id, 'salary.manage')
);

CREATE POLICY statutory_rules_select ON public.statutory_rules FOR SELECT USING (
  company_id IS NULL OR public.auth_is_company_member(company_id) OR public.auth_is_platform_super_admin()
);
CREATE POLICY statutory_rules_manage ON public.statutory_rules FOR ALL USING (
  (company_id IS NOT NULL AND public.auth_has_permission(company_id, 'statutory.manage'))
  OR (company_id IS NULL AND public.auth_is_platform_super_admin())
) WITH CHECK (
  (company_id IS NOT NULL AND public.auth_has_permission(company_id, 'statutory.manage'))
  OR (company_id IS NULL AND public.auth_is_platform_super_admin())
);

CREATE POLICY statutory_brackets_select ON public.statutory_brackets FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM public.statutory_rules sr
    WHERE sr.id = statutory_rule_id
      AND (sr.company_id IS NULL OR public.auth_is_company_member(sr.company_id) OR public.auth_is_platform_super_admin())
  )
);
CREATE POLICY statutory_brackets_manage ON public.statutory_brackets FOR ALL USING (
  EXISTS (
    SELECT 1 FROM public.statutory_rules sr
    WHERE sr.id = statutory_rule_id
      AND ((sr.company_id IS NOT NULL AND public.auth_has_permission(sr.company_id, 'statutory.manage'))
        OR (sr.company_id IS NULL AND public.auth_is_platform_super_admin()))
  )
);

CREATE POLICY statutory_contributions_select ON public.statutory_contributions FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM public.statutory_rules sr
    WHERE sr.id = statutory_rule_id
      AND (sr.company_id IS NULL OR public.auth_is_company_member(sr.company_id) OR public.auth_is_platform_super_admin())
  )
);
CREATE POLICY statutory_contributions_manage ON public.statutory_contributions FOR ALL USING (
  EXISTS (
    SELECT 1 FROM public.statutory_rules sr
    WHERE sr.id = statutory_rule_id
      AND ((sr.company_id IS NOT NULL AND public.auth_has_permission(sr.company_id, 'statutory.manage'))
        OR (sr.company_id IS NULL AND public.auth_is_platform_super_admin()))
  )
);

CREATE POLICY company_statutory_select ON public.company_statutory_settings FOR SELECT USING (public.auth_is_company_member(company_id));
CREATE POLICY company_statutory_manage ON public.company_statutory_settings FOR ALL USING (public.auth_has_permission(company_id, 'statutory.manage')) WITH CHECK (public.auth_has_permission(company_id, 'statutory.manage'));

CREATE POLICY emp_statutory_select ON public.employee_statutory_profiles FOR SELECT USING (
  employee_id = public.auth_employee_id_for_company(company_id) OR public.auth_has_permission(company_id, 'payroll.view')
);
CREATE POLICY emp_statutory_manage ON public.employee_statutory_profiles FOR ALL USING (public.auth_has_permission(company_id, 'statutory.manage')) WITH CHECK (public.auth_has_permission(company_id, 'statutory.manage'));

CREATE POLICY deduction_types_select ON public.deduction_types FOR SELECT USING (public.auth_is_company_member(company_id));
CREATE POLICY deduction_types_manage ON public.deduction_types FOR ALL USING (public.auth_has_permission(company_id, 'payroll.process')) WITH CHECK (public.auth_has_permission(company_id, 'payroll.process'));

CREATE POLICY employee_deductions_select ON public.employee_deductions FOR SELECT USING (
  employee_id = public.auth_employee_id_for_company(company_id) OR public.auth_has_permission(company_id, 'payroll.view')
);
CREATE POLICY employee_deductions_manage ON public.employee_deductions FOR ALL USING (public.auth_has_permission(company_id, 'payroll.process')) WITH CHECK (public.auth_has_permission(company_id, 'payroll.process'));

CREATE POLICY payroll_groups_select ON public.payroll_groups FOR SELECT USING (public.auth_is_company_member(company_id));
CREATE POLICY payroll_groups_manage ON public.payroll_groups FOR ALL USING (public.auth_has_permission(company_id, 'payroll.process')) WITH CHECK (public.auth_has_permission(company_id, 'payroll.process'));

CREATE POLICY payroll_periods_select ON public.payroll_periods FOR SELECT USING (public.auth_is_company_member(company_id));
CREATE POLICY payroll_periods_manage ON public.payroll_periods FOR ALL USING (public.auth_has_permission(company_id, 'payroll.process')) WITH CHECK (public.auth_has_permission(company_id, 'payroll.process'));

CREATE POLICY payroll_runs_select ON public.payroll_runs FOR SELECT USING (
  public.auth_has_permission(company_id, 'payroll.view') OR public.auth_has_active_support_session(company_id, TRUE)
);
CREATE POLICY payroll_runs_insert ON public.payroll_runs FOR INSERT WITH CHECK (public.auth_has_permission(company_id, 'payroll.process'));
CREATE POLICY payroll_runs_update ON public.payroll_runs FOR UPDATE USING (
  public.auth_has_permission(company_id, 'payroll.process') OR public.auth_has_permission(company_id, 'payroll.approve')
);

CREATE POLICY payroll_items_select ON public.payroll_items FOR SELECT USING (
  employee_id = public.auth_employee_id_for_company(company_id)
  OR public.auth_has_permission(company_id, 'payroll.view')
  OR public.auth_has_active_support_session(company_id, TRUE)
);
CREATE POLICY payroll_items_manage ON public.payroll_items FOR ALL USING (
  public.auth_has_permission(company_id, 'payroll.process')
) WITH CHECK (
  public.auth_has_permission(company_id, 'payroll.process')
);

CREATE POLICY payroll_item_components_select ON public.payroll_item_components FOR SELECT USING (
  public.auth_has_permission(company_id, 'payroll.view')
  OR EXISTS (
    SELECT 1 FROM public.payroll_items pi
    WHERE pi.id = payroll_item_id AND pi.employee_id = public.auth_employee_id_for_company(pi.company_id)
  )
);
CREATE POLICY payroll_item_components_manage ON public.payroll_item_components FOR ALL USING (
  public.auth_has_permission(company_id, 'payroll.process')
) WITH CHECK (
  public.auth_has_permission(company_id, 'payroll.process')
);

CREATE POLICY payroll_approvals_select ON public.payroll_approvals FOR SELECT USING (public.auth_has_permission(company_id, 'payroll.view'));
CREATE POLICY payroll_approvals_insert ON public.payroll_approvals FOR INSERT WITH CHECK (public.auth_has_permission(company_id, 'payroll.approve'));

CREATE POLICY payroll_adjustments_select ON public.payroll_adjustments FOR SELECT USING (public.auth_has_permission(company_id, 'payroll.view'));
CREATE POLICY payroll_adjustments_manage ON public.payroll_adjustments FOR ALL USING (
  public.auth_has_permission(company_id, 'payroll.process') OR public.auth_has_permission(company_id, 'payroll.approve')
);

CREATE POLICY payment_batches_select ON public.payment_batches FOR SELECT USING (public.auth_has_permission(company_id, 'payroll.view'));
CREATE POLICY payment_batches_manage ON public.payment_batches FOR ALL USING (
  public.auth_has_permission(company_id, 'payroll.approve') OR public.auth_has_permission(company_id, 'payroll.process')
);

CREATE POLICY payment_records_select ON public.payment_records FOR SELECT USING (
  employee_id = public.auth_employee_id_for_company(company_id) OR public.auth_has_permission(company_id, 'payroll.view')
);
CREATE POLICY payment_records_manage ON public.payment_records FOR ALL USING (
  public.auth_has_permission(company_id, 'payroll.approve') OR public.auth_has_permission(company_id, 'payroll.process')
);

CREATE POLICY payslips_select ON public.payslips FOR SELECT USING (
  employee_id = public.auth_employee_id_for_company(company_id)
  OR public.auth_has_permission(company_id, 'payroll.view')
);
CREATE POLICY payslips_insert ON public.payslips FOR INSERT WITH CHECK (
  public.auth_has_permission(company_id, 'payroll.approve') OR public.auth_has_permission(company_id, 'payroll.process')
);

-- ============================================================================
-- 4. ATTENDANCE, LEAVE, LOANS, PERFORMANCE & COMMUNICATION POLICIES
-- ============================================================================

CREATE POLICY shifts_select ON public.shifts FOR SELECT USING (public.auth_is_company_member(company_id));
CREATE POLICY shifts_manage ON public.shifts FOR ALL USING (public.auth_has_permission(company_id, 'attendance.manage')) WITH CHECK (public.auth_has_permission(company_id, 'attendance.manage'));

CREATE POLICY work_schedules_select ON public.work_schedules FOR SELECT USING (
  employee_id = public.auth_employee_id_for_company(company_id) OR public.auth_has_permission(company_id, 'attendance.view')
);
CREATE POLICY work_schedules_manage ON public.work_schedules FOR ALL USING (public.auth_has_permission(company_id, 'attendance.manage')) WITH CHECK (public.auth_has_permission(company_id, 'attendance.manage'));

CREATE POLICY attendance_select ON public.attendance_records FOR SELECT USING (
  employee_id = public.auth_employee_id_for_company(company_id) OR public.auth_has_permission(company_id, 'attendance.view')
);
CREATE POLICY attendance_insert_self_or_mgr ON public.attendance_records FOR INSERT WITH CHECK (
  employee_id = public.auth_employee_id_for_company(company_id) OR public.auth_has_permission(company_id, 'attendance.manage')
);
CREATE POLICY attendance_update ON public.attendance_records FOR UPDATE USING (
  public.auth_has_permission(company_id, 'attendance.manage')
  OR (employee_id = public.auth_employee_id_for_company(company_id) AND clock_out_at IS NULL)
);

CREATE POLICY overtime_select ON public.overtime_records FOR SELECT USING (
  employee_id = public.auth_employee_id_for_company(company_id) OR public.auth_has_permission(company_id, 'attendance.view')
);
CREATE POLICY overtime_manage ON public.overtime_records FOR ALL USING (
  public.auth_has_permission(company_id, 'attendance.manage')
  OR (employee_id = public.auth_employee_id_for_company(company_id) AND status = 'pending')
);

CREATE POLICY leave_types_select ON public.leave_types FOR SELECT USING (public.auth_is_company_member(company_id));
CREATE POLICY leave_types_manage ON public.leave_types FOR ALL USING (public.auth_has_permission(company_id, 'leave.manage')) WITH CHECK (public.auth_has_permission(company_id, 'leave.manage'));

CREATE POLICY leave_balances_select ON public.leave_balances FOR SELECT USING (
  employee_id = public.auth_employee_id_for_company(company_id) OR public.auth_has_permission(company_id, 'leave.view')
);
CREATE POLICY leave_balances_manage ON public.leave_balances FOR ALL USING (public.auth_has_permission(company_id, 'leave.manage')) WITH CHECK (public.auth_has_permission(company_id, 'leave.manage'));

CREATE POLICY leave_requests_select ON public.leave_requests FOR SELECT USING (
  employee_id = public.auth_employee_id_for_company(company_id) OR public.auth_has_permission(company_id, 'leave.view')
);
CREATE POLICY leave_requests_insert ON public.leave_requests FOR INSERT WITH CHECK (
  employee_id = public.auth_employee_id_for_company(company_id) OR public.auth_has_permission(company_id, 'leave.manage')
);
CREATE POLICY leave_requests_update ON public.leave_requests FOR UPDATE USING (
  public.auth_has_permission(company_id, 'leave.approve')
  OR public.auth_has_permission(company_id, 'leave.manage')
  OR (employee_id = public.auth_employee_id_for_company(company_id) AND status = 'pending')
);

CREATE POLICY loans_select ON public.employee_loans FOR SELECT USING (
  employee_id = public.auth_employee_id_for_company(company_id) OR public.auth_has_permission(company_id, 'loans.view')
);
CREATE POLICY loans_insert ON public.employee_loans FOR INSERT WITH CHECK (
  employee_id = public.auth_employee_id_for_company(company_id) OR public.auth_has_permission(company_id, 'loans.approve')
);
CREATE POLICY loans_update ON public.employee_loans FOR UPDATE USING (public.auth_has_permission(company_id, 'loans.approve'));

CREATE POLICY loan_repayments_select ON public.loan_repayments FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM public.employee_loans l
    WHERE l.id = loan_id AND (l.employee_id = public.auth_employee_id_for_company(l.company_id) OR public.auth_has_permission(l.company_id, 'loans.view'))
  )
);
CREATE POLICY loan_repayments_manage ON public.loan_repayments FOR ALL USING (public.auth_has_permission(company_id, 'loans.approve'));

CREATE POLICY advances_select ON public.salary_advances FOR SELECT USING (
  employee_id = public.auth_employee_id_for_company(company_id) OR public.auth_has_permission(company_id, 'loans.view')
);
CREATE POLICY advances_insert ON public.salary_advances FOR INSERT WITH CHECK (
  employee_id = public.auth_employee_id_for_company(company_id) OR public.auth_has_permission(company_id, 'loans.approve')
);
CREATE POLICY advances_update ON public.salary_advances FOR UPDATE USING (public.auth_has_permission(company_id, 'loans.approve'));

CREATE POLICY review_cycles_select ON public.review_cycles FOR SELECT USING (public.auth_is_company_member(company_id));
CREATE POLICY review_cycles_manage ON public.review_cycles FOR ALL USING (public.auth_has_permission(company_id, 'performance.manage')) WITH CHECK (public.auth_has_permission(company_id, 'performance.manage'));

CREATE POLICY performance_goals_select ON public.performance_goals FOR SELECT USING (
  employee_id = public.auth_employee_id_for_company(company_id) OR public.auth_has_permission(company_id, 'performance.view')
);
CREATE POLICY performance_goals_manage ON public.performance_goals FOR ALL USING (
  employee_id = public.auth_employee_id_for_company(company_id) OR public.auth_has_permission(company_id, 'performance.manage')
);

CREATE POLICY performance_reviews_select ON public.performance_reviews FOR SELECT USING (
  employee_id = public.auth_employee_id_for_company(company_id) OR public.auth_has_permission(company_id, 'performance.view')
);
CREATE POLICY performance_reviews_manage ON public.performance_reviews FOR ALL USING (
  public.auth_has_permission(company_id, 'performance.manage')
  OR (employee_id = public.auth_employee_id_for_company(company_id) AND status IN ('draft', 'self_submitted'))
);

CREATE POLICY notification_templates_select ON public.notification_templates FOR SELECT USING (
  company_id IS NULL OR public.auth_is_company_member(company_id) OR public.auth_is_platform_super_admin()
);
CREATE POLICY notification_templates_manage ON public.notification_templates FOR ALL USING (
  (company_id IS NOT NULL AND public.auth_has_permission(company_id, 'notifications.manage'))
  OR (company_id IS NULL AND public.auth_is_platform_super_admin())
);

CREATE POLICY notifications_select ON public.notifications FOR SELECT USING (user_id = auth.uid());
CREATE POLICY notifications_update ON public.notifications FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE POLICY sms_logs_select ON public.sms_logs FOR SELECT USING (
  public.auth_is_platform_super_admin()
  OR (company_id IS NOT NULL AND public.auth_has_permission(company_id, 'notifications.manage'))
);
CREATE POLICY sms_usage_select ON public.sms_usage FOR SELECT USING (
  public.auth_is_platform_super_admin()
  OR (company_id IS NOT NULL AND public.auth_has_permission(company_id, 'company.view'))
);

CREATE POLICY announcements_select ON public.announcements FOR SELECT USING (public.auth_is_company_member(company_id));
CREATE POLICY announcements_manage ON public.announcements FOR ALL USING (public.auth_has_permission(company_id, 'notifications.manage')) WITH CHECK (public.auth_has_permission(company_id, 'notifications.manage'));

CREATE POLICY subscription_plans_select ON public.subscription_plans FOR SELECT USING (TRUE);
CREATE POLICY subscription_plans_manage ON public.subscription_plans FOR ALL USING (public.auth_is_platform_super_admin()) WITH CHECK (public.auth_is_platform_super_admin());

CREATE POLICY subscriptions_select ON public.subscriptions FOR SELECT USING (
  public.auth_has_permission(company_id, 'subscription.view') OR public.auth_is_platform_super_admin()
);
CREATE POLICY subscriptions_manage ON public.subscriptions FOR ALL USING (
  public.auth_is_platform_super_admin() OR public.auth_has_permission(company_id, 'subscription.manage')
);

CREATE POLICY invoices_select ON public.invoices FOR SELECT USING (
  public.auth_has_permission(company_id, 'subscription.view') OR public.auth_is_platform_super_admin()
);
CREATE POLICY transactions_select ON public.transactions FOR SELECT USING (
  public.auth_has_permission(company_id, 'subscription.view') OR public.auth_is_platform_super_admin()
);

-- ============================================================================
-- 5. TRANSACTIONAL POSTGRESQL RPC FUNCTIONS
-- ============================================================================

-- Idempotent Company Onboarding RPC
CREATE OR REPLACE FUNCTION public.register_company_workspace(
  p_idempotency_key TEXT,
  p_legal_name TEXT,
  p_trading_name TEXT,
  p_business_email TEXT,
  p_phone_number TEXT,
  p_industry TEXT,
  p_company_size TEXT,
  p_country_code TEXT DEFAULT 'TZ',
  p_region TEXT DEFAULT NULL,
  p_district TEXT DEFAULT NULL,
  p_physical_address TEXT DEFAULT NULL,
  p_plan_code TEXT DEFAULT 'starter'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_existing_company_id UUID;
  v_company_id UUID;
  v_membership_id UUID;
  v_owner_role_id UUID;
  v_plan RECORD;
  v_hq_branch_id UUID;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to register a company.';
  END IF;

  -- Idempotency check
  SELECT id INTO v_existing_company_id
  FROM public.companies
  WHERE registration_idempotency_key = p_idempotency_key;

  IF v_existing_company_id IS NOT NULL THEN
    RETURN v_existing_company_id;
  END IF;

  SELECT * INTO v_plan FROM public.subscription_plans WHERE code = p_plan_code AND is_active = TRUE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or inactive subscription plan: %', p_plan_code;
  END IF;

  INSERT INTO public.companies (
    registration_idempotency_key, legal_name, trading_name, business_email, phone_number,
    industry, company_size, country_code, region, district, physical_address, created_by
  ) VALUES (
    p_idempotency_key, p_legal_name, p_trading_name, p_business_email, p_phone_number,
    p_industry, p_company_size, COALESCE(p_country_code, 'TZ'), p_region, p_district, p_physical_address, v_user_id
  ) RETURNING id INTO v_company_id;

  -- Initialize company settings
  INSERT INTO public.company_settings (company_id) VALUES (v_company_id);

  -- Create Company Owner membership
  INSERT INTO public.company_memberships (company_id, user_id, is_owner, status, joined_at)
  VALUES (v_company_id, v_user_id, TRUE, 'active', NOW())
  RETURNING id INTO v_membership_id;

  SELECT id INTO v_owner_role_id FROM public.roles WHERE company_id IS NULL AND code = 'company_owner';
  IF v_owner_role_id IS NOT NULL THEN
    INSERT INTO public.membership_roles (company_id, membership_id, role_id, assigned_by)
    VALUES (v_company_id, v_membership_id, v_owner_role_id, v_user_id);
  END IF;

  -- Default org structure: Headquarters branch, General department, default payroll group, default leave types
  INSERT INTO public.branches (company_id, code, name, region, district, address, is_headquarters)
  VALUES (v_company_id, 'HQ', 'Headquarters', p_region, p_district, p_physical_address, TRUE)
  RETURNING id INTO v_hq_branch_id;

  INSERT INTO public.departments (company_id, branch_id, code, name, description)
  VALUES (v_company_id, v_hq_branch_id, 'ADMIN', 'Administration', 'Default company administration department');

  INSERT INTO public.payroll_groups (company_id, code, name, pay_frequency, is_default)
  VALUES (v_company_id, 'MONTHLY', 'Monthly Staff Payroll', 'monthly', TRUE);

  INSERT INTO public.leave_types (company_id, code, name, name_sw, is_paid, annual_entitlement_days, accrual_frequency) VALUES
    (v_company_id, 'ANNUAL', 'Annual Leave', 'Likizo ya Mwaka', TRUE, 28, 'annual'),
    (v_company_id, 'SICK', 'Sick Leave', 'Likizo ya Ugonjwa', TRUE, 14, 'annual'),
    (v_company_id, 'MATERNITY', 'Maternity Leave', 'Likizo ya Uzazi (Mama)', TRUE, 84, 'none'),
    (v_company_id, 'PATERNITY', 'Paternity Leave', 'Likizo ya Uzazi (Baba)', TRUE, 3, 'none'),
    (v_company_id, 'COMPASSIONATE', 'Compassionate Leave', 'Likizo ya Msiba/Huruma', TRUE, 4, 'annual');

  -- Initialize trial subscription
  INSERT INTO public.subscriptions (
    company_id, plan_id, billing_cycle, status, trial_ends_at, current_period_start, current_period_end
  ) VALUES (
    v_company_id, v_plan.id, 'monthly', 'trialing',
    NOW() + make_interval(days => v_plan.trial_days),
    NOW(),
    NOW() + make_interval(days => v_plan.trial_days)
  );

  -- Audit log
  INSERT INTO public.audit_logs (company_id, actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_company_id, v_user_id, 'company.registered', 'company', v_company_id, jsonb_build_object('plan', p_plan_code));

  RETURN v_company_id;
END;
$$;

-- Server-side subscription employee limit check
CREATE OR REPLACE FUNCTION public.check_company_employee_limit(p_company_id UUID)
RETURNS TABLE (allowed BOOLEAN, current_count INTEGER, max_limit INTEGER, plan_name TEXT)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_active_count INTEGER;
  v_max INTEGER;
  v_plan_name TEXT;
BEGIN
  IF NOT public.auth_is_company_member(p_company_id) THEN
    RAISE EXCEPTION 'Unauthorized tenant access.';
  END IF;

  SELECT COUNT(*) INTO v_active_count
  FROM public.employees
  WHERE company_id = p_company_id AND employment_status IN ('active', 'on_leave', 'suspended');

  SELECT COALESCE(s.custom_employee_limit, sp.max_employees), sp.name
  INTO v_max, v_plan_name
  FROM public.subscriptions s
  JOIN public.subscription_plans sp ON sp.id = s.plan_id
  WHERE s.company_id = p_company_id;

  RETURN QUERY SELECT (v_max IS NULL OR v_active_count < v_max), v_active_count, v_max, COALESCE(v_plan_name, 'Starter');
END;
$$;

-- Atomic Concurrency-Locked Payroll Transition RPC
CREATE OR REPLACE FUNCTION public.transition_payroll_run_status(
  p_payroll_run_id UUID,
  p_target_status TEXT,
  p_comment TEXT DEFAULT NULL
)
RETURNS public.payroll_runs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_run public.payroll_runs;
  v_item RECORD;
  v_slip_seq INTEGER := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  -- Lock row for atomic transition
  SELECT * INTO v_run FROM public.payroll_runs WHERE id = p_payroll_run_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payroll run not found.';
  END IF;

  IF p_target_status = 'pending_approval' THEN
    IF NOT public.auth_has_permission(v_run.company_id, 'payroll.process') THEN
      RAISE EXCEPTION 'Insufficient permissions to submit payroll.';
    END IF;
    IF v_run.status NOT IN ('draft', 'calculating') THEN
      RAISE EXCEPTION 'Only draft or calculating runs can be submitted for approval.';
    END IF;
    UPDATE public.payroll_runs
    SET status = 'pending_approval', submitted_by = v_user_id, submitted_at = NOW()
    WHERE id = p_payroll_run_id
    RETURNING * INTO v_run;

  ELSIF p_target_status = 'approved' THEN
    IF NOT public.auth_has_permission(v_run.company_id, 'payroll.approve') THEN
      RAISE EXCEPTION 'Insufficient permissions to approve payroll.';
    END IF;
    IF v_run.status <> 'pending_approval' THEN
      RAISE EXCEPTION 'Only payroll runs pending approval can be approved.';
    END IF;
    UPDATE public.payroll_runs
    SET status = 'approved', approved_by = v_user_id, approved_at = NOW(), locked_at = NOW()
    WHERE id = p_payroll_run_id
    RETURNING * INTO v_run;

    INSERT INTO public.payroll_approvals (company_id, payroll_run_id, approver_user_id, decision, comment)
    VALUES (v_run.company_id, v_run.id, v_user_id, 'approved', p_comment);

    -- Generate immutable approved payslip versions atomically
    FOR v_item IN SELECT * FROM public.payroll_items WHERE payroll_run_id = v_run.id ORDER BY id LOOP
      v_slip_seq := v_slip_seq + 1;
      INSERT INTO public.payslips (company_id, payroll_run_id, payroll_item_id, employee_id, payslip_number, version, snapshot_payload)
      VALUES (
        v_run.company_id,
        v_run.id,
        v_item.id,
        v_item.employee_id,
        'PS-' || to_char(NOW(), 'YYYYMM') || '-' || lpad(v_slip_seq::TEXT, 4, '0') || '-' || substr(v_run.id::TEXT, 1, 6),
        1,
        to_jsonb(v_item)
      )
      ON CONFLICT (payroll_item_id) DO NOTHING;
    END LOOP;

  ELSIF p_target_status = 'paid' THEN
    IF NOT public.auth_has_permission(v_run.company_id, 'payroll.approve') THEN
      RAISE EXCEPTION 'Insufficient permissions to mark payroll paid.';
    END IF;
    IF v_run.status <> 'approved' THEN
      RAISE EXCEPTION 'Only approved payroll runs can be marked paid.';
    END IF;
    UPDATE public.payroll_runs
    SET status = 'paid', paid_at = NOW()
    WHERE id = p_payroll_run_id
    RETURNING * INTO v_run;

  ELSIF p_target_status = 'reversed' THEN
    IF NOT public.auth_has_permission(v_run.company_id, 'payroll.approve') THEN
      RAISE EXCEPTION 'Insufficient permissions to reverse payroll.';
    END IF;
    IF v_run.status NOT IN ('approved', 'paid') THEN
      RAISE EXCEPTION 'Only approved or paid payroll runs can be reversed.';
    END IF;
    IF p_comment IS NULL OR char_length(trim(p_comment)) < 5 THEN
      RAISE EXCEPTION 'A detailed reversal reason is mandatory.';
    END IF;
    UPDATE public.payroll_runs
    SET status = 'reversed', reversed_by = v_user_id, reversed_at = NOW(), reversal_reason = p_comment
    WHERE id = p_payroll_run_id
    RETURNING * INTO v_run;

    INSERT INTO public.payroll_approvals (company_id, payroll_run_id, approver_user_id, decision, comment)
    VALUES (v_run.company_id, v_run.id, v_user_id, 'reversed', p_comment);

  ELSE
    RAISE EXCEPTION 'Unsupported payroll status transition: %', p_target_status;
  END IF;

  INSERT INTO public.audit_logs (company_id, actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_run.company_id, v_user_id, 'payroll.' || p_target_status, 'payroll_run', v_run.id,
    jsonb_build_object('status', v_run.status, 'total_net', v_run.total_net, 'comment', p_comment)
  );

  RETURN v_run;
END;
$$;
