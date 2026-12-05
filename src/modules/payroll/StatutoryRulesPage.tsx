import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Plus, Scale, ShieldAlert } from 'lucide-react';
import { useAuthTenant } from '@/modules/auth/AuthTenantProvider';
import {
  createStatutoryRule,
  fetchStatutoryRules,
  verifyStatutoryRuleForProduction,
} from '@/services/macrollService';
import { formatDate } from '@/lib/utils';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingSkeleton,
  Modal,
  PageHeader,
} from '@/components/ui/primitives';
import type { StatutoryRule } from '@/types/database';

interface BracketDraft {
  min_amount: number;
  max_amount: string;
  rate: number;
  fixed_amount: number;
}

export function StatutoryRulesPage() {
  const { activeCompany, user, hasPermission } = useAuthTenant();
  const companyId = activeCompany?.id;
  const queryClient = useQueryClient();

  const [modalOpen, setModalOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const [ruleType, setRuleType] = useState<StatutoryRule['rule_type']>('paye');
  const [ruleName, setRuleName] = useState('');
  const [versionLabel, setVersionLabel] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(new Date().toISOString().slice(0, 10));
  const [taxableBase, setTaxableBase] = useState<StatutoryRule['taxable_base']>('taxable_income');
  const [employeeRate, setEmployeeRate] = useState('0');
  const [employerRate, setEmployerRate] = useState('0');
  const [regulatoryRef, setRegulatoryRef] = useState('');
  const [brackets, setBrackets] = useState<BracketDraft[]>([
    { min_amount: 0, max_amount: '', rate: 0, fixed_amount: 0 },
  ]);

  const rulesQ = useQuery({
    queryKey: ['statutoryRules', companyId],
    queryFn: () => fetchStatutoryRules(companyId!),
    enabled: Boolean(companyId),
  });

  const createMut = useMutation({
    mutationFn: () =>
      createStatutoryRule(companyId!, {
        rule_type: ruleType,
        rule_name: ruleName.trim(),
        version_label: versionLabel.trim().toUpperCase(),
        effective_from: effectiveFrom,
        calculation_method: ruleType === 'paye' ? 'progressive_brackets' : 'percentage',
        taxable_base: taxableBase,
        applies_to_employee: ruleType !== 'sdl' && ruleType !== 'wcf',
        applies_to_employer: ruleType !== 'paye',
        regulatory_reference: regulatoryRef.trim(),
        employee_rate: Number(employeeRate) || 0,
        employer_rate: Number(employerRate) || 0,
        brackets:
          ruleType === 'paye'
            ? brackets.map((b, idx) => ({
                bracket_order: idx + 1,
                min_amount: Number(b.min_amount),
                max_amount: b.max_amount.trim() === '' ? null : Number(b.max_amount),
                rate: Number(b.rate),
                fixed_amount: Number(b.fixed_amount),
              }))
            : undefined,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['statutoryRules', companyId] });
      setFeedback({
        tone: 'success',
        text: 'Statutory rule created. Verify against official Tanzanian regulatory tables before activating for production payroll.',
      });
      setModalOpen(false);
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Failed to create rule' }),
  });

  const verifyMut = useMutation({
    mutationFn: (ruleId: string) => verifyStatutoryRuleForProduction(ruleId, user!.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['statutoryRules', companyId] });
      setFeedback({ tone: 'success', text: 'Statutory rule marked verified for production payroll.' });
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Verification failed' }),
  });

  const rules = rulesQ.data ?? [];

  return (
    <div>
      <PageHeader
        title="Tanzania Statutory Payroll Rules"
        description="Configure effective-dated PAYE brackets, NSSF, PSSSF, Health Insurance, SDL, and WCF rules. Zero hardcoded tax rates."
        actions={
          hasPermission('statutory.manage') && (
            <Button variant="accent" onClick={() => setModalOpen(true)}>
              <Plus className="h-4 w-4" />
              Configure Statutory Rule
            </Button>
          )
        }
      />

      <AlertBanner
        tone="warning"
        title="Regulatory Governance Policy"
        message="MacRoll never hardcodes Tanzanian statutory rates. Authorized administrators must enter and verify official TRA, NSSF, PSSSF, NHIF, and WCF effective-dated rates before production payroll. Approved historical payroll runs preserve their original rule version snapshot."
        className="mb-5"
      />

      {feedback && <AlertBanner tone={feedback.tone} message={feedback.text} className="mb-4" />}

      <Card>
        {rulesQ.isLoading ? (
          <LoadingSkeleton />
        ) : rules.length === 0 ? (
          <EmptyState
            icon={<Scale className="h-6 w-6" />}
            title="No Statutory Rules Configured"
            description="Configure effective-dated PAYE, NSSF/PSSSF, Health Insurance, SDL, and WCF rules for your company."
          />
        ) : (
          <div className="space-y-3">
            {rules.map((rule) => (
              <div
                key={rule.id}
                className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="navy">{rule.rule_type.toUpperCase()}</Badge>
                    <h3 className="text-sm font-semibold text-navy">{rule.rule_name}</h3>
                    <span className="font-mono text-xs text-mutedInk">{rule.version_label}</span>
                    {rule.is_verified_for_production ? (
                      <Badge tone="success">Verified</Badge>
                    ) : (
                      <Badge tone="warning">Unverified Draft</Badge>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-mutedInk">
                    Effective from {formatDate(rule.effective_from)} • Base: {rule.taxable_base.replace('_', ' ')} • Ref:{' '}
                    {rule.regulatory_reference ?? '—'}
                  </p>
                  {rule.contribution && (
                    <p className="mt-1 font-mono text-xs text-ink">
                      Employee: {(rule.contribution.employee_rate * 100).toFixed(2)}% | Employer:{' '}
                      {(rule.contribution.employer_rate * 100).toFixed(2)}%
                    </p>
                  )}
                  {rule.brackets && rule.brackets.length > 0 && (
                    <p className="mt-1 text-xs text-mutedInk">{rule.brackets.length} progressive tax brackets configured</p>
                  )}
                </div>

                {hasPermission('statutory.manage') && !rule.is_verified_for_production && rule.company_id && (
                  <Button
                    size="sm"
                    variant="outline"
                    loading={verifyMut.isPending}
                    onClick={() => verifyMut.mutate(rule.id)}
                  >
                    <CheckCircle2 className="h-4 w-4 text-emeraldBrand" />
                    Mark Verified
                  </Button>
                )}
                {!rule.is_verified_for_production && !rule.company_id && (
                  <span className="inline-flex items-center gap-1 text-xs text-amber-700">
                    <ShieldAlert className="h-4 w-4" />
                    Platform Template
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Configure Statutory Rule"
        description="Define effective-dated rates or progressive brackets using decimal proportions (e.g. 0.10 = 10%)."
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="macroll-label">Rule Type</label>
              <select
                className="macroll-input"
                value={ruleType}
                onChange={(e) => setRuleType(e.target.value as StatutoryRule['rule_type'])}
              >
                <option value="paye">PAYE (Progressive Brackets)</option>
                <option value="nssf">NSSF (Pension)</option>
                <option value="psssf">PSSSF (Pension)</option>
                <option value="health_insurance">Health Insurance</option>
                <option value="sdl">Skills &amp; Development Levy (SDL)</option>
                <option value="wcf">Workers Compensation Fund (WCF)</option>
                <option value="other">Other Statutory Rule</option>
              </select>
            </div>
            <div>
              <label className="macroll-label">Calculation Base</label>
              <select
                className="macroll-input"
                value={taxableBase}
                onChange={(e) => setTaxableBase(e.target.value as StatutoryRule['taxable_base'])}
              >
                <option value="taxable_income">Taxable Income</option>
                <option value="gross_salary">Gross Salary</option>
                <option value="basic_salary">Basic Salary</option>
                <option value="pensionable_salary">Pensionable Salary</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="macroll-label">Rule Name *</label>
              <input
                className="macroll-input"
                placeholder="e.g. Tanzania NSSF Contribution 2026"
                value={ruleName}
                onChange={(e) => setRuleName(e.target.value)}
              />
            </div>
            <div>
              <label className="macroll-label">Version Label *</label>
              <input
                className="macroll-input font-mono"
                placeholder="TZ-2026-V1"
                value={versionLabel}
                onChange={(e) => setVersionLabel(e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="macroll-label">Effective From *</label>
              <input
                type="date"
                className="macroll-input"
                value={effectiveFrom}
                onChange={(e) => setEffectiveFrom(e.target.value)}
              />
            </div>
            <div>
              <label className="macroll-label">Official Regulatory Reference *</label>
              <input
                className="macroll-input"
                placeholder="Finance Act / TRA Circular No."
                value={regulatoryRef}
                onChange={(e) => setRegulatoryRef(e.target.value)}
              />
            </div>
          </div>

          {ruleType === 'paye' ? (
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="macroll-label mb-0">Progressive Tax Brackets (TZS)</label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setBrackets((prev) => [...prev, { min_amount: 0, max_amount: '', rate: 0, fixed_amount: 0 }])
                  }
                >
                  + Add Bracket
                </Button>
              </div>
              <div className="space-y-2">
                {brackets.map((b, idx) => (
                  <div key={idx} className="grid grid-cols-4 gap-2">
                    <input
                      type="number"
                      placeholder="Min"
                      className="macroll-input font-mono text-xs"
                      value={b.min_amount}
                      onChange={(e) =>
                        setBrackets((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, min_amount: Number(e.target.value) } : row)),
                        )
                      }
                    />
                    <input
                      type="number"
                      placeholder="Max (blank=∞)"
                      className="macroll-input font-mono text-xs"
                      value={b.max_amount}
                      onChange={(e) =>
                        setBrackets((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, max_amount: e.target.value } : row)),
                        )
                      }
                    />
                    <input
                      type="number"
                      step="0.001"
                      placeholder="Rate (0..1)"
                      className="macroll-input font-mono text-xs"
                      value={b.rate}
                      onChange={(e) =>
                        setBrackets((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, rate: Number(e.target.value) } : row)),
                        )
                      }
                    />
                    <input
                      type="number"
                      placeholder="Fixed Base"
                      className="macroll-input font-mono text-xs"
                      value={b.fixed_amount}
                      onChange={(e) =>
                        setBrackets((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, fixed_amount: Number(e.target.value) } : row)),
                        )
                      }
                    />
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="macroll-label">Employee Rate (decimal 0..1)</label>
                <input
                  type="number"
                  step="0.001"
                  className="macroll-input font-mono"
                  value={employeeRate}
                  onChange={(e) => setEmployeeRate(e.target.value)}
                />
              </div>
              <div>
                <label className="macroll-label">Employer Rate (decimal 0..1)</label>
                <input
                  type="number"
                  step="0.001"
                  className="macroll-input font-mono"
                  value={employerRate}
                  onChange={(e) => setEmployerRate(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="accent"
              loading={createMut.isPending}
              disabled={!ruleName.trim() || !versionLabel.trim() || !regulatoryRef.trim()}
              onClick={() => createMut.mutate()}
            >
              Save Statutory Rule
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
