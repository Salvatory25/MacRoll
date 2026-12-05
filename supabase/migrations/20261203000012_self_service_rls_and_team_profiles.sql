-- ============================================================================
-- MacRoll Migration 012: Self-Service RLS WITH CHECK Fixes & Company Team Profiles
-- Fixes:
--   1. attendance_update: allow employees to set clock_out_at on their own open
--      attendance row without failing implicit WITH CHECK (clock_out_at IS NULL).
--   2. leave_requests_update: allow employees to cancel their own pending leave
--      request (status -> 'cancelled') cleanly.
--   3. profiles_select_company_team: allow company admins/HR with users.view
--      permission to view profiles of users belonging to their own company.
-- ============================================================================

ALTER POLICY attendance_update ON public.attendance_records
  WITH CHECK (
    public.auth_has_permission(company_id, 'attendance.manage')
    OR employee_id = public.auth_employee_id_for_company(company_id)
  );

ALTER POLICY leave_requests_update ON public.leave_requests
  WITH CHECK (
    public.auth_has_permission(company_id, 'leave.approve')
    OR public.auth_has_permission(company_id, 'leave.manage')
    OR (
      employee_id = public.auth_employee_id_for_company(company_id)
      AND status IN ('pending', 'cancelled')
    )
  );

CREATE POLICY profiles_select_company_team ON public.profiles
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.company_memberships cm
      WHERE cm.user_id = profiles.id
        AND public.auth_has_permission(cm.company_id, 'users.view')
    )
  );
