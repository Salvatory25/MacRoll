import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  Calculator,
  CalendarDays,
  Check,
  CheckCircle2,
  FileSpreadsheet,
  Globe,
  GraduationCap,
  HeartHandshake,
  LayoutDashboard,
  MessageSquare,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';
import { useI18n } from '@/lib/i18n/I18nProvider';

const SECTORS = [
  { name: 'Logistics & Fleet', icon: Truck },
  { name: 'Schools & Colleges', icon: GraduationCap },
  { name: 'Healthcare Clinics', icon: Stethoscope },
  { name: 'NGOs & Foundations', icon: HeartHandshake },
  { name: 'Retail & Hospitality', icon: Briefcase },
];

const UNLIMITED_FEATURES = [
  'Unlimited active employees & branches',
  'Decimal-safe payroll & approval locking',
  'Configurable TZ statutory (PAYE, NSSF, PSSSF, SDL, WCF)',
  'Bilingual EN/SW PDF payslips & self-service portal',
  'Attendance, leave, loans & MacTech SMS alerts',
];

const PLANS = [
  {
    code: 'monthly',
    name: 'Monthly',
    subtitle: 'Flexible month-to-month access',
    price: 'TZS 55,000',
    period: 'per 1 month',
    featured: false,
  },
  {
    code: 'quarterly',
    name: '3 Months',
    subtitle: 'Most popular for growing teams',
    price: 'TZS 165,000',
    period: 'per 3 months',
    featured: true,
    badge: 'Popular',
  },
  {
    code: 'semi_annual',
    name: '6 Months',
    subtitle: 'Semi-annual uninterrupted billing',
    price: 'TZS 330,000',
    period: 'per 6 months',
    featured: false,
  },
  {
    code: 'annual',
    name: '12 Months',
    subtitle: 'Full-year peace of mind',
    price: 'TZS 660,000',
    period: 'per 12 months',
    featured: false,
  },
];

const FAQS = [
  {
    q: 'Is my company payroll data kept private and secure?',
    a: 'Yes. Every company runs in a strictly isolated multi-tenant workspace protected by PostgreSQL Row Level Security (RLS), role-based permissions, and full audit logs.',
  },
  {
    q: 'Does MacRoll support TZS and bilingual English & Swahili?',
    a: 'Yes! TZS is the default currency (with East African support for KES, UGX, and RWF), and both the workspace and downloadable PDF payslips support English and Kiswahili.',
  },
  {
    q: 'Are there any limits on employees or branches?',
    a: 'No. Every package — Monthly, 3 Months, 6 Months, and 12 Months — unlocks 100% of MacRoll features with unlimited employees and unlimited branches.',
  },
  {
    q: 'How do Tanzania tax and statutory rules work?',
    a: 'PAYE brackets, NSSF, PSSSF, Health Insurance, SDL, and WCF are 100% configurable and effective-dated by your admin — never hardcoded — so your payroll stays accurate as laws update.',
  },
  {
    q: 'Can HR, Accountants, and Employees all use the same login?',
    a: 'Yes! Everyone signs in at one unified login page. MacRoll automatically routes each person to their exact workspace or Employee Self-Service Portal based on their assigned role.',
  },
  {
    q: 'Can we switch packages or add more team members anytime?',
    a: 'Absolutely. You can switch between Monthly, 3-Month, 6-Month, or 12-Month billing anytime in Settings, and add unlimited HR, Payroll, or Employee accounts in seconds.',
  },
];

export function LandingPage() {
  const { language, setLanguage } = useI18n();
  const [openFaq, setOpenFaq] = useState<number>(1);
  const [contactEmail, setContactEmail] = useState('');

  return (
    <div className="min-h-screen bg-white text-ink">
      {/* =====================================================================
          HERO SECTION — Full Width 100% Luminous Violet Hero + Embedded Dashboard
      ===================================================================== */}
      <section className="macroll-violet-hero relative w-full overflow-hidden px-5 pt-5 pb-0 text-white shadow-glow sm:px-10 lg:px-16">
          {/* Decorative soft light beams */}
          <div
            aria-hidden
            className="pointer-events-none absolute -top-24 right-1/4 h-96 w-96 rounded-full bg-white/15 blur-3xl"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-indigo-300/20 blur-3xl"
          />

          {/* Floating Pill Navbar */}
          <header className="relative z-10 flex items-center justify-between gap-4">
            <Link to="/" className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-sm font-extrabold text-brand shadow-sm">
                M
              </div>
              <span className="font-display text-lg font-bold tracking-tight text-white">MacRoll</span>
            </Link>

            <nav className="hidden items-center gap-1 rounded-full bg-white/95 p-1.5 shadow-sm backdrop-blur md:flex">
              <a
                href="#top"
                className="rounded-full bg-brand px-4 py-1.5 text-xs font-semibold text-white shadow-sm"
              >
                Home
              </a>
              <a
                href="#features"
                className="rounded-full px-4 py-1.5 text-xs font-medium text-mutedInk transition-colors hover:text-navy"
              >
                Features
              </a>
              <a
                href="#pricing"
                className="rounded-full px-4 py-1.5 text-xs font-medium text-mutedInk transition-colors hover:text-navy"
              >
                Pricing
              </a>
              <a
                href="#faq"
                className="rounded-full px-4 py-1.5 text-xs font-medium text-mutedInk transition-colors hover:text-navy"
              >
                FAQ
              </a>
              <a
                href="#contact"
                className="rounded-full px-4 py-1.5 text-xs font-medium text-mutedInk transition-colors hover:text-navy"
              >
                Contact
              </a>
            </nav>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLanguage(language === 'en' ? 'sw' : 'en')}
                className="hidden items-center gap-1 rounded-full bg-white/15 px-3 py-2 text-xs font-semibold text-white backdrop-blur transition hover:bg-white/25 sm:inline-flex"
                title="Switch English / Swahili"
              >
                <Globe className="h-3.5 w-3.5" />
                {language.toUpperCase()}
              </button>
              <Link
                to="/login"
                className="rounded-full bg-white px-4 py-2 text-xs font-semibold text-navy shadow-sm transition hover:bg-slate-50"
              >
                Log in
              </Link>
              <Link
                to="/register"
                className="rounded-full bg-navy px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-navy-600"
              >
                Sign Up
              </Link>
            </div>
          </header>

          {/* Hero Copy */}
          <div id="top" className="relative z-10 mx-auto mt-12 max-w-3xl text-center sm:mt-16">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/15 px-1.5 py-1 pr-3.5 text-xs backdrop-blur-md">
              <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-brand">
                Fastest Way
              </span>
              <span className="font-medium text-white/95">Manage People &amp; Payroll in Tanzania</span>
            </div>

            <h1 className="mt-6 font-display text-4xl font-extrabold leading-[1.1] tracking-tight text-white sm:text-5xl lg:text-6xl">
              Empowering Businesses to
              <br />
              Pay &amp; Manage Wisely
            </h1>

            <p className="mx-auto mt-5 max-w-xl text-sm leading-relaxed text-white/85 sm:text-base">
              All-in-one multi-tenant HRMS &amp; Payroll designed to simplify staff records, decimal-accurate salaries,
              statutory deductions, leave, and instant PDF payslips.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/register"
                className="inline-flex items-center gap-2.5 rounded-full bg-white py-2 pl-6 pr-2 text-sm font-semibold text-navy shadow-elevated transition hover:scale-[1.01] hover:bg-slate-50"
              >
                Get Started Free
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-white">
                  <ArrowUpRight className="h-4 w-4" />
                </span>
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/15 px-6 py-3 text-sm font-semibold text-white backdrop-blur-md transition hover:bg-white/25"
              >
                Sign In to Workspace
              </Link>
            </div>
          </div>

          {/* Embedded Clean White Dashboard Mockup (matching Wealthio preview) */}
          <div className="relative z-10 mt-12 w-full rounded-t-3xl border border-white/60 bg-white/95 p-3 shadow-2xl backdrop-blur sm:mt-14 sm:p-4">
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-[#FAFBFD] text-left text-ink">
              <div className="grid lg:grid-cols-[205px_1fr]">
                {/* Mini Light Sidebar */}
                <div className="hidden border-r border-slate-200/70 bg-white p-4 lg:block">
                  <div className="flex items-center gap-2 pb-4">
                    <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand text-xs font-bold text-white">
                      M
                    </div>
                    <span className="font-display text-sm font-bold text-navy">MacRoll</span>
                  </div>
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Menu</p>
                  <div className="space-y-1 text-xs">
                    {[
                      { label: 'Dashboard', icon: LayoutDashboard, active: true },
                      { label: 'Employees', icon: Users, active: false },
                      { label: 'Payroll', icon: Calculator, active: false },
                      { label: 'Payslips', icon: FileSpreadsheet, active: false },
                      { label: 'Leave', icon: CalendarDays, active: false },
                      { label: 'Loans', icon: Wallet, active: false },
                    ].map((item) => {
                      const Icon = item.icon;
                      return (
                        <div
                          key={item.label}
                          className={`flex items-center gap-2.5 rounded-xl px-3 py-2 font-medium ${
                            item.active
                              ? 'bg-brand-50 text-brand font-semibold'
                              : 'text-mutedInk'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{item.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Mini Dashboard Main */}
                <div className="p-4 sm:p-6">
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                    <p className="font-display text-base font-bold text-navy">Dashboard</p>
                    <div className="flex items-center gap-2.5">
                      <div className="hidden items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs text-slate-400 sm:flex">
                        <Search className="h-3.5 w-3.5" />
                        <span>Search employee or payslip...</span>
                      </div>
                      <div className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-mutedInk">
                        <Bell className="h-3.5 w-3.5" />
                      </div>
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-xs font-bold text-white">
                        AJ
                      </div>
                    </div>
                  </div>

                  {/* 3 Colored-Icon KPI Cards */}
                  <div className="grid gap-3.5 sm:grid-cols-3">
                    <div className="rounded-2xl border border-slate-200/75 bg-white p-4 shadow-card">
                      <div className="flex items-start justify-between">
                        <div>
                          <p className="text-[11px] font-medium text-mutedInk">Net Payroll</p>
                          <p className="mt-1.5 font-display text-lg font-bold text-navy">TZS 48.2M</p>
                          <p className="mt-1 text-[11px] text-emerald-600 font-medium">Approved &amp; Locked</p>
                        </div>
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-white">
                          <Calculator className="h-4 w-4" />
                        </div>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-slate-200/75 bg-white p-4 shadow-card">
                      <div className="flex items-start justify-between">
                        <div>
                          <p className="text-[11px] font-medium text-mutedInk">Active Staff</p>
                          <p className="mt-1.5 font-display text-lg font-bold text-navy">142</p>
                          <p className="mt-1 text-[11px] text-mutedInk">Across 4 branches</p>
                        </div>
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-white">
                          <Users className="h-4 w-4" />
                        </div>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-slate-200/75 bg-white p-4 shadow-card">
                      <div className="flex items-start justify-between">
                        <div>
                          <p className="text-[11px] font-medium text-mutedInk">Leave &amp; Loans</p>
                          <p className="mt-1.5 font-display text-lg font-bold text-navy">98.4%</p>
                          <p className="mt-1 text-[11px] text-mutedInk">Attendance on-time</p>
                        </div>
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500 text-white">
                          <CalendarDays className="h-4 w-4" />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Bottom Analytics Strip */}
                  <div className="mt-4 grid gap-3.5 md:grid-cols-3">
                    <div className="rounded-2xl border border-slate-200/75 bg-white p-4 md:col-span-2">
                      <div className="flex items-center justify-between mb-3">
                        <div>
                          <p className="text-xs font-semibold text-navy">Payroll Overview</p>
                          <p className="text-[11px] text-mutedInk">Monthly Gross vs. Net (TZS)</p>
                        </div>
                        <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[10px] font-semibold text-brand">
                          This Year
                        </span>
                      </div>
                      <div className="flex h-24 items-end gap-2.5 pt-2">
                        {[42, 56, 48, 68, 92, 62, 74, 80].map((height, idx) => (
                          <div key={idx} className="flex flex-1 flex-col items-center gap-1">
                            <div
                              className={`w-full rounded-t-lg transition-all ${
                                idx === 4 ? 'bg-brand shadow-sm' : 'bg-brand-100'
                              }`}
                              style={{ height: `${height}%` }}
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-2xl border border-slate-200/75 bg-white p-4">
                      <p className="text-xs font-semibold text-navy">Statutory Breakdown</p>
                      <p className="mt-1 font-display text-lg font-bold text-navy">100% Ready</p>
                      <div className="mt-3 space-y-2">
                        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div className="w-[45%] bg-brand" />
                          <div className="w-[30%] bg-emerald-500" />
                          <div className="w-[25%] bg-orange-400" />
                        </div>
                        <div className="flex justify-between text-[10px] text-mutedInk">
                          <span>PAYE</span>
                          <span>NSSF/PSSSF</span>
                          <span>SDL &amp; WCF</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

      {/* =====================================================================
          BUILT FOR SECTORS STRIP
      ===================================================================== */}
      <section className="w-full px-5 py-12 text-center sm:px-10 lg:px-16">
        <p className="font-display text-base font-bold text-navy sm:text-lg">
          Built for Growing Organizations Across <span className="text-brand">Tanzania &amp; East Africa</span>
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {SECTORS.map((sector) => {
            const Icon = sector.icon;
            return (
              <div
                key={sector.name}
                className="inline-flex items-center gap-2 rounded-full border border-slate-200/80 bg-canvas px-4 py-2 text-xs font-semibold text-navy shadow-sm"
              >
                <Icon className="h-4 w-4 text-brand" />
                {sector.name}
              </div>
            );
          })}
        </div>
      </section>

      {/* =====================================================================
          3-CARD FEATURES SHOWCASE (Center Featured Luminous Violet Card)
      ===================================================================== */}
      <section id="features" className="w-full px-5 py-14 sm:px-10 lg:px-16">
        <div className="text-center">
          <span className="macroll-section-pill">
            <Sparkles className="h-3.5 w-3.5" />
            Powerful Features
          </span>
          <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-navy sm:text-4xl">
            HR &amp; Payroll for the Modern Business
          </h2>
          <p className="mx-auto mt-2.5 max-w-xl text-sm text-mutedInk">
            Take control of your people operations with one clean, simple platform built for speed and accuracy.
          </p>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {/* Card 1 */}
          <div className="flex flex-col justify-between rounded-3xl border border-slate-200/80 bg-canvas/70 p-6 transition hover:shadow-elevated">
            <div>
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand text-white shadow-sm">
                <Calculator className="h-5 w-5" />
              </div>
              <h3 className="mt-5 font-display text-lg font-bold text-navy">Smart Payroll Engine</h3>
              <p className="mt-2 text-xs leading-relaxed text-mutedInk">
                Decimal-accurate salary calculations with configurable PAYE, NSSF, PSSSF, SDL &amp; WCF, approval
                locks, and instant bilingual PDF payslips.
              </p>
            </div>
            <Link
              to="/register"
              className="mt-6 inline-flex items-center gap-2 text-xs font-semibold text-navy hover:text-brand"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-100 text-brand">
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
              Learn more
            </Link>
          </div>

          {/* Card 2 — Featured Luminous Violet Card */}
          <div className="macroll-violet-card flex flex-col justify-between rounded-3xl p-6 text-white shadow-glow">
            <div>
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-brand shadow-sm">
                <BarChart3 className="h-5 w-5" />
              </div>
              <h3 className="mt-5 font-display text-lg font-bold text-white">Real-Time Analytics</h3>
              <p className="mt-2 text-xs leading-relaxed text-white/85">
                Track gross vs. net payroll trends, active headcount, pending leave approvals, and employee loan
                balances from one clean dashboard.
              </p>
            </div>
            <Link
              to="/register"
              className="mt-6 inline-flex items-center gap-2 text-xs font-semibold text-white hover:opacity-90"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-brand">
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
              Learn more
            </Link>
          </div>

          {/* Card 3 */}
          <div className="flex flex-col justify-between rounded-3xl border border-slate-200/80 bg-canvas/70 p-6 transition hover:shadow-elevated">
            <div>
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand text-white shadow-sm">
                <MessageSquare className="h-5 w-5" />
              </div>
              <h3 className="mt-5 font-display text-lg font-bold text-navy">Self-Service &amp; SMS</h3>
              <p className="mt-2 text-xs leading-relaxed text-mutedInk">
                Empower every employee with 1-click daily clock-in, leave applications, payslip downloads, and
                MacTech SMS notifications.
              </p>
            </div>
            <Link
              to="/register"
              className="mt-6 inline-flex items-center gap-2 text-xs font-semibold text-navy hover:text-brand"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-100 text-brand">
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
              Learn more
            </Link>
          </div>
        </div>
      </section>

      {/* =====================================================================
          2-COLUMN HIGHLIGHT + TEAM PHOTO + 4 STAT CARDS
      ===================================================================== */}
      <section className="w-full px-5 py-14 sm:px-10 lg:px-16">
        <div className="grid items-center gap-10 lg:grid-cols-2">
          <div>
            <span className="macroll-section-pill">
              <ShieldCheck className="h-3.5 w-3.5" />
              Built for Teams
            </span>
            <h2 className="mt-4 font-display text-3xl font-extrabold leading-tight tracking-tight text-navy sm:text-4xl">
              Simple, Clean HR for Every Growing Team
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-mutedInk">
              Whether you manage 5 staff or 500 across multiple branches, MacRoll keeps your HR, Payroll, and Finance
              teams aligned without spreadsheets or headaches.
            </p>

            <ul className="mt-6 space-y-3 text-sm text-ink">
              {[
                'One shared login page with automatic role-based routing',
                'Isolated company workspaces with full audit trails',
                'Instant PDF, Excel & CSV exports for management & filings',
                'Bank & Mobile Money payout accounts (CRDB, NMB, M-Pesa & more)',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-brand text-white">
                    <Check className="h-3.5 w-3.5" />
                  </span>
                  <span className="font-medium text-navy">{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-canvas shadow-elevated">
            <img
              src="/images/macroll-team.jpg"
              alt="East African HR and business team collaborating with MacRoll"
              className="h-72 w-full object-cover sm:h-80"
            />
          </div>
        </div>

        {/* 4 Stat Tiles (2nd highlighted in signature luminous violet) */}
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200/80 bg-canvas/70 p-6 text-center">
            <p className="font-display text-3xl font-extrabold text-navy">4 Plans</p>
            <p className="mt-1 text-xs font-medium text-mutedInk">Monthly to 12 Months</p>
          </div>

          <div className="macroll-violet-card rounded-2xl p-6 text-center text-white shadow-glow">
            <p className="font-display text-3xl font-extrabold">100%</p>
            <p className="mt-1 text-xs font-medium text-white/90">Unlimited Features &amp; Staff</p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-canvas/70 p-6 text-center">
            <p className="font-display text-3xl font-extrabold text-navy">EN &amp; SW</p>
            <p className="mt-1 text-xs font-medium text-mutedInk">Bilingual Payslips &amp; UI</p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-canvas/70 p-6 text-center">
            <p className="font-display text-3xl font-extrabold text-navy">RLS</p>
            <p className="mt-1 text-xs font-medium text-mutedInk">Strict Tenant Isolation</p>
          </div>
        </div>
      </section>

      {/* =====================================================================
          PRICING SECTION (Transparent Unlimited TZS Packages)
      ===================================================================== */}
      <section id="pricing" className="w-full bg-canvas/70 py-16">
        <div className="w-full px-5 sm:px-10 lg:px-16">
          <div className="text-center">
            <span className="macroll-section-pill">
              <Building2 className="h-3.5 w-3.5" />
              Pricing Plans
            </span>
            <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-navy sm:text-4xl">
              Explore our pricing plans
            </h2>
            <p className="mx-auto mt-2.5 max-w-xl text-sm text-mutedInk">
              Every plan unlocks <strong>100% unlimited features, unlimited employees, and unlimited branches</strong>.
              Simply pick your preferred billing period.
            </p>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {PLANS.map((plan) => (
              <div
                key={plan.code}
                className={`flex flex-col justify-between rounded-3xl p-6 transition ${
                  plan.featured
                    ? 'macroll-violet-card text-white shadow-glow'
                    : 'border border-slate-200/80 bg-white text-ink shadow-card hover:shadow-elevated'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className={`font-display text-lg font-bold ${plan.featured ? 'text-white' : 'text-navy'}`}>
                      {plan.name}
                    </h3>
                    {plan.badge && (
                      <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur">
                        {plan.badge}
                      </span>
                    )}
                  </div>
                  <p className={`mt-1 text-xs ${plan.featured ? 'text-white/80' : 'text-mutedInk'}`}>
                    {plan.subtitle}
                  </p>

                  <div className="mt-5">
                    <p className={`font-display text-2xl font-extrabold ${plan.featured ? 'text-white' : 'text-navy'}`}>
                      {plan.price}
                    </p>
                    <p className={`mt-0.5 text-xs ${plan.featured ? 'text-white/80' : 'text-mutedInk'}`}>
                      {plan.period}
                    </p>
                  </div>

                  <Link
                    to="/register"
                    className={`mt-5 flex w-full items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-semibold transition ${
                      plan.featured
                        ? 'bg-white text-brand hover:bg-slate-50 shadow-sm'
                        : 'bg-navy text-white hover:bg-navy-600'
                    }`}
                  >
                    Get Started
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>

                  <div className={`mt-6 border-t pt-4 ${plan.featured ? 'border-white/20' : 'border-slate-100'}`}>
                    <p className={`mb-3 text-[11px] font-semibold uppercase tracking-wider ${plan.featured ? 'text-white/80' : 'text-mutedInk'}`}>
                      Includes
                    </p>
                    <ul className="space-y-2 text-xs">
                      {UNLIMITED_FEATURES.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <CheckCircle2
                            className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${plan.featured ? 'text-white' : 'text-brand'}`}
                          />
                          <span className={plan.featured ? 'text-white/95' : 'text-ink'}>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* =====================================================================
          FAQ ACCORDION SECTION
      ===================================================================== */}
      <section id="faq" className="w-full px-5 py-16 sm:px-10 lg:px-16">
        <div className="text-center">
          <span className="macroll-section-pill">FAQ</span>
          <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-navy sm:text-4xl">
            Frequently Asked Questions
          </h2>
          <p className="mx-auto mt-2.5 max-w-lg text-sm text-mutedInk">
            Quick answers about security, Tanzania statutory compliance, pricing, and getting your team started.
          </p>
        </div>

        <div className="mt-10 grid gap-4 md:grid-cols-2">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div
                key={item.q}
                className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card transition hover:border-brand-200"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                  className="flex w-full items-center justify-between gap-4 text-left"
                >
                  <span className="font-display text-sm font-bold text-navy">{item.q}</span>
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand">
                    {isOpen ? <Minus className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  </span>
                </button>
                {isOpen && <p className="mt-3 text-xs leading-relaxed text-mutedInk">{item.a}</p>}
              </div>
            );
          })}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-canvas px-6 py-4">
          <div>
            <p className="font-display text-sm font-bold text-navy">Still have questions?</p>
            <p className="text-xs text-mutedInk">Create a free workspace or reach out to MacTech Digital anytime.</p>
          </div>
          <Link
            to="/register"
            className="rounded-full bg-navy px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-navy-600"
          >
            Start Free Trial
          </Link>
        </div>
      </section>

      {/* =====================================================================
          LUMINOUS VIOLET BOTTOM CTA BANNER
      ===================================================================== */}
      <section id="contact" className="w-full px-5 pb-16 sm:px-10 lg:px-16">
        <div className="macroll-violet-hero relative overflow-hidden rounded-[28px] px-6 py-14 text-center text-white shadow-glow sm:px-12">
          <h2 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
            Ready to Take Control of
            <br />
            Your HR &amp; Payroll?
          </h2>
          <p className="mx-auto mt-3 max-w-lg text-sm text-white/85">
            Set up your isolated company workspace in under a minute. Add employees, set salaries, and run payroll effortlessly.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              window.location.href = '/register';
            }}
            className="mx-auto mt-7 flex max-w-md flex-col gap-2 rounded-full bg-white/15 p-1.5 backdrop-blur sm:flex-row"
          >
            <input
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="Enter your work email"
              className="flex-1 rounded-full bg-transparent px-4 py-2 text-xs text-white placeholder:text-white/70 focus:outline-none"
            />
            <Link
              to="/register"
              className="inline-flex items-center justify-center gap-1.5 rounded-full bg-navy px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-navy-600"
            >
              Get Started
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </form>
        </div>
      </section>

      {/* =====================================================================
          CLEAN MINIMAL FOOTER
      ===================================================================== */}
      <footer className="w-full border-t border-slate-200/80 bg-canvas/50">
        <div className="w-full px-5 py-12 sm:px-10 lg:px-16">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 pb-8">
            <div>
              <h3 className="font-display text-xl font-extrabold text-navy">Work with MacRoll</h3>
              <p className="mt-1 text-xs text-mutedInk">
                Simplifying People. Empowering Businesses — built by MacTech Digital.
              </p>
            </div>
            <Link
              to="/register"
              className="inline-flex items-center gap-2 rounded-full bg-navy px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-navy-600"
            >
              Get Started Free
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-white">
                <ArrowUpRight className="h-3 w-3" />
              </span>
            </Link>
          </div>

          <div className="grid gap-8 py-8 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="font-display font-bold text-navy mb-3">Platform</p>
              <ul className="space-y-2 text-mutedInk">
                <li><a href="#features" className="hover:text-brand">Features</a></li>
                <li><a href="#pricing" className="hover:text-brand">Pricing Plans</a></li>
                <li><a href="#faq" className="hover:text-brand">FAQ</a></li>
              </ul>
            </div>
            <div>
              <p className="font-display font-bold text-navy mb-3">Modules</p>
              <ul className="space-y-2 text-mutedInk">
                <li>Employee Directory</li>
                <li>Payroll &amp; Payslips</li>
                <li>Attendance &amp; Leave</li>
                <li>Loans &amp; Performance</li>
              </ul>
            </div>
            <div>
              <p className="font-display font-bold text-navy mb-3">Compliance</p>
              <ul className="space-y-2 text-mutedInk">
                <li>Configurable PAYE &amp; NSSF</li>
                <li>PSSSF, SDL &amp; WCF</li>
                <li>Immutable Audit Logs</li>
              </ul>
            </div>
            <div>
              <p className="font-display font-bold text-navy mb-3">Access</p>
              <ul className="space-y-2 text-mutedInk">
                <li><Link to="/login" className="hover:text-brand">Unified Sign In</Link></li>
                <li><Link to="/register" className="hover:text-brand">Create Company Workspace</Link></li>
                <li><Link to="/forgot-password" className="hover:text-brand">Account Recovery</Link></li>
              </ul>
            </div>
          </div>

          <div className="flex flex-col items-center justify-between gap-2 border-t border-slate-200/80 pt-6 text-[11px] text-mutedInk sm:flex-row">
            <p>© {new Date().getFullYear()} MacRoll by MacTech Digital. All rights reserved.</p>
            <p>Tanzania &amp; East Africa HRMS &amp; Payroll SaaS</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
