# MacRoll — Multi-Tenant HRMS & Payroll SaaS Platform

**Simplifying People. Empowering Businesses.**  
Built by **MacTech Digital** for Tanzania, East Africa, and international expansion.

## Technology Stack
- **Frontend**: React 18, TypeScript (`strict: true`), Vite, Tailwind CSS, Lucide Icons, React Router, TanStack Query, React Hook Form, Zod, Recharts
- **Financial & Export**: `decimal.js`, `jspdf` + `jspdf-autotable`, `xlsx`
- **Backend**: Supabase (PostgreSQL 17, Row Level Security, Auth, Storage, Edge Functions, Transactional RPCs)
- **SMS**: Central server-side MacTech SMS Edge Function (`supabase/functions/mactech-sms`) + Server-side OTP (`supabase/functions/auth-otp`)

## Quick Start
1. Copy environment template:
   ```bash
   cp .env.example .env
   ```
2. Fill in your `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (public keys only; never put service-role or SMS secrets in `.env`).
3. Apply SQL migrations in `supabase/migrations/` to your MacRoll Supabase project.
4. Run locally:
   ```bash
   npm install
   npm run dev
   ```
5. Run automated tests and production build verification:
   ```bash
   npm run typecheck
   npm test
   npm run build
   ```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for ADRs, multi-tenant RLS verification, statutory governance, and MacTech SMS integration setup.
