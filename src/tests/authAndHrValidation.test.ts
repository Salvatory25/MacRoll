import { describe, expect, it } from 'vitest';
import {
  companyOnboardingSchema,
  employeeSchema,
  loginSchema,
  registerUserSchema,
  salaryAssignmentSchema,
} from '@/lib/validation/schemas';

describe('Authentication, Onboarding & HR Input Validation (Zod)', () => {
  it('validates strong passwords and Tanzania E.164 phone numbers on registration', () => {
    const weak = registerUserSchema.safeParse({
      fullName: 'Amina Juma',
      email: 'amina@company.co.tz',
      phoneNumber: '+255712345678',
      password: 'weak',
      confirmPassword: 'weak',
    });
    expect(weak.success).toBe(false);

    const strong = registerUserSchema.safeParse({
      fullName: 'Amina Juma',
      email: 'amina@company.co.tz',
      phoneNumber: '+255712345678',
      password: 'Password2026',
      confirmPassword: 'Password2026',
    });
    expect(strong.success).toBe(true);
  });

  it('validates login credentials cleanly', () => {
    expect(loginSchema.safeParse({ email: 'bad-email', password: '123' }).success).toBe(false);
    expect(loginSchema.safeParse({ email: 'hr@macroll.co.tz', password: 'Password123' }).success).toBe(true);
  });

  it('validates company onboarding payload with unlimited duration packages (1, 3, 6, 12 months)', () => {
    for (const planCode of ['monthly', 'quarterly', 'semi_annual', 'annual'] as const) {
      const valid = companyOnboardingSchema.safeParse({
        legalName: 'Serengeti Agro Ltd',
        businessEmail: 'info@serengetiagro.co.tz',
        phoneNumber: '+255754000111',
        industry: 'Agriculture',
        companySize: '11-50',
        region: 'Arusha',
        planCode,
      });
      expect(valid.success, `Expected ${planCode} to be valid`).toBe(true);
    }
  });

  it('validates employee creation and rejects negative salary assignments', () => {
    const emp = employeeSchema.safeParse({
      employeeNumber: 'EMP-001',
      firstName: 'Neema',
      lastName: 'Joseph',
      employmentDate: '2026-01-15',
      employmentType: 'full_time',
      socialSecurityScheme: 'NSSF',
    });
    expect(emp.success).toBe(true);

    const badSalary = salaryAssignmentSchema.safeParse({
      employeeId: '11111111-1111-4111-8111-111111111111',
      payFrequency: 'monthly',
      basicSalary: -50000,
      effectiveFrom: '2026-01-01',
      changeReason: 'Invalid negative test',
    });
    expect(badSalary.success).toBe(false);
  });
});
