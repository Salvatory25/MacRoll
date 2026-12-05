import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Building2, CheckCircle2, MapPin, ShieldCheck } from 'lucide-react';
import { companyOnboardingSchema } from '@/lib/validation/schemas';
import { registerCompanyWorkspace } from '@/services/macrollService';
import { mactechSms } from '@/lib/sms/mactechSmsService';
import { useAuthTenant } from '@/modules/auth/AuthTenantProvider';
import { createIdempotencyKey } from '@/lib/utils';
import { AlertBanner, Button, Card } from '@/components/ui/primitives';
import type { z } from 'zod';

type OnboardingValues = z.infer<typeof companyOnboardingSchema>;

const TANZANIA_REGIONS = [
  'Dar es Salaam',
  'Arusha',
  'Mwanza',
  'Dodoma',
  'Mbeya',
  'Morogoro',
  'Tanga',
  'Kilimanjaro',
  'Zanzibar Urban/West',
  'Iringa',
  'Kagera',
  'Mtwara',
  'Other',
];

export function OnboardingPage() {
  const navigate = useNavigate();
  const { refreshWorkspace, selectCompany, user, isSuperAdmin, memberships } = useAuthTenant();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [error, setError] = useState<string | null>(null);
  const idempotencyKey = useMemo(() => createIdempotencyKey('company-reg'), []);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    trigger,
    formState: { errors, isSubmitting },
  } = useForm<OnboardingValues>({
    resolver: zodResolver(companyOnboardingSchema),
    defaultValues: {
      countryCode: 'TZ',
      companySize: '11-50',
      region: 'Dar es Salaam',
      planCode: 'quarterly',
      businessEmail: user?.email ?? '',
    },
  });

  const selectedPlan = watch('planCode');

  const goToStep = async (target: 1 | 2 | 3) => {
    setError(null);
    if (target > step) {
      if (step === 1) {
        const valid = await trigger(['legalName', 'businessEmail', 'phoneNumber', 'industry', 'companySize']);
        if (!valid) return;
      }
      if (step === 2 || (step === 1 && target === 3)) {
        const valid = await trigger(['countryCode', 'region']);
        if (!valid) return;
      }
    }
    setStep(target);
  };

  const onSubmit = async (values: OnboardingValues) => {
    setError(null);
    try {
      const companyId = await registerCompanyWorkspace({
        idempotencyKey,
        legalName: values.legalName,
        tradingName: values.tradingName,
        businessEmail: values.businessEmail,
        phoneNumber: values.phoneNumber,
        industry: values.industry,
        companySize: values.companySize,
        countryCode: values.countryCode,
        region: values.region,
        district: values.district,
        physicalAddress: values.physicalAddress,
        planCode: values.planCode,
      });

      // Best-effort welcome SMS via MacTech SMS Edge Function (never blocks workspace creation)
      void mactechSms.dispatch({
        companyId,
        recipient: values.phoneNumber,
        category: 'registration',
        templateKey: 'company.welcome',
        message: `Welcome to MacRoll, ${values.legalName}! Your HR & Payroll workspace is ready.`,
        idempotencyKey: `welcome-${companyId}`,
      });

      await refreshWorkspace();
      selectCompany(companyId);
      navigate('/app/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create your company workspace. Please check your details.');
    }
  };

  return (
    <div className="min-h-screen bg-canvas py-10 px-4">
      <div className="mx-auto max-w-2xl">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-brand font-display text-lg font-extrabold text-white shadow-glow">
            M
          </div>
          <h1 className="font-display text-2xl font-extrabold text-navy">Set Up Your Company</h1>
          <p className="mt-1 text-sm text-mutedInk">
            Takes less than a minute — we automatically prepare your headquarters, leave policies, and payroll group.
          </p>
          <div className="mt-3 flex items-center justify-center gap-2">
            {memberships.length > 0 && (
              <Link to="/app/dashboard">
                <Button size="sm" variant="outline">
                  ← Back to Dashboard
                </Button>
              </Link>
            )}
            {isSuperAdmin && (
              <Link to="/super-admin">
                <Button size="sm" variant="outline">
                  ← Platform Super Admin
                </Button>
              </Link>
            )}
          </div>
        </div>

        {/* Clean 3-step bar */}
        <div className="mb-6 grid grid-cols-3 gap-2">
          {[
            { num: 1 as const, label: '1. Company Info', icon: Building2 },
            { num: 2 as const, label: '2. Location', icon: MapPin },
            { num: 3 as const, label: '3. Package', icon: ShieldCheck },
          ].map((s) => {
            const Icon = s.icon;
            const active = step >= s.num;
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => void goToStep(s.num)}
                className={`flex items-center justify-center gap-2 rounded-full border px-3 py-2.5 text-xs font-semibold transition-all ${
                  active
                    ? 'border-brand bg-brand text-white shadow-sm'
                    : 'border-slate-200 bg-white text-mutedInk hover:bg-slate-50'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="hidden sm:inline">{s.label}</span>
              </button>
            );
          })}
        </div>

        <Card className="p-6 sm:p-8">
          {error && <AlertBanner tone="error" message={error} className="mb-5" />}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            {step === 1 && (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="macroll-label">Company Name *</label>
                    <input className="macroll-input" placeholder="e.g. Kilimanjaro Logistics Ltd" {...register('legalName')} />
                    {errors.legalName && <p className="mt-1 text-xs text-rose-600">{errors.legalName.message}</p>}
                  </div>
                  <div>
                    <label className="macroll-label">Short / Trading Name (Optional)</label>
                    <input className="macroll-input" placeholder="e.g. KiliLog" {...register('tradingName')} />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="macroll-label">Business Email *</label>
                    <input type="email" className="macroll-input" {...register('businessEmail')} />
                    {errors.businessEmail && <p className="mt-1 text-xs text-rose-600">{errors.businessEmail.message}</p>}
                  </div>
                  <div>
                    <label className="macroll-label">Business Phone *</label>
                    <input className="macroll-input" placeholder="+255712345678" {...register('phoneNumber')} />
                    {errors.phoneNumber && <p className="mt-1 text-xs text-rose-600">{errors.phoneNumber.message}</p>}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="macroll-label">Industry *</label>
                    <input className="macroll-input" placeholder="Retail, Logistics, NGO, School..." {...register('industry')} />
                    {errors.industry && <p className="mt-1 text-xs text-rose-600">{errors.industry.message}</p>}
                  </div>
                  <div>
                    <label className="macroll-label">Team Size *</label>
                    <select className="macroll-input" {...register('companySize')}>
                      <option value="1-10">1 – 10 staff</option>
                      <option value="11-50">11 – 50 staff</option>
                      <option value="51-200">51 – 200 staff</option>
                      <option value="201-500">201 – 500 staff</option>
                      <option value="501+">501+ staff</option>
                    </select>
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <Button type="button" onClick={() => void goToStep(2)}>
                    Continue to Location →
                  </Button>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="macroll-label">Country &amp; Currency</label>
                    <select className="macroll-input" {...register('countryCode')}>
                      <option value="TZ">Tanzania (TZS)</option>
                      <option value="KE">Kenya (KES)</option>
                      <option value="UG">Uganda (UGX)</option>
                      <option value="RW">Rwanda (RWF)</option>
                    </select>
                  </div>
                  <div>
                    <label className="macroll-label">Region *</label>
                    <select className="macroll-input" {...register('region')}>
                      {TANZANIA_REGIONS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="macroll-label">District (Optional)</label>
                    <input className="macroll-input" placeholder="e.g. Kinondoni" {...register('district')} />
                  </div>
                  <div>
                    <label className="macroll-label">Office Address (Optional)</label>
                    <input className="macroll-input" placeholder="e.g. Plot 42, Ali Hassan Mwinyi Rd" {...register('physicalAddress')} />
                  </div>
                </div>

                <div className="flex justify-between pt-2">
                  <Button type="button" variant="outline" onClick={() => setStep(1)}>
                    ← Back
                  </Button>
                  <Button type="button" onClick={() => void goToStep(3)}>
                    Continue to Package →
                  </Button>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <p className="text-xs text-mutedInk">
                  Every package includes <strong>all HR &amp; Payroll features, unlimited employees, and unlimited branches</strong>. Just pick your billing duration:
                </p>
                <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                  {(
                    [
                      { code: 'monthly', title: 'Monthly', price: 'TZS 55,000', desc: 'Billed every 1 month • All features unlocked' },
                      { code: 'quarterly', title: '3 Months', price: 'TZS 165,000', desc: 'Billed every 3 months • All features unlocked' },
                      { code: 'semi_annual', title: '6 Months', price: 'TZS 330,000', desc: 'Billed every 6 months • All features unlocked' },
                      { code: 'annual', title: '12 Months', price: 'TZS 660,000', desc: 'Billed every 12 months • All features unlocked' },
                    ] as const
                  ).map((plan) => {
                    const active = selectedPlan === plan.code;
                    return (
                      <button
                        key={plan.code}
                        type="button"
                        onClick={() => setValue('planCode', plan.code)}
                        className={`rounded-2xl border p-4 text-left transition-all ${
                          active ? 'border-brand bg-brand-50/60 ring-2 ring-brand/20' : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-navy text-sm">{plan.title}</span>
                          {active && <CheckCircle2 className="h-4 w-4 text-brand" />}
                        </div>
                        <p className="mt-1 text-base font-bold text-navy">{plan.price}</p>
                        <p className="mt-1 text-xs text-mutedInk">{plan.desc}</p>
                      </button>
                    );
                  })}
                </div>

                <div className="flex justify-between pt-2">
                  <Button type="button" variant="outline" onClick={() => setStep(2)}>
                    ← Back
                  </Button>
                  <Button type="submit" variant="accent" loading={isSubmitting}>
                    Launch My Workspace
                  </Button>
                </div>
              </div>
            )}
          </form>
        </Card>
      </div>
    </div>
  );
}
