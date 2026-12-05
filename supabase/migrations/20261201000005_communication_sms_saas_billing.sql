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
