-- >>> 20261201000001_core_tenancy_identity_rbac.sql
-- ============================================================================
-- MacRoll Migration 001: Core Tenancy, Identity, RBAC & Security Foundations
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

-- Reusable timestamp trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. TENANCY
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.companies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_idempotency_key TEXT UNIQUE,
  legal_name TEXT NOT NULL CHECK (char_length(trim(legal_name)) >= 2),
  trading_name TEXT,
  business_email CITEXT NOT NULL,
  phone_number TEXT NOT NULL,
  industry TEXT,
  company_size TEXT CHECK (company_size IN ('1-10', '11-50', '51-200', '201-500', '501+')),
  country_code TEXT NOT NULL DEFAULT 'TZ',
  region TEXT,
  district TEXT,
  physical_address TEXT,
  tin_number TEXT,
  logo_path TEXT,
  default_currency TEXT NOT NULL DEFAULT 'TZS',
  default_language TEXT NOT NULL DEFAULT 'en' CHECK (default_language IN ('en', 'sw')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('pending', 'active', 'suspended', 'archived')),
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.company_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL UNIQUE REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_number_prefix TEXT NOT NULL DEFAULT 'EMP',
  employee_number_next_seq INTEGER NOT NULL DEFAULT 1 CHECK (employee_number_next_seq >= 1),
  payroll_approval_levels INTEGER NOT NULL DEFAULT 1 CHECK (payroll_approval_levels BETWEEN 1 AND 3),
  auto_deduct_unpaid_leave BOOLEAN NOT NULL DEFAULT FALSE,
  auto_deduct_lateness BOOLEAN NOT NULL DEFAULT FALSE,
  working_days_per_month NUMERIC(5,2) NOT NULL DEFAULT 22.00,
  working_hours_per_day NUMERIC(5,2) NOT NULL DEFAULT 8.00,
  sms_notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  email_notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  whatsapp_notifications_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  notification_preferences JSONB NOT NULL DEFAULT '{
    "payroll_completed": true,
    "payslip_available": true,
    "salary_paid": true,
    "leave_updates": true,
    "loan_updates": true,
    "contract_expiry": true,
    "announcements": true
  }'::JSONB,
  branding JSONB NOT NULL DEFAULT '{"primary_color": "#17243B", "accent_color": "#16A36A"}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.branches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  region TEXT,
  district TEXT,
  address TEXT,
  phone TEXT,
  is_headquarters BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, code)
);

-- ============================================================================
-- 2. IDENTITY & RBAC
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email CITEXT,
  phone_number TEXT,
  phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
  avatar_path TEXT,
  preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'sw')),
  is_platform_super_admin BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('pending', 'active', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.company_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  is_owner BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('invited', 'active', 'suspended', 'revoked')),
  invited_by UUID REFERENCES auth.users(id),
  joined_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE NULLS NOT DISTINCT (company_id, code)
);

CREATE TABLE IF NOT EXISTS public.permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  module TEXT NOT NULL,
  action TEXT NOT NULL,
  description TEXT NOT NULL,
  is_sensitive BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS public.role_permissions (
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS public.membership_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  membership_id UUID NOT NULL REFERENCES public.company_memberships(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  assigned_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (membership_id, role_id)
);

CREATE TABLE IF NOT EXISTS public.company_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  email CITEXT,
  phone_number TEXT,
  role_id UUID NOT NULL REFERENCES public.roles(id),
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'expired', 'revoked')),
  invited_by UUID NOT NULL REFERENCES auth.users(id),
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (email IS NOT NULL OR phone_number IS NOT NULL)
);

-- Server-side OTP verification store (NEVER stores plaintext OTP)
CREATE TABLE IF NOT EXISTS public.otp_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('sms', 'email')),
  destination_hash TEXT NOT NULL,
  destination_masked TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('registration', 'login', 'phone_verification', 'password_reset', 'mfa')),
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  resend_count INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  ip_address INET,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 3. SECURITY, AUDIT & SUPPORT ACCESS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID REFERENCES public.companies(id) ON DELETE SET NULL,
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  before_state JSONB,
  after_state JSONB,
  ip_address INET,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.approval_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  step_number INTEGER NOT NULL DEFAULT 1,
  decision TEXT NOT NULL CHECK (decision IN ('submitted', 'approved', 'rejected', 'reversed')),
  actor_user_id UUID NOT NULL REFERENCES auth.users(id),
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.support_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  super_admin_user_id UUID NOT NULL REFERENCES auth.users(id),
  authorized_by_user_id UUID REFERENCES auth.users(id),
  reason TEXT NOT NULL CHECK (char_length(trim(reason)) >= 10),
  scope TEXT NOT NULL DEFAULT 'read_non_salary' CHECK (scope IN ('read_non_salary', 'support_diagnostics', 'full_with_salary')),
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'active', 'expired', 'revoked', 'denied')),
  starts_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  revoked_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_branches_company ON public.branches(company_id);
CREATE INDEX IF NOT EXISTS idx_memberships_user ON public.company_memberships(user_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_memberships_company ON public.company_memberships(company_id);
CREATE INDEX IF NOT EXISTS idx_membership_roles_membership ON public.membership_roles(membership_id);
CREATE INDEX IF NOT EXISTS idx_otp_lookup ON public.otp_verifications(destination_hash, purpose, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_company_created ON public.audit_logs(company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_sessions_active ON public.support_sessions(company_id, super_admin_user_id) WHERE status = 'active';

-- Triggers
CREATE TRIGGER trg_companies_updated_at BEFORE UPDATE ON public.companies FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_company_settings_updated_at BEFORE UPDATE ON public.company_settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_branches_updated_at BEFORE UPDATE ON public.branches FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_memberships_updated_at BEFORE UPDATE ON public.company_memberships FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_roles_updated_at BEFORE UPDATE ON public.roles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 4. SEED SYSTEM PERMISSIONS & DEFAULT ROLE TEMPLATES
-- ============================================================================

INSERT INTO public.permissions (code, module, action, description, is_sensitive) VALUES
  ('company.view', 'company', 'view', 'View company profile and dashboard', FALSE),
  ('company.manage', 'company', 'manage', 'Manage company profile, branding, and settings', TRUE),
  ('users.view', 'users', 'view', 'View company users and memberships', FALSE),
  ('users.manage', 'users', 'manage', 'Invite, assign roles, and suspend company users', TRUE),
  ('organization.view', 'organization', 'view', 'View branches, departments, and positions', FALSE),
  ('organization.manage', 'organization', 'manage', 'Create, edit, and delete organizational units', FALSE),
  ('employees.view', 'employees', 'view', 'View employee directory and profiles', FALSE),
  ('employees.create', 'employees', 'create', 'Add and import employees', FALSE),
  ('employees.edit', 'employees', 'edit', 'Edit employee profiles, contracts, and transfers', FALSE),
  ('employees.delete', 'employees', 'delete', 'Terminate or archive employee records', TRUE),
  ('employees.bank.view', 'employees', 'view_bank', 'View sensitive employee bank account details', TRUE),
  ('employees.bank.manage', 'employees', 'manage_bank', 'Create or update employee bank accounts', TRUE),
  ('salary.view', 'salary', 'view', 'View salary structures and employee compensation', TRUE),
  ('salary.manage', 'salary', 'manage', 'Create and modify salary structures and assignments', TRUE),
  ('payroll.view', 'payroll', 'view', 'View payroll runs and summaries', TRUE),
  ('payroll.process', 'payroll', 'process', 'Create and calculate payroll runs', TRUE),
  ('payroll.approve', 'payroll', 'approve', 'Approve, lock, mark paid, or reverse payroll runs', TRUE),
  ('statutory.manage', 'statutory', 'manage', 'Configure statutory rules, tax brackets, and rates', TRUE),
  ('attendance.view', 'attendance', 'view', 'View team attendance and shifts', FALSE),
  ('attendance.manage', 'attendance', 'manage', 'Manage shifts, corrections, and attendance approvals', FALSE),
  ('leave.view', 'leave', 'view', 'View leave requests and balances', FALSE),
  ('leave.approve', 'leave', 'approve', 'Approve or reject leave requests', FALSE),
  ('leave.manage', 'leave', 'manage', 'Configure leave policies and adjust balances', FALSE),
  ('loans.view', 'loans', 'view', 'View employee loans and salary advances', TRUE),
  ('loans.approve', 'loans', 'approve', 'Approve or settle loans and advances', TRUE),
  ('performance.view', 'performance', 'view', 'View performance reviews and goals', FALSE),
  ('performance.manage', 'performance', 'manage', 'Create review cycles and submit manager assessments', FALSE),
  ('reports.view', 'reports', 'view', 'View HR and operational reports', FALSE),
  ('reports.financial', 'reports', 'financial', 'View payroll, statutory, and financial reports', TRUE),
  ('reports.export', 'reports', 'export', 'Export reports to PDF, Excel, and CSV', TRUE),
  ('notifications.manage', 'notifications', 'manage', 'Configure notification templates and preferences', FALSE),
  ('subscription.view', 'subscription', 'view', 'View company subscription and invoices', FALSE),
  ('subscription.manage', 'subscription', 'manage', 'Upgrade plans and manage billing', TRUE),
  ('audit.view', 'audit', 'view', 'View company audit logs', TRUE),
  ('self_service.access', 'self_service', 'access', 'Access employee self-service portal', FALSE)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.roles (company_id, code, name, description, is_system) VALUES
  (NULL, 'platform_super_admin', 'Platform Super Admin', 'MacRoll platform operator with governance controls', TRUE),
  (NULL, 'company_owner', 'Company Owner', 'Full control over company workspace, billing, HR, and payroll', TRUE),
  (NULL, 'hr_manager', 'HR Manager', 'Manages employees, organization, attendance, leave, and performance without sensitive payroll approval', TRUE),
  (NULL, 'payroll_manager', 'Payroll Manager', 'Manages salary structures, statutory rules, payroll processing, and payslips', TRUE),
  (NULL, 'accountant', 'Accountant', 'Reviews and approves payroll runs, payment batches, loans, and financial reports', TRUE),
  (NULL, 'department_manager', 'Department Manager', 'Oversees department attendance, leave approvals, and performance reviews', TRUE),
  (NULL, 'supervisor', 'Supervisor', 'Approves direct-report attendance, overtime, and leave requests', TRUE),
  (NULL, 'employee', 'Employee', 'Employee self-service access to personal profile, payslips, attendance, and leave', TRUE)
ON CONFLICT (company_id, code) DO NOTHING;

-- Assign default permissions to system role templates
-- Company Owner: all tenant permissions
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r CROSS JOIN public.permissions p
WHERE r.company_id IS NULL AND r.code = 'company_owner'
ON CONFLICT DO NOTHING;

-- HR Manager: HR operations (explicitly separated from payroll.process, payroll.approve, salary.manage)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN (
  'company.view', 'users.view', 'organization.view', 'organization.manage',
  'employees.view', 'employees.create', 'employees.edit', 'employees.delete',
  'attendance.view', 'attendance.manage', 'leave.view', 'leave.approve', 'leave.manage',
  'performance.view', 'performance.manage', 'reports.view', 'reports.export',
  'notifications.manage', 'self_service.access'
)
WHERE r.company_id IS NULL AND r.code = 'hr_manager'
ON CONFLICT DO NOTHING;

-- Payroll Manager: Compensation & Payroll processing
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN (
  'company.view', 'organization.view', 'employees.view', 'employees.bank.view', 'employees.bank.manage',
  'salary.view', 'salary.manage', 'payroll.view', 'payroll.process', 'statutory.manage',
  'attendance.view', 'leave.view', 'loans.view', 'loans.approve',
  'reports.view', 'reports.financial', 'reports.export', 'self_service.access'
)
WHERE r.company_id IS NULL AND r.code = 'payroll_manager'
ON CONFLICT DO NOTHING;

-- Accountant: Financial review & Payroll approval
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN (
  'company.view', 'organization.view', 'employees.view', 'employees.bank.view',
  'salary.view', 'payroll.view', 'payroll.approve', 'loans.view', 'loans.approve',
  'reports.view', 'reports.financial', 'reports.export', 'subscription.view', 'audit.view',
  'self_service.access'
)
WHERE r.company_id IS NULL AND r.code = 'accountant'
ON CONFLICT DO NOTHING;

-- Department Manager
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN (
  'company.view', 'organization.view', 'employees.view',
  'attendance.view', 'attendance.manage', 'leave.view', 'leave.approve',
  'performance.view', 'performance.manage', 'reports.view', 'self_service.access'
)
WHERE r.company_id IS NULL AND r.code = 'department_manager'
ON CONFLICT DO NOTHING;

-- Supervisor
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN (
  'company.view', 'organization.view', 'employees.view',
  'attendance.view', 'attendance.manage', 'leave.view', 'leave.approve',
  'performance.view', 'self_service.access'
)
WHERE r.company_id IS NULL AND r.code = 'supervisor'
ON CONFLICT DO NOTHING;

-- Employee
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN (
  'self_service.access'
)
WHERE r.company_id IS NULL AND r.code = 'employee'
ON CONFLICT DO NOTHING;

-- ============================================================================
-- 5. SECURITY HELPER FUNCTIONS (SECURITY DEFINER, SAFE SEARCH_PATH)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.auth_is_platform_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND is_platform_super_admin = TRUE
      AND account_status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.auth_is_company_member(target_company_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.company_memberships cm
    JOIN public.companies c ON c.id = cm.company_id
    WHERE cm.company_id = target_company_id
      AND cm.user_id = auth.uid()
      AND cm.status = 'active'
      AND c.status IN ('active', 'pending')
  );
$$;

CREATE OR REPLACE FUNCTION public.auth_has_permission(target_company_id UUID, required_permission TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.company_memberships cm
    WHERE cm.company_id = target_company_id
      AND cm.user_id = auth.uid()
      AND cm.status = 'active'
      AND (
        cm.is_owner = TRUE
        OR EXISTS (
          SELECT 1
          FROM public.membership_roles mr
          JOIN public.role_permissions rp ON rp.role_id = mr.role_id
          JOIN public.permissions p ON p.id = rp.permission_id
          WHERE mr.membership_id = cm.id
            AND p.code = required_permission
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.auth_has_active_support_session(target_company_id UUID, require_salary_scope BOOLEAN DEFAULT FALSE)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.support_sessions ss
    WHERE ss.company_id = target_company_id
      AND ss.super_admin_user_id = auth.uid()
      AND ss.status = 'active'
      AND ss.revoked_at IS NULL
      AND ss.expires_at > NOW()
      AND (NOT require_salary_scope OR ss.scope = 'full_with_salary')
  );
$$;
-- >>> 20261201000002_organization_employees_salary.sql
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
-- >>> 20261201000003_payroll_statutory_deductions.sql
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
-- >>> 20261201000004_attendance_leave_loans_performance.sql
-- ============================================================================
-- MacRoll Migration 004: Attendance, Leave, Loans & Performance Management
-- ============================================================================

-- ============================================================================
-- 1. ATTENDANCE & SHIFTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.shifts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  break_minutes INTEGER NOT NULL DEFAULT 60 CHECK (break_minutes >= 0),
  grace_late_minutes INTEGER NOT NULL DEFAULT 15 CHECK (grace_late_minutes >= 0),
  working_days SMALLINT[] NOT NULL DEFAULT ARRAY[1,2,3,4,5], -- 1=Mon..7=Sun
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, code)
);

CREATE TABLE IF NOT EXISTS public.work_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  shift_id UUID NOT NULL REFERENCES public.shifts(id) ON DELETE RESTRICT,
  effective_from DATE NOT NULL,
  effective_to DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE TABLE IF NOT EXISTS public.attendance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  shift_id UUID REFERENCES public.shifts(id) ON DELETE SET NULL,
  work_date DATE NOT NULL,
  clock_in_at TIMESTAMPTZ,
  clock_out_at TIMESTAMPTZ,
  worked_minutes INTEGER NOT NULL DEFAULT 0 CHECK (worked_minutes >= 0),
  late_minutes INTEGER NOT NULL DEFAULT 0 CHECK (late_minutes >= 0),
  early_departure_minutes INTEGER NOT NULL DEFAULT 0 CHECK (early_departure_minutes >= 0),
  status TEXT NOT NULL DEFAULT 'present' CHECK (status IN ('present', 'absent', 'late', 'half_day', 'on_leave', 'holiday')),
  source TEXT NOT NULL DEFAULT 'self_clock' CHECK (source IN ('self_clock', 'manual', 'import', 'correction')),
  approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'rejected')),
  approved_by UUID REFERENCES auth.users(id),
  approved_at TIMESTAMPTZ,
  notes TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, employee_id, work_date)
);

CREATE TABLE IF NOT EXISTS public.overtime_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  work_date DATE NOT NULL,
  hours NUMERIC(6, 2) NOT NULL CHECK (hours > 0),
  multiplier NUMERIC(5, 2) NOT NULL DEFAULT 1.50 CHECK (multiplier >= 1),
  hourly_rate_override NUMERIC(18, 2),
  calculated_amount NUMERIC(18, 2),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'paid')),
  approved_by UUID REFERENCES auth.users(id),
  approved_at TIMESTAMPTZ,
  payroll_run_id UUID REFERENCES public.payroll_runs(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2. LEAVE MANAGEMENT
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.leave_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  name_sw TEXT,
  is_paid BOOLEAN NOT NULL DEFAULT TRUE,
  annual_entitlement_days NUMERIC(6, 2) NOT NULL DEFAULT 0 CHECK (annual_entitlement_days >= 0),
  accrual_frequency TEXT NOT NULL DEFAULT 'annual' CHECK (accrual_frequency IN ('annual', 'monthly', 'none')),
  carry_over_max_days NUMERIC(6, 2) NOT NULL DEFAULT 0 CHECK (carry_over_max_days >= 0),
  requires_document BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, code)
);

CREATE TABLE IF NOT EXISTS public.leave_balances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  leave_type_id UUID NOT NULL REFERENCES public.leave_types(id) ON DELETE CASCADE,
  leave_year INTEGER NOT NULL,
  entitled_days NUMERIC(6, 2) NOT NULL DEFAULT 0,
  carried_over_days NUMERIC(6, 2) NOT NULL DEFAULT 0,
  accrued_days NUMERIC(6, 2) NOT NULL DEFAULT 0,
  used_days NUMERIC(6, 2) NOT NULL DEFAULT 0,
  pending_days NUMERIC(6, 2) NOT NULL DEFAULT 0,
  adjusted_days NUMERIC(6, 2) NOT NULL DEFAULT 0,
  available_days NUMERIC(6, 2) GENERATED ALWAYS AS (
    entitled_days + carried_over_days + accrued_days + adjusted_days - used_days - pending_days
  ) STORED,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, employee_id, leave_type_id, leave_year)
);

CREATE TABLE IF NOT EXISTS public.leave_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  leave_type_id UUID NOT NULL REFERENCES public.leave_types(id) ON DELETE RESTRICT,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  total_days NUMERIC(6, 2) NOT NULL CHECK (total_days > 0),
  reason TEXT,
  document_path TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  reviewed_by UUID REFERENCES auth.users(id),
  reviewed_at TIMESTAMPTZ,
  review_comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_date >= start_date)
);

-- ============================================================================
-- 3. LOANS & SALARY ADVANCES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.employee_loans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  loan_reference TEXT NOT NULL,
  loan_type TEXT NOT NULL DEFAULT 'personal' CHECK (loan_type IN ('personal', 'emergency', 'education', 'housing', 'other')),
  principal_amount NUMERIC(18, 2) NOT NULL CHECK (principal_amount > 0),
  interest_rate NUMERIC(7, 4) NOT NULL DEFAULT 0 CHECK (interest_rate >= 0),
  total_repayable NUMERIC(18, 2) NOT NULL CHECK (total_repayable >= principal_amount),
  monthly_installment NUMERIC(18, 2) NOT NULL CHECK (monthly_installment > 0),
  installment_count INTEGER NOT NULL CHECK (installment_count >= 1),
  outstanding_balance NUMERIC(18, 2) NOT NULL CHECK (outstanding_balance >= 0),
  start_repayment_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'active', 'settled', 'rejected', 'cancelled')),
  approved_by UUID REFERENCES auth.users(id),
  approved_at TIMESTAMPTZ,
  notes TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, loan_reference)
);

CREATE TABLE IF NOT EXISTS public.loan_repayments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  loan_id UUID NOT NULL REFERENCES public.employee_loans(id) ON DELETE CASCADE,
  payroll_run_id UUID REFERENCES public.payroll_runs(id) ON DELETE SET NULL,
  installment_number INTEGER NOT NULL CHECK (installment_number >= 1),
  due_date DATE NOT NULL,
  scheduled_amount NUMERIC(18, 2) NOT NULL CHECK (scheduled_amount > 0),
  paid_amount NUMERIC(18, 2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'deducted', 'paid_manually', 'waived')),
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Prevents duplicate deductions for the same loan in a single payroll run
  UNIQUE (loan_id, payroll_run_id)
);

CREATE TABLE IF NOT EXISTS public.salary_advances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  advance_reference TEXT NOT NULL,
  amount NUMERIC(18, 2) NOT NULL CHECK (amount > 0),
  reason TEXT,
  requested_date DATE NOT NULL DEFAULT CURRENT_DATE,
  deduct_in_period_id UUID REFERENCES public.payroll_periods(id) ON DELETE SET NULL,
  deducted_in_run_id UUID REFERENCES public.payroll_runs(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'disbursed', 'deducted', 'rejected')),
  approved_by UUID REFERENCES auth.users(id),
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, advance_reference)
);

-- ============================================================================
-- 4. PERFORMANCE MANAGEMENT
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.review_cycles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  cycle_type TEXT NOT NULL DEFAULT 'annual' CHECK (cycle_type IN ('quarterly', 'semi_annual', 'annual', 'probation', 'custom')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'closed')),
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_date >= start_date)
);

CREATE TABLE IF NOT EXISTS public.performance_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  review_cycle_id UUID REFERENCES public.review_cycles(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  kpi_metric TEXT,
  weight_percentage NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (weight_percentage >= 0 AND weight_percentage <= 100),
  progress_percentage NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (progress_percentage >= 0 AND progress_percentage <= 100),
  due_date DATE,
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('not_started', 'in_progress', 'completed', 'cancelled')),
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.performance_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  review_cycle_id UUID NOT NULL REFERENCES public.review_cycles(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  reviewer_user_id UUID REFERENCES auth.users(id),
  self_rating NUMERIC(3, 2) CHECK (self_rating IS NULL OR (self_rating >= 1 AND self_rating <= 5)),
  self_assessment TEXT,
  manager_rating NUMERIC(3, 2) CHECK (manager_rating IS NULL OR (manager_rating >= 1 AND manager_rating <= 5)),
  manager_feedback TEXT,
  development_plan TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'self_submitted', 'manager_reviewed', 'completed')),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (review_cycle_id, employee_id)
);

-- Indexes & updated_at triggers
CREATE INDEX IF NOT EXISTS idx_attendance_company_date ON public.attendance_records(company_id, work_date DESC);
CREATE INDEX IF NOT EXISTS idx_overtime_company_status ON public.overtime_records(company_id, status);
CREATE INDEX IF NOT EXISTS idx_leave_requests_company_status ON public.leave_requests(company_id, status);
CREATE INDEX IF NOT EXISTS idx_loans_company_employee ON public.employee_loans(company_id, employee_id, status);
CREATE INDEX IF NOT EXISTS idx_reviews_company_cycle ON public.performance_reviews(company_id, review_cycle_id);

CREATE TRIGGER trg_shifts_updated_at BEFORE UPDATE ON public.shifts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_attendance_updated_at BEFORE UPDATE ON public.attendance_records FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_overtime_updated_at BEFORE UPDATE ON public.overtime_records FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_leave_types_updated_at BEFORE UPDATE ON public.leave_types FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_leave_balances_updated_at BEFORE UPDATE ON public.leave_balances FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_leave_requests_updated_at BEFORE UPDATE ON public.leave_requests FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_employee_loans_updated_at BEFORE UPDATE ON public.employee_loans FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_salary_advances_updated_at BEFORE UPDATE ON public.salary_advances FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_review_cycles_updated_at BEFORE UPDATE ON public.review_cycles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_performance_goals_updated_at BEFORE UPDATE ON public.performance_goals FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_performance_reviews_updated_at BEFORE UPDATE ON public.performance_reviews FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
-- >>> 20261201000005_communication_sms_saas_billing.sql
-- ============================================================================
-- MacRoll Migration 005: Notifications, MacTech SMS, Subscriptions & Storage
-- ============================================================================

-- ============================================================================
-- 1. COMMUNICATION, NOTIFICATIONS & MACHTECH SMS LOGGING
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.notification_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE, -- NULL = global platform template
  event_key TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('in_app', 'sms', 'email', 'whatsapp')),
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'sw')),
  subject TEXT,
  body_template TEXT NOT NULL,
  is_security_critical BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE NULLS NOT DISTINCT (company_id, event_key, channel, language)
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_key TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'in_app' CHECK (channel IN ('in_app', 'sms', 'email', 'whatsapp')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  action_url TEXT,
  delivery_status TEXT NOT NULL DEFAULT 'pending' CHECK (delivery_status IN ('pending', 'sent', 'delivered', 'failed')),
  read_at TIMESTAMPTZ,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Central MacTech SMS Log (NEVER stores plaintext OTP codes)
CREATE TABLE IF NOT EXISTS public.sms_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID REFERENCES public.companies(id) ON DELETE SET NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL CHECK (category IN (
    'otp', 'verification', 'registration', 'onboarding',
    'payroll', 'payslip', 'leave', 'loan', 'hr', 'subscription', 'admin'
  )),
  recipient_hash TEXT NOT NULL,
  recipient_masked TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  template_key TEXT,
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'sw')),
  -- Redacted body preview: OTP messages must store '[REDACTED SECURITY OTP]'
  message_preview TEXT NOT NULL,
  is_security_critical BOOLEAN NOT NULL DEFAULT FALSE,
  provider_name TEXT NOT NULL DEFAULT 'mactech_sms',
  provider_message_ref TEXT,
  provider_response_code TEXT,
  processing_status TEXT NOT NULL DEFAULT 'pending' CHECK (processing_status IN ('pending', 'processing', 'submitted', 'delivered', 'failed')),
  delivery_status TEXT CHECK (delivery_status IN ('unknown', 'submitted', 'delivered', 'undelivered', 'expired', 'failed')),
  failure_reason TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  max_retries INTEGER NOT NULL DEFAULT 3,
  next_retry_at TIMESTAMPTZ,
  estimated_cost_tzs NUMERIC(12, 2),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  submitted_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sms_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  usage_month DATE NOT NULL, -- first day of month
  total_requested INTEGER NOT NULL DEFAULT 0,
  total_submitted INTEGER NOT NULL DEFAULT 0,
  total_delivered INTEGER NOT NULL DEFAULT 0,
  total_failed INTEGER NOT NULL DEFAULT 0,
  otp_count INTEGER NOT NULL DEFAULT 0,
  payroll_count INTEGER NOT NULL DEFAULT 0,
  estimated_cost_tzs NUMERIC(18, 2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE NULLS NOT DISTINCT (company_id, usage_month)
);

CREATE TABLE IF NOT EXISTS public.announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  publish_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  send_sms_broadcast BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2. SAAS SUBSCRIPTION & BILLING
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE CHECK (code IN ('starter', 'business', 'enterprise')),
  name TEXT NOT NULL,
  description TEXT,
  currency TEXT NOT NULL DEFAULT 'TZS',
  monthly_price NUMERIC(18, 2) NOT NULL CHECK (monthly_price >= 0),
  annual_price NUMERIC(18, 2) NOT NULL CHECK (annual_price >= 0),
  trial_days INTEGER NOT NULL DEFAULT 14 CHECK (trial_days >= 0),
  max_employees INTEGER, -- NULL = unlimited
  max_branches INTEGER,  -- NULL = unlimited
  included_sms_per_month INTEGER NOT NULL DEFAULT 0,
  enabled_modules JSONB NOT NULL DEFAULT '[]'::JSONB,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL UNIQUE REFERENCES public.companies(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES public.subscription_plans(id) ON DELETE RESTRICT,
  billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly', 'annual')),
  status TEXT NOT NULL DEFAULT 'trialing' CHECK (status IN ('trialing', 'active', 'past_due', 'suspended', 'cancelled', 'expired')),
  trial_ends_at TIMESTAMPTZ,
  current_period_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  current_period_end TIMESTAMPTZ NOT NULL,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  custom_employee_limit INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  subscription_id UUID NOT NULL REFERENCES public.subscriptions(id) ON DELETE RESTRICT,
  invoice_number TEXT NOT NULL UNIQUE,
  currency TEXT NOT NULL DEFAULT 'TZS',
  subtotal NUMERIC(18, 2) NOT NULL CHECK (subtotal >= 0),
  tax_amount NUMERIC(18, 2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  total_amount NUMERIC(18, 2) NOT NULL CHECK (total_amount >= 0),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'issued', 'paid', 'overdue', 'void')),
  issued_at TIMESTAMPTZ,
  due_at TIMESTAMPTZ NOT NULL,
  paid_at TIMESTAMPTZ,
  line_items JSONB NOT NULL DEFAULT '[]'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  invoice_id UUID REFERENCES public.invoices(id) ON DELETE SET NULL,
  provider TEXT NOT NULL DEFAULT 'manual',
  provider_reference TEXT UNIQUE,
  currency TEXT NOT NULL DEFAULT 'TZS',
  amount NUMERIC(18, 2) NOT NULL CHECK (amount > 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'succeeded', 'failed', 'refunded')),
  paid_at TIMESTAMPTZ,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed configurable default subscription plans (platform super admin can edit prices & limits anytime)
INSERT INTO public.subscription_plans (code, name, description, currency, monthly_price, annual_price, trial_days, max_employees, max_branches, included_sms_per_month, enabled_modules) VALUES
  ('starter', 'Starter', 'Essential HR & Payroll for growing Tanzanian SMEs', 'TZS', 95000, 950000, 14, 25, 2, 100,
   '["employees","organization","salary","payroll","payslips","leave","self_service","reports_basic"]'::JSONB),
  ('business', 'Business', 'Complete HRMS, Payroll, Attendance, Loans & Performance for established organizations', 'TZS', 245000, 2450000, 14, 150, 10, 500,
   '["employees","organization","salary","payroll","payslips","attendance","leave","loans","performance","self_service","reports_full","sms_notifications"]'::JSONB),
  ('enterprise', 'Enterprise', 'Unlimited multi-branch scale, custom roles, priority SLA & dedicated integrations', 'TZS', 590000, 5900000, 30, NULL, NULL, 2500,
   '["employees","organization","salary","payroll","payslips","attendance","leave","loans","performance","self_service","reports_full","sms_notifications","custom_roles","whatsapp","api_access"]'::JSONB)
ON CONFLICT (code) DO NOTHING;

-- Seed EN & SW notification templates
INSERT INTO public.notification_templates (company_id, event_key, channel, language, subject, body_template, is_security_critical) VALUES
  (NULL, 'auth.otp', 'sms', 'en', NULL, 'MacRoll: Your verification code is {{otp}}. It expires in {{minutes}} minutes. Never share this code.', TRUE),
  (NULL, 'auth.otp', 'sms', 'sw', NULL, 'MacRoll: Namba yako ya uthibitisho ni {{otp}}. Itaisha baada ya dakika {{minutes}}. Usishiriki namba hii.', TRUE),
  (NULL, 'company.welcome', 'sms', 'en', NULL, 'Welcome to MacRoll, {{company_name}}! Your HRMS & Payroll workspace is ready.', FALSE),
  (NULL, 'company.welcome', 'sms', 'sw', NULL, 'Karibu MacRoll, {{company_name}}! Mfumo wako wa HR na Mishahara uko tayari.', FALSE),
  (NULL, 'payroll.payslip_available', 'sms', 'en', NULL, 'MacRoll: Your payslip for {{period}} ({{company_name}}) is now ready in your Employee Portal.', FALSE),
  (NULL, 'payroll.payslip_available', 'sms', 'sw', NULL, 'MacRoll: Hati yako ya mshahara ya {{period}} ({{company_name}}) sasa inapatikana kwenye Tovuti ya Wafanyakazi.', FALSE),
  (NULL, 'leave.approved', 'sms', 'en', NULL, 'MacRoll: Your {{leave_type}} request ({{start_date}} to {{end_date}}) has been approved.', FALSE),
  (NULL, 'leave.approved', 'sms', 'sw', NULL, 'MacRoll: Ombi lako la likizo ya {{leave_type}} ({{start_date}} hadi {{end_date}}) limeidhinishwa.', FALSE),
  (NULL, 'leave.rejected', 'sms', 'en', NULL, 'MacRoll: Your {{leave_type}} request ({{start_date}} to {{end_date}}) was not approved. Check the portal for details.', FALSE),
  (NULL, 'leave.rejected', 'sms', 'sw', NULL, 'MacRoll: Ombi lako la likizo ya {{leave_type}} ({{start_date}} hadi {{end_date}}) halikuidhinishwa. Angalia maelezo kwenye tovuti.', FALSE),
  (NULL, 'loan.approved', 'sms', 'en', NULL, 'MacRoll: Your loan/advance ({{reference}}) for TZS {{amount}} has been approved.', FALSE),
  (NULL, 'loan.approved', 'sms', 'sw', NULL, 'MacRoll: Mkopo/posho yako ({{reference}}) ya TZS {{amount}} imeidhinishwa.', FALSE),
  (NULL, 'subscription.reminder', 'sms', 'en', NULL, 'MacRoll: Subscription for {{company_name}} renews on {{due_date}}. Please ensure timely payment.', FALSE),
  (NULL, 'subscription.reminder', 'sms', 'sw', NULL, 'MacRoll: Usajili wa {{company_name}} unakamilika {{due_date}}. Tafadhali hakikisha malipo kwa wakati.', FALSE)
ON CONFLICT DO NOTHING;

-- Indexes & triggers
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id, created_at DESC) WHERE read_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_sms_logs_company_created ON public.sms_logs(company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sms_logs_status_retry ON public.sms_logs(processing_status, next_retry_at) WHERE processing_status IN ('pending', 'failed');
CREATE INDEX IF NOT EXISTS idx_invoices_company ON public.invoices(company_id, created_at DESC);

CREATE TRIGGER trg_notification_templates_updated_at BEFORE UPDATE ON public.notification_templates FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_sms_logs_updated_at BEFORE UPDATE ON public.sms_logs FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_announcements_updated_at BEFORE UPDATE ON public.announcements FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_subscription_plans_updated_at BEFORE UPDATE ON public.subscription_plans FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_subscriptions_updated_at BEFORE UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_invoices_updated_at BEFORE UPDATE ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_transactions_updated_at BEFORE UPDATE ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
-- >>> 20261201000006_rls_policies_and_rpcs.sql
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
-- >>> 20261201000007_audit_triggers_and_storage.sql
-- ============================================================================
-- MacRoll Migration 007: Audit Triggers, Storage Buckets & Profile Provisioning
-- ============================================================================

-- Auto-create profile when a new Supabase Auth user signs up
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email, phone_number)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', split_part(COALESCE(NEW.email, 'User'), '@', 1)),
    NEW.email,
    COALESCE(NEW.phone, NEW.raw_user_meta_data ->> 'phone_number')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- Generic sensitive-table audit trigger (never logs secrets or bank account numbers in plaintext)
CREATE OR REPLACE FUNCTION public.record_sensitive_audit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_id UUID;
  v_entity_id UUID;
BEGIN
  v_company_id := COALESCE(
    CASE WHEN TG_OP = 'DELETE' THEN (to_jsonb(OLD) ->> 'company_id')::UUID ELSE (to_jsonb(NEW) ->> 'company_id')::UUID END,
    NULL
  );
  v_entity_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;

  INSERT INTO public.audit_logs (
    company_id, actor_user_id, action, entity_type, entity_id,
    before_state, after_state
  ) VALUES (
    v_company_id,
    auth.uid(),
    TG_TABLE_NAME || '.' || lower(TG_OP),
    TG_TABLE_NAME,
    v_entity_id,
    CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) - 'account_number' ELSE NULL END,
    CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) - 'account_number' ELSE NULL END
  );

  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER trg_audit_salary_assignments
  AFTER INSERT OR UPDATE OR DELETE ON public.employee_salary_assignments
  FOR EACH ROW EXECUTE FUNCTION public.record_sensitive_audit();

CREATE TRIGGER trg_audit_employees
  AFTER INSERT OR UPDATE OR DELETE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.record_sensitive_audit();

CREATE TRIGGER trg_audit_membership_roles
  AFTER INSERT OR UPDATE OR DELETE ON public.membership_roles
  FOR EACH ROW EXECUTE FUNCTION public.record_sensitive_audit();

CREATE TRIGGER trg_audit_subscriptions
  AFTER INSERT OR UPDATE ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.record_sensitive_audit();

CREATE TRIGGER trg_audit_support_sessions
  AFTER INSERT OR UPDATE ON public.support_sessions
  FOR EACH ROW EXECUTE FUNCTION public.record_sensitive_audit();

-- Storage buckets (company-logos public read, employee-documents & payslips strictly private)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('company-logos', 'company-logos', TRUE, 2097152, ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']),
  ('employee-documents', 'employee-documents', FALSE, 10485760, ARRAY['application/pdf', 'image/png', 'image/jpeg', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  ('payslips', 'payslips', FALSE, 5242880, ARRAY['application/pdf'])
ON CONFLICT (id) DO NOTHING;

-- Tenant-scoped Storage Policies (object path convention: <company_id>/<entity_id>/<filename>)
-- Uses regex guard before UUID cast so non-UUID folders in other buckets never trigger a cast error.
DROP POLICY IF EXISTS storage_employee_docs_select ON storage.objects;
CREATE POLICY storage_employee_docs_select ON storage.objects FOR SELECT USING (
  bucket_id = 'employee-documents'
  AND (
    CASE
      WHEN (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
      THEN public.auth_is_company_member(((storage.foldername(name))[1])::UUID)
      ELSE FALSE
    END
  )
);

DROP POLICY IF EXISTS storage_employee_docs_insert ON storage.objects;
CREATE POLICY storage_employee_docs_insert ON storage.objects FOR INSERT WITH CHECK (
  bucket_id = 'employee-documents'
  AND (
    CASE
      WHEN (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
      THEN public.auth_has_permission(((storage.foldername(name))[1])::UUID, 'employees.edit')
      ELSE FALSE
    END
  )
);

DROP POLICY IF EXISTS storage_payslips_select ON storage.objects;
CREATE POLICY storage_payslips_select ON storage.objects FOR SELECT USING (
  bucket_id = 'payslips'
  AND (
    CASE
      WHEN (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
      THEN (
        public.auth_has_permission(((storage.foldername(name))[1])::UUID, 'payroll.view')
        OR (storage.foldername(name))[2] = public.auth_employee_id_for_company(((storage.foldername(name))[1])::UUID)::TEXT
      )
      ELSE FALSE
    END
  )
);
-- >>> 20261202000008_unlimited_duration_packages.sql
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
-- >>> 20261202000009_security_hardening.sql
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
-- >>> 20261202000010_super_admin_governance.sql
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
-- >>> 20261202000011_table_grants_for_rls.sql
-- ============================================================================
-- MacRoll Migration 011: Table & Sequence Grants for RLS-Protected Public Tables
-- Note: Every table in public has ENABLE ROW LEVEL SECURITY and explicit
-- multi-tenant / RBAC policies. Table-level GRANTs allow PostgREST (`authenticated`
-- and `service_role`) to evaluate those RLS policies instead of failing with
-- "permission denied for table ...".
-- ============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- Authenticated users: subject to strict PostgreSQL RLS on every table
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- Service role (Edge Functions: mactech-sms, auth-otp): full server-side access
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;

-- Public anon read ONLY on subscription_plans (all tenant tables remain completely denied to anon)
GRANT SELECT ON public.subscription_plans TO anon;

-- Ensure future migrations automatically receive matching grants
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL PRIVILEGES ON TABLES TO service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO authenticated, service_role;
-- >>> 20261203000012_self_service_rls_and_team_profiles.sql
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
