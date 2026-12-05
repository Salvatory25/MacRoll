import { z } from 'zod';

const tanzaniaPhoneRegex = /^\+?[0-9]{9,15}$/;

export const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

export const registerUserSchema = z
  .object({
    fullName: z.string().min(2, 'Full name is required'),
    email: z.string().email('Enter a valid work email'),
    phoneNumber: z.string().regex(tanzaniaPhoneRegex, 'Enter a valid phone number (e.g. +255712345678)'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .regex(/[A-Z]/, 'Include at least one uppercase letter')
      .regex(/[0-9]/, 'Include at least one number'),
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const companyOnboardingSchema = z.object({
  legalName: z.string().min(2, 'Legal company name is required'),
  tradingName: z.string().optional(),
  businessEmail: z.string().email('Valid business email required'),
  phoneNumber: z.string().regex(tanzaniaPhoneRegex, 'Valid phone number required (e.g. +255712345678)'),
  industry: z.string().min(2, 'Select or enter an industry'),
  companySize: z.enum(['1-10', '11-50', '51-200', '201-500', '501+']),
  countryCode: z.string().min(2).default('TZ'),
  region: z.string().min(2, 'Region is required'),
  district: z.string().optional(),
  physicalAddress: z.string().optional(),
  planCode: z.enum(['monthly', 'quarterly', 'semi_annual', 'annual']).default('quarterly'),
});

export const branchSchema = z.object({
  code: z.string().min(2, 'Branch code is required').max(20),
  name: z.string().min(2, 'Branch name is required'),
  region: z.string().optional(),
  district: z.string().optional(),
  address: z.string().optional(),
  phone: z.string().optional(),
  isHeadquarters: z.boolean().default(false),
});

export const departmentSchema = z.object({
  code: z.string().min(2, 'Department code is required').max(20),
  name: z.string().min(2, 'Department name is required'),
  branchId: z.string().uuid().optional().or(z.literal('')),
  description: z.string().optional(),
});

export const positionSchema = z.object({
  code: z.string().min(2, 'Position code is required').max(20),
  title: z.string().min(2, 'Position title is required'),
  departmentId: z.string().uuid().optional().or(z.literal('')),
  gradeLevel: z.string().optional(),
  description: z.string().optional(),
});

export const employeeSchema = z.object({
  employeeNumber: z.string().min(2, 'Employee number is required').max(30),
  firstName: z.string().min(1, 'First name is required'),
  middleName: z.string().optional(),
  lastName: z.string().min(1, 'Last name is required'),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  phoneNumber: z.string().regex(tanzaniaPhoneRegex, 'Valid phone required').optional().or(z.literal('')),
  dateOfBirth: z.string().optional(),
  nationalId: z.string().optional(),
  tinNumber: z.string().optional(),
  socialSecurityScheme: z.enum(['NSSF', 'PSSSF', 'NONE']).default('NSSF'),
  socialSecurityNumber: z.string().optional(),
  residentialAddress: z.string().optional(),
  employmentDate: z.string().min(1, 'Employment date is required'),
  employmentType: z.enum(['full_time', 'part_time', 'contract', 'intern', 'casual']).default('full_time'),
  branchId: z.string().uuid().optional().or(z.literal('')),
  departmentId: z.string().uuid().optional().or(z.literal('')),
  positionId: z.string().uuid().optional().or(z.literal('')),
  workLocation: z.string().optional(),
});

export const salaryAssignmentSchema = z.object({
  employeeId: z.string().uuid('Select an employee'),
  payFrequency: z.enum(['monthly', 'weekly', 'daily', 'hourly', 'custom']).default('monthly'),
  basicSalary: z.coerce.number().min(0, 'Basic salary cannot be negative'),
  housingAllowance: z.coerce.number().min(0).default(0),
  transportAllowance: z.coerce.number().min(0).default(0),
  medicalAllowance: z.coerce.number().min(0).default(0),
  mealAllowance: z.coerce.number().min(0).default(0),
  communicationAllowance: z.coerce.number().min(0).default(0),
  effectiveFrom: z.string().min(1, 'Effective date is required'),
  changeReason: z.string().min(3, 'Provide a reason for audit trail'),
});

export const leaveRequestSchema = z.object({
  employeeId: z.string().uuid('Select an employee'),
  leaveTypeId: z.string().uuid('Select a leave type'),
  startDate: z.string().min(1, 'Start date required'),
  endDate: z.string().min(1, 'End date required'),
  totalDays: z.coerce.number().positive('Days must be greater than 0'),
  reason: z.string().min(3, 'Provide a brief reason'),
});

export const loanSchema = z.object({
  employeeId: z.string().uuid('Select an employee'),
  loanType: z.enum(['personal', 'emergency', 'education', 'housing', 'other']).default('personal'),
  principalAmount: z.coerce.number().positive('Principal must be positive'),
  interestRate: z.coerce.number().min(0).max(100).default(0),
  installmentCount: z.coerce.number().int().min(1).max(120),
  startRepaymentDate: z.string().min(1, 'Repayment start date is required'),
  notes: z.string().optional(),
});

export const statutoryRuleSchema = z.object({
  ruleType: z.enum(['paye', 'nssf', 'psssf', 'health_insurance', 'sdl', 'wcf', 'other']),
  ruleName: z.string().min(3, 'Rule name is required'),
  versionLabel: z.string().min(2, 'Version label is required'),
  effectiveFrom: z.string().min(1, 'Effective date is required'),
  calculationMethod: z.enum(['progressive_brackets', 'percentage', 'fixed', 'hybrid']),
  taxableBase: z.enum(['basic_salary', 'gross_salary', 'taxable_income', 'pensionable_salary']),
  appliesToEmployee: z.boolean(),
  appliesToEmployer: z.boolean(),
  employeeRate: z.coerce.number().min(0).max(1).optional(),
  employerRate: z.coerce.number().min(0).max(1).optional(),
  regulatoryReference: z.string().min(3, 'Regulatory reference is required'),
});
