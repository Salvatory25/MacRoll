-- ============================================================================
-- MacRoll Migration 010: Platform Super Admin Governance Policies & RPCs
-- Clearly separates:
--   1. Platform Super Admin (MacRoll platform controller across all tenants)
--   2. Company Admin / Owner (isolated single-company tenant administrator)
-- Preserves salary privacy: Super Admin still requires explicit company-approved
-- support_sessions for employee salary & bank details.
-- ============================================================================

-- Allow Platform Super Admin to manage profiles (activate/suspend), invoices, and transactions
CREATE POLICY profiles_super_admin_update ON public.profiles FOR UPDATE USING (
  public.auth_is_platform_super_admin()
) WITH CHECK (
  public.auth_is_platform_super_admin()
);

CREATE POLICY companies_super_admin_insert ON public.companies FOR INSERT WITH CHECK (
  public.auth_is_platform_super_admin()
);

CREATE POLICY invoices_super_admin_manage ON public.invoices FOR ALL USING (
  public.auth_is_platform_super_admin()
) WITH CHECK (
  public.auth_is_platform_super_admin()
);

CREATE POLICY transactions_super_admin_manage ON public.transactions FOR ALL USING (
  public.auth_is_platform_super_admin()
) WITH CHECK (
  public.auth_is_platform_super_admin()
);

-- RPC: Platform Super Admin registers a new company workspace directly
CREATE OR REPLACE FUNCTION public.super_admin_register_company(
  p_legal_name TEXT,
  p_business_email TEXT,
  p_phone_number TEXT,
  p_region TEXT DEFAULT 'Dar es Salaam',
  p_industry TEXT DEFAULT 'General',
  p_plan_code TEXT DEFAULT 'quarterly',
  p_initial_status TEXT DEFAULT 'active'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_company_id UUID;
  v_hq_branch_id UUID;
  v_plan RECORD;
BEGIN
  IF NOT public.auth_is_platform_super_admin() THEN
    RAISE EXCEPTION 'Platform Super Admin privileges required.';
  END IF;

  SELECT * INTO v_plan FROM public.subscription_plans WHERE code = p_plan_code AND is_active = TRUE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or inactive subscription package: %', p_plan_code;
  END IF;

  INSERT INTO public.companies (
    legal_name, business_email, phone_number, industry, region, country_code, status, created_by
  ) VALUES (
    p_legal_name, p_business_email, p_phone_number, p_industry, p_region, 'TZ',
    CASE WHEN p_initial_status IN ('pending', 'active', 'suspended') THEN p_initial_status ELSE 'active' END,
    v_admin_id
  ) RETURNING id INTO v_company_id;

  INSERT INTO public.company_settings (company_id) VALUES (v_company_id);

  INSERT INTO public.branches (company_id, code, name, region, is_headquarters)
  VALUES (v_company_id, 'HQ', 'Headquarters', p_region, TRUE)
  RETURNING id INTO v_hq_branch_id;

  INSERT INTO public.departments (company_id, branch_id, code, name, description)
  VALUES (v_company_id, v_hq_branch_id, 'ADMIN', 'Administration', 'Default administration department');

  INSERT INTO public.payroll_groups (company_id, code, name, pay_frequency, is_default)
  VALUES (v_company_id, 'MONTHLY', 'Monthly Staff Payroll', 'monthly', TRUE);

  INSERT INTO public.leave_types (company_id, code, name, name_sw, is_paid, annual_entitlement_days, accrual_frequency) VALUES
    (v_company_id, 'ANNUAL', 'Annual Leave', 'Likizo ya Mwaka', TRUE, 28, 'annual'),
    (v_company_id, 'SICK', 'Sick Leave', 'Likizo ya Ugonjwa', TRUE, 14, 'annual'),
    (v_company_id, 'MATERNITY', 'Maternity Leave', 'Likizo ya Uzazi (Mama)', TRUE, 84, 'none'),
    (v_company_id, 'PATERNITY', 'Paternity Leave', 'Likizo ya Uzazi (Baba)', TRUE, 3, 'none'),
    (v_company_id, 'COMPASSIONATE', 'Compassionate Leave', 'Likizo ya Msiba/Huruma', TRUE, 4, 'annual');

  INSERT INTO public.subscriptions (
    company_id, plan_id, billing_cycle, status, current_period_start, current_period_end
  ) VALUES (
    v_company_id,
    v_plan.id,
    v_plan.code,
    'active',
    NOW(),
    NOW() + make_interval(months => v_plan.duration_months)
  );

  INSERT INTO public.audit_logs (company_id, actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_company_id, v_admin_id, 'super_admin.company_created', 'company', v_company_id,
    jsonb_build_object('plan', p_plan_code, 'duration_months', v_plan.duration_months, 'price', v_plan.price)
  );

  RETURN v_company_id;
END;
$$;

-- RPC: Platform Super Admin manages any company's subscription status & package
CREATE OR REPLACE FUNCTION public.super_admin_update_subscription(
  p_company_id UUID,
  p_plan_code TEXT,
  p_status TEXT
)
RETURNS public.subscriptions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_plan RECORD;
  v_sub public.subscriptions;
BEGIN
  IF NOT public.auth_is_platform_super_admin() THEN
    RAISE EXCEPTION 'Platform Super Admin privileges required.';
  END IF;

  SELECT * INTO v_plan FROM public.subscription_plans WHERE code = p_plan_code AND is_active = TRUE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid package code: %', p_plan_code;
  END IF;

  INSERT INTO public.subscriptions (
    company_id, plan_id, billing_cycle, status, current_period_start, current_period_end
  ) VALUES (
    p_company_id, v_plan.id, v_plan.code, p_status, NOW(), NOW() + make_interval(months => v_plan.duration_months)
  )
  ON CONFLICT (company_id) DO UPDATE SET
    plan_id = EXCLUDED.plan_id,
    billing_cycle = EXCLUDED.billing_cycle,
    status = EXCLUDED.status,
    current_period_start = NOW(),
    current_period_end = NOW() + make_interval(months => v_plan.duration_months)
  RETURNING * INTO v_sub;

  INSERT INTO public.audit_logs (company_id, actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (
    p_company_id, v_admin_id, 'super_admin.subscription_updated', 'subscription', v_sub.id,
    jsonb_build_object('plan', p_plan_code, 'status', p_status, 'duration_months', v_plan.duration_months)
  );

  RETURN v_sub;
END;
$$;

-- RPC: Platform Super Admin activates/suspends users or toggles super admin safely
CREATE OR REPLACE FUNCTION public.super_admin_manage_user(
  p_target_user_id UUID,
  p_account_status TEXT DEFAULT NULL,
  p_is_super_admin BOOLEAN DEFAULT NULL
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_super_admin_count INTEGER;
  v_updated public.profiles;
BEGIN
  IF NOT public.auth_is_platform_super_admin() THEN
    RAISE EXCEPTION 'Platform Super Admin privileges required.';
  END IF;

  IF p_is_super_admin = FALSE THEN
    SELECT COUNT(*) INTO v_super_admin_count FROM public.profiles WHERE is_platform_super_admin = TRUE AND account_status = 'active';
    IF v_super_admin_count <= 1 AND EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_user_id AND is_platform_super_admin = TRUE) THEN
      RAISE EXCEPTION 'Cannot remove the last active Platform Super Admin.';
    END IF;
  END IF;

  UPDATE public.profiles
  SET
    account_status = COALESCE(p_account_status, account_status),
    is_platform_super_admin = COALESCE(p_is_super_admin, is_platform_super_admin)
  WHERE id = p_target_user_id
  RETURNING * INTO v_updated;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User profile not found.';
  END IF;

  INSERT INTO public.audit_logs (company_id, actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (
    NULL, v_admin_id, 'super_admin.user_updated', 'profile', p_target_user_id,
    jsonb_build_object('account_status', v_updated.account_status, 'is_platform_super_admin', v_updated.is_platform_super_admin)
  );

  RETURN v_updated;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.super_admin_register_company(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.super_admin_update_subscription(UUID, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.super_admin_manage_user(UUID, TEXT, BOOLEAN) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.super_admin_register_company(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.super_admin_update_subscription(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.super_admin_manage_user(UUID, TEXT, BOOLEAN) TO authenticated;
