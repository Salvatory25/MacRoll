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
