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
