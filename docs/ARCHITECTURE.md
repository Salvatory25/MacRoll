# MacRoll — Architecture Decision Records & Operations Guide

## ADR-001: Multi-Tenant Row-Level Isolation (PostgreSQL RLS)
- Every tenant-owned table includes a non-null `company_id UUID REFERENCES public.companies(id)`.
- Every table has `ENABLE ROW LEVEL SECURITY` enforced in `supabase/migrations/20261201000006_rls_policies_and_rpcs.sql`.
- Client-supplied `company_id` values are never trusted alone: PostgreSQL policies evaluate `public.auth_is_company_member(company_id)` and `public.auth_has_permission(company_id, '<perm>')` using `auth.uid()`.
- Platform Super Admin does **not** have silent unrestricted access to employee salaries or bank accounts; access requires an explicit, company-approved, time-limited, audited `support_sessions` record with `scope = 'full_with_salary'`.

## ADR-002: Decimal-Safe Payroll & Immutable Snapshots
- All financial calculations execute via `decimal.js` (`precision: 28`, `ROUND_HALF_UP`) in `src/lib/payroll-engine/calculator.ts` and persist to PostgreSQL `NUMERIC(18, 2)`.
- Duplicate non-reversed runs for the same `(company_id, payroll_group_id, payroll_period_id)` are blocked by partial unique index `uq_active_payroll_run_per_period`.
- Database triggers (`trg_payroll_runs_immutability`, `trg_payroll_items_immutability`, `trg_payroll_item_components_immutability`) forbid silent edits or deletions on `approved`, `paid`, or `reversed` runs.
- State transitions (`pending_approval` → `approved` → `paid` / `reversed`) execute inside row-locked (`FOR UPDATE`) PostgreSQL RPC `transition_payroll_run_status`, atomically minting versioned `payslips` snapshots and `audit_logs`.

## ADR-003: Configurable Tanzania Statutory Engine (Zero Hardcoded Rates)
- PAYE brackets, NSSF, PSSSF, Health Insurance, SDL, and WCF rules live in effective-dated database tables (`statutory_rules`, `statutory_brackets`, `statutory_contributions`).
- Administrators must review and mark rules `is_verified_for_production = TRUE` against official TRA/NSSF/PSSSF/NHIF/WCF publications before production payroll.
- Every payroll run persists `statutory_rules_snapshot JSONB` so historical payroll is never silently recalculated by future tax law changes.

## ADR-004: Central MacTech SMS Gateway (SwalaSMS Developer API v1/v2) via Supabase Edge Functions
- Flow: `MacRoll Frontend → Supabase Edge Function (mactech-sms / auth-otp) → SwalaSMS API (https://swalasms.com/api) → Recipient Phone`.
- Endpoints integrated strictly per SwalaSMS OpenAPI 3.1.0:
  - `POST /v1/sms/messages` (single SMS, E.164 `recipient`, existing approved `sender_id`, GSM-7 `body`, `Idempotency-Key` header, returns `202 Accepted` with `data.uid`).
  - `POST /v2/sms/send-bulk` (personalized batch campaigns up to 10,000 recipients for payroll/payslip broadcasts).
  - `GET /v1/sms/messages/{uid}` (carrier delivery confirmation sync: `queued` → `sent` → `delivered` / `failed`).
  - `GET /v1/sms/balance` (live credit balance & daily key limit).
  - `GET /v1/sender-ids` (reuses existing approved MacTech Digital Sender ID; never creates a new Sender ID).
- Secrets (`MACTECH_SMS_API_KEY`, optional `MACTECH_SMS_SENDER_ID`, optional `MACTECH_SMS_API_URL`) live exclusively in Supabase Edge Function secrets—never in frontend code, `.env`, or git.
- Error discipline: halts immediately on `acceptance_state: DEFINITELY_NOT_ACCEPTED` (`401`, `403`, `409 IDEMPOTENCY_CONFLICT`, `422 DAILY_LIMIT_REACHED`), and retries `503 UNKNOWN` using the **exact same `Idempotency-Key`**.
- Plaintext OTPs are never logged (`[REDACTED SECURITY OTP]`); `202 Accepted` records `processing_status = 'submitted'` and transitions to `delivered` only upon confirmed delivery report.

## ADR-005: Unlimited-Feature Duration Subscription Packages
- Every MacRoll subscription package unlocks **all HRMS, Payroll, Statutory, Reports, Self-Service, and Messaging features** with **unlimited employees and unlimited branches** (`max_employees = NULL`, `max_branches = NULL`).
- Packages differ strictly by billing duration (TZS 55,000/month equivalent):
  - **Monthly (`monthly`, 1 month)**: TZS 55,000
  - **3 Months (`quarterly`, 3 months)**: TZS 165,000
  - **6 Months (`semi_annual`, 6 months)**: TZS 330,000
  - **12 Months (`annual`, 12 months)**: TZS 660,000
- Defined in forward migration `supabase/migrations/20261202000008_unlimited_duration_packages.sql`.

## Production Deployment Checklist (Supabase + Vercel)
1. Provision a dedicated Supabase project for MacRoll.
2. Apply migrations in order (`supabase/migrations/20261201000001_*.sql` through `20261201000007_*.sql`). Do **not** apply `supabase/seed/dev_seed.sql` to production.
3. Configure Edge Function secrets via `supabase secrets set` and deploy `mactech-sms` and `auth-otp`.
4. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel project environment variables.
5. Configure and verify official Tanzanian statutory rules before running live payroll.
