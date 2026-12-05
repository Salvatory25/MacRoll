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
  { en: 'Logistics & Fleet', sw: 'Usafirishaji', icon: Truck },
  { en: 'Schools & Colleges', sw: 'Shule na Vyuo', icon: GraduationCap },
  { en: 'Healthcare', sw: 'Afya na Kliniki', icon: Stethoscope },
  { en: 'NGOs', sw: 'Mashirika (NGO)', icon: HeartHandshake },
  { en: 'Retail & Trade', sw: 'Biashara & Maduka', icon: Briefcase },
];

const UNLIMITED_FEATURES_BY_LANG = {
  en: [
    'Unlimited employees & branches',
    'Decimal-safe payroll & locking',
    'PAYE, NSSF, PSSSF, SDL & WCF',
    'EN/SW PDF payslips & portal',
    'Leave, loans & MacTech SMS',
  ],
  sw: [
    'Wafanyakazi & matawi bila kikomo',
    'Mishahara sahihi na kufuli',
    'PAYE, NSSF, PSSSF, SDL & WCF',
    'Hati za PDF (EN/SW) na tovuti',
    'Likizo, mikopo & MacTech SMS',
  ],
};

const PLANS = [
  {
    code: 'monthly',
    nameEn: 'Monthly',
    nameSw: 'Mwezi 1',
    subEn: 'Flexible monthly',
    subSw: 'Malipo ya mwezi',
    price: 'TZS 55,000',
    periodEn: '/ 1 month',
    periodSw: '/ mwezi 1',
    featured: false,
  },
  {
    code: 'quarterly',
    nameEn: '3 Months',
    nameSw: 'Miezi 3',
    subEn: 'Best for teams',
    subSw: 'Bora kwa timu',
    price: 'TZS 165,000',
    periodEn: '/ 3 months',
    periodSw: '/ miezi 3',
    featured: true,
    badge: true,
  },
  {
    code: 'semi_annual',
    nameEn: '6 Months',
    nameSw: 'Miezi 6',
    subEn: 'Semi-annual',
    subSw: 'Nusu mwaka',
    price: 'TZS 330,000',
    periodEn: '/ 6 months',
    periodSw: '/ miezi 6',
    featured: false,
  },
  {
    code: 'annual',
    nameEn: '12 Months',
    nameSw: 'Miezi 12',
    subEn: 'Full year',
    subSw: 'Mwaka mzima',
    price: 'TZS 660,000',
    periodEn: '/ 12 months',
    periodSw: '/ miezi 12',
    featured: false,
  },
];

const FAQS_BY_LANG = {
  en: [
    {
      q: 'Is my company payroll data kept private and secure?',
      a: 'Yes. Every company runs in a strictly isolated multi-tenant workspace protected by PostgreSQL Row Level Security (RLS), role-based permissions, and full audit logs.',
    },
    {
      q: 'Does MacRoll support TZS and Swahili payslips?',
      a: 'Yes! TZS is the default currency (plus KES, UGX, and RWF), and both the workspace and downloadable PDF payslips support English and Kiswahili.',
    },
    {
      q: 'Are there any limits on employees or branches?',
      a: 'No. Every package — Monthly, 3 Months, 6 Months, and 12 Months — unlocks 100% of MacRoll features with unlimited employees and unlimited branches.',
    },
    {
      q: 'How do Tanzania tax and statutory rules work?',
      a: 'PAYE brackets, NSSF, PSSSF, Health Insurance, SDL, and WCF are 100% configurable and effective-dated by your admin — never hardcoded.',
    },
    {
      q: 'Can HR, Accountants, and Employees use the same login?',
      a: 'Yes! Everyone signs in on one shared login page. MacRoll automatically opens the right workspace or Employee Self-Service Portal based on their role.',
    },
    {
      q: 'Can we switch packages or add staff anytime?',
      a: 'Absolutely. Switch between Monthly, 3, 6, or 12-Month billing anytime in Settings, and add HR, Payroll, or Employee accounts in seconds.',
    },
  ],
  sw: [
    {
      q: 'Je, taarifa za mishahara ya kampuni yangu ziko salama?',
      a: 'Ndiyo. Kila kampuni ina mfumo wake uliotengwa kikamilifu kwa usalama wa PostgreSQL RLS, ruhusa kulingana na cheo, na kumbukumbu za ukaguzi.',
    },
    {
      q: 'Je, MacRoll inatumia TZS na hati za mishahara za Kiswahili?',
      a: 'Ndiyo! TZS ndiyo sarafu kuu (pamoja na KES, UGX, na RWF), na mfumo mzima pamoja na hati za PDF unafanya kazi kwa Kiingereza na Kiswahili.',
    },
    {
      q: 'Je, kuna kikomo cha idadi ya wafanyakazi au matawi?',
      a: 'Hapana. Kila kifurushi — Mwezi 1, Miezi 3, Miezi 6, na Miezi 12 — kinafungua 100% ya vipengele na wafanyakazi pamoja na matawi bila kikomo.',
    },
    {
      q: 'Sheria za kodi za Tanzania (PAYE, NSSF, SDL, WCF) zinafanyaje kazi?',
      a: 'Viwango vya PAYE, NSSF, PSSSF, Bima ya Afya, SDL na WCF vinasanidiwa na msimamizi wako kulingana na tarehe husika — havijafungwa kwenye kodi.',
    },
    {
      q: 'Je, HR, Wahasibu na Wafanyakazi wote wanatumia ukurasa mmoja wa kuingia?',
      a: 'Ndiyo! Kila mtu anaingia kwenye ukurasa mmoja na MacRoll inampeleka moja kwa moja kwenye sehemu yake kulingana na cheo chake.',
    },
    {
      q: 'Je, tunaweza kubadilisha kifurushi au kuongeza watumiaji wakati wowote?',
      a: 'Kabisa. Unaweza kubadilisha kifurushi wakati wowote kwenye Mipangilio na kuongeza akaunti za HR, Mishahara au Wafanyakazi ndani ya sekunde chache.',
    },
  ],
};

export function LandingPage() {
  const { language, toggleLanguage, t } = useI18n();
  const [openFaq, setOpenFaq] = useState<number>(0);
  const [contactEmail, setContactEmail] = useState('');
  const isSw = language === 'sw';
  const faqs = FAQS_BY_LANG[language];
  const planFeatures = UNLIMITED_FEATURES_BY_LANG[language];

  return (
    <div className="min-h-screen bg-white text-ink">
      {/* =====================================================================
          HERO SECTION — Full Width 100% Luminous Violet Hero + Embedded Dashboard
      ===================================================================== */}
      <section className="macroll-violet-hero relative w-full overflow-hidden px-4 pt-4 pb-0 text-white shadow-glow sm:px-10 lg:px-16">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 right-1/4 h-96 w-96 rounded-full bg-white/15 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-indigo-300/20 blur-3xl"
        />

        {/* Floating Pill Navbar (EN/SW always visible on mobile!) */}
        <header className="relative z-10 flex items-center justify-between gap-2">
          <Link to="/" className="flex items-center gap-2 shrink-0">
            <div className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full bg-white text-sm font-extrabold text-brand shadow-sm">
              M
            </div>
            <span className="font-display text-base sm:text-lg font-bold tracking-tight text-white">MacRoll</span>
          </Link>

          <nav className="hidden items-center gap-1 rounded-full bg-white/95 p-1.5 shadow-sm backdrop-blur md:flex">
            <a
              href="#top"
              className="rounded-full bg-brand px-4 py-1.5 text-xs font-semibold text-white shadow-sm"
            >
              {t('landing.nav.home')}
            </a>
            <a
              href="#features"
              className="rounded-full px-4 py-1.5 text-xs font-medium text-mutedInk transition-colors hover:text-navy"
            >
              {t('landing.nav.features')}
            </a>
            <a
              href="#pricing"
              className="rounded-full px-4 py-1.5 text-xs font-medium text-mutedInk transition-colors hover:text-navy"
            >
              {t('landing.nav.pricing')}
            </a>
            <a
              href="#faq"
              className="rounded-full px-4 py-1.5 text-xs font-medium text-mutedInk transition-colors hover:text-navy"
            >
              {t('landing.nav.faq')}
            </a>
            <a
              href="#contact"
              className="rounded-full px-4 py-1.5 text-xs font-medium text-mutedInk transition-colors hover:text-navy"
            >
              {t('landing.nav.contact')}
            </a>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={toggleLanguage}
              className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-white/15 px-2.5 py-1.5 sm:px-3 sm:py-2 text-[11px] sm:text-xs font-bold text-white backdrop-blur transition hover:bg-white/25"
              title="Switch English / Kiswahili"
            >
              <Globe className="h-3.5 w-3.5" />
              <span>{isSw ? 'SW → EN' : 'EN → SW'}</span>
            </button>
            <Link
              to="/login"
              className="rounded-full bg-white px-3 py-1.5 sm:px-4 sm:py-2 text-[11px] sm:text-xs font-semibold text-navy shadow-sm transition hover:bg-slate-50"
            >
              {t('auth.signIn')}
            </Link>
            <Link
              to="/register"
              className="rounded-full bg-navy px-3 py-1.5 sm:px-4 sm:py-2 text-[11px] sm:text-xs font-semibold text-white shadow-sm transition hover:bg-navy-600"
            >
              {t('auth.signUp')}
            </Link>
          </div>
        </header>

        {/* Hero Copy */}
        <div id="top" className="relative z-10 mx-auto mt-8 max-w-3xl text-center sm:mt-14">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/15 px-1.5 py-1 pr-3 text-[11px] sm:text-xs backdrop-blur-md">
            <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] sm:text-[11px] font-bold text-brand">
              {t('landing.hero.pillTag')}
            </span>
            <span className="font-medium text-white/95">{t('landing.hero.pillText')}</span>
          </div>

          <h1 className="mt-5 font-display text-3xl font-extrabold leading-[1.12] tracking-tight text-white sm:text-5xl lg:text-6xl">
            {t('landing.hero.titleLine1')}
            <br />
            {t('landing.hero.titleLine2')}
          </h1>

          <p className="mx-auto mt-4 max-w-xl text-xs leading-relaxed text-white/85 sm:text-base">
            {t('landing.hero.subtitle')}
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5 sm:mt-8 sm:gap-3">
            <Link
              to="/register"
              className="inline-flex items-center gap-2 rounded-full bg-white py-1.5 pl-5 pr-1.5 text-xs sm:text-sm font-semibold text-navy shadow-elevated transition hover:bg-slate-50"
            >
              {t('landing.hero.ctaPrimary')}
              <span className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-brand text-white">
                <ArrowUpRight className="h-4 w-4" />
              </span>
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/15 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white backdrop-blur-md transition hover:bg-white/25"
            >
              {t('landing.hero.ctaSecondary')}
            </Link>
          </div>
        </div>

        {/* Embedded Clean White Dashboard Mockup (3-column KPIs even on mobile!) */}
        <div className="relative z-10 mt-8 w-full rounded-t-3xl border border-white/60 bg-white/95 p-2.5 shadow-2xl backdrop-blur sm:mt-12 sm:p-4">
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
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {t('nav.group.menu')}
                </p>
                <div className="space-y-1 text-xs">
                  {[
                    { label: t('nav.dashboard'), icon: LayoutDashboard, active: true },
                    { label: t('nav.employees'), icon: Users, active: false },
                    { label: t('nav.payroll'), icon: Calculator, active: false },
                    { label: t('nav.payslips'), icon: FileSpreadsheet, active: false },
                    { label: t('nav.leave'), icon: CalendarDays, active: false },
                    { label: t('nav.loans'), icon: Wallet, active: false },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.label}
                        className={`flex items-center gap-2.5 rounded-xl px-3 py-2 font-medium ${
                          item.active ? 'bg-brand-50 text-brand font-semibold' : 'text-mutedInk'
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
              <div className="p-3 sm:p-6">
                <div className="mb-3.5 sm:mb-5 flex items-center justify-between gap-2">
                  <p className="font-display text-sm sm:text-base font-bold text-navy">{t('nav.dashboard')}</p>
                  <div className="flex items-center gap-2">
                    <div className="hidden items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs text-slate-400 sm:flex">
                      <Search className="h-3.5 w-3.5" />
                      <span>{t('landing.preview.search')}</span>
                    </div>
                    <div className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-mutedInk">
                      <Bell className="h-3.5 w-3.5" />
                    </div>
                    <div className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-brand text-[11px] font-bold text-white">
                      AJ
                    </div>
                  </div>
                </div>

                {/* 3-across KPI cards on ALL screen sizes (no tall vertical stack on mobile!) */}
                <div className="grid grid-cols-3 gap-2 sm:gap-3.5">
                  <div className="rounded-xl sm:rounded-2xl border border-slate-200/75 bg-white p-2.5 sm:p-4 shadow-card">
                    <div className="flex items-start justify-between gap-1">
                      <div className="min-w-0">
                        <p className="text-[10px] sm:text-[11px] font-medium text-mutedInk truncate">
                          {t('landing.preview.netPayroll')}
                        </p>
                        <p className="mt-1 font-display text-xs sm:text-lg font-bold text-navy truncate">TZS 48.2M</p>
                        <p className="mt-0.5 text-[9px] sm:text-[11px] text-emerald-600 font-medium truncate">
                          {t('landing.preview.approvedLocked')}
                        </p>
                      </div>
                      <div className="hidden sm:flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand text-white">
                        <Calculator className="h-4 w-4" />
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl sm:rounded-2xl border border-slate-200/75 bg-white p-2.5 sm:p-4 shadow-card">
                    <div className="flex items-start justify-between gap-1">
                      <div className="min-w-0">
                        <p className="text-[10px] sm:text-[11px] font-medium text-mutedInk truncate">
                          {t('landing.preview.activeStaff')}
                        </p>
                        <p className="mt-1 font-display text-xs sm:text-lg font-bold text-navy">142</p>
                        <p className="mt-0.5 text-[9px] sm:text-[11px] text-mutedInk truncate">
                          {t('landing.preview.branches')}
                        </p>
                      </div>
                      <div className="hidden sm:flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white">
                        <Users className="h-4 w-4" />
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl sm:rounded-2xl border border-slate-200/75 bg-white p-2.5 sm:p-4 shadow-card">
                    <div className="flex items-start justify-between gap-1">
                      <div className="min-w-0">
                        <p className="text-[10px] sm:text-[11px] font-medium text-mutedInk truncate">
                          {t('landing.preview.attendance')}
                        </p>
                        <p className="mt-1 font-display text-xs sm:text-lg font-bold text-navy">98.4%</p>
                        <p className="mt-0.5 text-[9px] sm:text-[11px] text-mutedInk truncate">
                          {t('landing.preview.onTime')}
                        </p>
                      </div>
                      <div className="hidden sm:flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-500 text-white">
                        <CalendarDays className="h-4 w-4" />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Bottom Analytics Strip (2-col on tablet/desktop, compact on mobile) */}
                <div className="mt-3 sm:mt-4 grid gap-3 sm:gap-3.5 md:grid-cols-3">
                  <div className="rounded-xl sm:rounded-2xl border border-slate-200/75 bg-white p-3 sm:p-4 md:col-span-2">
                    <div className="flex items-center justify-between mb-2">
                      <div>
                        <p className="text-xs font-semibold text-navy">{t('landing.preview.overview')}</p>
                        <p className="text-[10px] sm:text-[11px] text-mutedInk">{t('landing.preview.grossVsNet')}</p>
                      </div>
                      <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[10px] font-semibold text-brand">
                        {t('landing.preview.thisYear')}
                      </span>
                    </div>
                    <div className="flex h-16 sm:h-24 items-end gap-2 pt-2">
                      {[42, 56, 48, 68, 92, 62, 74, 80].map((height, idx) => (
                        <div key={idx} className="flex flex-1 flex-col items-center">
                          <div
                            className={`w-full rounded-t-md sm:rounded-t-lg ${
                              idx === 4 ? 'bg-brand shadow-sm' : 'bg-brand-100'
                            }`}
                            style={{ height: `${height}%` }}
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="hidden md:block rounded-2xl border border-slate-200/75 bg-white p-4">
                    <p className="text-xs font-semibold text-navy">{t('landing.preview.statutory')}</p>
                    <p className="mt-1 font-display text-lg font-bold text-navy">100%</p>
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
      <section className="w-full px-4 py-8 sm:py-12 text-center sm:px-10 lg:px-16">
        <p className="font-display text-sm font-bold text-navy sm:text-lg">
          {t('landing.sectors.prefix')}{' '}
          <span className="text-brand">{t('landing.sectors.highlight')}</span>
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2 sm:gap-3">
          {SECTORS.map((sector) => {
            const Icon = sector.icon;
            return (
              <div
                key={sector.en}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-canvas px-3 py-1.5 sm:px-4 sm:py-2 text-[11px] sm:text-xs font-semibold text-navy shadow-sm"
              >
                <Icon className="h-3.5 w-3.5 text-brand" />
                {isSw ? sector.sw : sector.en}
              </div>
            );
          })}
        </div>
      </section>

      {/* =====================================================================
          3-CARD FEATURES SHOWCASE (Compact 2-col on mobile, 3-col on desktop)
      ===================================================================== */}
      <section id="features" className="w-full px-4 py-10 sm:py-14 sm:px-10 lg:px-16">
        <div className="text-center">
          <span className="macroll-section-pill">
            <Sparkles className="h-3.5 w-3.5" />
            {t('landing.features.pill')}
          </span>
          <h2 className="mt-3 font-display text-2xl font-extrabold tracking-tight text-navy sm:text-4xl">
            {t('landing.features.title')}
          </h2>
          <p className="mx-auto mt-2 max-w-xl text-xs sm:text-sm text-mutedInk">
            {t('landing.features.subtitle')}
          </p>
        </div>

        <div className="mt-7 sm:mt-10 grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-6">
          {/* Card 1 */}
          <div className="flex flex-col justify-between rounded-2xl sm:rounded-3xl border border-slate-200/80 bg-canvas/70 p-4 sm:p-6 transition hover:shadow-elevated">
            <div>
              <div className="flex h-9 w-9 sm:h-11 sm:w-11 items-center justify-center rounded-xl sm:rounded-2xl bg-brand text-white shadow-sm">
                <Calculator className="h-4 w-4 sm:h-5 sm:w-5" />
              </div>
              <h3 className="mt-3.5 sm:mt-5 font-display text-sm sm:text-lg font-bold text-navy">
                {t('landing.features.f1Title')}
              </h3>
              <p className="mt-1.5 text-[11px] sm:text-xs leading-relaxed text-mutedInk">
                {t('landing.features.f1Desc')}
              </p>
            </div>
            <Link
              to="/register"
              className="mt-4 sm:mt-6 inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold text-navy hover:text-brand"
            >
              <span className="flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center rounded-full bg-brand-100 text-brand">
                <ArrowRight className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              </span>
              {t('landing.features.learnMore')}
            </Link>
          </div>

          {/* Card 2 — Featured Luminous Violet Card */}
          <div className="macroll-violet-card flex flex-col justify-between rounded-2xl sm:rounded-3xl p-4 sm:p-6 text-white shadow-glow">
            <div>
              <div className="flex h-9 w-9 sm:h-11 sm:w-11 items-center justify-center rounded-xl sm:rounded-2xl bg-white text-brand shadow-sm">
                <BarChart3 className="h-4 w-4 sm:h-5 sm:w-5" />
              </div>
              <h3 className="mt-3.5 sm:mt-5 font-display text-sm sm:text-lg font-bold text-white">
                {t('landing.features.f2Title')}
              </h3>
              <p className="mt-1.5 text-[11px] sm:text-xs leading-relaxed text-white/85">
                {t('landing.features.f2Desc')}
              </p>
            </div>
            <Link
              to="/register"
              className="mt-4 sm:mt-6 inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold text-white hover:opacity-90"
            >
              <span className="flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center rounded-full bg-white text-brand">
                <ArrowRight className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              </span>
              {t('landing.features.learnMore')}
            </Link>
          </div>

          {/* Card 3 — Spans 2 cols cleanly on mobile so zero orphan gap */}
          <div className="col-span-2 md:col-span-1 flex flex-col justify-between rounded-2xl sm:rounded-3xl border border-slate-200/80 bg-canvas/70 p-4 sm:p-6 transition hover:shadow-elevated">
            <div>
              <div className="flex h-9 w-9 sm:h-11 sm:w-11 items-center justify-center rounded-xl sm:rounded-2xl bg-brand text-white shadow-sm">
                <MessageSquare className="h-4 w-4 sm:h-5 sm:w-5" />
              </div>
              <h3 className="mt-3.5 sm:mt-5 font-display text-sm sm:text-lg font-bold text-navy">
                {t('landing.features.f3Title')}
              </h3>
              <p className="mt-1.5 text-[11px] sm:text-xs leading-relaxed text-mutedInk">
                {t('landing.features.f3Desc')}
              </p>
            </div>
            <Link
              to="/register"
              className="mt-4 sm:mt-6 inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold text-navy hover:text-brand"
            >
              <span className="flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center rounded-full bg-brand-100 text-brand">
                <ArrowRight className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              </span>
              {t('landing.features.learnMore')}
            </Link>
          </div>
        </div>
      </section>

      {/* =====================================================================
          2-COLUMN HIGHLIGHT + TEAM PHOTO + 2x2 MOBILE STAT CARDS
      ===================================================================== */}
      <section className="w-full px-4 py-10 sm:py-14 sm:px-10 lg:px-16">
        <div className="grid items-center gap-7 lg:grid-cols-2 lg:gap-10">
          <div>
            <span className="macroll-section-pill">
              <ShieldCheck className="h-3.5 w-3.5" />
              {t('landing.team.pill')}
            </span>
            <h2 className="mt-3 font-display text-2xl font-extrabold leading-tight tracking-tight text-navy sm:text-4xl">
              {t('landing.team.title')}
            </h2>
            <p className="mt-2.5 text-xs sm:text-sm leading-relaxed text-mutedInk">
              {t('landing.team.subtitle')}
            </p>

            <ul className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5 text-xs sm:text-sm text-ink">
              {(['b1', 'b2', 'b3', 'b4'] as const).map((k) => (
                <li key={k} className="flex items-start gap-2">
                  <span className="mt-0.5 flex h-4 w-4 sm:h-5 sm:w-5 shrink-0 items-center justify-center rounded-md bg-brand text-white">
                    <Check className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                  </span>
                  <span className="font-medium text-navy">{t(`landing.team.${k}`)}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="overflow-hidden rounded-2xl sm:rounded-3xl border border-slate-200/80 bg-canvas shadow-elevated">
            <img
              src="/images/macroll-team.jpg"
              alt="East African HR and business team collaborating with MacRoll"
              className="h-52 w-full object-cover sm:h-80"
            />
          </div>
        </div>

        {/* 4 Stat Tiles — crisp 2x2 grid on mobile, 4-across on desktop */}
        <div className="mt-6 sm:mt-10 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="rounded-2xl border border-slate-200/80 bg-canvas/70 p-4 sm:p-6 text-center">
            <p className="font-display text-xl sm:text-3xl font-extrabold text-navy">{t('landing.stats.s1Val')}</p>
            <p className="mt-1 text-[11px] sm:text-xs font-medium text-mutedInk">{t('landing.stats.s1Lbl')}</p>
          </div>

          <div className="macroll-violet-card rounded-2xl p-4 sm:p-6 text-center text-white shadow-glow">
            <p className="font-display text-xl sm:text-3xl font-extrabold">{t('landing.stats.s2Val')}</p>
            <p className="mt-1 text-[11px] sm:text-xs font-medium text-white/90">{t('landing.stats.s2Lbl')}</p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-canvas/70 p-4 sm:p-6 text-center">
            <p className="font-display text-xl sm:text-3xl font-extrabold text-navy">{t('landing.stats.s3Val')}</p>
            <p className="mt-1 text-[11px] sm:text-xs font-medium text-mutedInk">{t('landing.stats.s3Lbl')}</p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-canvas/70 p-4 sm:p-6 text-center">
            <p className="font-display text-xl sm:text-3xl font-extrabold text-navy">{t('landing.stats.s4Val')}</p>
            <p className="mt-1 text-[11px] sm:text-xs font-medium text-mutedInk">{t('landing.stats.s4Lbl')}</p>
          </div>
        </div>
      </section>

      {/* =====================================================================
          PRICING SECTION (2x2 on Mobile, 4-across on Desktop)
      ===================================================================== */}
      <section id="pricing" className="w-full bg-canvas/70 py-10 sm:py-16">
        <div className="w-full px-4 sm:px-10 lg:px-16">
          <div className="text-center">
            <span className="macroll-section-pill">
              <Building2 className="h-3.5 w-3.5" />
              {t('landing.pricing.pill')}
            </span>
            <h2 className="mt-3 font-display text-2xl font-extrabold tracking-tight text-navy sm:text-4xl">
              {t('landing.pricing.title')}
            </h2>
            <p className="mx-auto mt-2 max-w-xl text-xs sm:text-sm text-mutedInk">
              {t('landing.pricing.subtitle')}
            </p>
          </div>

          {/* Crisp 2x2 grid on mobile so users see all 4 plans without huge vertical scrolling */}
          <div className="mt-7 sm:mt-10 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
            {PLANS.map((plan) => (
              <div
                key={plan.code}
                className={`flex flex-col justify-between rounded-2xl sm:rounded-3xl p-3.5 sm:p-6 transition ${
                  plan.featured
                    ? 'macroll-violet-card text-white shadow-glow'
                    : 'border border-slate-200/80 bg-white text-ink shadow-card hover:shadow-elevated'
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <h3 className={`font-display text-sm sm:text-lg font-bold ${plan.featured ? 'text-white' : 'text-navy'}`}>
                      {isSw ? plan.nameSw : plan.nameEn}
                    </h3>
                    {plan.badge && (
                      <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur">
                        {t('landing.pricing.popular')}
                      </span>
                    )}
                  </div>
                  <p className={`mt-0.5 text-[11px] sm:text-xs ${plan.featured ? 'text-white/80' : 'text-mutedInk'}`}>
                    {isSw ? plan.subSw : plan.subEn}
                  </p>

                  <div className="mt-3 sm:mt-5">
                    <p className={`font-display text-base sm:text-2xl font-extrabold ${plan.featured ? 'text-white' : 'text-navy'}`}>
                      {plan.price}
                    </p>
                    <p className={`mt-0.5 text-[10px] sm:text-xs ${plan.featured ? 'text-white/80' : 'text-mutedInk'}`}>
                      {isSw ? plan.periodSw : plan.periodEn}
                    </p>
                  </div>

                  <Link
                    to="/register"
                    className={`mt-3.5 sm:mt-5 flex w-full items-center justify-center gap-1 rounded-full py-2 sm:py-2.5 text-[11px] sm:text-xs font-semibold transition ${
                      plan.featured
                        ? 'bg-white text-brand hover:bg-slate-50 shadow-sm'
                        : 'bg-navy text-white hover:bg-navy-600'
                    }`}
                  >
                    {t('landing.pricing.cta')}
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>

                  <div className={`mt-4 sm:mt-6 border-t pt-3 sm:pt-4 ${plan.featured ? 'border-white/20' : 'border-slate-100'}`}>
                    <p className={`mb-2 text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider ${plan.featured ? 'text-white/80' : 'text-mutedInk'}`}>
                      {t('landing.pricing.includes')}
                    </p>
                    <ul className="space-y-1.5 text-[11px] sm:text-xs">
                      {planFeatures.map((feat) => (
                        <li key={feat} className="flex items-start gap-1.5">
                          <CheckCircle2
                            className={`mt-0.5 h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0 ${plan.featured ? 'text-white' : 'text-brand'}`}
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
      <section id="faq" className="w-full px-4 py-10 sm:py-16 sm:px-10 lg:px-16">
        <div className="text-center">
          <span className="macroll-section-pill">{t('landing.faq.pill')}</span>
          <h2 className="mt-3 font-display text-2xl font-extrabold tracking-tight text-navy sm:text-4xl">
            {t('landing.faq.title')}
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-xs sm:text-sm text-mutedInk">
            {t('landing.faq.subtitle')}
          </p>
        </div>

        <div className="mt-7 sm:mt-10 grid gap-3 sm:gap-4 md:grid-cols-2">
          {faqs.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div
                key={item.q}
                className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-card transition hover:border-brand-200"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                  className="flex w-full items-center justify-between gap-3 text-left"
                >
                  <span className="font-display text-xs sm:text-sm font-bold text-navy">{item.q}</span>
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand">
                    {isOpen ? <Minus className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  </span>
                </button>
                {isOpen && <p className="mt-2.5 text-xs leading-relaxed text-mutedInk">{item.a}</p>}
              </div>
            );
          })}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-canvas px-4 py-3.5 sm:px-6 sm:py-4">
          <div>
            <p className="font-display text-xs sm:text-sm font-bold text-navy">{t('landing.faq.moreTitle')}</p>
            <p className="text-[11px] sm:text-xs text-mutedInk">{t('landing.faq.moreDesc')}</p>
          </div>
          <Link
            to="/register"
            className="rounded-full bg-navy px-4 py-2 text-xs font-semibold text-white transition hover:bg-navy-600"
          >
            {t('landing.faq.moreCta')}
          </Link>
        </div>
      </section>

      {/* =====================================================================
          LUMINOUS VIOLET BOTTOM CTA BANNER
      ===================================================================== */}
      <section id="contact" className="w-full px-4 pb-10 sm:pb-16 sm:px-10 lg:px-16">
        <div className="macroll-violet-hero relative overflow-hidden rounded-3xl px-5 py-10 sm:py-14 text-center text-white shadow-glow sm:px-12">
          <h2 className="font-display text-2xl font-extrabold tracking-tight sm:text-4xl">
            {t('landing.cta.titleLine1')}
            <br />
            {t('landing.cta.titleLine2')}
          </h2>
          <p className="mx-auto mt-2.5 max-w-lg text-xs sm:text-sm text-white/85">
            {t('landing.cta.subtitle')}
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              window.location.href = '/register';
            }}
            className="mx-auto mt-6 flex max-w-md flex-row items-center gap-1.5 rounded-full bg-white/15 p-1.5 backdrop-blur"
          >
            <input
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder={t('landing.cta.placeholder')}
              className="min-w-0 flex-1 rounded-full bg-transparent px-3.5 py-2 text-xs text-white placeholder:text-white/70 focus:outline-none"
            />
            <Link
              to="/register"
              className="inline-flex shrink-0 items-center justify-center gap-1 rounded-full bg-navy px-4 py-2 text-xs font-semibold text-white transition hover:bg-navy-600"
            >
              {t('landing.pricing.cta')}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </form>
        </div>
      </section>

      {/* =====================================================================
          CLEAN MINIMAL FOOTER (2x2 on Mobile, 4-across on Desktop)
      ===================================================================== */}
      <footer className="w-full border-t border-slate-200/80 bg-canvas/50">
        <div className="w-full px-4 py-10 sm:py-12 sm:px-10 lg:px-16">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-6 sm:pb-8">
            <div>
              <h3 className="font-display text-lg sm:text-xl font-extrabold text-navy">{t('landing.footer.title')}</h3>
              <p className="mt-1 text-xs text-mutedInk">{t('brand.tagline')}</p>
            </div>
            <Link
              to="/register"
              className="inline-flex items-center gap-2 rounded-full bg-navy px-4 py-2 text-xs font-semibold text-white transition hover:bg-navy-600"
            >
              {t('landing.hero.ctaPrimary')}
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-white">
                <ArrowUpRight className="h-3 w-3" />
              </span>
            </Link>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 py-7 text-xs">
            <div>
              <p className="font-display font-bold text-navy mb-2.5">{isSw ? 'Mfumo' : 'Platform'}</p>
              <ul className="space-y-1.5 text-mutedInk">
                <li><a href="#features" className="hover:text-brand">{t('landing.nav.features')}</a></li>
                <li><a href="#pricing" className="hover:text-brand">{t('landing.nav.pricing')}</a></li>
                <li><a href="#faq" className="hover:text-brand">{t('landing.nav.faq')}</a></li>
              </ul>
            </div>
            <div>
              <p className="font-display font-bold text-navy mb-2.5">{isSw ? 'Sehemu' : 'Modules'}</p>
              <ul className="space-y-1.5 text-mutedInk">
                <li>{t('nav.employees')}</li>
                <li>{t('nav.payroll')}</li>
                <li>{t('nav.attendance')} &amp; {t('nav.leave')}</li>
                <li>{t('nav.loans')}</li>
              </ul>
            </div>
            <div>
              <p className="font-display font-bold text-navy mb-2.5">{isSw ? 'Sheria' : 'Compliance'}</p>
              <ul className="space-y-1.5 text-mutedInk">
                <li>PAYE &amp; NSSF</li>
                <li>PSSSF, SDL &amp; WCF</li>
                <li>{isSw ? 'Kumbukumbu za Ukaguzi' : 'Immutable Audit Logs'}</li>
              </ul>
            </div>
            <div>
              <p className="font-display font-bold text-navy mb-2.5">{isSw ? 'Ufikiaji' : 'Access'}</p>
              <ul className="space-y-1.5 text-mutedInk">
                <li><Link to="/login" className="hover:text-brand">{t('auth.signIn')}</Link></li>
                <li><Link to="/register" className="hover:text-brand">{t('auth.signUp')}</Link></li>
                <li><Link to="/forgot-password" className="hover:text-brand">{t('auth.recoveryTitle')}</Link></li>
              </ul>
            </div>
          </div>

          <div className="flex flex-col items-center justify-between gap-2 border-t border-slate-200/80 pt-5 text-[11px] text-mutedInk sm:flex-row">
            <p>© {new Date().getFullYear()} {t('landing.footer.rights')}</p>
            <p>{t('landing.sectors.highlight')}</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
