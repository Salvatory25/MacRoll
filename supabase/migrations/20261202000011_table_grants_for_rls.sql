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
