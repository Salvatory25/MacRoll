import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { hasPermission, ROLE_PERMISSION_MATRIX } from '@/lib/permissions/rbac';

describe('Multi-Tenant Isolation, RBAC & PostgreSQL RLS Policy Verification', () => {
  it('separates sensitive payroll approval permissions from ordinary HR Manager permissions', () => {
    const hrPerms = ROLE_PERMISSION_MATRIX.hr_manager;
    expect(hasPermission(hrPerms, 'employees.create')).toBe(true);
    expect(hasPermission(hrPerms, 'leave.approve')).toBe(true);
    // HR Manager must NOT process or approve payroll or modify salaries
    expect(hasPermission(hrPerms, 'payroll.process')).toBe(false);
    expect(hasPermission(hrPerms, 'payroll.approve')).toBe(false);
    expect(hasPermission(hrPerms, 'salary.manage')).toBe(false);
  });

  it('separates Payroll Manager (processing) from Accountant (approval) for dual control', () => {
    const payrollMgr = ROLE_PERMISSION_MATRIX.payroll_manager;
    const accountant = ROLE_PERMISSION_MATRIX.accountant;

    expect(hasPermission(payrollMgr, 'payroll.process')).toBe(true);
    expect(hasPermission(payrollMgr, 'payroll.approve')).toBe(false);

    expect(hasPermission(accountant, 'payroll.approve')).toBe(true);
    expect(hasPermission(accountant, 'payroll.process')).toBe(false);
  });

  it('restricts Employee role strictly to self-service access', () => {
    const empPerms = ROLE_PERMISSION_MATRIX.employee;
    expect(empPerms).toEqual(['self_service.access']);
    expect(hasPermission(empPerms, 'employees.view')).toBe(false);
    expect(hasPermission(empPerms, 'payroll.view')).toBe(false);
  });

  it('verifies every public table in SQL migrations has PostgreSQL Row Level Security enabled', () => {
    const migrationsDir = path.resolve(process.cwd(), 'supabase', 'migrations');
    const sqlFiles = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    const fullSql = sqlFiles.map((f) => fs.readFileSync(path.join(migrationsDir, f), 'utf8')).join('\n');

    const createdTables = new Set<string>();
    const createRegex = /CREATE TABLE IF NOT EXISTS public\.([a-z0-9_]+)/gi;
    let match: RegExpExecArray | null;
    while ((match = createRegex.exec(fullSql)) !== null) {
      createdTables.add(match[1]!);
    }

    const rlsEnabledTables = new Set<string>();
    const rlsRegex = /ALTER TABLE public\.([a-z0-9_]+) ENABLE ROW LEVEL SECURITY/gi;
    while ((match = rlsRegex.exec(fullSql)) !== null) {
      rlsEnabledTables.add(match[1]!);
    }

    expect(createdTables.size).toBeGreaterThanOrEqual(45);
    for (const table of createdTables) {
      expect(rlsEnabledTables.has(table), `Missing RLS on table public.${table}`).toBe(true);
    }
  });

  it('enforces payroll immutability triggers and prevents unrestricted silent Super Admin salary access', () => {
    const mig3 = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/20261201000003_payroll_statutory_deductions.sql'),
      'utf8',
    );
    const mig6 = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/20261201000006_rls_policies_and_rpcs.sql'),
      'utf8',
    );

    expect(mig3).toContain('trg_payroll_runs_immutability');
    expect(mig3).toContain('trg_payroll_items_immutability');
    expect(mig3).toContain('uq_active_payroll_run_per_period');

    // Salary & payroll SELECT policies must require explicit support_session with salary scope, NOT auth_is_platform_super_admin()
    expect(mig6).toContain('auth_has_active_support_session(company_id, TRUE)');
    expect(mig6).toContain('CREATE POLICY otp_deny_all ON public.otp_verifications');
  });

  it('configures all 4 unlimited-feature duration packages (Monthly 55k, 3M 165k, 6M 330k, 12M 660k)', () => {
    const mig8 = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/20261202000008_unlimited_duration_packages.sql'),
      'utf8',
    );
    expect(mig8).toContain("'monthly', 'Monthly'");
    expect(mig8).toContain('1, 55000');
    expect(mig8).toContain("'quarterly', '3 Months'");
    expect(mig8).toContain('3, 165000');
    expect(mig8).toContain("'semi_annual', '6 Months'");
    expect(mig8).toContain('6, 330000');
    expect(mig8).toContain("'annual', '12 Months'");
    expect(mig8).toContain('12, 660000');
    expect(mig8).toContain('max_employees = NULL');
    expect(mig8).toContain('max_branches = NULL');
  });
});
