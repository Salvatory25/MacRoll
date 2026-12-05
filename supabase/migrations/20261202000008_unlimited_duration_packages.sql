-- ============================================================================
-- MacRoll Migration 008: Unlimited-Feature Duration Packages
-- Packages: Monthly (55,000), 3 Months (165,000), 6 Months (330,000), 12 Months (660,000)
-- All packages include UNLIMITED features, UNLIMITED employees, and UNLIMITED branches.
-- ============================================================================

-- 1. Extend subscription_plans with duration_months and package price
ALTER TABLE public.subscription_plans
  ADD COLUMN IF NOT EXISTS duration_months INTEGER NOT NULL DEFAULT 1 CHECK (duration_months >= 1),
  ADD COLUMN IF NOT EXISTS price NUMERIC(18, 2) NOT NULL DEFAULT 0 CHECK (price >= 0);

-- Replace legacy plan code constraint cleanly
ALTER TABLE public.subscription_plans
  DROP CONSTRAINT IF EXISTS subscription_plans_code_check;

ALTER TABLE public.subscription_plans
  ADD CONSTRAINT subscription_plans_code_check
  CHECK (code IN ('monthly', 'quarterly', 'semi_annual', 'annual', 'starter', 'business', 'enterprise'));

-- Update subscriptions billing_cycle constraint to support 1, 3, 6, and 12 month cycles
ALTER TABLE public.subscriptions
  DROP CONSTRAINT IF EXISTS subscriptions_billing_cycle_check;

ALTER TABLE public.subscriptions
  ADD CONSTRAINT subscriptions_billing_cycle_check
  CHECK (billing_cycle IN ('monthly', 'quarterly', 'semi_annual', 'annual'));

-- Deactivate legacy tiered plans without breaking historical foreign keys
UPDATE public.subscription_plans
SET is_active = FALSE
WHERE code IN ('starter', 'business', 'enterprise');

-- Upsert the 4 Unlimited-Feature Duration Packages (all TZS 55,000/month equivalent)
INSERT INTO public.subscription_plans (
  code, name, description, currency,
  duration_months, price, monthly_price, annual_price,
  trial_days, max_employees, max_branches, included_sms_per_month,
  enabled_modules, is_active
) VALUES
  (
    'monthly', 'Monthly', 'All MacRoll HRMS & Payroll features unlocked — billed every month', 'TZS',
    1, 55000, 55000, 660000,
    14, NULL, NULL, 100,
    '["employees","organization","salary","payroll","statutory","payslips","attendance","leave","loans","performance","self_service","reports_full","sms_notifications","custom_roles","whatsapp","api_access"]'::JSONB,
    TRUE
  ),
  (
    'quarterly', '3 Months', 'All MacRoll HRMS & Payroll features unlocked — billed every 3 months', 'TZS',
    3, 165000, 55000, 660000,
    14, NULL, NULL, 300,
    '["employees","organization","salary","payroll","statutory","payslips","attendance","leave","loans","performance","self_service","reports_full","sms_notifications","custom_roles","whatsapp","api_access"]'::JSONB,
    TRUE
  ),
  (
    'semi_annual', '6 Months', 'All MacRoll HRMS & Payroll features unlocked — billed every 6 months', 'TZS',
    6, 330000, 55000, 660000,
    14, NULL, NULL, 600,
    '["employees","organization","salary","payroll","statutory","payslips","attendance","leave","loans","performance","self_service","reports_full","sms_notifications","custom_roles","whatsapp","api_access"]'::JSONB,
    TRUE
  ),
  (
    'annual', '12 Months', 'All MacRoll HRMS & Payroll features unlocked — billed every 12 months', 'TZS',
    12, 660000, 55000, 660000,
    14, NULL, NULL, 1200,
    '["employees","organization","salary","payroll","statutory","payslips","attendance","leave","loans","performance","self_service","reports_full","sms_notifications","custom_roles","whatsapp","api_access"]'::JSONB,
    TRUE
  )
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  currency = EXCLUDED.currency,
  duration_months = EXCLUDED.duration_months,
  price = EXCLUDED.price,
  monthly_price = EXCLUDED.monthly_price,
  annual_price = EXCLUDED.annual_price,
  trial_days = EXCLUDED.trial_days,
  max_employees = NULL,
  max_branches = NULL,
  included_sms_per_month = EXCLUDED.included_sms_per_month,
  enabled_modules = EXCLUDED.enabled_modules,
  is_active = TRUE;

-- Update company onboarding RPC to default to 'quarterly' (3 Months) and align billing_cycle with plan duration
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
  p_plan_code TEXT DEFAULT 'quarterly'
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

  INSERT INTO public.company_settings (company_id) VALUES (v_company_id);

  INSERT INTO public.company_memberships (company_id, user_id, is_owner, status, joined_at)
  VALUES (v_company_id, v_user_id, TRUE, 'active', NOW())
  RETURNING id INTO v_membership_id;

  SELECT id INTO v_owner_role_id FROM public.roles WHERE company_id IS NULL AND code = 'company_owner';
  IF v_owner_role_id IS NOT NULL THEN
    INSERT INTO public.membership_roles (company_id, membership_id, role_id, assigned_by)
    VALUES (v_company_id, v_membership_id, v_owner_role_id, v_user_id);
  END IF;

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

  INSERT INTO public.subscriptions (
    company_id, plan_id, billing_cycle, status, trial_ends_at, current_period_start, current_period_end
  ) VALUES (
    v_company_id, v_plan.id, v_plan.code, 'trialing',
    NOW() + make_interval(days => v_plan.trial_days),
    NOW(),
    NOW() + make_interval(days => v_plan.trial_days)
  );

  INSERT INTO public.audit_logs (company_id, actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_company_id, v_user_id, 'company.registered', 'company', v_company_id, jsonb_build_object('plan', p_plan_code, 'duration_months', v_plan.duration_months, 'price', v_plan.price));

  RETURN v_company_id;
END;
$$;
