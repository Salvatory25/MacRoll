-- ============================================================================
-- MacRoll Migration 002: Organization, Employees & Salary Structures
-- ============================================================================

-- ============================================================================
-- 1. ORGANIZATION
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  parent_department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, code)
);

CREATE TABLE IF NOT EXISTS public.positions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  grade_level TEXT,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, code)
);

-- ============================================================================
-- 2. EMPLOYEES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  employee_number TEXT NOT NULL,
  first_name TEXT NOT NULL,
  middle_name TEXT,
  last_name TEXT NOT NULL,
  full_name TEXT GENERATED ALWAYS AS (
    trim(first_name || ' ' || COALESCE(NULLIF(middle_name, '') || ' ', '') || last_name)
  ) STORED,
  photo_path TEXT,
  date_of_birth DATE,
  gender TEXT CHECK (gender IN ('male', 'female', 'other', 'prefer_not_to_say')),
  national_id TEXT,
  tin_number TEXT,
  social_security_scheme TEXT CHECK (social_security_scheme IN ('NSSF', 'PSSSF', 'NONE')),
  social_security_number TEXT,
  email CITEXT,
  phone_number TEXT,
  residential_address TEXT,
  employment_date DATE NOT NULL,
  probation_end_date DATE,
  employment_type TEXT NOT NULL DEFAULT 'full_time' CHECK (employment_type IN ('full_time', 'part_time', 'contract', 'intern', 'casual')),
  employment_status TEXT NOT NULL DEFAULT 'active' CHECK (employment_status IN ('active', 'on_leave', 'suspended', 'terminated', 'resigned')),
  termination_date DATE,
  termination_reason TEXT,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  position_id UUID REFERENCES public.positions(id) ON DELETE SET NULL,
  supervisor_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  work_location TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, employee_number),
  UNIQUE (company_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.employee_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  contact_type TEXT NOT NULL CHECK (contact_type IN ('emergency', 'next_of_kin', 'personal')),
  full_name TEXT NOT NULL,
  relationship TEXT,
  phone_number TEXT NOT NULL,
  email CITEXT,
  address TEXT,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.employment_contracts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  contract_number TEXT NOT NULL,
  contract_type TEXT NOT NULL CHECK (contract_type IN ('permanent', 'fixed_term', 'probation', 'consultancy', 'internship')),
  start_date DATE NOT NULL,
  end_date DATE,
  notice_period_days INTEGER NOT NULL DEFAULT 30 CHECK (notice_period_days >= 0),
  document_path TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'expired', 'terminated', 'renewed')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, contract_number),
  CHECK (end_date IS NULL OR end_date >= start_date)
);

CREATE TABLE IF NOT EXISTS public.employee_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('contract', 'national_id', 'tin', 'certificate', 'offer_letter', 'warning', 'other')),
  title TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  mime_type TEXT,
  file_size_bytes BIGINT,
  is_visible_to_employee BOOLEAN NOT NULL DEFAULT TRUE,
  uploaded_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Strictly permission-gated sensitive financial records
CREATE TABLE IF NOT EXISTS public.employee_bank_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  payment_method TEXT NOT NULL DEFAULT 'bank_transfer' CHECK (payment_method IN ('bank_transfer', 'mobile_money', 'cash', 'cheque')),
  bank_name TEXT,
  branch_name TEXT,
  account_name TEXT NOT NULL,
  account_number TEXT NOT NULL,
  swift_code TEXT,
  mobile_money_provider TEXT,
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.employee_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('hired', 'branch_transfer', 'department_transfer', 'promotion', 'status_change', 'terminated', 'reactivated')),
  effective_date DATE NOT NULL,
  from_branch_id UUID REFERENCES public.branches(id),
  to_branch_id UUID REFERENCES public.branches(id),
  from_department_id UUID REFERENCES public.departments(id),
  to_department_id UUID REFERENCES public.departments(id),
  from_position_id UUID REFERENCES public.positions(id),
  to_position_id UUID REFERENCES public.positions(id),
  notes TEXT,
  recorded_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Helper function: resolve authenticated user's employee record in a company
CREATE OR REPLACE FUNCTION public.auth_employee_id_for_company(target_company_id UUID)
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id FROM public.employees
  WHERE company_id = target_company_id
    AND user_id = auth.uid()
  LIMIT 1;
$$;

-- ============================================================================
-- 3. SALARY STRUCTURES & EFFECTIVE-DATED ASSIGNMENTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.salary_structures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  pay_frequency TEXT NOT NULL DEFAULT 'monthly' CHECK (pay_frequency IN ('monthly', 'weekly', 'daily', 'hourly', 'custom')),
  currency TEXT NOT NULL DEFAULT 'TZS',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, code)
);

CREATE TABLE IF NOT EXISTS public.salary_components (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  structure_id UUID REFERENCES public.salary_structures(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  component_type TEXT NOT NULL CHECK (component_type IN ('basic', 'housing', 'transport', 'medical', 'meal', 'communication', 'allowance', 'bonus', 'commission', 'overtime', 'arrears')),
  calculation_mode TEXT NOT NULL DEFAULT 'fixed' CHECK (calculation_mode IN ('fixed', 'percentage_of_basic')),
  default_amount NUMERIC(18, 2) NOT NULL DEFAULT 0 CHECK (default_amount >= 0),
  percentage_value NUMERIC(7, 4) CHECK (percentage_value IS NULL OR (percentage_value >= 0 AND percentage_value <= 100)),
  is_taxable BOOLEAN NOT NULL DEFAULT TRUE,
  is_pensionable BOOLEAN NOT NULL DEFAULT FALSE,
  is_recurring BOOLEAN NOT NULL DEFAULT TRUE,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.employee_salary_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  structure_id UUID REFERENCES public.salary_structures(id) ON DELETE SET NULL,
  pay_frequency TEXT NOT NULL DEFAULT 'monthly' CHECK (pay_frequency IN ('monthly', 'weekly', 'daily', 'hourly', 'custom')),
  currency TEXT NOT NULL DEFAULT 'TZS',
  basic_salary NUMERIC(18, 2) NOT NULL CHECK (basic_salary >= 0),
  allowances JSONB NOT NULL DEFAULT '[]'::JSONB,
  effective_from DATE NOT NULL,
  effective_to DATE,
  change_reason TEXT,
  approved_by UUID REFERENCES auth.users(id),
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_departments_company ON public.departments(company_id);
CREATE INDEX IF NOT EXISTS idx_positions_company ON public.positions(company_id);
CREATE INDEX IF NOT EXISTS idx_employees_company_status ON public.employees(company_id, employment_status);
CREATE INDEX IF NOT EXISTS idx_employees_user_id ON public.employees(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_employee_contracts_expiry ON public.employment_contracts(company_id, end_date) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_salary_assignments_effective ON public.employee_salary_assignments(company_id, employee_id, effective_from DESC);

-- Triggers
CREATE TRIGGER trg_departments_updated_at BEFORE UPDATE ON public.departments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_positions_updated_at BEFORE UPDATE ON public.positions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_employees_updated_at BEFORE UPDATE ON public.employees FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_employee_contacts_updated_at BEFORE UPDATE ON public.employee_contacts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_employment_contracts_updated_at BEFORE UPDATE ON public.employment_contracts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_employee_bank_accounts_updated_at BEFORE UPDATE ON public.employee_bank_accounts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_salary_structures_updated_at BEFORE UPDATE ON public.salary_structures FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_salary_components_updated_at BEFORE UPDATE ON public.salary_components FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_salary_assignments_updated_at BEFORE UPDATE ON public.employee_salary_assignments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
