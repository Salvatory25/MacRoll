-- ============================================================================
-- MacRoll Migration 009: Security Advisor Hardening
-- Fixes:
--   1. Missing RLS policies on approval_records and company_invitations
--   2. Mutable search_path on set_updated_at() and prevent_locked_payroll_mutation()
--   3. Revoke anon EXECUTE on SECURITY DEFINER functions & revoke authenticated
--      EXECUTE on trigger-only SECURITY DEFINER functions
-- ============================================================================

-- 1. Policies for approval_records and company_invitations
CREATE POLICY approval_records_select ON public.approval_records FOR SELECT USING (
  public.auth_is_company_member(company_id) OR public.auth_is_platform_super_admin()
);
CREATE POLICY approval_records_insert ON public.approval_records FOR INSERT WITH CHECK (
  public.auth_is_company_member(company_id) AND actor_user_id = auth.uid()
);

CREATE POLICY company_invitations_select ON public.company_invitations FOR SELECT USING (
  public.auth_has_permission(company_id, 'users.view')
  OR public.auth_has_permission(company_id, 'users.manage')
);
CREATE POLICY company_invitations_manage ON public.company_invitations FOR ALL USING (
  public.auth_has_permission(company_id, 'users.manage')
) WITH CHECK (
  public.auth_has_permission(company_id, 'users.manage')
);

-- 2. Pin search_path on trigger functions
ALTER FUNCTION public.set_updated_at() SET search_path = public;
ALTER FUNCTION public.prevent_locked_payroll_mutation() SET search_path = public;

-- 3. Restrict EXECUTE privileges on SECURITY DEFINER functions
REVOKE EXECUTE ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.record_sensitive_audit() FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.auth_is_platform_super_admin() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.auth_is_company_member(UUID) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.auth_has_permission(UUID, TEXT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.auth_has_active_support_session(UUID, BOOLEAN) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.auth_employee_id_for_company(UUID) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.check_company_employee_limit(UUID) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.transition_payroll_run_status(UUID, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.register_company_workspace(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.auth_is_platform_super_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.auth_is_company_member(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.auth_has_permission(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.auth_has_active_support_session(UUID, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.auth_employee_id_for_company(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.check_company_employee_limit(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.transition_payroll_run_status(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.register_company_workspace(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
