-- ============================================================================
-- MacRoll Migration 003: Configurable Statutory Rules, Deductions & Payroll
-- ============================================================================

-- ============================================================================
-- 1. CONFIGURABLE TANZANIA STATUTORY RULES ENGINE (ZERO HARDCODED RATES)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.statutory_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE, -- NULL = platform template; non-NULL = company-configured rule
  country_code TEXT NOT NULL DEFAULT 'TZ',
  rule_type TEXT NOT NULL CHECK (rule_type IN ('paye', 'nssf', 'psssf', 'health_insurance', 'sdl', 'wcf', 'other')),
  rule_name TEXT NOT NULL,
  version_label TEXT NOT NULL,
  effective_from DATE NOT NULL,
  effective_to DATE,
  currency TEXT NOT NULL DEFAULT 'TZS',
  calculation_method TEXT NOT NULL CHECK (calculation_method IN ('progressive_brackets', 'percentage', 'fixed', 'hybrid')),
  taxable_base TEXT NOT NULL DEFAULT 'taxable_income' CHECK (taxable_base IN ('basic_salary', 'gross_salary', 'taxable_income', 'pensionable_salary')),
  applies_to_employer BOOLEAN NOT NULL DEFAULT FALSE,
  applies_to_employee BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  is_verified_for_production BOOLEAN NOT NULL DEFAULT FALSE,
  verified_by UUID REFERENCES auth.users(id),
  verified_at TIMESTAMPTZ,
  regulatory_reference TEXT,
  notes TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE TABLE IF NOT EXISTS public.statutory_brackets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  statutory_rule_id UUID NOT NULL REFERENCES public.statutory_rules(id) ON DELETE CASCADE,
  bracket_order INTEGER NOT NULL CHECK (bracket_order >= 1),
  min_amount NUMERIC(18, 2) NOT NULL CHECK (min_amount >= 0),
  max_amount NUMERIC(18, 2), -- NULL means unbounded upper bracket
  rate NUMERIC(8, 6) NOT NULL CHECK (rate >= 0 AND rate <= 1),
  fixed_amount NUMERIC(18, 2) NOT NULL DEFAULT 0 CHECK (fixed_amount >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (statutory_rule_id, bracket_order),
  CHECK (max_amount IS NULL OR max_amount > min_amount)
);

CREATE TABLE IF NOT EXISTS public.statutory_contributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  statutory_rule_id UUID NOT NULL REFERENCES public.statutory_rules(id) ON DELETE CASCADE,
  employee_rate NUMERIC(8, 6) NOT NULL DEFAULT 0 CHECK (employee_rate >= 0 AND employee_rate <= 1),
  employer_rate NUMERIC(8, 6) NOT NULL DEFAULT 0 CHECK (employer_rate >= 0 AND employer_rate <= 1),
  floor_amount NUMERIC(18, 2),
  cap_amount NUMERIC(18, 2),
  minimum_headcount_threshold INTEGER, -- e.g. SDL applicability configured by admin
  exemption_rules JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (statutory_rule_id)
);

CREATE TABLE IF NOT EXISTS public.company_statutory_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  statutory_rule_id UUID NOT NULL REFERENCES public.statutory_rules(id) ON DELETE RESTRICT,
  is_applicable BOOLEAN NOT NULL DEFAULT TRUE,
  registration_number TEXT,
  exemption_reason TEXT,
  configured_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, statutory_rule_id)
);

CREATE TABLE IF NOT EXISTS public.employee_statutory_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL UNIQUE REFERENCES public.employees(id) ON DELETE CASCADE,
  paye_exempt BOOLEAN NOT NULL DEFAULT FALSE,
  pension_scheme TEXT NOT NULL DEFAULT 'NSSF' CHECK (pension_scheme IN ('NSSF', 'PSSSF', 'EXEMPT')),
  health_insurance_applicable BOOLEAN NOT NULL DEFAULT TRUE,
  sdl_exempt BOOLEAN NOT NULL DEFAULT FALSE,
  wcf_exempt BOOLEAN NOT NULL DEFAULT FALSE,
  exemption_notes TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2. DEDUCTIONS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.deduction_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('statutory', 'loan', 'advance', 'saccos', 'union', 'insurance', 'penalty', 'other')),
  is_pre_tax BOOLEAN NOT NULL DEFAULT FALSE,
  is_recurring_default BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, code)
);

CREATE TABLE IF NOT EXISTS public.employee_deductions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  deduction_type_id UUID NOT NULL REFERENCES public.deduction_types(id) ON DELETE RESTRICT,
  amount NUMERIC(18, 2) NOT NULL CHECK (amount >= 0),
  is_recurring BOOLEAN NOT NULL DEFAULT TRUE,
  effective_from DATE NOT NULL,
  effective_to DATE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed', 'cancelled')),
  reference_note TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

-- ============================================================================
-- 3. PAYROLL CORE
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.payroll_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  pay_frequency TEXT NOT NULL DEFAULT 'monthly' CHECK (pay_frequency IN ('monthly', 'weekly', 'custom')),
  currency TEXT NOT NULL DEFAULT 'TZS',
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, code)
);

CREATE TABLE IF NOT EXISTS public.payroll_periods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  payroll_group_id UUID NOT NULL REFERENCES public.payroll_groups(id) ON DELETE RESTRICT,
  period_code TEXT NOT NULL,
  period_label TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  pay_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'processing', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, payroll_group_id, period_code),
  CHECK (end_date >= start_date)
);

CREATE TABLE IF NOT EXISTS public.payroll_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  payroll_group_id UUID NOT NULL REFERENCES public.payroll_groups(id) ON DELETE RESTRICT,
  payroll_period_id UUID NOT NULL REFERENCES public.payroll_periods(id) ON DELETE RESTRICT,
  run_number INTEGER NOT NULL DEFAULT 1,
  idempotency_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'calculating', 'pending_approval', 'approved', 'paid', 'reversed')),
  currency TEXT NOT NULL DEFAULT 'TZS',
  employee_count INTEGER NOT NULL DEFAULT 0,
  total_gross NUMERIC(18, 2) NOT NULL DEFAULT 0,
  total_taxable NUMERIC(18, 2) NOT NULL DEFAULT 0,
  total_statutory_employee NUMERIC(18, 2) NOT NULL DEFAULT 0,
  total_statutory_employer NUMERIC(18, 2) NOT NULL DEFAULT 0,
  total_other_deductions NUMERIC(18, 2) NOT NULL DEFAULT 0,
  total_net NUMERIC(18, 2) NOT NULL DEFAULT 0,
  statutory_rules_snapshot JSONB NOT NULL DEFAULT '[]'::JSONB,
  submitted_by UUID REFERENCES auth.users(id),
  submitted_at TIMESTAMPTZ,
  approved_by UUID REFERENCES auth.users(id),
  approved_at TIMESTAMPTZ,
  locked_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  reversed_by UUID REFERENCES auth.users(id),
  reversed_at TIMESTAMPTZ,
  reversal_reason TEXT,
  reversed_from_run_id UUID REFERENCES public.payroll_runs(id),
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, idempotency_key)
);

-- Prevent duplicate non-reversed payroll runs for the same group + period
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_payroll_run_per_period
  ON public.payroll_runs (company_id, payroll_group_id, payroll_period_id)
  WHERE status <> 'reversed';

CREATE TABLE IF NOT EXISTS public.payroll_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  payroll_run_id UUID NOT NULL REFERENCES public.payroll_runs(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  employee_snapshot JSONB NOT NULL, -- immutable employee name, number, dept, position, bank ref at calculation time
  basic_salary NUMERIC(18, 2) NOT NULL DEFAULT 0,
  total_allowances NUMERIC(18, 2) NOT NULL DEFAULT 0,
  overtime_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
  bonus_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
  commission_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
  arrears_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
  gross_salary NUMERIC(18, 2) NOT NULL DEFAULT 0,
  taxable_income NUMERIC(18, 2) NOT NULL DEFAULT 0,
  paye_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
  pension_employee NUMERIC(18, 2) NOT NULL DEFAULT 0,
  pension_employer NUMERIC(18, 2) NOT NULL DEFAULT 0,
  health_employee NUMERIC(18, 2) NOT NULL DEFAULT 0,
  health_employer NUMERIC(18, 2) NOT NULL DEFAULT 0,
  sdl_employer NUMERIC(18, 2) NOT NULL DEFAULT 0,
  wcf_employer NUMERIC(18, 2) NOT NULL DEFAULT 0,
  other_statutory_employee NUMERIC(18, 2) NOT NULL DEFAULT 0,
  other_statutory_employer NUMERIC(18, 2) NOT NULL DEFAULT 0,
  loan_deduction NUMERIC(18, 2) NOT NULL DEFAULT 0,
  advance_deduction NUMERIC(18, 2) NOT NULL DEFAULT 0,
  unpaid_leave_deduction NUMERIC(18, 2) NOT NULL DEFAULT 0,
  other_deductions NUMERIC(18, 2) NOT NULL DEFAULT 0,
  total_deductions NUMERIC(18, 2) NOT NULL DEFAULT 0,
  net_salary NUMERIC(18, 2) NOT NULL DEFAULT 0,
  statutory_breakdown JSONB NOT NULL DEFAULT '[]'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (payroll_run_id, employee_id)
);

CREATE TABLE IF NOT EXISTS public.payroll_item_components (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  payroll_item_id UUID NOT NULL REFERENCES public.payroll_items(id) ON DELETE CASCADE,
  component_category TEXT NOT NULL CHECK (component_category IN ('earning', 'statutory_employee', 'statutory_employer', 'deduction', 'loan', 'advance', 'adjustment')),
  code TEXT NOT NULL,
  label TEXT NOT NULL,
  amount NUMERIC(18, 2) NOT NULL,
  is_taxable BOOLEAN NOT NULL DEFAULT TRUE,
  source_entity_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.payroll_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  payroll_run_id UUID NOT NULL REFERENCES public.payroll_runs(id) ON DELETE CASCADE,
  level INTEGER NOT NULL DEFAULT 1,
  approver_user_id UUID NOT NULL REFERENCES auth.users(id),
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected', 'reversed')),
  comment TEXT,
  decided_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.payroll_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  original_payroll_run_id UUID NOT NULL REFERENCES public.payroll_runs(id) ON DELETE RESTRICT,
  applied_in_payroll_run_id UUID REFERENCES public.payroll_runs(id) ON DELETE SET NULL,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  adjustment_type TEXT NOT NULL CHECK (adjustment_type IN ('retroactive_earning', 'retroactive_deduction', 'correction')),
  amount NUMERIC(18, 2) NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'applied', 'rejected')),
  created_by UUID NOT NULL REFERENCES auth.users(id),
  approved_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.payment_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  payroll_run_id UUID NOT NULL REFERENCES public.payroll_runs(id) ON DELETE RESTRICT,
  batch_reference TEXT NOT NULL,
  payment_channel TEXT NOT NULL DEFAULT 'bank_transfer' CHECK (payment_channel IN ('bank_transfer', 'mobile_money', 'cash', 'mixed')),
  total_amount NUMERIC(18, 2) NOT NULL CHECK (total_amount >= 0),
  record_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'ready', 'exported', 'paid', 'failed')),
  exported_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, batch_reference)
);

CREATE TABLE IF NOT EXISTS public.payment_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  payment_batch_id UUID NOT NULL REFERENCES public.payment_batches(id) ON DELETE CASCADE,
  payroll_item_id UUID NOT NULL REFERENCES public.payroll_items(id) ON DELETE RESTRICT,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  amount NUMERIC(18, 2) NOT NULL CHECK (amount >= 0),
  payment_method TEXT NOT NULL,
  destination_masked TEXT NOT NULL,
  provider_reference TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'paid', 'failed')),
  paid_at TIMESTAMPTZ,
  failure_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.payslips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  payroll_run_id UUID NOT NULL REFERENCES public.payroll_runs(id) ON DELETE RESTRICT,
  payroll_item_id UUID NOT NULL UNIQUE REFERENCES public.payroll_items(id) ON DELETE RESTRICT,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  payslip_number TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'sw')),
  snapshot_payload JSONB NOT NULL,
  storage_path TEXT,
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, payslip_number, version)
);

-- ============================================================================
-- 4. IMMUTABILITY ENFORCEMENT FOR APPROVED / PAID PAYROLL
-- ============================================================================

CREATE OR REPLACE FUNCTION public.prevent_locked_payroll_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  run_status TEXT;
BEGIN
  IF TG_TABLE_NAME = 'payroll_runs' THEN
    IF OLD.status IN ('approved', 'paid', 'reversed') THEN
      -- Only allow controlled state transitions via approved RPC:
      -- approved -> paid, approved -> reversed, paid -> reversed
      IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Approved, paid, or reversed payroll runs cannot be deleted.';
      END IF;
      IF NOT (
        (OLD.status = 'approved' AND NEW.status IN ('paid', 'reversed'))
        OR (OLD.status = 'paid' AND NEW.status = 'reversed')
      ) THEN
        RAISE EXCEPTION 'Approved payroll runs are immutable and cannot be silently modified.';
      END IF;
      IF OLD.total_gross <> NEW.total_gross OR OLD.total_net <> NEW.total_net OR OLD.statutory_rules_snapshot <> NEW.statutory_rules_snapshot THEN
        RAISE EXCEPTION 'Financial totals and statutory snapshots of approved payroll cannot be altered.';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'payroll_items' THEN
    SELECT status INTO run_status FROM public.payroll_runs WHERE id = COALESCE(OLD.payroll_run_id, NEW.payroll_run_id);
    IF run_status IN ('approved', 'paid', 'reversed') THEN
      RAISE EXCEPTION 'Payroll items belonging to an approved, paid, or reversed payroll run are immutable.';
    END IF;
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_TABLE_NAME = 'payroll_item_components' THEN
    SELECT pr.status INTO run_status
    FROM public.payroll_items pi
    JOIN public.payroll_runs pr ON pr.id = pi.payroll_run_id
    WHERE pi.id = COALESCE(OLD.payroll_item_id, NEW.payroll_item_id);
    IF run_status IN ('approved', 'paid', 'reversed') THEN
      RAISE EXCEPTION 'Payroll item components belonging to an approved, paid, or reversed payroll run are immutable.';
    END IF;
    RETURN COALESCE(NEW, OLD);
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER trg_payroll_runs_immutability
  BEFORE UPDATE OR DELETE ON public.payroll_runs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_locked_payroll_mutation();

CREATE TRIGGER trg_payroll_items_immutability
  BEFORE INSERT OR UPDATE OR DELETE ON public.payroll_items
  FOR EACH ROW EXECUTE FUNCTION public.prevent_locked_payroll_mutation();

CREATE TRIGGER trg_payroll_item_components_immutability
  BEFORE INSERT OR UPDATE OR DELETE ON public.payroll_item_components
  FOR EACH ROW EXECUTE FUNCTION public.prevent_locked_payroll_mutation();

-- Indexes & updated_at triggers
CREATE INDEX IF NOT EXISTS idx_statutory_rules_lookup ON public.statutory_rules(country_code, rule_type, effective_from DESC);
CREATE INDEX IF NOT EXISTS idx_payroll_runs_company_period ON public.payroll_runs(company_id, payroll_period_id, status);
CREATE INDEX IF NOT EXISTS idx_payroll_items_run ON public.payroll_items(payroll_run_id);
CREATE INDEX IF NOT EXISTS idx_payroll_items_employee ON public.payroll_items(company_id, employee_id);
CREATE INDEX IF NOT EXISTS idx_payslips_employee ON public.payslips(company_id, employee_id, published_at DESC);

CREATE TRIGGER trg_statutory_rules_updated_at BEFORE UPDATE ON public.statutory_rules FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_statutory_contributions_updated_at BEFORE UPDATE ON public.statutory_contributions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_company_statutory_updated_at BEFORE UPDATE ON public.company_statutory_settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_deduction_types_updated_at BEFORE UPDATE ON public.deduction_types FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_employee_deductions_updated_at BEFORE UPDATE ON public.employee_deductions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_payroll_groups_updated_at BEFORE UPDATE ON public.payroll_groups FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_payroll_periods_updated_at BEFORE UPDATE ON public.payroll_periods FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_payroll_runs_updated_at BEFORE UPDATE ON public.payroll_runs FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_payment_batches_updated_at BEFORE UPDATE ON public.payment_batches FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_payment_records_updated_at BEFORE UPDATE ON public.payment_records FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
