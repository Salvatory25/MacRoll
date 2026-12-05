-- ============================================================================
-- MacRoll DEVELOPMENT SEED DATA ONLY
-- WARNING: Strictly separated from production migrations.
-- NEVER execute this file against a production database.
-- Statutory rule entries below are marked is_verified_for_production = FALSE
-- and MUST be verified against official TRA/NSSF/PSSSF/NHIF/WCF publications
-- by an authorized administrator before production payroll activation.
-- ============================================================================

-- Sample configurable Tanzania statutory rule templates (unverified draft templates)
INSERT INTO public.statutory_rules (
  id, company_id, country_code, rule_type, rule_name, version_label,
  effective_from, currency, calculation_method, taxable_base,
  applies_to_employer, applies_to_employee, is_active, is_verified_for_production,
  regulatory_reference, notes
) VALUES
  (
    '11111111-1111-4111-8111-111111111101', NULL, 'TZ', 'paye',
    'Tanzania PAYE Template (Draft - Verify Before Production)', 'TZ-PAYE-TEMPLATE-V1',
    '2025-07-01', 'TZS', 'progressive_brackets', 'taxable_income',
    FALSE, TRUE, TRUE, FALSE,
    'TRA Income Tax Act — Administrator Verification Required',
    'Configurable bracket template. Review and verify brackets before running production payroll.'
  ),
  (
    '11111111-1111-4111-8111-111111111102', NULL, 'TZ', 'nssf',
    'Tanzania NSSF Template (Draft - Verify Before Production)', 'TZ-NSSF-TEMPLATE-V1',
    '2025-07-01', 'TZS', 'percentage', 'gross_salary',
    TRUE, TRUE, TRUE, FALSE,
    'NSSF Act — Administrator Verification Required',
    'Configurable employee/employer pension split.'
  ),
  (
    '11111111-1111-4111-8111-111111111103', NULL, 'TZ', 'psssf',
    'Tanzania PSSSF Template (Draft - Verify Before Production)', 'TZ-PSSSF-TEMPLATE-V1',
    '2025-07-01', 'TZS', 'percentage', 'basic_salary',
    TRUE, TRUE, TRUE, FALSE,
    'PSSSF Act — Administrator Verification Required',
    'Configurable public-service pension template.'
  ),
  (
    '11111111-1111-4111-8111-111111111104', NULL, 'TZ', 'health_insurance',
    'Tanzania Health Insurance Template (Draft - Verify Before Production)', 'TZ-HEALTH-TEMPLATE-V1',
    '2025-07-01', 'TZS', 'percentage', 'basic_salary',
    TRUE, TRUE, TRUE, FALSE,
    'Health Insurance Contribution — Administrator Verification Required',
    'Configurable health contribution rule.'
  ),
  (
    '11111111-1111-4111-8111-111111111105', NULL, 'TZ', 'sdl',
    'Skills & Development Levy Template (Draft - Verify Before Production)', 'TZ-SDL-TEMPLATE-V1',
    '2025-07-01', 'TZS', 'percentage', 'gross_salary',
    TRUE, FALSE, TRUE, FALSE,
    'VETA / TRA SDL — Administrator Verification Required',
    'Employer-only levy; applicability depends on headcount threshold and exemptions.'
  ),
  (
    '11111111-1111-4111-8111-111111111106', NULL, 'TZ', 'wcf',
    'Workers Compensation Fund Template (Draft - Verify Before Production)', 'TZ-WCF-TEMPLATE-V1',
    '2025-07-01', 'TZS', 'percentage', 'gross_salary',
    TRUE, FALSE, TRUE, FALSE,
    'WCF Act — Administrator Verification Required',
    'Employer-only contribution; rate depends on sector classification.'
  )
ON CONFLICT (id) DO NOTHING;
